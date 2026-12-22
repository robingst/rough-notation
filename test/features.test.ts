import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { annotate, annotateText, annotationGroup, arrow, note } from '../src/rough-notation';
import type { ArrowHead, ArrowShape, RoughDrawing, Side } from '../src/rough-notation';

let created: RoughDrawing[] = [];

const keep = <T extends RoughDrawing>(drawing: T): T => {
  created.push(drawing);
  return drawing;
};

const mount = (html: string) => {
  document.body.innerHTML = html;
};
const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const paths = () => [...document.querySelectorAll<SVGPathElement>('svg.rough-annotation path')];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Ends of a stroke, on screen. */
function ends(path: SVGPathElement) {
  const matrix = path.getScreenCTM()!;
  const at = (length: number) => {
    const { x, y } = path.getPointAtLength(length);
    return new DOMPoint(x, y).matrixTransform(matrix);
  };
  return { start: at(0), end: at(path.getTotalLength()) };
}

const offsetOf = (path: SVGPathElement) => parseFloat(getComputedStyle(path).strokeDashoffset) || 0;
/** Share of a stroke that is visible. */
const shareOf = (path: SVGPathElement) => 1 - offsetOf(path) / path.getTotalLength();

beforeEach(() => {
  const original = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    query.includes('reduced-motion') ? { matches: false } as MediaQueryList : original(query));
});

afterEach(() => {
  created.forEach((drawing) => drawing.remove());
  created = [];
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  window.scrollTo(0, 0);
});

describe('passages', () => {
  const line = { type: 'underline', roughness: 0, iterations: 1, padding: 0, animate: false } as const;

  test('annotates text that goes through several elements and line breaks of the source', async () => {
    mount('<p id="text">One <b>two\n      three</b> <i>four</i> five</p>');
    await keep(annotateText($('#text'), 'two three four', line)).show();
    expect(paths()).toHaveLength(1);
    const { start, end } = ends(paths()[0]);
    expect(start.x).toBeCloseTo($('b').getBoundingClientRect().left, 0);
    expect(end.x).toBeCloseTo($('i').getBoundingClientRect().right, 0);
  });

  test('draws one stroke per line, unless told otherwise', async () => {
    mount('<p id="text" style="width:120px">Some rather long sentence that wraps on several lines</p>');
    const drawing = keep(annotateText($('#text'), 'rather long sentence that wraps', line));
    await drawing.show();
    expect(paths().length).toBeGreaterThan(1);
    drawing.remove();
    await keep(annotateText($('#text'), 'rather long sentence that wraps', { ...line, multiline: false })).show();
    expect(paths()).toHaveLength(1);
  });

  test('picks an occurrence, or all of them', async () => {
    mount('<p id="text">yes no yes no yes</p>');
    const second = keep(annotateText($('#text'), 'yes', { ...line, occurrence: 2 }));
    await second.show();
    const x = ends(paths()[0]).start.x;
    second.remove();
    await keep(annotateText($('#text'), 'yes', { ...line, occurrence: 'all' })).show();
    expect(paths()).toHaveLength(3);
    expect(ends(paths()[1]).start.x).toBeCloseTo(x, 0);
  });

  test('finds the text again after it was replaced, and draws it once it appears', async () => {
    mount('<p id="text">Nothing here</p>');
    void keep(annotateText($('#text'), 'wanted', line)).show();
    expect(paths()).toHaveLength(0);
    $('#text').textContent = 'The wanted word';
    await vi.waitFor(() => expect(paths()).toHaveLength(1));
    const before = ends(paths()[0]).start.x;
    $('#text').innerHTML = 'Now the <em>wanted</em> word';
    await vi.waitFor(() => expect(ends(paths()[0]).start.x).toBeGreaterThan(before + 5));
  });

  test('ignores scripts and other drawings', async () => {
    mount('<p id="text"><style>/* secret */</style>No secret</p>');
    await keep(annotateText($('#text'), 'secret', line)).show();
    expect(paths()).toHaveLength(1);
    expect(ends(paths()[0]).start.x).toBeGreaterThan($('#text').getBoundingClientRect().left + 5);
  });

  test('accepts a range', async () => {
    mount('<p id="text">Hello world</p>');
    const range = document.createRange();
    range.setStart($('#text').firstChild!, 6);
    range.setEnd($('#text').firstChild!, 11);
    await keep(annotate(range, line)).show();
    expect(ends(paths()[0]).start.x).toBeCloseTo(range.getBoundingClientRect().left, 0);
  });
});

describe('whenVisible', () => {
  const far = '<div style="height:3000px"></div><p id="text">Far <b>below</b></p><div style="height:3000px"></div>';
  const config = { type: 'box', animate: false, whenVisible: true } as const;

  test('waits for the element to be on screen', async () => {
    mount(far);
    const drawing = keep(annotate($('b'), config));
    const shown = drawing.show();
    await wait(80);
    expect(drawing.isShowing()).toBe(false);
    $('b').scrollIntoView({ block: 'center' });
    expect(await shown).toBe(true);
    expect(paths().length).toBeGreaterThan(0);
  });

  test('waits for the passage itself, not for the start of the text around it', async () => {
    mount('<div id="text">Start<div style="height:3000px"></div>the end</div><div style="height:2000px"></div>');
    const before = document.querySelectorAll('span').length;
    const drawing = keep(annotateText($('#text'), 'the end', config));
    const shown = drawing.show();
    await wait(80);
    expect(drawing.isShowing()).toBe(false);
    window.scrollTo(0, 2900);
    expect(await shown).toBe(true);
    expect(document.querySelectorAll('span')).toHaveLength(before);
  });

  test('stops waiting when hidden or removed', async () => {
    mount(far);
    const drawing = keep(annotate($('b'), config));
    const shown = drawing.show();
    void drawing.hide();
    expect(await shown).toBe(false);
    $('b').scrollIntoView();
    await wait(80);
    expect(paths()).toHaveLength(0);
  });

  test('holds a whole group', async () => {
    mount(far);
    const group = annotationGroup([
      keep(annotate($('b'), { type: 'box', animate: false })),
      keep(annotate($('#text'), { type: 'underline', animate: false }))
    ], { whenVisible: true });
    const shown = group.show();
    await wait(80);
    expect(paths()).toHaveLength(0);
    $('b').scrollIntoView({ block: 'center' });
    expect(await shown).toBe(true);
  });
});

describe('seek', () => {
  const config = { type: 'underline', animationDuration: 1000, iterations: 2, seed: 3 } as const;

  test('freezes the drawing at any point, back and forth', async () => {
    mount('<b>Text</b>');
    const drawing = keep(annotate($('b'), config));
    drawing.seek(0.5);
    expect(drawing.isShowing()).toBe(true);
    const [first, second] = paths();
    expect(shareOf(first)).toBeCloseTo(1, 1);
    expect(shareOf(second)).toBeLessThan(0.1);
    await wait(60);
    expect(shareOf(second)).toBeLessThan(0.1);
    drawing.seek(1);
    expect(paths()[1]).toBe(second);
    expect(shareOf(second)).toBeCloseTo(1, 5);
    drawing.seek(0);
    expect(shareOf(first)).toBeCloseTo(0, 5);
  });

  test('keeps its position when the element moves', async () => {
    mount('<b>Text</b>');
    const drawing = keep(annotate($('b'), config));
    drawing.seek(0.25);
    const [first] = paths();
    const share = shareOf(first);
    $('b').style.marginLeft = '50px';
    await vi.waitFor(() => expect(paths()[0]).not.toBe(first));
    expect(shareOf(paths()[0])).toBeCloseTo(share, 1);
  });

  test('carries on with show()', async () => {
    mount('<b>Text</b>');
    const drawing = keep(annotate($('b'), { ...config, animationDuration: 300 }));
    drawing.seek(0.7);
    const start = performance.now();
    expect(await drawing.show()).toBe(true);
    expect(performance.now() - start).toBeLessThan(280);
    expect(shareOf(paths()[1])).toBeCloseTo(1, 5);
  });

  test('ends a running show()', async () => {
    mount('<b>Text</b>');
    const drawing = keep(annotate($('b'), config));
    const shown = drawing.show();
    drawing.seek(0.3);
    expect(await shown).toBe(false);
  });

  test('changes the text color along the way', () => {
    mount('<b style="color:rgb(0,0,0)">Text</b>');
    const drawing = keep(annotate($('b'), { type: 'highlight', textColor: 'rgb(255, 255, 255)' }));
    drawing.seek(0);
    expect(getComputedStyle($('b')).color).toBe('rgb(0, 0, 0)');
    drawing.seek(1);
    expect(getComputedStyle($('b')).color).toBe('rgb(255, 255, 255)');
  });

  test('goes through a group in order, then lets it finish in order', async () => {
    mount('<b>One</b> <b>Two</b> <b>Three</b>');
    const group = annotationGroup([...document.querySelectorAll('b')].map((element) =>
      keep(annotate(element, { type: 'underline', iterations: 1, animationDuration: 120 }))));
    group.seek(0.5);
    const shares = paths().map(shareOf);
    expect(shares[0]).toBeCloseTo(1, 2);
    expect(shares[1]).toBeGreaterThan(0.3);
    expect(shares[1]).toBeLessThan(0.95);
    expect(shares[2]).toBeCloseTo(0, 2);
    const shown = group.show();
    expect(paths()[2].getAnimations()[0].effect!.getTiming().delay).toBeCloseTo(60, 0);
    expect(await shown).toBe(true);
    expect(paths().map(shareOf).every((share) => share > 0.99)).toBe(true);
  });
});

describe('arrows', () => {
  const boxes = `<div style="position:relative;height:400px">
    <div id="a" style="position:absolute;left:20px;top:150px;width:60px;height:30px"></div>
    <div id="b" style="position:absolute;left:300px;top:150px;width:60px;height:30px"></div>
    <div id="c" style="position:absolute;left:20px;top:340px;width:60px;height:30px"></div></div>`;
  const plain = { roughness: 0, animate: false, gap: 10 } as const;

  test.each<ArrowShape>(['curve', 'straight', 'loop', 'wave'])('links two elements with a %s', async (shape) => {
    mount(boxes);
    await keep(arrow($('#a'), $('#b'), { ...plain, shape })).show();
    const { start, end } = ends(paths()[0]);
    const [a, b] = [$('#a').getBoundingClientRect(), $('#b').getBoundingClientRect()];
    expect(Math.abs(start.x - (a.right + 10))).toBeLessThan(1);
    expect(Math.abs(end.x - (b.left - 10))).toBeLessThan(1);
    expect(Math.abs(end.y - (b.top + 15))).toBeLessThan(1);
  });

  test('leaves from the closest side, or from the one asked for', async () => {
    mount(boxes);
    const down = keep(arrow($('#a'), $('#c'), { ...plain, shape: 'straight' }));
    await down.show();
    expect(ends(paths()[0]).start.y).toBeCloseTo($('#a').getBoundingClientRect().bottom + 10, 0);
    down.fromSide = 'left';
    await Promise.resolve();
    expect(ends(paths()[0]).start.x).toBeCloseTo($('#a').getBoundingClientRect().left - 10, 0);
  });

  test.each<[ArrowHead, number]>([['none', 1], ['open', 3], ['triangle', 4], ['dot', 2]])('draws a head: %s', async (head, count) => {
    mount(boxes);
    await keep(arrow($('#a'), $('#b'), { ...plain, head })).show();
    expect(paths()).toHaveLength(count);
  });

  test('follows both ends', async () => {
    mount(boxes);
    await keep(arrow($('#a'), $('#b'), plain)).show();
    $('#b').style.left = '400px';
    await vi.waitFor(() => expect(ends(paths()[0]).end.x).toBeCloseTo($('#b').getBoundingClientRect().left - 10, 0));
  });

  test('stays out of lists and tables', async () => {
    mount('<ul><li id="a">One</li><li id="b" style="margin-top:80px">Two</li></ul>');
    await keep(arrow($('#a'), $('#b'), plain)).show();
    expect($('ul').children).toHaveLength(2);
    expect(paths().length).toBeGreaterThan(0);
  });
});

describe('notes', () => {
  const html = '<div style="padding:120px 260px"><b id="target">Target</b></div>';
  const config = { text: 'Look\nhere', animate: false } as const;
  const label = () => document.querySelector<SVGTextElement>('svg.rough-annotation g text')!;

  test.each<Side>(['left', 'right', 'top', 'bottom'])('writes on the %s, clear of the element', async (side) => {
    mount(html);
    await keep(note($('#target'), { ...config, side })).show();
    const text = label().getBoundingClientRect();
    const target = $('#target').getBoundingClientRect();
    const distances = {
      left: target.left - text.right, right: text.left - target.right,
      top: target.top - text.bottom, bottom: text.top - target.bottom
    };
    expect(distances[side]).toBeGreaterThan(30);
  });

  test('goes below when there is no room on the sides', async () => {
    mount('<div style="padding:20px 0"><b id="target" style="display:block;width:100%">Target</b></div>');
    await keep(note($('#target'), config)).show();
    expect(label().getBoundingClientRect().top).toBeGreaterThan($('#target').getBoundingClientRect().bottom);
  });

  test('is read by screen readers, only while it is showing', async () => {
    mount(html);
    const drawing = keep(note($('#target'), config));
    const svg = document.querySelector('svg.rough-annotation')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    await drawing.show();
    expect(svg.getAttribute('aria-hidden')).toBeNull();
    expect(svg.getAttribute('aria-label')).toBe('Look\nhere');
    drawing.text = 'Changed';
    await Promise.resolve();
    expect(svg.getAttribute('aria-label')).toBe('Changed');
    expect(label().textContent).toBe('Changed');
    await drawing.hide();
    expect(svg.getAttribute('aria-hidden')).toBe('true');
  });

  test('settles down: measuring the text does not wake the watcher forever', async () => {
    mount(html);
    await keep(note($('#target'), config)).show();
    await wait(80);
    const request = vi.spyOn(window, 'requestAnimationFrame');
    await wait(120);
    expect(request).not.toHaveBeenCalled();
  });
});

describe('pens and new types', () => {
  test.each(['marker', 'pencil'] as const)('gives texture with a %s, even to a flat line', async (pen) => {
    mount('<b>Text</b>');
    const drawing = keep(annotate($('b'), { type: 'underline', roughness: 0, pen, animate: false }));
    await drawing.show();
    const content = document.querySelector('svg.rough-annotation > g')!;
    const filter = content.querySelector('filter')!;
    expect(content.getAttribute('filter')).toBe(`url(#${filter.id})`);
    expect(Number(filter.getAttribute('height'))).toBeGreaterThan(10);
    drawing.pen = 'plain';
    await Promise.resolve();
    expect(content.getAttribute('filter')).toBeNull();
    expect(content.querySelector('filter')).toBeNull();
  });

  test('draws rays outside of the element', async () => {
    mount('<div style="padding:80px"><b style="display:inline-block">Shiny</b></div>');
    await keep(annotate($('b'), { type: 'rays', roughness: 0, padding: 4, animate: false })).show();
    const box = $('b').getBoundingClientRect();
    expect(paths().length).toBeGreaterThanOrEqual(10);
    for (const path of paths()) {
      const { x, y } = ends(path).end;
      expect(x > box.left && x < box.right && y > box.top && y < box.bottom).toBe(false);
    }
  });

  test('draws a wave as wide as the text', async () => {
    mount('<b>A long enough text</b>');
    await keep(annotate($('b'), { type: 'wave', roughness: 0, animate: false })).show();
    const { start, end } = ends(paths()[0]);
    const box = $('b').getBoundingClientRect();
    expect(start.x).toBeCloseTo(box.left, 0);
    expect(end.x).toBeCloseTo(box.right, 0);
  });
});

describe('edge cases', () => {
  const line = { type: 'underline', roughness: 0, iterations: 1, animate: false } as const;

  test('finds text across line breaks and paragraphs, but does not stick words together', async () => {
    mount('<div id="text"><p>one<br>two</p><p>three</p></div>');
    const across = keep(annotateText($('#text'), 'one two three', line));
    await across.show();
    expect(paths()).toHaveLength(3);
    across.remove();
    void keep(annotateText($('#text'), 'onetwo', line)).show();
    expect(paths()).toHaveLength(0);
  });

  test('skips hidden text, and changes its mind when the visible copy changes', async () => {
    mount('<div id="text"><p id="a" style="display:none">word</p><div style="height:50px"></div><p id="b">word</p></div>');
    await keep(annotateText($('#text'), 'word', line)).show();
    expect(paths()).toHaveLength(1);
    expect(ends(paths()[0]).start.y).toBeGreaterThan($('#b').getBoundingClientRect().top);
    $('#a').style.display = '';
    $('#b').style.display = 'none';
    await vi.waitFor(() => expect(Math.abs(ends(paths()[0]).start.y - $('#a').getBoundingClientRect().bottom)).toBeLessThan(12));
  });

  test('sees elements much taller than the screen', async () => {
    mount('<div style="height:3000px"></div><div id="tall" style="height:9000px">Tall</div>');
    const shown = keep(annotate($('#tall'), { ...line, whenVisible: true })).show();
    for (let y = 2000; y < 6000; y += 100) {
      window.scrollTo(0, y);
      await new Promise(requestAnimationFrame);
    }
    expect(await Promise.race([shown, wait(500)])).toBe(true);
  });

  test('a waiting group goes on without a drawing that was removed', async () => {
    mount('<b id="a">a</b><div style="height:3000px"></div><b id="b">b</b><b id="c">c</b>');
    const [a, b, c] = ['#a', '#b', '#c'].map((id) => keep(annotateText($(id), id[1], line)));
    a.remove();
    const group = annotationGroup([a, b, c], { whenVisible: true });
    const shown = group.show();
    await wait(50);
    b.remove();
    window.scrollTo(0, 3000);
    await Promise.race([shown, wait(800).then(() => { throw new Error('stuck'); })]);
    expect(paths()).toHaveLength(1);
  });

  test('links elements at the top of a shadow root', async () => {
    mount('<div id="host"></div>');
    const root = $('#host').attachShadow({ mode: 'open' });
    root.innerHTML = '<button>a</button><button style="margin-left:100px">b</button>';
    const [from, to] = root.querySelectorAll('button');
    expect(await keep(arrow(from, to, { animate: false })).show()).toBe(true);
    expect(root.querySelectorAll('path').length).toBeGreaterThan(0);
  });

  test('draws no arrow when the elements touch, then draws it once they are apart', async () => {
    mount('<b id="a">a</b><b id="b">b</b>');
    await keep(arrow($('#a'), $('#b'), { animate: false })).show();
    expect(paths()).toHaveLength(0);
    $('#b').style.marginLeft = '150px';
    await vi.waitFor(() => expect(paths().length).toBeGreaterThan(0));
  });
});
