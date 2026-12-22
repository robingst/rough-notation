# Changelog

## 1.1.0 (2026-12-22)

First version on npm.

### Added

- `arrow()` draws an arrow between two elements (#40), in four shapes with four heads.
- `note()` writes a few words next to an element, with an arrow that points at it (#48).
- `annotateText()` annotates words inside an element without any markup around them, even across several elements (#36). `annotate()` also takes a `Range`.
- `whenVisible`, on annotations and on groups, to draw when the visitor gets there (#51).
- `seek()`, on annotations and on groups, to freeze the drawing at any point (#5).
- Two types: `wave` and `rays` (#77).
- `pen`, to draw with a `marker` or a `pencil`.
- In React: `RoughArrow`, `RoughNote`, and the `find` and `progress` props.

## 1.0.0 (2026-12-22, GitHub only)

First version of this fork, based on rough-notation 0.5.1. Numbers refer to the [original issues](https://github.com/rough-stuff/rough-notation/issues). Code written for 0.5.1 keeps working.

### Fixed

- Annotations are drawn again after a client-side navigation that replaces the `<head>` (#86, #91). Animations now use the Web Animations API, so no style is injected in the page.
- Right size and position inside a container with `transform: scale()` (#75).
- Annotations follow their element when content around it changes, or when an image or a web font arrives late (#18).
- They follow it at the next frame instead of 400 ms later, and a running animation carries on instead of jumping to its end (#89).
- `isShowing()` no longer returns `true` for an annotation that was removed or never attached (#71).
- Changing `iterations` or `brackets` on an existing annotation redraws it.
- `remove()` gives back the inline styles it changed.
- Works on elements placed directly inside a shadow root.
- Invisible elements no longer get a small stray drawing.

### Added

- `roughness` (#73) and `seed`.
- `textColor`, to keep the text readable on a dark highlight (#82).
- `zIndex` (#80, #83).
- `animationDelay` (#62).
- `animateHide` (#57).
- `autoUpdate` and `update()`, to decide when annotations are repositioned (#90).
- `show()` returns a promise that resolves to `true` once drawn (#61). So does `show()` on a group.
- A React component and its group, in `/react`.

### Changed

- Annotations are not animated for visitors who ask for reduced motion. Use `ignoreReducedMotion` to go back to the previous behavior.
- In a group, an annotation with `animate: false` no longer makes the next ones wait.
- Calling `show()` directly on a member of a group draws it at once, without the delay it has in the group.
- The drawing is hidden from screen readers.
- The package is an ES module with a CommonJS build. The script-tag build is still `lib/rough-notation.iife.js`.
