import { randomSeed } from 'roughjs/bin/math';
import { animateRemoval, animateStrokes, canAnimate, clearDashes, whenFinished } from './animate.js';
import { DEFAULT_ANIMATION_DURATION, SVG_NS } from './model.js';
import type { Rect, RoughAnnotation, RoughAnnotationConfig, RoughAnnotationConfigBase } from './model.js';
import { createStrokes } from './render.js';
import { borrowStyle, isBorrowed, returnStyle } from './styles.js';
import { unwatch, watch } from './watcher.js';

/** Size given to the SVG, compared to its size on screen to know the current scale. */
const SVG_SIZE = 100;

const LIVE_PROPERTIES = [
  'animate', 'animateHide', 'animationDuration', 'animationDelay', 'ignoreReducedMotion',
  'color', 'textColor', 'strokeWidth', 'padding', 'iterations', 'brackets', 'roughness',
  'seed', 'zIndex', 'autoUpdate'
] as const satisfies readonly (keyof RoughAnnotationConfigBase)[];

/** Properties read when an animation starts: changing them redraws nothing. */
const TIMING_PROPERTIES = new Set<string>(['animate', 'animateHide', 'animationDuration', 'animationDelay', 'ignoreReducedMotion']);

export class RoughAnnotationImpl implements RoughAnnotation {
  declare animate?: boolean;
  declare animateHide?: boolean;
  declare animationDuration?: number;
  declare animationDelay?: number;
  declare ignoreReducedMotion?: boolean;
  declare color?: string;
  declare textColor?: string;
  declare strokeWidth?: number;
  declare padding?: RoughAnnotationConfigBase['padding'];
  declare iterations?: number;
  declare brackets?: RoughAnnotationConfigBase['brackets'];
  declare roughness?: number;
  declare seed?: number;
  declare zIndex?: number;
  declare autoUpdate?: boolean;

  readonly element: HTMLElement;
  private config: RoughAnnotationConfig;
  private svg?: SVGSVGElement;
  private showing = false;
  private removed = false;
  private rects: Rect[] = [];
  private readonly defaultSeed = randomSeed();
  /** Strokes being drawn, or undrawn by an animated `hide()`. */
  private animations: Animation[] = [];
  private timing?: { duration: number; delay: number };
  private textAnimation?: Animation;
  private drawn: Promise<boolean> = Promise.resolve(false);
  private settleDrawn?: (completed: boolean) => void;
  private refreshPending = false;

  static {
    for (const name of LIVE_PROPERTIES) {
      Object.defineProperty(this.prototype, name, {
        get(this: RoughAnnotationImpl) {
          return this.config[name];
        },
        set(this: RoughAnnotationImpl, value: unknown) {
          this.setProperty(name, value);
        }
      });
    }
  }

  constructor(element: HTMLElement, config: RoughAnnotationConfig) {
    this.element = element;
    this.config = { ...config };
    this.attach();
  }

  isShowing(): boolean {
    return this.showing;
  }

  show(): Promise<boolean> {
    return this.showAfter(0);
  }

  /** `groupDelay` is the time taken by the previous annotations of the group. */
  showAfter(groupDelay: number): Promise<boolean> {
    if (this.showing) {
      this.redraw(this.measure());
      // The element may have left the page and come back since.
      this.follow();
      return this.drawn;
    }
    if (!this.attach()) {
      return Promise.resolve(false);
    }
    this.clear();
    this.showing = true;
    this.drawn = new Promise((resolve) => {
      this.settleDrawn = resolve;
    });
    const drawn = this.drawn;
    const duration = this.drawingTime();
    const delay = groupDelay + (duration ? this.config.animationDelay ?? 0 : 0);
    this.applyTextColor(duration, delay);
    this.draw(this.measure(), duration || delay ? { duration, delay, elapsed: 0 } : undefined);
    this.follow();
    return drawn;
  }

  async hide(): Promise<void> {
    if (!this.showing) {
      if (!this.removed) {
        await whenFinished(this.animations);
      }
      return;
    }
    this.showing = false;
    unwatch(this);
    const strokes = this.strokes();
    const drawnShare = this.drawnShare();
    const animated = !!this.config.animateHide && canAnimate(this.config.ignoreReducedMotion) && drawnShare > 0;
    this.settle(false);
    returnStyle(this, this.element, 'color');
    this.textAnimation?.cancel();
    if (!animated) {
      this.clear();
      return;
    }
    this.cancelAnimations();
    const duration = this.config.animationDuration ?? DEFAULT_ANIMATION_DURATION;
    const undrawing = animateRemoval(strokes, duration);
    // If the drawing was not finished, start from where the pen is.
    if (drawnShare < 1) {
      for (const animation of undrawing) {
        animation.currentTime = duration * (1 - drawnShare);
      }
    }
    this.animations = undrawing;
    if (await whenFinished(undrawing)) {
      this.clear();
    }
  }

  update(): void {
    this.check()?.();
  }

  remove(): void {
    this.showing = false;
    this.removed = true;
    unwatch(this);
    this.settle(false);
    this.textAnimation?.cancel();
    this.cancelAnimations();
    this.svg?.remove();
    this.svg = undefined;
    returnStyle(this, this.element, 'color');
    returnStyle(this, this.element, 'position');
    returnStyle(this, this.element, 'zIndex');
  }

  /** How long the annotation keeps the next ones of its group waiting. */
  totalTime(): number {
    const duration = this.drawingTime();
    return duration ? duration + (this.config.animationDelay ?? 0) : 0;
  }

  check(): (() => void) | undefined {
    if (!this.showing) {
      return undefined;
    }
    const rects = this.measure();
    const moved = rects.length !== this.rects.length || rects.some((rect, i) => !isSameRect(rect, this.rects[i]));
    return moved ? () => this.redraw(rects) : undefined;
  }

  setProperty(name: (typeof LIVE_PROPERTIES)[number], value: unknown): void {
    if (JSON.stringify(this.config[name]) === JSON.stringify(value)) {
      return;
    }
    this.config = { ...this.config, [name]: value };
    if (TIMING_PROPERTIES.has(name) || this.refreshPending) {
      return;
    }
    // Wait for the other changes made in the same go.
    this.refreshPending = true;
    queueMicrotask(() => {
      this.refreshPending = false;
      if (!this.showing) {
        return;
      }
      this.applyTextColor(0, 0);
      this.redraw(this.measure());
      this.follow();
    });
  }

  private follow(): void {
    if (this.config.autoUpdate === false) {
      unwatch(this);
    } else {
      watch(this);
    }
  }

  /** Puts the SVG next to the element. Returns false when that is not possible (yet). */
  private attach(): boolean {
    const { element } = this;
    const parent = element.parentNode;
    if (this.removed || !parent) {
      return false;
    }
    const svg = this.svg ??= createSvg();
    const isHighlight = this.config.type === 'highlight';
    if (svg.parentNode !== parent) {
      if (isHighlight) {
        element.before(svg);
      } else {
        element.after(svg);
      }
    }
    // The text has to be positioned to stay above the highlighter.
    if (isHighlight && (isBorrowed(element, 'position') || getComputedStyle(element).position === 'static')) {
      borrowStyle(this, this.element, 'position', 'relative');
    }
    this.applyZIndex();
    return true;
  }

  private applyZIndex(): void {
    const { zIndex, type } = this.config;
    const value = zIndex === undefined ? '' : `${zIndex}`;
    if (this.svg) {
      this.svg.style.zIndex = value;
    }
    if (type === 'highlight') {
      if (value) {
        borrowStyle(this, this.element, 'zIndex', value);
      } else {
        returnStyle(this, this.element, 'zIndex');
      }
    }
  }

  private applyTextColor(duration: number, delay: number): void {
    const { textColor } = this.config;
    if (!textColor) {
      this.textAnimation?.cancel();
      returnStyle(this, this.element, 'color');
      return;
    }
    const from = getComputedStyle(this.element).color;
    borrowStyle(this, this.element, 'color', textColor);
    if (duration || delay) {
      this.textAnimation = this.element.animate(
        [{ color: from }, { color: textColor }],
        { duration, delay, easing: 'ease-out', fill: 'backwards' }
      );
    }
  }

  /** Draws at the new position. A running animation goes on from where it was. */
  private redraw(rects: Rect[]): void {
    const elapsed = this.elapsed();
    const timing = this.timing;
    this.attach();
    this.draw(rects, timing && elapsed !== undefined ? { ...timing, elapsed } : undefined);
  }

  /** Time since the drawing started. The last stroke is the only one that runs until the end. */
  private elapsed(): number | undefined {
    const time = this.animations.at(-1)?.currentTime;
    return typeof time === 'number' ? time : undefined;
  }

  /** How much of the drawing is visible, from 0 to 1. */
  private drawnShare(): number {
    const elapsed = this.elapsed();
    if (!this.timing || elapsed === undefined) {
      return 1;
    }
    const { duration, delay } = this.timing;
    if (elapsed <= delay) {
      return 0;
    }
    return duration ? Math.min(1, (elapsed - delay) / duration) : 1;
  }

  private draw(rects: Rect[], animation?: { duration: number; delay: number; elapsed: number }): void {
    const { svg } = this;
    if (!svg) {
      return;
    }
    this.cancelAnimations();
    this.rects = rects;
    const seed = this.config.seed || this.defaultSeed;
    const strokesByRect = rects.map((rect) => createStrokes(rect, this.config, seed));
    svg.replaceChildren(...strokesByRect.flat());
    if (!animation || !rects.length) {
      this.settle(true);
      return;
    }
    const { duration, delay, elapsed } = animation;
    const totalWidth = rects.reduce((sum, rect) => sum + rect.w, 0);
    let start = delay;
    const animations = strokesByRect.flatMap((strokes, i) => {
      const share = totalWidth ? duration * (rects[i].w / totalWidth) : duration / rects.length;
      const list = animateStrokes(strokes, share, start);
      start += share;
      return list;
    });
    if (elapsed) {
      for (const item of animations) {
        item.currentTime = elapsed;
      }
    }
    this.timing = { duration, delay };
    this.animations = animations;
    void whenFinished(animations).then((completed) => {
      if (completed && this.animations === animations) {
        this.cancelAnimations();
        this.settle(true);
      }
    });
  }

  private clear(): void {
    this.cancelAnimations();
    this.svg?.replaceChildren();
    this.rects = [];
  }

  private cancelAnimations(): void {
    const { animations } = this;
    this.animations = [];
    this.timing = undefined;
    clearDashes(this.strokes());
    animations.forEach((animation) => animation.cancel());
  }

  private settle(completed: boolean): void {
    this.settleDrawn?.(completed);
    this.settleDrawn = undefined;
  }

  private strokes(): SVGPathElement[] {
    return this.svg ? [...this.svg.children] as SVGPathElement[] : [];
  }

  private drawingTime(): number {
    const { animate, animationDuration, ignoreReducedMotion } = this.config;
    return animate !== false && canAnimate(ignoreReducedMotion) ? animationDuration ?? DEFAULT_ANIMATION_DURATION : 0;
  }

  /** Position of the element, or of each of its lines, in the coordinates of the SVG. */
  private measure(): Rect[] {
    if (!this.svg) {
      return [];
    }
    const origin = this.svg.getBoundingClientRect();
    // An ancestor with `transform: scale()` changes sizes on screen, not in the SVG.
    const scaleX = origin.width / SVG_SIZE || 1;
    const scaleY = origin.height / SVG_SIZE || 1;
    const bounds = this.config.multiline ? [...this.element.getClientRects()] : [this.element.getBoundingClientRect()];
    return bounds
      .filter((rect) => rect.width || rect.height)
      .map((rect) => ({
        x: (rect.x - origin.x) / scaleX,
        y: (rect.y - origin.y) / scaleY,
        w: rect.width / scaleX,
        h: rect.height / scaleY
      }));
  }
}

function createSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'rough-annotation');
  svg.setAttribute('aria-hidden', 'true');
  Object.assign(svg.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    overflow: 'visible',
    pointerEvents: 'none',
    width: `${SVG_SIZE}px`,
    height: `${SVG_SIZE}px`,
    // Resets such as `svg { max-width: 100% }` would break the measure of the scale.
    maxWidth: 'none',
    maxHeight: 'none'
  });
  return svg;
}

function isSameRect(a: Rect, b: Rect): boolean {
  const same = (m: number, n: number) => Math.round(m) === Math.round(n);
  return same(a.x, b.x) && same(a.y, b.y) && same(a.w, b.w) && same(a.h, b.h);
}

/** Shows the annotations one after the other. Returns what each `show()` returned. */
export function showInOrder(annotations: RoughAnnotation[]): Promise<boolean>[] {
  let delay = 0;
  return (annotations as RoughAnnotationImpl[]).map((annotation) => {
    const shown = annotation.showAfter(delay);
    delay += annotation.totalTime();
    return shown;
  });
}
