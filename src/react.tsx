import { createContext, createElement, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DependencyList, ElementType, HTMLAttributes, ReactElement, ReactNode, RefObject } from 'react';
import { ANNOTATION_PROPERTIES } from './annotation.js';
import { ARROW_PROPERTIES, NOTE_PROPERTIES } from './arrow.js';
import { GroupQueue } from './group-queue.js';
import type { GroupMember } from './group-queue.js';
import { annotate, annotateText, arrow, note } from './rough-notation.js';
import type {
  RoughArrowConfig, RoughDrawing, RoughNoteConfig, RoughTextConfig
} from './rough-notation.js';

// Layout effects take the SVG away in the same frame as its element, and are the
// only ones React runs again when a Suspense boundary comes back.
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

interface GroupContext {
  /** Adds a drawing to the group and returns how to take it out. */
  join(member: GroupMember): () => void;
}

const GroupContext = createContext<GroupContext | null>(null);

interface ShowProps {
  /** Shows or hides the drawing. Ignored inside a `RoughNotationGroup`. */
  show?: boolean;
  /** Freezes the drawing at this point, from `0` to `1`. Takes over `show`. */
  progress?: number;
  /** Position in the group. Defaults to the order in the page. */
  order?: number;
  /** Called once fully drawn, in a group too. */
  onShown?: () => void;
}

/** Splits the options that can change on an existing drawing from the other props. */
function splitProps<T extends object>(props: T, names: readonly PropertyKey[]): [Partial<T>, Partial<T>] {
  const live: Partial<T> = {};
  const others: Partial<T> = {};
  // Every option is listed, so that one that is taken away goes back to its default.
  for (const name of names) {
    live[name as keyof T] = undefined;
  }
  for (const name of Object.keys(props) as (keyof T)[]) {
    (names.includes(name) ? live : others)[name] = props[name];
  }
  return [live, others];
}

/** Creates a drawing, keeps its options up to date, and shows it on demand. */
function useDrawing(
  create: () => { drawing: RoughDrawing; element: HTMLElement } | null,
  dependencies: DependencyList,
  live: object,
  { show = false, progress, order, onShown }: ShowProps
): void {
  const group = useContext(GroupContext);
  const drawingRef = useRef<RoughDrawing | null>(null);
  const latest = useRef({ live, onShown });

  useBrowserLayoutEffect(() => {
    latest.current = { live, onShown };
    if (drawingRef.current) {
      Object.assign(drawingRef.current, live);
    }
  });

  useBrowserLayoutEffect(() => {
    const created = create();
    if (!created) {
      return undefined;
    }
    const { drawing, element } = created;
    drawingRef.current = drawing;
    const leave = group?.join({ drawing, element, order, onShown: () => latest.current.onShown?.() });
    return () => {
      leave?.();
      drawing.remove();
      drawingRef.current = null;
    };
  }, [...dependencies, group, order]);

  useBrowserLayoutEffect(() => {
    const drawing = drawingRef.current;
    if (!drawing || group) {
      return undefined;
    }
    if (progress !== undefined) {
      drawing.seek(progress);
      return undefined;
    }
    if (!show) {
      void drawing.hide();
      return undefined;
    }
    let current = true;
    void drawing.show().then((completed) => {
      if (completed && current) {
        latest.current.onShown?.();
      }
    });
    return () => {
      current = false;
    };
  }, [show, progress, ...dependencies, group, order]);
}

export interface RoughNotationProps
  extends RoughTextConfig, ShowProps, Omit<HTMLAttributes<HTMLElement>, 'color' | 'children'> {
  children?: ReactNode;
  /** Element to render around the children. Defaults to `span`. */
  as?: ElementType;
  /** Annotates only this text among the children. */
  find?: string;
}

export function RoughNotation(props: RoughNotationProps): ReactElement {
  const {
    children, as = 'span', find, occurrence, type, multiline, rtl, show, progress, order, onShown, ...rest
  } = props;
  const [live, attributes] = splitProps(rest, ANNOTATION_PROPERTIES);
  const elementRef = useRef<HTMLElement>(null);
  useDrawing(() => {
    const element = elementRef.current;
    if (!element) {
      return null;
    }
    const config = { ...live, type, multiline, rtl };
    const drawing = find === undefined ? annotate(element, config) : annotateText(element, find, { ...config, occurrence });
    return { drawing, element };
  }, [type, multiline, rtl, as, find, occurrence], live, { show, progress, order, onShown });
  return createElement(as, { ...attributes, ref: elementRef }, children);
}

export interface RoughNoteProps
  extends RoughNoteConfig, ShowProps, Omit<HTMLAttributes<HTMLElement>, 'color' | 'children'> {
  /** What the note is about. */
  children?: ReactNode;
  /** Element to render around the children. Defaults to `span`. */
  as?: ElementType;
}

export function RoughNote(props: RoughNoteProps): ReactElement {
  const { children, as = 'span', show, progress, order, onShown, ...rest } = props;
  const [live, attributes] = splitProps(rest, NOTE_PROPERTIES);
  const elementRef = useRef<HTMLElement>(null);
  useDrawing(() => {
    const element = elementRef.current;
    return element && { drawing: note(element, { ...live, text: props.text }), element };
  }, [as], live, { show, progress, order, onShown });
  return createElement(as, { ...attributes, ref: elementRef }, children);
}

type ElementSource = RefObject<HTMLElement | null> | HTMLElement | null;

export interface RoughArrowProps extends RoughArrowConfig, ShowProps {
  /** Element the arrow leaves from, or a ref to it. */
  from: ElementSource;
  /** Element the arrow points at, or a ref to it. */
  to: ElementSource;
}

const elementOf = (source: ElementSource) => (source && 'current' in source ? source.current : source);

/** Renders nothing by itself: the arrow is added next to the elements it links. */
export function RoughArrow({ from, to, show, progress, order, onShown, ...rest }: RoughArrowProps): null {
  const [live] = splitProps(rest, ARROW_PROPERTIES);
  const [[start, end], setEnds] = useState<(HTMLElement | null)[]>([null, null]);
  const findEnds = () => {
    const ends = [elementOf(from), elementOf(to)];
    if (ends[0] !== start || ends[1] !== end) {
      setEnds(ends);
    }
  };
  // Refs of elements that come later in the page are only filled for the second one.
  useBrowserLayoutEffect(findEnds);
  useEffect(findEnds);
  useDrawing(
    () => (start && end ? { drawing: arrow(start, end, live), element: end } : null),
    [start, end], live, { show, progress, order, onShown }
  );
  return null;
}

export interface RoughNotationGroupProps {
  children?: ReactNode;
  /** Shows the drawings one after the other, or hides them all. */
  show?: boolean;
  /** Freezes the whole sequence at this point, from `0` to `1`. Takes over `show`. */
  progress?: number;
  /** Waits until the visitor can see the first drawing. */
  whenVisible?: boolean;
  /** Called once everything is fully drawn. */
  onShown?: () => void;
}

export function RoughNotationGroup(props: RoughNotationGroupProps): ReactElement {
  const { children, show = false, progress, whenVisible = false, onShown } = props;
  const isSeeking = progress !== undefined;
  const [queue] = useState(() => new GroupQueue());
  const context = useMemo<GroupContext>(() => ({ join: (member) => queue.join(member) }), [queue]);

  useBrowserLayoutEffect(() => {
    queue.onShown = onShown;
  });

  useBrowserLayoutEffect(() => {
    if (isSeeking) {
      queue.seek(progress);
    }
  }, [queue, isSeeking, progress]);

  useBrowserLayoutEffect(() => {
    if (isSeeking) {
      return undefined;
    }
    if (!show) {
      queue.hide();
      return undefined;
    }
    queue.show(whenVisible);
    return () => queue.stop();
  }, [queue, show, isSeeking, whenVisible]);

  return createElement(GroupContext.Provider, { value: context }, children);
}
