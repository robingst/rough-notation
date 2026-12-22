import { StrictMode, Suspense, act, use, useRef } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { RoughArrow, RoughNotation, RoughNotationGroup, RoughNote } from '../src/react';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;

const render = (ui: ReactNode) => act(async () => root.render(<StrictMode>{ui}</StrictMode>));
const svgs = () => host.querySelectorAll('svg.rough-annotation');
const paths = () => host.querySelectorAll<SVGPathElement>('path');

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

test('shows, hides and cleans up, even in strict mode', async () => {
  await render(<RoughNotation type="box" show animate={false} className="mark" as="strong">Hi</RoughNotation>);
  expect(host.querySelector('strong.mark')?.textContent).toBe('Hi');
  expect(svgs()).toHaveLength(1);
  expect(paths().length).toBeGreaterThan(0);
  await render(<RoughNotation type="box" animate={false} className="mark" as="strong">Hi</RoughNotation>);
  expect(paths()).toHaveLength(0);
  await render(null);
  expect(svgs()).toHaveLength(0);
});

test('updates in place, and starts again when the type changes', async () => {
  await render(<RoughNotation type="underline" show animate={false} color="red">Hi</RoughNotation>);
  const svg = svgs()[0];
  await render(<RoughNotation type="underline" show animate={false} color="blue">Hi</RoughNotation>);
  expect(svgs()[0]).toBe(svg);
  expect(paths()[0].getAttribute('stroke')).toBe('blue');
  await render(<RoughNotation type="circle" show animate={false} color="blue">Hi</RoughNotation>);
  expect(svgs()).toHaveLength(1);
  expect(svgs()[0]).not.toBe(svg);
  expect(paths().length).toBeGreaterThan(0);
});

test.each([true, false])('calls onShown once drawn, alone or in a group (animate: %s)', async (animate) => {
  const alone = vi.fn();
  const member = vi.fn();
  const group = vi.fn();
  const mark = { type: 'underline', animate, animationDuration: 20 } as const;
  await render(
    <>
      <RoughNotation {...mark} show onShown={alone}>Hi</RoughNotation>
      <RoughNotationGroup show onShown={group}><RoughNotation {...mark} onShown={member}>Hi</RoughNotation></RoughNotationGroup>
    </>
  );
  await vi.waitFor(() => expect(group).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 60));
  for (const callback of [alone, member, group]) {
    expect(callback).toHaveBeenCalledTimes(1);
  }
});

test('comes back after a Suspense boundary hid it', async () => {
  let load!: () => void;
  const pending = new Promise<void>((resolve) => { load = resolve; });
  const Lazy = () => { use(pending); return null; };
  const ui = (loading: boolean) => (
    <Suspense fallback="...">
      <RoughNotation type="box" show animate={false}>alone</RoughNotation>
      <RoughNotationGroup show><RoughNotation type="box" animate={false}>grouped</RoughNotation></RoughNotationGroup>
      {loading && <Lazy />}
    </Suspense>
  );
  await render(ui(false));
  const before = paths().length;
  await render(ui(true));
  await act(async () => load());
  await vi.waitFor(() => expect(paths()).toHaveLength(before));
  expect(svgs()).toHaveLength(2);
});

test('draws a group by order, then by position in the page', async () => {
  const line = { type: 'underline', iterations: 1, animationDuration: 100 } as const;
  await render(
    <RoughNotationGroup show>
      <RoughNotation {...line}>b</RoughNotation>
      <RoughNotation {...line}>c</RoughNotation>
      <RoughNotation {...line} order={1}>a</RoughNotation>
    </RoughNotationGroup>
  );
  const delays = [...paths()].map((path) => path.getAnimations()[0].effect!.getTiming().delay);
  expect(delays).toEqual([100, 200, 0]);
  await render(<RoughNotationGroup><RoughNotation {...line}>b</RoughNotation></RoughNotationGroup>);
  expect(paths()).toHaveLength(0);
});

test('shows an annotation added to a group already drawn', async () => {
  await render(<RoughNotationGroup show><RoughNotation key="a" type="box" animate={false}>a</RoughNotation></RoughNotationGroup>);
  const before = paths().length;
  await render(
    <RoughNotationGroup show>
      <RoughNotation key="a" type="box" animate={false}>a</RoughNotation>
      <RoughNotation key="b" type="box" animate={false}>b</RoughNotation>
    </RoughNotationGroup>
  );
  await vi.waitFor(() => expect(paths()).toHaveLength(before * 2));
});

test('annotates a passage of the children', async () => {
  const text = <>Read <b>only this</b> part</>;
  await render(<RoughNotation type="underline" find="only this" iterations={1} roughness={0} show animate={false}>{text}</RoughNotation>);
  expect(paths()).toHaveLength(1);
  expect(paths()[0].getBBox().width).toBeCloseTo(host.querySelector('b')!.getBoundingClientRect().width, 0);
});

test('links refs, whatever their place in the tree', async () => {
  function Links() {
    const from = useRef<HTMLElement>(null);
    const to = useRef<HTMLElement>(null);
    return (
      <div style={{ padding: 80 }}>
        <RoughArrow from={from} to={to} show animate={false} head="none" />
        <b ref={from}>from</b>
        <b ref={to} style={{ marginLeft: 90 }}>to</b>
      </div>
    );
  }
  await render(<Links />);
  expect(svgs()).toHaveLength(1);
  expect(paths()).toHaveLength(1);
});

test('follows refs whose element arrives later, changes or leaves', async () => {
  function Links({ target }: { target?: string }) {
    const from = useRef<HTMLElement>(null);
    const to = useRef<HTMLElement>(null);
    return (
      <div style={{ padding: 80 }}>
        <b ref={from}>from</b>
        {target && <b key={target} ref={to} style={{ marginLeft: 90 }}>{target}</b>}
        <RoughArrow from={from} to={to} show animate={false} head="none" />
      </div>
    );
  }
  await render(<Links />);
  expect(paths()).toHaveLength(0);
  await render(<Links target="one" />);
  expect(paths()).toHaveLength(1);
  await render(<Links target="another one" />);
  expect(paths()).toHaveLength(1);
  await render(<Links />);
  expect(paths()).toHaveLength(0);
});

test('draws in order an arrow placed before its targets', async () => {
  function Links() {
    const from = useRef<HTMLElement>(null);
    const to = useRef<HTMLElement>(null);
    const line = { type: 'underline', iterations: 1, animationDuration: 100 } as const;
    return (
      <RoughNotationGroup show>
        <RoughArrow from={from} to={to} order={1} head="none" animationDuration={100} />
        <b ref={from}>from</b> <b ref={to} style={{ marginLeft: 90 }}>to</b> <RoughNotation {...line}>end</RoughNotation>
      </RoughNotationGroup>
    );
  }
  await render(<Links />);
  const delays = [...paths()].map((path) => path.getAnimations()[0]?.effect!.getTiming().delay);
  expect(delays.sort()).toEqual([0, 100]);
});

test('draws late members once, one after the other', async () => {
  const onShown = vi.fn();
  const line = { type: 'underline', iterations: 1, animationDuration: 80 } as const;
  const ui = (late: boolean) => (
    <RoughNotationGroup show>
      <RoughNotation {...line} key="a">a</RoughNotation>
      {late && <RoughNotation {...line} key="b" onShown={onShown}>b</RoughNotation>}
      {late && <RoughNotation {...line} key="c">c</RoughNotation>}
    </RoughNotationGroup>
  );
  await render(ui(false));
  await render(ui(true));
  await vi.waitFor(() => expect(paths()).toHaveLength(3));
  expect(paths()[2].getAnimations()[0].effect!.getTiming().delay).toBe(80);
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(onShown).toHaveBeenCalledTimes(1);
});

test('writes a note and gives back an option that is taken away', async () => {
  await render(<RoughNote text="hey" show animate={false} color="red">Hi</RoughNote>);
  expect(svgs()[0].getAttribute('aria-label')).toBe('hey');
  expect(host.querySelector('g text')!.getAttribute('fill')).toBe('red');
  await render(<RoughNote text="hey" show animate={false}>Hi</RoughNote>);
  expect(host.querySelector('g text')!.getAttribute('fill')).toBe('currentColor');
});

test('freezes with progress, alone or in a group, then carries on', async () => {
  const line = { type: 'underline', iterations: 1, animationDuration: 60 } as const;
  const share = (path: SVGPathElement) => 1 - (parseFloat(getComputedStyle(path).strokeDashoffset) || 0) / path.getTotalLength();
  const ui = (progress?: number) => (
    <>
      <RoughNotation {...line} show progress={progress}>alone</RoughNotation>
      <RoughNotationGroup show progress={progress}>
        <RoughNotation {...line}>one</RoughNotation>
        <RoughNotation {...line}>two</RoughNotation>
      </RoughNotationGroup>
    </>
  );
  await render(ui(0.5));
  const [alone, one, two] = [...paths()].map(share);
  expect(alone).toBeGreaterThan(0.3);
  expect(alone).toBeLessThan(0.95);
  expect(one).toBeCloseTo(1, 2);
  expect(two).toBeCloseTo(0, 2);
  await render(ui());
  await vi.waitFor(() => expect([...paths()].map(share).every((value) => value > 0.99)).toBe(true));
  await render(ui(0));
  expect([...paths()].map(share).every((value) => value < 0.01)).toBe(true);
});

test('renders on the server', () => {
  expect(renderToString(<RoughNotation type="box" show id="x">Hi</RoughNotation>)).toBe('<span id="x">Hi</span>');
});
