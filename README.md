# Rough Marks

Hand-drawn, animated annotations for the web: underline, highlight, box, circle, strike through, cross off or bracket any element.

This is a maintained fork of [rough-notation](https://github.com/rough-stuff/rough-notation) by Preet Shihn. The API is the same, the [issues reported since 2020](./CHANGELOG.md) are worked through, and a React component is included. About 6 kB gzipped, no dependencies.

> Not on npm yet. The name `rough-marks` used below is provisional.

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

With a script tag, everything is on the `RoughNotation` global: `RoughNotation.annotate(...)`.

### Coming from rough-notation

Change the import. Two things behave differently: visitors who ask for reduced motion get the drawing without its animation, and in a group, annotations with `animate: false` no longer make the next ones wait.

## Options

Only `type` is required. All of them except `type`, `multiline` and `rtl` can be changed later: `annotation.color = 'green'`.

| Option | Default | |
|---|---|---|
| `type` | | `underline`, `box`, `circle`, `highlight`, `strike-through`, `crossed-off` or `bracket` |
| `color` | `currentColor` | Color of the strokes |
| `textColor` | | Color of the text while the annotation is showing. Useful on dark highlights |
| `strokeWidth` | `2` | Width of the strokes. `highlight` always takes the height of the text |
| `padding` | `5` | Space around the element in pixels: a number, `[vertical, horizontal]` or `[top, right, bottom, left]` |
| `roughness` | `1.5`, or `3` for `highlight` | How shaky the hand is. `0` is a ruler |
| `iterations` | `2` | Number of passes of the pen |
| `seed` | random | Any integer above 0. The same seed gives the same drawing |
| `multiline` | `false` | Annotates each line of inline text separately |
| `brackets` | `right` | Sides to draw for `bracket`: `left`, `right`, `top`, `bottom`, or an array of them |
| `rtl` | `false` | Starts drawing from the right |
| `animate` | `true` | |
| `animationDuration` | `800` | In milliseconds |
| `animationDelay` | `0` | In milliseconds |
| `animateHide` | `false` | Undraws the strokes on `hide()` |
| `ignoreReducedMotion` | `false` | Animates even for visitors who ask for reduced motion |
| `zIndex` | | Stacking order of the annotation |
| `autoUpdate` | `true` | Follows the element when the layout changes |

## Methods

- `show()` draws the annotation. It returns a promise that resolves to `true` once drawn, or `false` if it was hidden before the end. On an annotation already showing, it redraws without starting over.
- `hide()` returns a promise that resolves once the strokes are gone.
- `isShowing()`
- `update()` repositions the annotation. Only needed with `autoUpdate: false`.
- `remove()` takes everything out of the page. The annotation cannot be used after that.

A group has `show()` and `hide()`.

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
| `as` | `span` | Element to render |
| `order` | position in the page | Place in the group |
| `onShown` | | Called once the annotation, or the whole group, is drawn |

Other props, such as `className`, go to the element.

## Development

```sh
pnpm install
pnpm exec playwright install --only-shell chromium firefox webkit
pnpm dev     # demo on http://localhost:3124
pnpm check   # types, lint, tests in three browsers, build
```

## Credits

Created by [Preet Shihn](https://github.com/pshihn), who also wrote [Rough.js](https://roughjs.com), used here to draw. You can [support the original project](https://opencollective.com/rough). MIT license.
