import { StrictMode, Suspense, act, use } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { RoughNotation, RoughNotationGroup } from '../src/react';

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

test('renders on the server', () => {
  expect(renderToString(<RoughNotation type="box" show id="x">Hi</RoughNotation>)).toBe('<span id="x">Hi</span>');
});
