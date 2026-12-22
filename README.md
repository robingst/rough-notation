# Rough Marks

Hand-drawn, animated annotations for the web: underline, highlight, circle or cross off any element, link two of them with an arrow, or leave a note in the margin.

This is a maintained fork of [rough-notation](https://github.com/rough-stuff/rough-notation) by Preet Shihn. The API is the same, the [issues reported since 2020](./CHANGELOG.md) are worked through, and a React component is included. About 9 kB gzipped for annotations alone, 12 kB with arrows, notes and groups. No dependencies.

[Try the demo](https://robingst.github.io/rough-notation/)

![A headline with one phrase struck out in red, one circled in blue and one highlighted in yellow](https://raw.githubusercontent.com/robingst/rough-notation/master/docs/preview.png)

```sh
npm install https://github.com/robingst/rough-notation/releases/download/v1.1.0/rough-marks-1.1.0.tgz
```

The package is on GitHub only, not on the npm registry. It is imported as `rough-marks`.

## Usage

```js
import { annotate } from 'rough-marks';

const annotation = annotate(document.querySelector('#title'), { type: 'underline', color: 'crimson' });
await annotation.show();
```

The annotation is an SVG added next to the element. Inside a `<table>`, wrap the content of the cell in a `<span>` and annotate that.

To draw several annotations one after the other:

```js
import { annotate, annotationGroup } from 'rough-marks';

const group = annotationGroup([
  annotate(first, { type: 'underline' }),
  annotate(second, { type: 'circle' })
]);
await group.show();
```

### Words inside a text

```js
import { annotateText } from 'rough-marks';

annotateText(article, 'the words that matter', { type: 'highlight', color: 'gold' }).show();
```

No markup needed around the words: they can go through links, bold text, line breaks and paragraphs. Hidden text is skipped. Each line is annotated separately, unless `multiline` is `false`. If the words appear several times, `occurrence` picks one of them (`2`), or `'all'`. While they are not in the text, nothing is drawn.

`annotate()` also accepts a [`Range`](https://developer.mozilla.org/en-US/docs/Web/API/Range), such as the selection of the visitor. For `highlight`, the container must not have a background of its own: the marker goes behind it.

### Arrows and notes

```js
import { arrow, note } from 'rough-marks';

arrow(button, result, { shape: 'loop', color: 'crimson' }).show();
note(price, { text: 'per month,\nnot per seat', side: 'right' }).show();
```

They follow both elements, and can go in a group with annotations.

### Draw when the visitor gets there

```js
annotate(title, { type: 'underline', whenVisible: true }).show();
annotationGroup([first, second], { whenVisible: true }).show();
```

### Control the pen yourself

`seek()` freezes the drawing, or a whole group, anywhere between `0` and `1`. Use it to follow the scroll, or to render a video frame by frame. Set a `seed` to get the same drawing every time.

```js
addEventListener('scroll', () => group.seek(scrollY / (document.body.scrollHeight - innerHeight)));
```

Without a bundler, take `rough-notation.iife.js` from the [latest release](https://github.com/robingst/rough-notation/releases/latest) and host it with your site. Everything is on the `RoughNotation` global:

```html
<script src="/rough-notation.iife.js"></script>
<script>RoughNotation.annotate(title, { type: 'box' }).show();</script>
```

### Coming from rough-notation

Change the import. Two things behave differently: visitors who ask for reduced motion get the drawing without its animation, and in a group, annotations with `animate: false` no longer make the next ones wait.

## Options

They can be changed later, except `type`, `multiline`, `rtl` and `occurrence`: `annotation.color = 'green'`.

### Annotations

Only `type` is required.

| Option | Default | |
|---|---|---|
| `type` | | `underline`, `box`, `circle`, `highlight`, `strike-through`, `crossed-off`, `bracket`, `wave` or `rays` |
| `color` | `currentColor` | Color of the strokes |
| `textColor` | | Color of the text while the annotation is showing. Useful on dark highlights. For whole elements only |
| `strokeWidth` | `2` | Width of the strokes. `highlight` always takes the height of the text |
| `padding` | `5` | Space around the element in pixels: a number, `[vertical, horizontal]` or `[top, right, bottom, left]` |
| `roughness` | `1.5`, or `3` for `highlight` | How shaky the hand is. `0` is a ruler |
| `pen` | `plain` | `plain`, `marker` or `pencil` |
| `iterations` | `2`, or `1` for `wave` and `rays` | Number of passes of the pen |
| `seed` | random | Any integer above 0. The same seed gives the same drawing |
| `multiline` | `false`, or `true` for words in a text | Annotates each line separately |
| `brackets` | `right` | Sides to draw for `bracket`: `left`, `right`, `top`, `bottom`, or an array of them |
| `rtl` | `false` | Starts drawing from the right |
| `animate` | `true` | |
| `animationDuration` | `800` | In milliseconds |
| `animationDelay` | `0` | In milliseconds |
| `animateHide` | `false` | Undraws the strokes on `hide()` |
| `ignoreReducedMotion` | `false` | Animates even for visitors who ask for reduced motion |
| `whenVisible` | `false` | `show()` waits until the element is on screen. In a group, set it on the group |
| `zIndex` | | Stacking order of the annotation |
| `autoUpdate` | `true` | Follows the element when the layout changes |

### Arrows

All the options of annotations, other than `type`, `textColor`, `padding`, `brackets`, `multiline` and `rtl`, and:

| Option | Default | |
|---|---|---|
| `shape` | `curve` | `curve`, `straight`, `loop` or `wave` |
| `head` | `open` | `open`, `triangle`, `dot` or `none` |
| `bend` | `0.2` | From `-1` to `1`. Negative bends the other way |
| `gap` | `8` | Space between the arrow and the elements, in pixels |
| `fromSide`, `toSide` | the closest ones | `left`, `right`, `top` or `bottom` |

### Notes

All the options of arrows, other than `fromSide` and `toSide`, and:

| Option | Default | |
|---|---|---|
| `text` | | What to write. Required. `\n` starts a new line |
| `side` | a side with enough room | `left`, `right`, `top` or `bottom` |
| `distance` | `56` | Length of the arrow, in pixels |
| `font` | handwriting fonts of the system | Font family. Load a web font to get the same everywhere |
| `fontSize` | `22` | In pixels |

## Methods

- `show()` draws the annotation. It returns a promise that resolves to `true` once drawn, or `false` if it was hidden before the end. On an annotation already showing, it redraws without starting over.
- `hide()` returns a promise that resolves once the strokes are gone.
- `seek(progress)` freezes the drawing at this point, from `0` to `1`. `show()` carries on from there.
- `isShowing()`
- `update()` repositions the annotation. Only needed with `autoUpdate: false`.
- `remove()` takes everything out of the page. The annotation cannot be used after that.

A group has `show()`, `hide()` and `seek()`.

## React

React 18 or later. `RoughNotation` takes all the options above as props.

```jsx
import { RoughNotation, RoughNotationGroup } from 'rough-marks/react';

<RoughNotation type="highlight" color="gold" show={isOpen}>
  Worth reading
</RoughNotation>

<RoughNotationGroup show={isOpen} onShown={() => console.log('done')}>
  <RoughNotation type="underline">second</RoughNotation>
  <RoughNotation type="circle" order={1}>first</RoughNotation>
</RoughNotationGroup>
```

| Prop | Default | |
|---|---|---|
| `show` | `false` | On the group when there is one, otherwise on the annotation |
| `progress` | | From `0` to `1`: freezes the drawing, or the group. Takes over `show` |
| `find` | | Annotates only these words among the children |
| `as` | `span` | Element to render |
| `order` | position in the page | Place in the group |
| `onShown` | | Called once the annotation, or the whole group, is drawn |

Other props, such as `className`, go to the element.

`RoughNote` works the same way, with the options of notes. `RoughArrow` takes two refs and renders nothing by itself. It looks at them each time it renders:

```jsx
import { RoughArrow, RoughNote } from 'rough-marks/react';

<RoughNote text="new!" show>Export</RoughNote>
<RoughArrow from={buttonRef} to={resultRef} shape="loop" show />
```

## Development

```sh
pnpm install
pnpm exec playwright install --only-shell chromium firefox webkit
pnpm dev     # demo on http://localhost:3124
pnpm check   # types, lint, tests in three browsers, build
```

## Credits

Created by [Preet Shihn](https://github.com/pshihn), who also wrote [Rough.js](https://roughjs.com), used here to draw. You can [support the original project](https://opencollective.com/rough). MIT license.
