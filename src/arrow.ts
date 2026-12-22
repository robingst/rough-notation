import type { OpSet } from 'roughjs/bin/core';
import { curve, ellipse, line, linearPath } from 'roughjs/bin/renderer';
import { DRAWING_PROPERTIES, Drawing } from './drawing.js';
import type { Origin, Part } from './drawing.js';
import { uniqueId } from './ids.js';
import { SVG_NS } from './model.js';
import type { Rect, RoughArrow, RoughArrowConfig, RoughNote, RoughNoteConfig, Side } from './model.js';
import { getOptions, toPaths } from './render.js';
import { anchor, arrowPath, distanceBetween, facingSides, headPoints } from './shapes.js';

const DEFAULT_GAP = 8;
const DEFAULT_DISTANCE = 56;
const DEFAULT_FONT_SIZE = 22;
const LINE_HEIGHT = 1.15;
/** Shorter than this, an arrow is only a stain. */
const MIN_LENGTH = 28;
const HANDWRITING = '"Segoe Print", "Bradley Hand", "Chalkboard SE", "Comic Sans MS", cursive';

export const ARROW_PROPERTIES = [
  ...DRAWING_PROPERTIES, 'shape', 'head', 'bend', 'gap', 'fromSide', 'toSide'
] as const satisfies readonly (keyof RoughArrowConfig)[];

export const NOTE_PROPERTIES = [
  ...DRAWING_PROPERTIES, 'shape', 'head', 'bend', 'gap', 'text', 'side', 'distance', 'font', 'fontSize'
] as const satisfies readonly (keyof RoughNoteConfig)[];

function arrowStrokes(from: Rect, to: Rect, config: RoughArrowConfig, seed: number): SVGPathElement[] {
  const { shape = 'curve', head = 'open', bend = 0.2, gap = DEFAULT_GAP, strokeWidth = 2 } = config;
  if (!config.fromSide && !config.toSide && distanceBetween(from, to) < gap * 2 + MIN_LENGTH) {
    return [];
  }
  const [fromSide, toSide] = facingSides(from, to);
  const tip = anchor(to, config.toSide ?? toSide, gap);
  const path = arrowPath(anchor(from, config.fromSide ?? fromSide, gap), tip, shape, bend);
  const o = getOptions('single', seed, config.roughness);
  const size = Math.min(7 + strokeWidth * 3.2, path.length * 0.4);
  const ops: OpSet[] = [];
  const passes = config.iterations || 1;
  for (let i = 0; i < passes; i++) {
    ops.push(path.points.length > 2 ? curve(path.points, o) : line(...path.points[0], ...path.points[1], o));
  }
  for (let i = 0; i < passes; i++) {
    if (head === 'dot') {
      ops.push(ellipse(...tip, size * 0.6, size * 0.6, o));
    } else if (head !== 'none') {
      ops.push(linearPath(headPoints(tip, path.angle, head, size), false, o));
    }
  }
  return toPaths(ops, config.color, strokeWidth);
}

const lengthOf = (strokes: SVGPathElement[]) => strokes.reduce((sum, stroke) => sum + (stroke.getTotalLength?.() ?? 0), 0);

/** Closest parent that holds both, other than those where an SVG is not allowed. */
function commonParent(a: HTMLElement, b: HTMLElement): Element | ShadowRoot | null {
  for (let parent = a.parentNode; parent; parent = parent.parentNode) {
    if (!parent.contains(b) || parent === b) {
      continue;
    }
    if (parent instanceof ShadowRoot) {
      return parent;
    }
    if (parent instanceof Element && !parent.matches('table, thead, tbody, tfoot, tr, ul, ol, dl, select')) {
      return parent;
    }
  }
  return null;
}

export class Arrow extends Drawing<RoughArrowConfig> implements RoughArrow {
  readonly elements: readonly HTMLElement[];

  constructor(from: HTMLElement, to: HTMLElement, config: RoughArrowConfig) {
    super(config, ARROW_PROPERTIES);
    this.elements = [from, to];
    this.attach();
  }

  protected viewTarget() {
    return { element: this.elements[1] };
  }

  protected place(svg: SVGSVGElement): boolean {
    const [from, to] = this.elements;
    const parent = commonParent(from, to);
    if (!parent) {
      return false;
    }
    if (svg.parentNode !== parent) {
      parent.append(svg);
    }
    return true;
  }

  protected measure({ toLocal }: Origin): Rect[] {
    const boxes = this.elements.map((element) => element.getBoundingClientRect());
    return boxes.every((box) => box.width || box.height) ? boxes.map(toLocal) : [];
  }

  protected createParts([from, to]: Rect[], seed: number): Part[] {
    const strokes = arrowStrokes(from, to, this.config, seed);
    return strokes.length ? [{ nodes: strokes, strokes, weight: 1 }] : [];
  }
}

export class Note extends Drawing<RoughNoteConfig> implements RoughNote {
  declare text: string;

  readonly elements: readonly HTMLElement[];
  private readonly maskId = uniqueId('note');
  /** Invisible copy of the text, to know its size before writing it. */
  private sizer?: SVGTextElement;

  constructor(element: HTMLElement, config: RoughNoteConfig) {
    super(config, NOTE_PROPERTIES);
    this.elements = [element];
    this.attach();
  }

  protected place(svg: SVGSVGElement): boolean {
    const [element] = this.elements;
    if (!element.parentNode) {
      return false;
    }
    if (svg.parentNode !== element.parentNode) {
      element.after(svg);
    }
    return true;
  }

  /** Unlike other drawings, a note says something: let screen readers have it. */
  protected onShow(): void {
    this.svg?.removeAttribute('aria-hidden');
    this.svg?.setAttribute('role', 'img');
    this.svg?.setAttribute('aria-label', this.config.text);
  }

  protected onHide(): void {
    this.svg?.setAttribute('aria-hidden', 'true');
  }

  protected measure({ toLocal, scaleX }: Origin): Rect[] {
    const box = this.elements[0].getBoundingClientRect();
    if (!box.width && !box.height) {
      return [];
    }
    const { width, height } = this.textSize();
    const { distance = DEFAULT_DISTANCE, gap = DEFAULT_GAP } = this.config;
    const room = (gap * 2 + distance + width) * scaleX;
    const side = this.config.side ?? sideWithRoom(box, room);
    const target = toLocal(box);
    return [target, placeText(target, side, width, height, distance + gap * 2)];
  }

  protected createParts([target, label]: Rect[], seed: number): Part[] {
    const arrow = arrowStrokes(label, target, this.config, seed);
    const { text, reveal, nodes } = this.write(label);
    // Write first, then point.
    return [
      { nodes: [...nodes, text], strokes: reveal, weight: lengthOf(reveal) },
      { nodes: arrow, strokes: arrow, weight: lengthOf(arrow) * 1.5 }
    ];
  }

  private createText(): SVGTextElement {
    const { font = HANDWRITING, fontSize = DEFAULT_FONT_SIZE, color, text } = this.config;
    const element = document.createElementNS(SVG_NS, 'text');
    Object.assign(element.style, { fontFamily: font, fontSize: `${fontSize}px`, letterSpacing: 'normal', whiteSpace: 'pre' });
    element.setAttribute('fill', color || 'currentColor');
    element.append(...text.split('\n').map((content, i) => {
      const row = document.createElementNS(SVG_NS, 'tspan');
      row.setAttribute('x', '0');
      row.setAttribute('y', `${fontSize * (0.9 + i * LINE_HEIGHT)}`);
      row.textContent = content;
      return row;
    }));
    return element;
  }

  private textSize(): { width: number; height: number } {
    const { font, fontSize = DEFAULT_FONT_SIZE, text } = this.config;
    // Rebuilt only when it changes: the watcher looks at every change in the page.
    const key = JSON.stringify([font, fontSize, text]);
    if (!this.sizer || this.sizer.dataset.key !== key || this.sizer.parentNode !== this.svg) {
      this.sizer?.remove();
      this.sizer = this.createText();
      this.sizer.dataset.key = key;
      this.sizer.style.visibility = 'hidden';
      this.svg?.prepend(this.sizer);
    }
    return { width: this.sizer.getBBox?.().width ?? 0, height: fontSize * LINE_HEIGHT * text.split('\n').length };
  }

  /** The text, and the strokes that uncover it line by line, as if written. */
  private write(label: Rect): { text: SVGTextElement; reveal: SVGPathElement[]; nodes: SVGElement[] } {
    const { fontSize = DEFAULT_FONT_SIZE } = this.config;
    const text = this.createText();
    text.setAttribute('transform', `translate(${label.x} ${label.y})`);
    const mask = document.createElementNS(SVG_NS, 'mask');
    const margin = fontSize;
    const attributes = {
      id: this.maskId, maskUnits: 'userSpaceOnUse',
      x: -margin, y: -margin, width: label.w + margin * 2, height: label.h + margin * 2
    };
    Object.entries(attributes).forEach(([name, value]) => mask.setAttribute(name, `${value}`));
    const reveal = this.config.text.split('\n').map((_, i) => {
      const y = fontSize * (0.6 + i * LINE_HEIGHT);
      const stroke = document.createElementNS(SVG_NS, 'path');
      stroke.setAttribute('d', `M${-fontSize * 0.3} ${y}H${label.w + fontSize * 0.5}`);
      stroke.setAttribute('stroke', '#fff');
      stroke.setAttribute('stroke-width', `${fontSize * 1.5}`);
      return stroke;
    });
    mask.append(...reveal);
    text.setAttribute('mask', `url(#${this.maskId})`);
    return { text, reveal, nodes: [mask] };
  }
}

function sideWithRoom(box: DOMRect, room: number): Side {
  const width = document.documentElement.clientWidth;
  if (width - box.right >= room) {
    return 'right';
  }
  return box.left >= room ? 'left' : 'bottom';
}

/** The text sits a little off the axis, so that the arrow has a reason to bend. */
function placeText(target: Rect, side: Side, w: number, h: number, distance: number): Rect {
  const cx = target.x + target.w / 2;
  const cy = target.y + target.h / 2;
  switch (side) {
    case 'right':
      return { x: target.x + target.w + distance, y: cy - h / 2 + distance * 0.35, w, h };
    case 'left':
      return { x: target.x - distance - w, y: cy - h / 2 + distance * 0.35, w, h };
    case 'top':
      return { x: cx - w / 2, y: target.y - distance - h, w, h };
    case 'bottom':
      return { x: cx - w / 2, y: target.y + target.h + distance, w, h };
  }
}
