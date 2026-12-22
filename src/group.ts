import type { Drawing } from './drawing.js';
import type { InViewWait } from './in-view.js';
import type { RoughAnnotationGroup, RoughAnnotationGroupConfig, RoughDrawing, RoughDrawingConfig } from './model.js';

type AnyDrawing = Drawing<RoughDrawingConfig>;

/** Shows the drawings one after the other. Returns what each `show()` returned. */
export function showInOrder(drawings: RoughDrawing[]): Promise<boolean>[] {
  let delay = 0;
  return (drawings as unknown as AnyDrawing[]).map((drawing) => {
    const time = drawing.remainingTime();
    const shown = drawing.showAfter(delay);
    delay += time;
    return shown;
  });
}

export function seekInOrder(drawings: RoughDrawing[], progress: number): void {
  const list = drawings as unknown as AnyDrawing[];
  const times = list.map((drawing) => drawing.seekTime());
  const total = times.reduce((sum, time) => sum + time.delay + time.duration, 0);
  const now = total * Math.min(1, Math.max(0, progress || 0));
  let start = 0;
  list.forEach((drawing, i) => {
    const { duration, delay } = times[i];
    start += delay;
    drawing.seek(duration ? (now - start) / duration : Number(now > start || progress >= 1));
    start += duration;
  });
}

/** Waits until the first drawing that can be shown is on screen. Nothing to wait for when there is none. */
export function waitForFirst(drawings: RoughDrawing[]): InViewWait | undefined {
  return (drawings as unknown as AnyDrawing[]).find((drawing) => drawing.canShow())?.waitInView();
}

export function createGroup(drawings: RoughDrawing[], { whenVisible = false }: RoughAnnotationGroupConfig): RoughAnnotationGroup {
  const list = [...drawings];
  let wait: InViewWait | undefined;
  const stopWaiting = () => {
    const current = wait;
    wait = undefined;
    current?.cancel();
  };
  /** Resolves to `false` when something else was asked in the meantime. */
  const waitForGroup = async (): Promise<boolean> => {
    const current = waitForFirst(list);
    wait = current;
    if (!current || await current.seen) {
      return true;
    }
    // Not cancelled by the group: the drawing was removed. Wait for the next one.
    return wait === current && waitForGroup();
  };
  return {
    async show() {
      stopWaiting();
      if (whenVisible && !list.some((drawing) => drawing.isShowing()) && !await waitForGroup()) {
        return false;
      }
      wait = undefined;
      return (await Promise.all(showInOrder(list))).every(Boolean);
    },
    async hide() {
      stopWaiting();
      await Promise.all(list.map((drawing) => drawing.hide()));
    },
    seek(progress) {
      stopWaiting();
      seekInOrder(list, progress);
    }
  };
}
