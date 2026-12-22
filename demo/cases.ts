import { annotate as annotateOriginal } from 'rough-notation-original';
import { annotate as annotateFork } from '../src/rough-notation';
import type { RoughAnnotationConfig, RoughAnnotationType } from '../src/rough-notation';

interface Mark {
  show(): unknown;
  hide(): unknown;
  remove(): void;
}
/** Only what both versions can draw. */
type Config = RoughAnnotationConfig & { type: Exclude<RoughAnnotationType, 'wave' | 'rays'> };
type Annotate = (element: HTMLElement, config: Config) => Mark;

interface Case {
  title: string;
  text: string;
  button: string;
  html: string;
  /** Plays the case and returns the annotations to remove before the next run. */
  run(stage: HTMLElement, annotate: Annotate): Mark[];
}

const RED = '#d8322a';
const BLUE = '#1f5fd6';
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const target = (stage: HTMLElement) => stage.querySelector<HTMLElement>('[data-target]')!;

const originalStyle = () => (window as unknown as { __rno_kf_s?: HTMLElement }).__rno_kf_s;

const cases: Case[] = [
  {
    title: 'Survives a page change',
    text: 'Routers such as Astro’s replace the <head>. The original kept its animation there, so after the first navigation nothing was ever drawn again.',
    button: 'Navigate, then draw',
    html: '<span data-target>Second page</span>',
    run(stage, annotate) {
      // What a router does: the original remembers this style, and never adds it back.
      originalStyle()?.remove();
      const mark = annotate(target(stage), { type: 'circle', color: RED, strokeWidth: 3, padding: [6, 12] });
      mark.show();
      return [mark];
    }
  },
  {
    title: 'Lands in the right place on a scaled slide',
    text: 'Inside a container with transform: scale(), as in most slide tools, the original drew at the wrong size and in the wrong place.',
    button: 'Draw on the slide',
    html: '<div class="scaled"><span data-target>Quarterly results</span></div>',
    run(stage, annotate) {
      const mark = annotate(target(stage), { type: 'box', color: BLUE, strokeWidth: 4, padding: 10 });
      mark.show();
      return [mark];
    }
  },
  {
    title: 'Follows text that gets pushed down',
    text: 'A banner, an image or a web font that loads late moves the text without resizing it. The original stayed behind.',
    button: 'Draw, then add a banner',
    html: '<div data-top></div><span data-target>Stay with me</span>',
    run(stage, annotate) {
      const mark = annotate(target(stage), { type: 'underline', color: RED, strokeWidth: 4, animationDuration: 500 });
      mark.show();
      const top = stage.querySelector('[data-top]')!;
      void wait(900).then(() => {
        top.innerHTML = '<div class="banner">Free shipping this week</div>';
      });
      return [mark];
    }
  },
  {
    title: 'Keeps dark highlights readable',
    text: 'The new textColor option changes the text along with the marker, and gives the color back when it is hidden.',
    button: 'Highlight in ink',
    html: '<span data-target>White on ink</span>',
    run(stage, annotate) {
      const mark = annotate(target(stage), { type: 'highlight', color: '#16243d', textColor: '#ffffff', iterations: 1 });
      mark.show();
      return [mark];
    }
  },
  {
    title: 'Leaves as well as it arrives',
    text: 'With animateHide, the pen goes back over its strokes. The original made them vanish.',
    button: 'Draw, then hide',
    html: '<span data-target>Never mind</span>',
    run(stage, annotate) {
      const mark = annotate(target(stage), { type: 'crossed-off', color: BLUE, strokeWidth: 3, animateHide: true, animationDuration: 700 });
      mark.show();
      void wait(1300).then(() => mark.hide());
      return [mark];
    }
  }
];

export function mountCases(root: HTMLElement): void {
  // Have the original add its style now, as if it had been used on a first page.
  annotateOriginal(root, { type: 'box' }).remove();
  const resets = new Map<Case, () => void>();
  for (const item of cases) {
    const article = document.createElement('article');
    article.className = 'case';
    article.innerHTML = `
      <div class="case-text"><h3></h3><p></p><button type="button"></button></div>
      <div class="versus">
        <div class="version"><b>rough-notation 0.5.1</b><div class="stage">${item.html}</div></div>
        <div class="version"><b>this fork</b><div class="stage">${item.html}</div></div>
      </div>`;
    article.querySelector('h3')!.textContent = item.title;
    article.querySelector('p')!.textContent = item.text;
    const button = article.querySelector('button')!;
    button.textContent = item.button;
    const [original, fork] = article.querySelectorAll<HTMLElement>('.stage');
    let marks: Mark[] = [];
    const reset = () => {
      marks.forEach((mark) => mark.remove());
      marks = [];
      original.innerHTML = item.html;
      fork.innerHTML = item.html;
    };
    resets.set(item, reset);
    button.addEventListener('click', () => {
      const style = originalStyle();
      if (style && !style.isConnected) {
        // The other cases must not fail because of the first one.
        resets.get(cases[0])?.();
        document.head.append(style);
      }
      reset();
      marks = [...item.run(original, annotateOriginal), ...item.run(fork, annotateFork)];
    });
    root.append(article);
  }
}
