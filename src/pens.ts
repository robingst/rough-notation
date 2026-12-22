import { uniqueId } from './ids.js';
import { SVG_NS } from './model.js';
import type { RoughPen } from './model.js';

type Primitive = [name: string, attributes: Record<string, string | number>];

const noise = (baseFrequency: number, numOctaves: number, seed: number, result: string): Primitive =>
  ['feTurbulence', { type: 'fractalNoise', baseFrequency, numOctaves, seed, result }];
const shake = (scale: number, by: string): Primitive =>
  ['feDisplacementMap', { in: 'SourceGraphic', in2: by, scale, xChannelSelector: 'R', yChannelSelector: 'G', result: 'line' }];
/** Turns the noise into more or less ink. */
const ink = (from: string, contrast: number, base: number): Primitive =>
  ['feColorMatrix', { in: from, values: `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${contrast} 0 0 0 ${base}`, result: 'ink' }];
const print: Primitive = ['feComposite', { in: 'line', in2: 'ink', operator: 'in' }];

const filters: Record<Exclude<RoughPen, 'plain'>, Primitive[]> = {
  // Felt tip: soft edges, and ink that is not laid evenly.
  marker: [noise(0.035, 2, 4, 'wobble'), shake(4, 'wobble'), noise(0.045, 3, 9, 'flow'), ink('flow', 1.5, 0.12), print],
  // Graphite: only the grain of the paper catches it.
  pencil: [noise(0.9, 2, 7, 'grain'), shake(1.6, 'grain'), ink('grain', 3.2, -0.75), print]
};

function createElement(name: string, attributes: Record<string, string | number>): SVGElement {
  const element = document.createElementNS(SVG_NS, name);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, `${value}`));
  return element;
}

/** Gives the strokes of a group the texture of a pen. The strokes must be in the page. */
export function applyPen(content: SVGGElement, pen: RoughPen | undefined, strokeWidth: number): void {
  // jsdom has no getBBox.
  if (!pen || pen === 'plain' || !content.firstChild || !content.getBBox) {
    content.removeAttribute('filter');
    return;
  }
  // The default region ignores the thickness of the strokes: a straight line would have no height.
  const box = content.getBBox();
  const margin = strokeWidth + 16;
  const id = uniqueId('pen');
  const filter = createElement('filter', {
    id,
    filterUnits: 'userSpaceOnUse',
    x: box.x - margin,
    y: box.y - margin,
    width: box.width + margin * 2,
    height: box.height + margin * 2,
    'color-interpolation-filters': 'sRGB'
  });
  filter.append(...filters[pen].map(([name, attributes]) => createElement(name, attributes)));
  content.append(filter);
  content.setAttribute('filter', `url(#${id})`);
}
