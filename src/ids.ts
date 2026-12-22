let prefix = '';
let count = 0;

/** Unique in the page, even when several copies of the library run in it. */
export function uniqueId(name: string): string {
  prefix ||= Math.random().toString(36).slice(2, 8);
  return `rough-${name}-${prefix}-${++count}`;
}
