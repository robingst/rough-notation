import { Annotation, elementTarget, rangeTarget, textTarget } from './annotation.js';
import { Arrow, Note } from './arrow.js';
import { createGroup } from './group.js';
import type {
  RoughAnnotation, RoughAnnotationConfig, RoughAnnotationGroup, RoughAnnotationGroupConfig,
  RoughArrow, RoughArrowConfig, RoughDrawing, RoughNote, RoughNoteConfig, RoughTextConfig
} from './model.js';

export type * from './model.js';

/** Annotates an element, or a range of text. */
export function annotate(target: HTMLElement | Range, config: RoughAnnotationConfig): RoughAnnotation {
  return new Annotation('startContainer' in target ? rangeTarget(target) : elementTarget(target), config);
}

/**
 * Annotates some text inside an element, without any markup around it. Nothing
 * is drawn while the text is not there.
 */
export function annotateText(container: HTMLElement, text: string, config: RoughTextConfig): RoughAnnotation {
  const { occurrence, ...rest } = config;
  return new Annotation(textTarget(container, text, occurrence), rest);
}

/** Draws an arrow from an element to another. */
export function arrow(from: HTMLElement, to: HTMLElement, config: RoughArrowConfig = {}): RoughArrow {
  return new Arrow(from, to, config);
}

/** Writes a few words next to an element, with an arrow that points at it. */
export function note(element: HTMLElement, config: RoughNoteConfig): RoughNote {
  return new Note(element, config);
}

/** Draws annotations, arrows and notes one after the other. */
export function annotationGroup(drawings: RoughDrawing[], config: RoughAnnotationGroupConfig = {}): RoughAnnotationGroup {
  return createGroup(drawings, config);
}
