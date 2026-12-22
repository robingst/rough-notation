export const RED = '#d8322a';
export const BLUE = '#1f5fd6';
export const FLUO = '#e4ff3c';
export const INK = '#16243d';
export const HAND = "'Reenie Beanie', cursive";

export const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

/** Fills a fieldset with radio buttons. The first one is checked. */
export function choices(form: HTMLFormElement, name: string, values: readonly string[]): void {
  const buttons = values.map((value, i) =>
    `<label><input type="radio" name="${name}" value="${value}"${i ? '' : ' checked'}><span>${value}</span></label>`);
  form.querySelector(`[data-name=${name}]`)!.insertAdjacentHTML('beforeend', buttons.join(''));
}
