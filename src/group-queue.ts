import { seekInOrder, showInOrder, waitForFirst } from './group.js';
import type { InViewWait } from './in-view.js';
import type { RoughDrawing } from './model.js';

export interface GroupMember {
  drawing: RoughDrawing;
  /** Gives the position in the page, for the default order. */
  element: HTMLElement;
  order?: number;
  onShown(): void;
}

interface Run {
  whenVisible: boolean;
  isDrawing: boolean;
  isComplete: boolean;
  wait?: InViewWait;
}

/** A group whose members come and go. Those who arrive late are drawn after the others. */
export class GroupQueue {
  onShown?: () => void;
  private readonly members = new Set<GroupMember>();
  private readonly waiting = new Set<GroupMember>();
  private run?: Run;
  private progress?: number;
  private isScheduled = false;

  join(member: GroupMember): () => void {
    this.members.add(member);
    this.waiting.add(member);
    this.schedule();
    return () => {
      this.members.delete(member);
      this.waiting.delete(member);
    };
  }

  show(whenVisible: boolean): void {
    this.progress = undefined;
    this.run = { whenVisible, isDrawing: false, isComplete: false };
    this.members.forEach((member) => this.waiting.add(member));
    this.schedule();
  }

  seek(progress: number): void {
    this.progress = progress;
    this.schedule();
  }

  hide(): void {
    this.stop();
    this.progress = undefined;
    this.members.forEach((member) => void member.drawing.hide());
  }

  stop(): void {
    const { run } = this;
    this.run = undefined;
    run?.wait?.cancel();
  }

  /** Lets all the members that arrive at the same time in, to draw them in order. */
  private schedule(): void {
    if (this.isScheduled) {
      return;
    }
    this.isScheduled = true;
    queueMicrotask(() => {
      this.isScheduled = false;
      if (this.progress !== undefined) {
        seekInOrder(inOrder(this.members).map((member) => member.drawing), this.progress);
      } else {
        void this.drawNext();
      }
    });
  }

  private async drawNext(): Promise<void> {
    const { run } = this;
    if (!run || run.isDrawing || run.wait || !this.waiting.size) {
      return;
    }
    if (run.whenVisible) {
      run.wait = waitForFirst(inOrder(this.waiting).map((member) => member.drawing));
      const seen = !run.wait || await run.wait.seen;
      run.wait = undefined;
      if (this.run !== run) {
        return;
      }
      if (!seen) {
        // The first one left before it was seen: wait for the next one.
        this.schedule();
        return;
      }
      run.whenVisible = false;
    }
    const list = inOrder(this.waiting);
    this.waiting.clear();
    run.isDrawing = true;
    const results = await Promise.all(showInOrder(list.map((member) => member.drawing)).map(async (shown, i) => {
      const completed = await shown;
      const isHere = this.members.has(list[i]);
      if (completed && isHere && this.run === run) {
        list[i].onShown();
      }
      return completed || !isHere;
    }));
    if (this.run !== run) {
      return;
    }
    run.isDrawing = false;
    if (!run.isComplete && results.every(Boolean)) {
      run.isComplete = true;
      this.onShown?.();
    }
    this.schedule();
  }
}

function inOrder(members: Iterable<GroupMember>): GroupMember[] {
  return [...members].sort((a, b) => {
    if (a.order !== b.order) {
      return (a.order ?? Infinity) - (b.order ?? Infinity);
    }
    return a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  });
}
