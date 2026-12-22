import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { annotate, annotationGroup } from '../src/rough-notation';
import type { RoughAnnotation, RoughAnnotationType } from '../src/rough-notation';

const TYPES: RoughAnnotationType[] = ['underline', 'box', 'circle', 'highlight', 'strike-through', 'crossed-off', 'bracket'];

let created: RoughAnnotation[] = [];

function mount(html = '<p>Some <span id="target">important words</span> here</p>'): HTMLElement {
  document.body.innerHTML = html;
  return document.querySelector<HTMLElement>('#target')!;
}

const create: typeof annotate = (element, config) => {
  const annotation = annotate(element, config);
  created.push(annotation);
  return annotation;
};

const svgOf = () => document.querySelector<SVGSVGElement>('svg.rough-annotation')!;
const paths = () => [...document.querySelectorAll<SVGPathElement>('svg.rough-annotation path')];
const frames = async (count = 4) => {
  for (let i = 0; i < count; i++) {
    await new Promise(requestAnimationFrame);
  }
};

function reduceMotion(matches: boolean) {
  const original = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    query.includes('reduced-motion') ? { matches } as MediaQueryList : original(query));
}

/** Distance between the line and the element, on screen. Firefox counts the stroke in getBoundingClientRect(), so go through the matrix. */
function gap(element: Element) {
  const line = paths()[0].getBBox();
  const matrix = paths()[0].getScreenCTM()!;
  const start = new DOMPoint(line.x, line.y).matrixTransform(matrix);
  const target = element.getBoundingClientRect();
  return { x: Math.abs(start.x - target.x), y: Math.abs(start.y - target.y), w: Math.abs(line.width * matrix.a - target.width) };
}

beforeEach(() => {
  reduceMotion(false);
});

afterEach(() => {
  created.forEach((annotation) => annotation.remove());
  created = [];
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  document.body.removeAttribute('style');
});

describe('drawing', () => {
  test.each(TYPES)('draws a %s', async (type) => {
    const annotation = create(mount(), { type, animate: false });
    expect(annotation.isShowing()).toBe(false);
    expect(await annotation.show()).toBe(true);
    expect(annotation.isShowing()).toBe(true);
    expect(paths().length).toBeGreaterThan(0);
    await annotation.hide();
    expect(annotation.isShowing()).toBe(false);
    expect(paths()).toHaveLength(0);
  });

  test('draws each line of a multiline text', async () => {
    const element = mount('<p style="width:80px">Some <span id="target">quite long and important words</span></p>');
    await create(element, { type: 'underline', multiline: true, iterations: 1, animate: false }).show();
    expect(paths()).toHaveLength(element.getClientRects().length);
    expect(paths().length).toBeGreaterThan(1);
  });

  test('draws straight lines with a roughness of 0', async () => {
    const element = mount();
    await create(element, { type: 'underline', roughness: 0, iterations: 1, animate: false }).show();
    const { height } = paths()[0].getBBox();
    expect(height).toBeLessThan(0.01);
  });

  test('draws the same thing twice with the same seed', async () => {
    const element = mount();
    const draw = async () => {
      const annotation = create(element, { type: 'circle', seed: 7, animate: false });
      await annotation.show();
      const drawing = paths().map((path) => path.getAttribute('d')).join();
      annotation.remove();
      return drawing;
    };
    expect(await draw()).toBe(await draw());
  });

  test('is hidden from screen readers', async () => {
    await create(mount(), { type: 'box', animate: false }).show();
    expect(svgOf().getAttribute('aria-hidden')).toBe('true');
  });

  test('draws nothing around an invisible element, then draws once it is visible', async () => {
    const element = mount();
    element.style.display = 'none';
    create(element, { type: 'box', animate: false }).show();
    expect(paths()).toHaveLength(0);
    element.style.display = '';
    await vi.waitFor(() => expect(paths().length).toBeGreaterThan(0));
  });
});

describe('animation', () => {
  test('resolves to true at the end, and leaves no dashes', async () => {
    const annotation = create(mount(), { type: 'underline', animationDuration: 80 });
    const shown = annotation.show();
    expect(paths()[0].style.strokeDasharray).not.toBe('');
    expect(await shown).toBe(true);
    expect(paths()[0].style.strokeDasharray).toBe('');
    expect(paths()[0].getAnimations()).toHaveLength(0);
  });

  test('resolves to false when hidden before the end', async () => {
    const annotation = create(mount(), { type: 'underline', animationDuration: 5000 });
    const shown = annotation.show();
    annotation.hide();
    expect(await shown).toBe(false);
  });

  test('waits for the delay', () => {
    create(mount(), { type: 'underline', animationDelay: 300, animationDuration: 100 }).show();
    expect(paths()[0].getAnimations()[0].effect!.getTiming().delay).toBe(300);
  });

  test('respects reduced motion, unless told otherwise', () => {
    vi.restoreAllMocks();
    reduceMotion(true);
    const element = mount();
    const calm = create(element, { type: 'underline', animationDuration: 5000 });
    calm.show();
    expect(paths()[0].getAnimations()).toHaveLength(0);
    calm.remove();
    create(element, { type: 'underline', animationDuration: 5000, ignoreReducedMotion: true }).show();
    expect(paths()[0].getAnimations()).toHaveLength(1);
  });

  test('undraws the last stroke first when hiding', async () => {
    const annotation = create(mount(), { type: 'underline', animate: false, animateHide: true, animationDuration: 120 });
    await annotation.show();
    const hidden = annotation.hide();
    expect(annotation.isShowing()).toBe(false);
    const delays = paths().map((path) => path.getAnimations()[0].effect!.getTiming().delay!);
    expect(delays[0]).toBeGreaterThan(delays[1]);
    await hidden;
    expect(paths()).toHaveLength(0);
  });

  test('undraws from where the pen was', () => {
    const annotation = create(mount(), { type: 'underline', animateHide: true, animationDuration: 10000 });
    annotation.show();
    paths().forEach((path) => { path.getAnimations()[0].currentTime = 8000; });
    void annotation.hide();
    expect(Number(paths()[0].getAnimations()[0].currentTime)).toBeCloseTo(2000, 0);
  });

  test('hides at once what was still waiting for its turn', () => {
    const element = mount();
    const first = create(element, { type: 'box', animationDuration: 5000 });
    const second = create(element, { type: 'underline', animate: false, animateHide: true });
    const group = annotationGroup([first, second]);
    void group.show();
    void group.hide();
    expect(paths()).toHaveLength(0);
  });

  test('can be shown again while it is being undrawn', async () => {
    const annotation = create(mount(), { type: 'underline', animate: false, animateHide: true, animationDuration: 200 });
    await annotation.show();
    const hidden = annotation.hide();
    await annotation.show();
    await hidden;
    expect(annotation.isShowing()).toBe(true);
    expect(paths().length).toBeGreaterThan(0);
  });

  test('does not start over when the element moves in the middle', async () => {
    const element = mount();
    create(element, { type: 'underline', animationDuration: 10000 }).show();
    // In the middle of the second stroke: the first one is over.
    paths().forEach((path) => { path.getAnimations()[0].currentTime = 8000; });
    element.style.marginLeft = '60px';
    element.style.paddingRight = '20px';
    const before = paths()[0];
    await vi.waitFor(() => expect(paths()[0]).not.toBe(before));
    expect(Number(paths()[1].getAnimations()[0].currentTime)).toBeGreaterThanOrEqual(8000);
  });

  test('works after a router replaced the head (upstream #86)', async () => {
    const styles = document.head.innerHTML;
    await create(mount(), { type: 'underline', animationDuration: 20 }).show();
    document.head.innerHTML = '';
    const annotation = create(mount(), { type: 'underline', animationDuration: 40 });
    expect(await annotation.show()).toBe(true);
    expect(getComputedStyle(paths()[0]).strokeDashoffset).toBe('0px');
    document.head.innerHTML = styles;
  });
});

describe('position', () => {
  const underline = { type: 'underline', roughness: 0, iterations: 1, padding: 0, animate: false } as const;

  test('follows its element inside a scaled container (upstream #75)', async () => {
    const element = mount('<div style="transform:scale(.5);transform-origin:0 0;position:relative;padding:80px"><span id="target">Slide title</span></div>');
    await create(element, underline).show();
    const { x, w } = gap(element);
    expect(x).toBeLessThan(1);
    expect(w).toBeLessThan(1);
  });

  test('is not fooled by CSS resets', async () => {
    const element = mount('<style>svg{max-width:100%;display:block}</style><div style="position:relative;width:60px;margin-left:90px"><span id="target">Title</span></div>');
    await create(element, underline).show();
    expect(gap(element).x).toBeLessThan(1);
    expect(gap(element).w).toBeLessThan(1);
  });

  test('follows its element when content is added above', async () => {
    const element = mount();
    await create(element, underline).show();
    const { y } = gap(element);
    document.body.insertAdjacentHTML('afterbegin', '<div style="height:120px"></div>');
    await vi.waitFor(() => expect(Math.abs(gap(element).y - y)).toBeLessThan(1));
  });

  test('follows its element when it is pushed inside a box of fixed size (upstream #18)', async () => {
    const element = mount('<div style="height:200px;width:300px"><div id="top"></div><span id="target">Text</span></div>');
    await create(element, underline).show();
    const { y } = gap(element);
    document.querySelector('#top')!.innerHTML = '<div style="height:60px"></div>';
    await vi.waitFor(() => expect(Math.abs(gap(element).y - y)).toBeLessThan(1));
  });

  test('follows its element again after it left the page and came back', async () => {
    const element = mount('<section><span id="target">Text</span></section>');
    const section = document.querySelector('section')!;
    const annotation = create(element, underline);
    await annotation.show();
    const { y } = gap(element);
    section.remove();
    await frames();
    document.body.append(section);
    void annotation.show();
    document.body.insertAdjacentHTML('afterbegin', '<div style="height:120px"></div>');
    await vi.waitFor(() => expect(Math.abs(gap(element).y - y)).toBeLessThan(1));
  });

  test('settles down after a move', async () => {
    const element = mount();
    await create(element, underline).show();
    element.style.marginLeft = '40px';
    await frames(6);
    const settled = paths()[0];
    await frames(10);
    expect(paths()[0]).toBe(settled);
  });

  test('only moves on update() with autoUpdate: false (upstream #90)', async () => {
    const element = mount();
    const annotation = create(element, { ...underline, autoUpdate: false });
    await annotation.show();
    const before = paths()[0];
    document.body.insertAdjacentHTML('afterbegin', '<div style="height:120px"></div>');
    await frames();
    expect(paths()[0]).toBe(before);
    annotation.update();
    expect(paths()[0]).not.toBe(before);
  });

  test('works directly inside a shadow root', async () => {
    const host = mount('<div id="target"></div>');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<span>Inside</span>';
    const annotation = create(root.querySelector('span')!, { type: 'box', animationDuration: 20 });
    expect(await annotation.show()).toBe(true);
    expect(root.querySelectorAll('path').length).toBeGreaterThan(0);
  });
});

describe('life of an annotation', () => {
  test('waits for the element to be in the page', async () => {
    const element = document.createElement('span');
    element.textContent = 'Later';
    const annotation = create(element, { type: 'box', animate: false });
    expect(await annotation.show()).toBe(false);
    expect(annotation.isShowing()).toBe(false);
    document.body.append(element);
    expect(await annotation.show()).toBe(true);
  });

  test('applies changes at once, including iterations and brackets', async () => {
    const annotation = create(mount(), { type: 'bracket', animate: false });
    await annotation.show();
    const strokesPerBracket = paths().length;
    annotation.color = 'rgb(255, 0, 0)';
    annotation.brackets = ['left', 'right'];
    await Promise.resolve();
    expect(annotation.color).toBe('rgb(255, 0, 0)');
    expect(paths()).toHaveLength(strokesPerBracket * 2);
    expect(paths()[0].getAttribute('stroke')).toBe('rgb(255, 0, 0)');
  });

  test('changes the text color, then gives it back', async () => {
    const element = mount();
    element.style.color = 'green';
    const annotation = create(element, { type: 'highlight', color: 'black', textColor: 'white', animationDuration: 30 });
    await annotation.show();
    expect(getComputedStyle(element).color).toBe('rgb(255, 255, 255)');
    await annotation.hide();
    expect(element.style.color).toBe('green');
  });

  test('stacks the highlighter under its text', async () => {
    const element = mount();
    await create(element, { type: 'highlight', zIndex: 3, animate: false }).show();
    expect(svgOf().style.zIndex).toBe('3');
    expect(element.style.zIndex).toBe('3');
    expect(element.previousElementSibling).toBe(svgOf());
  });

  test('shares an element with another annotation', async () => {
    const element = mount();
    const config = { type: 'highlight', animate: false } as const;
    const first = create(element, { ...config, textColor: 'red' });
    const second = create(element, { ...config, textColor: 'blue' });
    await first.show();
    await second.show();
    first.remove();
    expect(element.style.color).toBe('blue');
    expect(element.style.position).toBe('relative');
    second.remove();
    expect(element.style.color).toBe('');
    expect(element.style.position).toBe('');
  });

  test('keeps a style changed by the page in the meantime', async () => {
    const element = mount();
    const annotation = create(element, { type: 'highlight', textColor: 'white', animate: false });
    await annotation.show();
    element.style.color = 'purple';
    await annotation.hide();
    expect(element.style.color).toBe('purple');
  });

  test('leaves the page as it found it', async () => {
    const element = mount();
    const before = document.body.innerHTML;
    const annotation = create(element, { type: 'highlight', zIndex: 3, textColor: 'red', animate: false });
    await annotation.show();
    annotation.remove();
    // Browsers keep an empty style attribute behind.
    expect(document.body.innerHTML.replace(' style=""', '')).toBe(before);
    expect(await annotation.show()).toBe(false);
  });

  test('stops listening once nothing is showing', async () => {
    const add = vi.spyOn(window, 'addEventListener');
    const annotation = create(mount(), { type: 'box', animate: false });
    await annotation.show();
    const [, , options] = add.mock.calls.find(([name]) => name === 'resize')!;
    const { signal } = options as AddEventListenerOptions;
    expect(signal!.aborted).toBe(false);
    await annotation.hide();
    expect(signal!.aborted).toBe(true);
  });
});

describe('group', () => {
  test('draws one annotation after the other', async () => {
    mount('<p><b>One</b> <b>Two</b> <b>Three</b></p>');
    const list = [...document.querySelectorAll('b')].map((element, i) =>
      create(element, { type: 'underline', iterations: 1, animationDuration: 40, animate: i !== 1 }));
    const group = annotationGroup(list);
    const shown = group.show();
    const delays = paths().map((path) => path.getAnimations()[0].effect!.getTiming().delay);
    expect(delays).toEqual([0, 40, 40]);
    expect(await shown).toBe(true);
    await group.hide();
    expect(paths()).toHaveLength(0);
  });
});
