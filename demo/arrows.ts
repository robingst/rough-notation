import { arrow } from '../src/rough-notation';
import type { ArrowHead, ArrowShape, RoughPen } from '../src/rough-notation';
import { $, BLUE, RED, INK, choices } from './kit';

const SHAPES: ArrowShape[] = ['curve', 'straight', 'loop', 'wave'];
const HEADS: ArrowHead[] = ['open', 'triangle', 'dot', 'none'];
const PENS: RoughPen[] = ['plain', 'marker', 'pencil'];
const KEY_STEP = 16;

export function arrows(): void {
  const form = $<HTMLFormElement>('#arrow-controls');
  choices(form, 'shape', SHAPES);
  choices(form, 'head', HEADS);
  choices(form, 'pen', PENS);
  const link = arrow($('#tag-from'), $('#tag-to'), { color: RED, strokeWidth: 4, seed: 11, whenVisible: true });
  const read = () => {
    const data = new FormData(form);
    const bend = Number($<HTMLInputElement>('#bend').value);
    $<HTMLOutputElement>('output[for=bend]').value = bend.toFixed(2);
    link.shape = data.get('shape') as ArrowShape;
    link.head = data.get('head') as ArrowHead;
    link.pen = data.get('pen') as RoughPen;
    link.bend = bend;
  };
  form.addEventListener('input', read);
  form.addEventListener('submit', (event) => event.preventDefault());
  read();
  void link.show();
  for (const tag of document.querySelectorAll<HTMLElement>('.tag')) {
    makeMovable(tag, $('#desk'));
  }
}

function makeMovable(tag: HTMLElement, desk: HTMLElement): void {
  const moveTo = (x: number, y: number) => {
    const limit = (value: number, max: number) => Math.min(Math.max(8, value), Math.max(8, max - 8));
    tag.style.left = `${limit(x, desk.clientWidth - tag.offsetWidth)}px`;
    tag.style.top = `${limit(y, desk.clientHeight - tag.offsetHeight)}px`;
  };
  tag.addEventListener('pointerdown', (down) => {
    const { offsetLeft, offsetTop } = tag;
    tag.setPointerCapture(down.pointerId);
    const move = (event: PointerEvent) => moveTo(offsetLeft + event.clientX - down.clientX, offsetTop + event.clientY - down.clientY);
    tag.addEventListener('pointermove', move);
    tag.addEventListener('lostpointercapture', () => tag.removeEventListener('pointermove', move), { once: true });
  });
  tag.addEventListener('keydown', (event) => {
    const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const step = steps[event.key];
    if (step) {
      event.preventDefault();
      moveTo(tag.offsetLeft + step[0] * KEY_STEP, tag.offsetTop + step[1] * KEY_STEP);
    }
  });
}

/** Every shape with every pen, side by side. */
export function swatches(): void {
  const root = $('#swatches');
  const colors: Record<RoughPen, string> = { plain: INK, marker: BLUE, pencil: INK };
  PENS.forEach((pen, row) => {
    SHAPES.forEach((shape, column) => {
      const cell = document.createElement('div');
      cell.className = 'swatch';
      cell.innerHTML = '<b></b><div><i></i><i></i></div>';
      cell.querySelector('b')!.textContent = `${shape}, ${pen}`;
      root.append(cell);
      const [from, to] = cell.querySelectorAll<HTMLElement>('i');
      const head = HEADS[row];
      void arrow(from, to, {
        shape, pen, head, color: colors[pen], strokeWidth: pen === 'marker' ? 6 : 3, seed: row * 4 + column + 1,
        whenVisible: true, animationDelay: column * 150
      }).show();
    });
  });
}
