import { RoughAnnotationImpl, showInOrder } from './annotation.js';
import type { RoughAnnotation, RoughAnnotationConfig, RoughAnnotationGroup } from './model.js';

export type * from './model.js';

export function annotate(element: HTMLElement, config: RoughAnnotationConfig): RoughAnnotation {
  return new RoughAnnotationImpl(element, config);
}

export function annotationGroup(annotations: RoughAnnotation[]): RoughAnnotationGroup {
  const list = [...annotations];
  return {
    async show() {
      return (await Promise.all(showInOrder(list))).every(Boolean);
    },
    async hide() {
      await Promise.all(list.map((annotation) => annotation.hide()));
    }
  };
}
