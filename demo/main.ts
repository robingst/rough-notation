import { annotate, annotateText, annotationGroup, note } from '../src/rough-notation';
import type { RoughAnnotation, RoughAnnotationConfig, RoughAnnotationType, RoughPen } from '../src/rough-notation';
import { arrows, swatches } from './arrows';
import { mountCases } from './cases';
import { $, BLUE, FLUO, HAND, RED, choices } from './kit';
import { mountReact } from './react-demo';

function hero() {
  const mark = (name: string, config: RoughAnnotationConfig) => annotate($(`[data-mark=${name}]`), config);
  const group = annotationGroup([
    mark('strike', { type: 'strike-through', color: RED, strokeWidth: 6, animationDelay: 400, animateHide: true }),
    mark('circle', { type: 'circle', color: BLUE, strokeWidth: 4, padding: [0, 14], animationDuration: 1000, animateHide: true }),
    mark('highlight', { type: 'highlight', color: FLUO, iterations: 1, animationDuration: 900, animateHide: true }),
    note($('#replay'), { text: 'go on, press it', side: 'bottom', distance: 34, bend: -0.25, font: HAND, fontSize: 30, color: BLUE, animateHide: true })
  ]);
  void group.show();
  $('#replay').addEventListener('click', async () => {
    await group.hide();
    await group.show();
  });
}

function bench() {
  const types: RoughAnnotationType[] = ['underline', 'highlight', 'box', 'circle', 'strike-through', 'crossed-off', 'bracket', 'wave', 'rays'];
  const pens = { Red: RED, Blue: BLUE, Fluo: FLUO };
  const form = $<HTMLFormElement>('#controls');
  const radio = (name: string, value: string, content: string, checked: boolean) =>
    `<label><input type="radio" name="${name}" value="${value}"${checked ? ' checked' : ''}>${content}</label>`;
  choices(form, 'type', types);
  choices(form, 'pen', ['plain', 'marker', 'pencil']);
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
      pen: data.get('pen') as RoughPen,
      ...(type === 'highlight' && color !== FLUO ? { textColor: '#ffffff' } : {}),
      roughness: number('roughness'),
      strokeWidth: number('strokeWidth'),
      iterations: number('iterations'),
      animationDuration: number('animationDuration'),
      multiline: type !== 'rays' && checked('multiline'),
      ...(type === 'circle' ? { padding: [4, 14] as [number, number] } : {}),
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

function passages() {
  const article = $('#article');
  const field = $<HTMLInputElement>('#find');
  let mark: RoughAnnotation | undefined;
  const draw = (whenVisible: boolean) => {
    mark?.remove();
    mark = annotateText(article, field.value, { type: 'highlight', color: FLUO, pen: 'marker', iterations: 1, animationDuration: 700, whenVisible });
    void mark.show();
  };
  field.addEventListener('input', () => draw(false));
  draw(true);
}

function progress() {
  const step = (name: string, config: RoughAnnotationConfig) => annotate($(`[data-step=${name}]`), { seed: 5, ...config });
  const group = annotationGroup([
    step('circle', { type: 'circle', color: BLUE, strokeWidth: 4, padding: [0, 12] }),
    step('wave', { type: 'wave', color: RED, strokeWidth: 4, padding: 2 }),
    step('rays', { type: 'rays', color: RED, strokeWidth: 4, padding: [0, 4] })
  ]);
  const slider = $<HTMLInputElement>('#scrub');
  const link = $<HTMLInputElement>('#scroll-link');
  const seek = (value: number) => {
    slider.value = `${value}`;
    $<HTMLOutputElement>('output[for=scrub]').value = `${Math.round(value)}%`;
    group.seek(value / 100);
  };
  const follow = () => {
    if (!link.checked) {
      return;
    }
    const { top, height } = $('.scrub').getBoundingClientRect();
    // From the moment it is fully on screen, until it reaches the top.
    const start = Math.max(innerHeight * 0.4, innerHeight - height);
    seek(Math.min(100, Math.max(0, (1 - (top - 40) / start) * 100)));
  };
  slider.addEventListener('input', () => {
    link.checked = false;
    seek(Number(slider.value));
  });
  link.addEventListener('change', follow);
  addEventListener('scroll', follow, { passive: true });
  addEventListener('resize', follow, { passive: true });
  seek(0);
  follow();
}

function titles() {
  const marks: Record<string, RoughAnnotationConfig> = {
    'bench-title': { type: 'wave', color: RED, padding: 6 },
    'arrows-title': { type: 'underline', color: BLUE, pen: 'marker' },
    'progress-title': { type: 'underline', color: RED, pen: 'pencil' },
    'react-title': { type: 'wave', color: BLUE, padding: 6 }
  };
  for (const [id, config] of Object.entries(marks)) {
    const title = document.getElementById(id)!;
    void annotateText(title, title.textContent!, { strokeWidth: 5, animationDuration: 900, whenVisible: true, ...config }).show();
  }
}

hero();
bench();
arrows();
swatches();
passages();
progress();
titles();
mountCases($('#cases'));
mountReact($('#react-demo'));
