/**
 * Draws the strokes one after the other. Uses the Web Animations API, so nothing
 * has to be injected in the page: it works in shadow roots, under a strict CSP,
 * and survives routers that replace the `<head>`.
 */
export function animateStrokes(strokes: SVGPathElement[], duration: number, delay: number): Animation[] {
  const lengths = strokes.map((stroke) => stroke.getTotalLength());
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let start = delay;
  return strokes.map((stroke, i) => {
    const length = lengths[i];
    const share = total ? duration * (length / total) : 0;
    stroke.style.strokeDasharray = `${length}`;
    const animation = stroke.animate(
      [{ strokeDashoffset: `${length}` }, { strokeDashoffset: '0' }],
      { duration: share, delay: start, easing: 'ease-out', fill: 'both' }
    );
    start += share;
    return animation;
  });
}

/** Undraws the strokes, starting with the last one. */
export function animateRemoval(strokes: SVGPathElement[], duration: number): Animation[] {
  const lengths = strokes.map((stroke) => stroke.getTotalLength());
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let end = duration;
  return strokes.map((stroke, i) => {
    const length = lengths[i];
    const share = total ? duration * (length / total) : 0;
    end -= share;
    stroke.style.strokeDasharray = `${length}`;
    return stroke.animate(
      [{ strokeDashoffset: '0' }, { strokeDashoffset: `${length}` }],
      { duration: share, delay: Math.max(0, end), easing: 'ease-in', fill: 'both' }
    );
  });
}

export function clearDashes(strokes: Iterable<SVGPathElement>): void {
  for (const stroke of strokes) {
    stroke.style.strokeDasharray = '';
  }
}

/** False when the visitor asked for less motion, or in a DOM that cannot animate, such as jsdom. */
export function canAnimate(ignoreReducedMotion = false): boolean {
  if (!('animate' in Element.prototype)) {
    return false;
  }
  return ignoreReducedMotion || !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Resolves to `true` when all the animations ended, `false` if one was cancelled. */
export function whenFinished(animations: Animation[]): Promise<boolean> {
  return Promise.all(animations.map((animation) => animation.finished)).then(() => true, () => false);
}
