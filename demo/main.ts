import { annotate, annotationGroup } from '../src/rough-notation';
import type { RoughAnnotation, RoughAnnotationConfig, RoughAnnotationType } from '../src/rough-notation';
import { mountCases } from './cases';
import { mountReact } from './react-demo';

const RED = '#d8322a';
const BLUE = '#1f5fd6';
const FLUO = '#e4ff3c';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

function hero() {
  const mark = (name: string, config: RoughAnnotationConfig) => annotate($(`[data-mark=${name}]`), config);
  const group = annotationGroup([
    mark('strike', { type: 'strike-through', color: RED, strokeWidth: 6, animationDelay: 400, animateHide: true }),
    mark('circle', { type: 'circle', color: BLUE, strokeWidth: 4, padding: [0, 14], animationDuration: 1000, animateHide: true }),
    mark('highlight', { type: 'highlight', color: FLUO, iterations: 1, animationDuration: 900, animateHide: true })
  ]);
  void group.show();
  $('#replay').addEventListener('click', async () => {
    await group.hide();
    await group.show();
  });
}

function bench() {
  const types: RoughAnnotationType[] = ['underline', 'highlight', 'box', 'circle', 'strike-through', 'crossed-off', 'bracket'];
  const pens = { Red: RED, Blue: BLUE, Fluo: FLUO };
  const form = $<HTMLFormElement>('#controls');
  const radio = (name: string, value: string, content: string, checked: boolean) =>
    `<label><input type="radio" name="${name}" value="${value}"${checked ? ' checked' : ''}>${content}</label>`;
  $('.types').insertAdjacentHTML('beforeend', types.map((type, i) => radio('type', type, `<span>${type}</span>`, !i)).join(''));
  $('.pens').insertAdjacentHTML('beforeend', Object.entries(pens).map(([name, color], i) =>
    radio('color', color, `<span style="--pen:${color}" title="${name}"></span>`, !i).replace('<input', `<input aria-label="${name}"`)).join(''));

  let current: RoughAnnotation | undefined;
  const number = (id: string) => Number($<HTMLInputElement>(`#${id}`).value);
  const checked = (id: string) => $<HTMLInputElement>(`#${id}`).checked;
  const read = (): RoughAnnotationConfig => {
    const data = new FormData(form);
    const type = data.get('type') as RoughAnnotationType;
    const color = String(data.get('color'));
    return {
      type,
      color,
      ...(type === 'highlight' && color !== FLUO ? { textColor: '#ffffff' } : {}),
      roughness: number('roughness'),
      strokeWidth: number('strokeWidth'),
      iterations: number('iterations'),
      animationDuration: number('animationDuration'),
      multiline: checked('multiline'),
      animateHide: checked('animateHide')
    };
  };
  const draw = () => {
    current?.remove();
    const config = read();
    for (const output of form.querySelectorAll('output')) {
      const id = output.htmlFor.value;
      output.value = `${number(id)}${id === 'animationDuration' ? ' ms' : ''}`;
    }
    $('#snippet').textContent = `import { annotate } from 'rough-marks';\n\nconst mark = annotate(element, ${JSON.stringify(config, null, 2).replace(/"(\w+)":/g, '$1:').replaceAll('"', "'")});\n\nawait mark.show();`;
    current = annotate($('#specimen'), config);
    void current.show();
  };
  form.addEventListener('input', draw);
  form.addEventListener('submit', (event) => event.preventDefault());
  $('#bench-draw').addEventListener('click', draw);
  $('#bench-hide').addEventListener('click', () => void current?.hide());
  draw();
}

hero();
bench();
mountCases($('#cases'));
mountReact($('#react-demo'));
