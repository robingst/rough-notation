export interface InViewWait {
  /** Resolves to `true` once the element is on screen, or `false` if the wait was cancelled. */
  seen: Promise<boolean>;
  cancel(): void;
}

// Fine enough for elements much taller than the screen, of which little is ever visible.
const STEPS = Array.from({ length: 101 }, (_, i) => i / 100);

/** Waits until half of the element is on screen, or until it fills half of the screen. */
export function whenInView(element: Element): InViewWait {
  if (typeof IntersectionObserver === 'undefined') {
    return { seen: Promise.resolve(true), cancel() {} };
  }
  let settle!: (seen: boolean) => void;
  const seen = new Promise<boolean>((resolve) => {
    settle = resolve;
  });
  const observer = new IntersectionObserver((entries) => {
    const { isIntersecting, intersectionRatio, intersectionRect, rootBounds } = entries[entries.length - 1];
    const screen = rootBounds?.height ?? window.innerHeight;
    if (isIntersecting && (intersectionRatio >= 0.5 || intersectionRect.height >= screen / 2)) {
      finish(true);
    }
  }, { threshold: STEPS });
  const finish = (result: boolean) => {
    observer.disconnect();
    settle(result);
  };
  observer.observe(element);
  return { seen, cancel: () => finish(false) };
}
