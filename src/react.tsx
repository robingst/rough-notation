import { createContext, createElement, useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ElementType, HTMLAttributes, ReactElement, ReactNode } from 'react';
import { showInOrder } from './annotation.js';
import { annotate } from './rough-notation.js';
import type { RoughAnnotation, RoughAnnotationConfig } from './rough-notation.js';

// Layout effects take the SVG away in the same frame as its element, and are the
// only ones React runs again when a Suspense boundary comes back.
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

interface GroupMember {
  annotation: RoughAnnotation;
  element: HTMLElement;
  order?: number;
  onShown(): void;
}

interface GroupContext {
  /** Adds an annotation to the group and returns how to take it out. */
  join(member: GroupMember): () => void;
  /** Shows these annotations in order. */
  play(list: GroupMember[]): Promise<boolean[]>;
}

const GroupContext = createContext<GroupContext | null>(null);

export interface RoughNotationProps
  extends RoughAnnotationConfig, Omit<HTMLAttributes<HTMLElement>, 'color' | 'children'> {
  children?: ReactNode;
  /** Shows or hides the annotation. Ignored inside a `RoughNotationGroup`. */
  show?: boolean;
  /** Element to render around the children. Defaults to `span`. */
  as?: ElementType;
  /** Position in the group. Defaults to the order in the page. */
  order?: number;
  /** Called once the annotation is fully drawn, in a group too. */
  onShown?: () => void;
}

export function RoughNotation(props: RoughNotationProps): ReactElement {
  const {
    children, show = false, as = 'span', order, onShown,
    type, multiline, rtl, animate, animateHide, animationDuration, animationDelay, ignoreReducedMotion,
    color, textColor, strokeWidth, padding, iterations, brackets, roughness, seed, zIndex, autoUpdate,
    ...attributes
  } = props;
  const live = {
    animate, animateHide, animationDuration, animationDelay, ignoreReducedMotion,
    color, textColor, strokeWidth, padding, iterations, brackets, roughness, seed, zIndex, autoUpdate
  };
  const group = useContext(GroupContext);
  const elementRef = useRef<HTMLElement>(null);
  const annotationRef = useRef<RoughAnnotation | null>(null);
  const latest = useRef({ live, onShown });

  useBrowserLayoutEffect(() => {
    latest.current = { live, onShown };
    if (annotationRef.current) {
      Object.assign(annotationRef.current, live);
    }
  });

  // These three cannot change on an existing annotation: start again with a new one.
  useBrowserLayoutEffect(() => {
    const element = elementRef.current;
    if (!element) {
      return undefined;
    }
    const annotation = annotate(element, { type, multiline, rtl, ...latest.current.live });
    annotationRef.current = annotation;
    const leave = group?.join({ annotation, element, order, onShown: () => latest.current.onShown?.() });
    return () => {
      leave?.();
      annotation.remove();
      annotationRef.current = null;
    };
  }, [type, multiline, rtl, as, group, order]);

  useBrowserLayoutEffect(() => {
    const annotation = annotationRef.current;
    if (!annotation || group) {
      return undefined;
    }
    if (!show) {
      void annotation.hide();
      return undefined;
    }
    let current = true;
    void annotation.show().then((completed) => {
      if (completed && current) {
        latest.current.onShown?.();
      }
    });
    return () => {
      current = false;
    };
  }, [show, type, multiline, rtl, as, group]);

  return createElement(as, { ...attributes, ref: elementRef }, children);
}

export interface RoughNotationGroupProps {
  children?: ReactNode;
  /** Shows the annotations one after the other, or hides them all. */
  show?: boolean;
  /** Called once every annotation is fully drawn. */
  onShown?: () => void;
}

export function RoughNotationGroup({ children, show = false, onShown }: RoughNotationGroupProps): ReactElement {
  const members = useRef(new Set<GroupMember>());
  /** Set while the group is shown. Resolves once it is drawn. */
  const shown = useRef<Promise<unknown> | null>(null);
  const latestOnShown = useRef(onShown);

  useEffect(() => {
    latestOnShown.current = onShown;
  });

  const context = useMemo<GroupContext>(() => {
    const play = (list: GroupMember[]) => {
      const results = showInOrder(list.map((member) => member.annotation));
      results.forEach((result, i) => {
        void result.then((completed) => {
          if (completed && shown.current && members.current.has(list[i])) {
            list[i].onShown();
          }
        });
      });
      return Promise.all(results);
    };
    return {
      play,
      join(member) {
        members.current.add(member);
        const drawing = shown.current;
        // Too late for the current drawing: wait for its end.
        void drawing?.then(() => {
          if (shown.current === drawing && members.current.has(member)) {
            void play([member]);
          }
        });
        return () => {
          members.current.delete(member);
        };
      }
    };
  }, []);

  useBrowserLayoutEffect(() => {
    if (!show) {
      return undefined;
    }
    const drawing = context.play([...members.current].sort(byOrder));
    shown.current = drawing;
    void drawing.then((results) => {
      if (shown.current === drawing && results.every(Boolean)) {
        latestOnShown.current?.();
      }
    });
    return () => {
      shown.current = null;
      for (const member of members.current) {
        void member.annotation.hide();
      }
    };
  }, [show, context]);

  return createElement(GroupContext.Provider, { value: context }, children);
}

function byOrder(a: GroupMember, b: GroupMember): number {
  if (a.order !== b.order) {
    return (a.order ?? Infinity) - (b.order ?? Infinity);
  }
  return a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}
