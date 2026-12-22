import { DRAWING_PROPERTIES, Drawing } from './drawing.js';
import type { Origin, Part } from './drawing.js';
import type { Rect, RoughAnnotation, RoughAnnotationConfig, RoughAnnotationConfigBase, RoughTextConfig } from './model.js';
import { findPassages, lineBoxes, union } from './passages.js';
import { createStrokes } from './render.js';
import { borrowStyle, isBorrowed, returnStyle } from './styles.js';
import { unwatch, watch } from './watcher.js';
import type { Watchable } from './watcher.js';

export const ANNOTATION_PROPERTIES = [
  ...DRAWING_PROPERTIES, 'textColor', 'padding', 'brackets'
] as const satisfies readonly (keyof RoughAnnotationConfigBase)[];

/** What to annotate: an element, or text inside of it. */
export interface Target {
  /** The SVG goes next to this element. */
  host: HTMLElement;
  isPassage: boolean;
  /** Boxes on screen, one per line or a single one. */
  boxes(multiline: boolean): DOMRect[];
}

export function elementTarget(element: HTMLElement): Target {
  return {
    host: element,
    isPassage: false,
    boxes: (multiline) => (multiline ? [...element.getClientRects()] : [element.getBoundingClientRect()])
  };
}

const boxesOf = (ranges: Range[], multiline: boolean) => ranges.flatMap((range) => {
  const lines = lineBoxes(range);
  return multiline || !lines.length ? lines : [union(lines)];
});

export function rangeTarget(range: Range): Target {
  const ancestor = range.commonAncestorContainer;
  const host = ancestor instanceof HTMLElement ? ancestor : ancestor.parentElement;
  if (!host) {
    throw new Error('The range has to be inside an element.');
  }
  return { host, isPassage: true, boxes: (multiline) => boxesOf([range], multiline) };
}

export function textTarget(host: HTMLElement, text: string, occurrence: RoughTextConfig['occurrence']): Target {
  let ranges: Range[] = [];
  let readFrom: string | null = null;
  const search = () => {
    ranges = findPassages(host, text, occurrence);
    readFrom = host.textContent;
  };
  return {
    host,
    isPassage: true,
    boxes(multiline) {
      // The text changed, or a framework replaced its nodes.
      if (host.textContent !== readFrom || ranges.some((range) => range.collapsed)) {
        search();
      }
      const boxes = boxesOf(ranges, multiline);
      if (boxes.length) {
        return boxes;
      }
      // What was found is hidden now, or what was hidden is there now.
      search();
      return boxesOf(ranges, multiline);
    }
  };
}

export class Annotation extends Drawing<RoughAnnotationConfig> implements RoughAnnotation {
  declare textColor?: string;
  declare padding?: RoughAnnotationConfig['padding'];
  declare brackets?: RoughAnnotationConfig['brackets'];

  readonly elements: readonly HTMLElement[];
  private readonly target: Target;
  private readonly host: HTMLElement;
  private naturalColor?: string;
  private textAnimation?: Animation;

  constructor(target: Target, config: RoughAnnotationConfig) {
    super(config, ANNOTATION_PROPERTIES);
    this.target = target;
    this.host = target.host;
    this.elements = [target.host];
    this.attach();
  }

  protected viewTarget() {
    if (!this.target.isPassage) {
      return { element: this.host };
    }
    return this.placeMarker();
  }

  protected place(svg: SVGSVGElement): boolean {
    const { host } = this;
    const parent = host.parentNode;
    if (!parent) {
      return false;
    }
    const isHighlight = this.config.type === 'highlight';
    if (svg.parentNode !== parent) {
      if (isHighlight) {
        host.before(svg);
      } else {
        host.after(svg);
      }
    }
    if (isHighlight) {
      // The text has to be positioned to stay above the highlighter.
      if (isBorrowed(host, 'position') || getComputedStyle(host).position === 'static') {
        borrowStyle(this, host, 'position', 'relative');
      }
      if (this.config.zIndex === undefined) {
        returnStyle(this, host, 'zIndex');
      } else {
        borrowStyle(this, host, 'zIndex', `${this.config.zIndex}`);
      }
    }
    return true;
  }

  protected measure({ toLocal }: Origin): Rect[] {
    return this.target.boxes(this.config.multiline ?? (this.target.isPassage && this.config.type !== 'rays'))
      .filter((box) => box.width || box.height)
      .map(toLocal);
  }

  protected createParts(rects: Rect[], seed: number): Part[] {
    return rects.map((rect) => {
      const strokes = createStrokes(rect, this.config, seed);
      return { nodes: strokes, strokes, weight: rect.w };
    });
  }

  protected onShow({ duration, delay }: { duration: number; delay: number }, position?: number): void {
    const { textColor } = this.config;
    if (!textColor || this.target.isPassage) {
      this.onHide();
      return;
    }
    this.naturalColor ??= getComputedStyle(this.host).color;
    borrowStyle(this, this.host, 'color', textColor);
    this.textAnimation?.cancel();
    this.textAnimation = undefined;
    if (duration || delay) {
      this.textAnimation = this.host.animate(
        [{ color: this.naturalColor }, { color: textColor }],
        { duration, delay, easing: 'ease-out', fill: 'backwards' }
      );
      if (position !== undefined) {
        this.textAnimation.pause();
        this.textAnimation.currentTime = position * duration;
      }
    }
  }

  protected onHide(): void {
    this.textAnimation?.cancel();
    this.textAnimation = undefined;
    this.naturalColor = undefined;
    returnStyle(this, this.host, 'color');
  }

  protected onRemove(): void {
    returnStyle(this, this.host, 'position');
    returnStyle(this, this.host, 'zIndex');
  }

  /** The browser can only watch elements: puts an invisible one where the passage is. */
  private placeMarker(): { element: Element; release: () => void } {
    const marker = document.createElement('span');
    marker.setAttribute('aria-hidden', 'true');
    Object.assign(marker.style, { position: 'absolute', pointerEvents: 'none', visibility: 'hidden' });
    const move = () => {
      const boxes = this.target.boxes(true);
      if (!boxes.length) {
        return;
      }
      const { x, y, w, h } = this.origin().toLocal(boxes[0]);
      const place = { left: `${Math.round(x)}px`, top: `${Math.round(y)}px`, width: `${Math.ceil(w)}px`, height: `${Math.ceil(h)}px` };
      if (Object.entries(place).some(([name, value]) => marker.style.getPropertyValue(name) !== value)) {
        Object.assign(marker.style, place);
      }
    };
    this.svg?.after(marker);
    move();
    const follower: Watchable = {
      elements: this.elements,
      check() {
        return move;
      }
    };
    watch(follower);
    return {
      element: marker,
      release() {
        unwatch(follower);
        marker.remove();
      }
    };
  }
}
