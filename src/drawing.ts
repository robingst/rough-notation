import { randomSeed } from 'roughjs/bin/math';
import { animateRemoval, animateStrokes, canAnimate, clearDashes, whenFinished } from './animate.js';
import { whenInView } from './in-view.js';
import type { InViewWait } from './in-view.js';
import { DEFAULT_ANIMATION_DURATION, SVG_NS } from './model.js';
import type { Rect, RoughDrawing, RoughDrawingConfig } from './model.js';
import { applyPen } from './pens.js';
import { unwatch, watch } from './watcher.js';
import type { Watchable } from './watcher.js';

/** Size given to the SVG, compared to its size on screen to know the current scale. */
const SVG_SIZE = 100;

export const DRAWING_PROPERTIES = [
  'animate', 'animateHide', 'animationDuration', 'animationDelay', 'ignoreReducedMotion', 'whenVisible',
  'color', 'strokeWidth', 'pen', 'iterations', 'roughness', 'seed', 'zIndex', 'autoUpdate'
] as const satisfies readonly (keyof RoughDrawingConfig)[];

/** Properties read when an animation starts: changing them redraws nothing. */
const TIMING_PROPERTIES = new Set<PropertyKey>([
  'animate', 'animateHide', 'animationDuration', 'animationDelay', 'ignoreReducedMotion', 'whenVisible'
]);

/** Strokes drawn one after the other, for a share of the time given by `weight`. */
export interface Part {
  /** What goes in the page. Holds the strokes. */
  nodes: SVGElement[];
  strokes: SVGPathElement[];
  weight: number;
}

/** Where a drawing is on screen, and how much its container is scaled. */
export interface Origin {
  toLocal(box: DOMRect): Rect;
  scaleX: number;
}

interface Timing {
  duration: number;
  delay: number;
}

/**
 * An SVG that draws itself, follows the page and can be frozen anywhere in
 * between. Subclasses say where it goes and what it looks like.
 */
export abstract class Drawing<Config extends RoughDrawingConfig> implements RoughDrawing, Watchable {
  /** The drawing follows these elements, and stops when one leaves the page. */
  abstract readonly elements: readonly HTMLElement[];
  protected config: Config;
  protected svg?: SVGSVGElement;
  protected removed = false;
  private content?: SVGGElement;
  private showing = false;
  private rects: Rect[] = [];
  private readonly defaultSeed = randomSeed();
  /** Strokes being drawn, or undrawn by an animated `hide()`. */
  private animations: Animation[] = [];
  private timing?: Timing;
  /** Where `seek()` froze the drawing. */
  private position?: number;
  private drawn: Promise<boolean> = Promise.resolve(false);
  private settleDrawn?: (completed: boolean) => void;
  private wait?: InViewWait & { shown: Promise<boolean> };
  /** Everyone who waits for this drawing to be on screen, groups included. */
  private readonly waits = new Set<InViewWait>();
  private changed = new Set<PropertyKey>();

  constructor(config: Config, liveProperties: readonly (keyof Config)[]) {
    this.config = { ...config };
    // On the instance, so that bundlers can drop the kinds of drawings nobody uses.
    for (const name of liveProperties) {
      Object.defineProperty(this, name, {
        enumerable: true,
        get: () => this.config[name],
        set: (value: Config[typeof name]) => {
          this.setProperty(name, value);
        }
      });
    }
  }

  /** Adds the SVG to the page. Returns false when that is not possible (yet). */
  protected abstract place(svg: SVGSVGElement): boolean;
  /** Boxes to draw from. Nothing is drawn when there are none. */
  protected abstract measure(origin: Origin): Rect[];
  protected abstract createParts(rects: Rect[], seed: number): Part[];
  /** Called when the drawing starts, freezes at `position`, or needs new colors. */
  protected onShow(_timing: Timing, _position?: number): void {}
  protected onHide(): void {}
  protected onRemove(): void {}
  /** Element to wait for with `whenVisible`, and how to stop using it. */
  protected viewTarget(): { element: Element; release?: () => void } {
    return { element: this.elements[0] };
  }

  isShowing(): boolean {
    return this.showing;
  }

  show(): Promise<boolean> {
    if (!this.config.whenVisible || this.showing) {
      return this.showAfter(0);
    }
    if (this.wait) {
      return this.wait.shown;
    }
    if (!this.attach()) {
      return Promise.resolve(false);
    }
    const inView = this.waitInView();
    const shown = inView.seen.then((seen) => {
      if (!seen) {
        return false;
      }
      this.wait = undefined;
      return this.showAfter(0);
    });
    this.wait = { ...inView, shown };
    return shown;
  }

  /** False once removed, or while its elements are out of the page. */
  canShow(): boolean {
    return this.attach();
  }

  /** Waits until the drawing would be on screen. Gives up when it is removed. */
  waitInView(): InViewWait {
    const target = this.viewTarget();
    const wait = whenInView(target.element);
    this.waits.add(wait);
    void wait.seen.then(() => {
      this.waits.delete(wait);
      target.release?.();
    });
    return wait;
  }

  /** `groupDelay` is the time taken by the previous drawings of the group. */
  showAfter(groupDelay: number): Promise<boolean> {
    this.stopWaiting();
    if (this.showing) {
      const { position } = this;
      if (position === undefined) {
        this.redraw(this.currentRects());
      } else {
        this.resume(position, groupDelay);
      }
      // The elements may have left the page and come back since.
      this.follow();
      return this.drawn;
    }
    if (!this.attach()) {
      return Promise.resolve(false);
    }
    this.clear();
    this.showing = true;
    const drawn = this.startDrawn();
    const duration = this.drawingTime();
    const delay = groupDelay + (duration ? this.config.animationDelay ?? 0 : 0);
    this.onShow({ duration, delay });
    this.draw(this.currentRects(), duration || delay ? { duration, delay, elapsed: 0 } : undefined);
    this.follow();
    return drawn;
  }

  async hide(): Promise<void> {
    this.stopWaiting();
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
    this.position = undefined;
    this.settle(false);
    this.onHide();
    if (!this.config.animateHide || !canAnimate(this.config.ignoreReducedMotion) || !drawnShare) {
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

  seek(progress: number): void {
    this.stopWaiting();
    if (!this.showing) {
      if (!this.attach()) {
        return;
      }
      this.clear();
      this.showing = true;
      this.drawn = Promise.resolve(false);
    }
    this.settle(false);
    const wasFrozen = this.position !== undefined && this.timing?.duration === this.fullTime();
    this.position = Math.min(1, Math.max(0, progress || 0));
    this.onShow({ duration: this.fullTime(), delay: 0 }, this.position);
    if (wasFrozen && this.animations.length) {
      for (const animation of this.animations) {
        animation.currentTime = this.position * this.fullTime();
      }
    } else {
      this.redraw(this.currentRects());
    }
    this.follow();
  }

  update(): void {
    this.check()?.();
  }

  remove(): void {
    this.stopWaiting();
    this.showing = false;
    this.removed = true;
    this.waits.forEach((wait) => wait.cancel());
    unwatch(this);
    this.settle(false);
    this.cancelAnimations();
    this.svg?.remove();
    this.svg = undefined;
    this.content = undefined;
    this.onHide();
    this.onRemove();
  }

  /** How long the drawing would keep the next ones of its group waiting if it was shown now. */
  remainingTime(): number {
    const duration = this.drawingTime();
    if (this.showing) {
      return this.position === undefined ? 0 : (1 - this.position) * duration;
    }
    return duration ? duration + (this.config.animationDelay ?? 0) : 0;
  }

  /** Same thing for `seek()`, which does not depend on what the visitor prefers. */
  seekTime(): Timing {
    return this.config.animate === false
      ? { duration: 0, delay: 0 }
      : { duration: this.fullTime(), delay: this.config.animationDelay ?? 0 };
  }

  check(): (() => void) | undefined {
    if (!this.showing) {
      return undefined;
    }
    const rects = this.currentRects();
    const moved = rects.length !== this.rects.length || rects.some((rect, i) => !isSameRect(rect, this.rects[i]));
    return moved ? () => this.redraw(rects) : undefined;
  }

  /** Puts the SVG in the page, or back in it. */
  protected attach(): boolean {
    if (this.removed) {
      return false;
    }
    if (!this.svg) {
      this.svg = createSvg();
      this.content = document.createElementNS(SVG_NS, 'g');
      this.svg.append(this.content);
    }
    this.svg.style.zIndex = this.config.zIndex === undefined ? '' : `${this.config.zIndex}`;
    return this.place(this.svg);
  }

  protected origin(): Origin {
    const box = this.svg?.getBoundingClientRect() ?? new DOMRect();
    // An ancestor with `transform: scale()` changes sizes on screen, not in the SVG.
    const scaleX = box.width / SVG_SIZE || 1;
    const scaleY = box.height / SVG_SIZE || 1;
    return {
      scaleX,
      toLocal: (rect) => ({
        x: (rect.x - box.x) / scaleX,
        y: (rect.y - box.y) / scaleY,
        w: rect.width / scaleX,
        h: rect.height / scaleY
      })
    };
  }

  private currentRects(): Rect[] {
    return this.svg ? this.measure(this.origin()) : [];
  }

  private setProperty<Name extends keyof Config>(name: Name, value: Config[Name]): void {
    if (JSON.stringify(this.config[name]) === JSON.stringify(value)) {
      return;
    }
    this.config = { ...this.config, [name]: value };
    if (TIMING_PROPERTIES.has(name)) {
      return;
    }
    if (!this.changed.size) {
      // Wait for the other changes made in the same go.
      queueMicrotask(() => this.refresh());
    }
    this.changed.add(name);
  }

  private refresh(): void {
    const { changed } = this;
    this.changed = new Set();
    if (!this.showing) {
      return;
    }
    if (changed.has('textColor') || changed.has('text')) {
      this.onShow({ duration: this.position === undefined ? 0 : this.fullTime(), delay: 0 }, this.position);
    }
    this.redraw(this.currentRects());
    this.follow();
  }

  private follow(): void {
    if (this.config.autoUpdate === false) {
      unwatch(this);
    } else {
      watch(this);
    }
  }

  private stopWaiting(): void {
    const { wait } = this;
    this.wait = undefined;
    wait?.cancel();
  }

  private startDrawn(): Promise<boolean> {
    this.drawn = new Promise((resolve) => {
      this.settleDrawn = resolve;
    });
    return this.drawn;
  }

  private settle(completed: boolean): void {
    this.settleDrawn?.(completed);
    this.settleDrawn = undefined;
  }

  /** Carries on from where `seek()` stopped. */
  private resume(position: number, groupDelay: number): void {
    this.position = undefined;
    void this.startDrawn();
    const duration = this.drawingTime();
    // Whatever is already on the page does not wait for its turn.
    const delay = position ? 0 : groupDelay;
    const elapsed = position * duration;
    this.onShow({ duration, delay: delay - elapsed });
    this.draw(this.currentRects(), position < 1 && (duration || delay) ? { duration, delay, elapsed } : undefined);
  }

  /** Draws at the new position. A running animation goes on from where it was. */
  private redraw(rects: Rect[]): void {
    this.attach();
    if (this.position !== undefined) {
      const duration = this.fullTime();
      this.draw(rects, { duration, delay: 0, elapsed: this.position * duration });
      return;
    }
    const elapsed = this.elapsed();
    const { timing } = this;
    this.draw(rects, timing && elapsed !== undefined ? { ...timing, elapsed } : undefined);
  }

  private draw(rects: Rect[], animation?: Timing & { elapsed: number }): void {
    const { content } = this;
    if (!content) {
      return;
    }
    this.cancelAnimations();
    this.rects = rects;
    const parts = rects.length ? this.createParts(rects, this.config.seed || this.defaultSeed) : [];
    content.replaceChildren(...parts.flatMap((part) => part.nodes));
    if (parts.length) {
      applyPen(content, this.config.pen, Math.max(...parts.flatMap((part) => part.strokes.map(widthOf))));
    }
    const isFrozen = this.position !== undefined;
    if (!animation || !parts.length) {
      if (!isFrozen) {
        this.settle(true);
      }
      return;
    }
    const { duration, delay, elapsed } = animation;
    const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
    let start = delay;
    const animations = parts.flatMap(({ strokes, weight }) => {
      const share = totalWeight ? duration * (weight / totalWeight) : duration / parts.length;
      const list = animateStrokes(strokes, share, start);
      start += share;
      return list;
    });
    for (const item of animations) {
      if (isFrozen) {
        item.pause();
      }
      if (isFrozen || elapsed) {
        item.currentTime = elapsed;
      }
    }
    this.timing = { duration, delay };
    this.animations = animations;
    if (isFrozen) {
      return;
    }
    void whenFinished(animations).then((completed) => {
      if (completed && this.animations === animations) {
        this.cancelAnimations();
        this.settle(true);
      }
    });
  }

  private clear(): void {
    this.cancelAnimations();
    this.content?.replaceChildren();
    this.rects = [];
  }

  private cancelAnimations(): void {
    const { animations } = this;
    this.animations = [];
    this.timing = undefined;
    clearDashes(this.strokes());
    animations.forEach((animation) => animation.cancel());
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

  private strokes(): SVGPathElement[] {
    return this.content ? [...this.content.querySelectorAll('path')] : [];
  }

  private fullTime(): number {
    // Something has to be left to seek in.
    return this.config.animationDuration || DEFAULT_ANIMATION_DURATION;
  }

  private drawingTime(): number {
    const { animate, animationDuration, ignoreReducedMotion } = this.config;
    return animate !== false && canAnimate(ignoreReducedMotion) ? animationDuration ?? DEFAULT_ANIMATION_DURATION : 0;
  }
}

function widthOf(stroke: SVGPathElement): number {
  return Number(stroke.getAttribute('stroke-width'));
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
