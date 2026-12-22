import type { ArrowHead, ArrowShape, FullPadding, Rect, Side } from './model.js';

export type XY = [number, number];

const RAY_SPACING = 26;
const MIN_RAYS = 10;

/** Points of a wavy line. */
export function wavePoints(x1: number, x2: number, y: number, strokeWidth: number): XY[] {
  const height = 2.5 + strokeWidth * 0.75;
  const halfWaves = Math.max(2, Math.round((x2 - x1) / (height * 3)));
  return Array.from({ length: halfWaves + 1 }, (_, i) => [
    x1 + ((x2 - x1) * i) / halfWaves,
    y + height * (i % 2 ? -1 : 1)
  ]);
}

/** Short lines all around a box, clockwise from the top left corner. */
export function rayLines(rect: Rect, [top, right, bottom, left]: FullPadding): [XY, XY][] {
  const x = rect.x - left;
  const y = rect.y - top;
  const w = rect.w + left + right;
  const h = rect.h + top + bottom;
  const length = Math.min(28, Math.max(9, h * 0.35));
  const perimeter = 2 * (w + h);
  const count = Math.max(MIN_RAYS, Math.round(perimeter / RAY_SPACING));
  // Rays start from a line inside the box, so they fan out at both ends.
  const reach = Math.max(0, w - h) * 0.35;
  const cx = x + w / 2;
  const cy = y + h / 2;
  return Array.from({ length: count }, (_, i) => {
    const [px, py] = pointOnBox(x, y, w, h, (perimeter * (i + 0.5)) / count);
    const ox = Math.min(cx + reach, Math.max(cx - reach, px));
    const distance = Math.hypot(px - ox, py - cy) || 1;
    // One ray out of two is shorter.
    const size = (i % 2 ? 0.65 : 1) * length;
    const ux = (px - ox) / distance;
    const uy = (py - cy) / distance;
    return [[px, py], [px + ux * size, py + uy * size]];
  });
}

function pointOnBox(x: number, y: number, w: number, h: number, distance: number): XY {
  if (distance < w) {
    return [x + distance, y];
  }
  if (distance < w + h) {
    return [x + w, y + distance - w];
  }
  if (distance < 2 * w + h) {
    return [x + w - (distance - w - h), y + h];
  }
  return [x, y + h - (distance - 2 * w - h)];
}

/** Space between two boxes, across and down. Negative when they overlap. */
function spaceBetween(from: Rect, to: Rect): XY {
  return [
    Math.max(to.x - (from.x + from.w), from.x - (to.x + to.w)),
    Math.max(to.y - (from.y + from.h), from.y - (to.y + to.h))
  ];
}

export function distanceBetween(from: Rect, to: Rect): number {
  return Math.max(...spaceBetween(from, to));
}

/** Sides of two boxes that face each other. */
export function facingSides(from: Rect, to: Rect): [Side, Side] {
  const [across, down] = spaceBetween(from, to);
  if (across >= down) {
    return to.x + to.w / 2 >= from.x + from.w / 2 ? ['right', 'left'] : ['left', 'right'];
  }
  return to.y + to.h / 2 >= from.y + from.h / 2 ? ['bottom', 'top'] : ['top', 'bottom'];
}

export function anchor(rect: Rect, side: Side, gap: number): XY {
  switch (side) {
    case 'left':
      return [rect.x - gap, rect.y + rect.h / 2];
    case 'right':
      return [rect.x + rect.w + gap, rect.y + rect.h / 2];
    case 'top':
      return [rect.x + rect.w / 2, rect.y - gap];
    case 'bottom':
      return [rect.x + rect.w / 2, rect.y + rect.h + gap];
  }
}

export interface ArrowPath {
  points: XY[];
  /** Direction of the arrow when it reaches its target, in radians. */
  angle: number;
  length: number;
}

export function arrowPath(from: XY, to: XY, shape: ArrowShape, bend: number): ArrowPath {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dy) || 1;
  const along: XY = [dx / length, dy / length];
  const aside: XY = [dy / length, -dx / length];
  // The loop already takes room on that side.
  const flatten = shape === 'loop' ? 0.5 : 1;
  const lift = shape === 'straight' ? 0 : length * Math.min(1, Math.max(-1, bend)) * flatten;
  /** Quadratic curve whose top is `lift` away from the straight line. */
  const onCurve = (t: number): XY => {
    const height = 4 * lift * t * (1 - t);
    return [from[0] + dx * t + aside[0] * height, from[1] + dy * t + aside[1] * height];
  };
  const shift = ([x, y]: XY, forward: number, sideways: number): XY =>
    [x + along[0] * forward + aside[0] * sideways, y + along[1] * forward + aside[1] * sideways];
  const steps = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);

  let points: XY[];
  if (shape === 'straight') {
    points = [from, to];
  } else if (shape === 'loop') {
    const radius = Math.min(30, length * 0.1);
    const direction = lift < 0 ? -1 : 1;
    const [start, end] = [0.42, 0.58];
    points = [
      from,
      onCurve(0.2),
      ...steps(10).map((u) => {
        const angle = u * 2 * Math.PI;
        return shift(onCurve(start + (end - start) * u), radius * 1.25 * Math.sin(angle), direction * radius * (1 - Math.cos(angle)));
      }),
      onCurve(0.8),
      to
    ];
  } else if (shape === 'wave') {
    const halfWaves = Math.max(3, Math.round(length / 24));
    points = [
      from,
      ...Array.from({ length: halfWaves }, (_, i) => {
        const t = (i + 0.5) / (halfWaves + 0.5);
        return shift(onCurve(t), 0, Math.min(8, length * 0.08) * (i % 2 ? -1 : 1));
      }),
      to
    ];
  } else {
    points = steps(4).map(onCurve);
  }
  const before = shape === 'wave' ? points[points.length - 2] : onCurve(0.92);
  return { points, angle: Math.atan2(to[1] - before[1], to[0] - before[0]), length };
}

const HEAD_ANGLE = 0.5;

/** Points of the arrow head, or nothing when there is none to draw as a line. */
export function headPoints(tip: XY, angle: number, head: ArrowHead, size: number): XY[] {
  const wing = (turn: number): XY => [
    tip[0] - size * Math.cos(angle + turn),
    tip[1] - size * Math.sin(angle + turn)
  ];
  switch (head) {
    case 'open':
      return [wing(HEAD_ANGLE), tip, wing(-HEAD_ANGLE)];
    case 'triangle':
      return [tip, wing(HEAD_ANGLE), wing(-HEAD_ANGLE), tip];
    default:
      return [];
  }
}
