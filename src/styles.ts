/**
 * Inline styles borrowed by the annotations. Several annotations can share an
 * element: the original value only comes back when the last one lets go.
 */
export type BorrowedStyle = 'position' | 'zIndex' | 'color';

interface Entry {
  original: string;
  /** Last value written, as the browser serializes it. */
  applied: string;
  values: Map<object, string>;
}

const entries = new WeakMap<HTMLElement, Map<BorrowedStyle, Entry>>();

export function isBorrowed(element: HTMLElement, name: BorrowedStyle): boolean {
  return !!entries.get(element)?.has(name);
}

export function borrowStyle(owner: object, element: HTMLElement, name: BorrowedStyle, value: string): void {
  const styles = entries.get(element) ?? new Map<BorrowedStyle, Entry>();
  entries.set(element, styles);
  const entry = styles.get(name) ?? { original: element.style[name], applied: '', values: new Map() };
  styles.set(name, entry);
  entry.values.set(owner, value);
  apply(element, name, entry);
}

export function returnStyle(owner: object, element: HTMLElement, name: BorrowedStyle): void {
  const styles = entries.get(element);
  const entry = styles?.get(name);
  if (!styles || !entry?.values.delete(owner)) {
    return;
  }
  if (entry.values.size) {
    apply(element, name, entry);
    return;
  }
  styles.delete(name);
  // Someone else changed it in the meantime: their value wins.
  if (element.style[name] === entry.applied) {
    element.style[name] = entry.original;
  }
}

function apply(element: HTMLElement, name: BorrowedStyle, entry: Entry): void {
  element.style[name] = [...entry.values.values()].at(-1) ?? '';
  entry.applied = element.style[name];
}
