/**
 * Keeps the drawings aligned with their elements. All of them share the same
 * listeners, and positions are all read before anything is redrawn, so the
 * browser computes the layout once whatever the number of drawings.
 */
export interface Watchable {
  readonly elements: readonly HTMLElement[];
  /** Returns how to redraw it, or nothing if its elements did not move. */
  check(): (() => void) | undefined;
}

const watched = new Set<Watchable>();
let sizes: ResizeObserver | undefined;
let stopListening: (() => void) | undefined;
let frame = 0;

function flush(): void {
  frame = 0;
  const redraws: (() => void)[] = [];
  for (const item of watched) {
    if (!item.elements.every((element) => element.isConnected)) {
      // The page dropped the element without calling remove(): let it go.
      unwatch(item);
      continue;
    }
    const redraw = item.check();
    if (redraw) {
      redraws.push(redraw);
    }
  }
  redraws.forEach((redraw) => redraw());
}

function schedule(): void {
  if (!frame) {
    frame = requestAnimationFrame(flush);
  }
}

/**
 * No browser API tells that an element moved. These are the things that move one
 * without resizing it: changes in the page, and images, fonts or transitions that end.
 */
function listen(): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  window.addEventListener('resize', schedule, { passive: true, signal });
  document.addEventListener('load', schedule, { capture: true, signal });
  document.addEventListener('transitionend', schedule, { signal });
  document.fonts?.addEventListener('loadingdone', schedule, { signal });
  const changes = new MutationObserver(schedule);
  changes.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
  return () => {
    controller.abort();
    changes.disconnect();
  };
}

export function watch(item: Watchable): void {
  if (typeof ResizeObserver === 'undefined') {
    return;
  }
  sizes ??= new ResizeObserver(schedule);
  stopListening ??= listen();
  watched.add(item);
  item.elements.forEach((element) => sizes?.observe(element));
  sizes.observe(document.body);
}

export function unwatch(item: Watchable): void {
  if (!watched.delete(item)) {
    return;
  }
  if (!watched.size) {
    sizes?.disconnect();
    sizes = undefined;
    stopListening?.();
    stopListening = undefined;
    cancelAnimationFrame(frame);
    frame = 0;
    return;
  }
  for (const element of item.elements) {
    if (![...watched].some((other) => other.elements.includes(element))) {
      sizes?.unobserve(element);
    }
  }
}
