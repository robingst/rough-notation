export const SVG_NS = 'http://www.w3.org/2000/svg';

export const DEFAULT_ANIMATION_DURATION = 800;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type RoughAnnotationType = 'underline' | 'box' | 'circle' | 'highlight' | 'strike-through' | 'crossed-off' | 'bracket' | 'wave' | 'rays';
export type FullPadding = [number, number, number, number];
export type RoughPadding = number | [number, number] | FullPadding;
export type BracketType = 'left' | 'right' | 'top' | 'bottom';
export type Side = 'left' | 'right' | 'top' | 'bottom';
export type RoughPen = 'plain' | 'marker' | 'pencil';
export type ArrowShape = 'curve' | 'straight' | 'loop' | 'wave';
export type ArrowHead = 'open' | 'triangle' | 'dot' | 'none';

/** Options shared by annotations, arrows and notes. */
export interface RoughDrawingConfig {
  /** Animate the drawing. Defaults to `true`. */
  animate?: boolean;
  /** Animate `hide()` too, by undrawing the strokes. Defaults to `false`. */
  animateHide?: boolean;
  /** Duration of the animation in milliseconds. Defaults to `800`. */
  animationDuration?: number;
  /** Time to wait before the animation starts, in milliseconds. Defaults to `0`. */
  animationDelay?: number;
  /** Animate even when the visitor asks for reduced motion. Defaults to `false`. */
  ignoreReducedMotion?: boolean;
  /** `show()` waits until the visitor can see the drawing. Defaults to `false`. */
  whenVisible?: boolean;
  /** Color of the strokes. Defaults to `currentColor`. */
  color?: string;
  /** Width of the strokes. Defaults to `2`. Has no effect on `highlight`. */
  strokeWidth?: number;
  /** Texture of the strokes. Defaults to `plain`. */
  pen?: RoughPen;
  /** Number of passes of the pen. Defaults to `2`, or `1` for `wave`, `rays`, arrows and notes. */
  iterations?: number;
  /** How shaky the hand is. `0` is a ruler. Defaults to `1.5`, or `3` for `highlight`. */
  roughness?: number;
  /** Any integer above 0. The same seed always gives the same drawing. */
  seed?: number;
  /** Stacking order of the drawing. */
  zIndex?: number;
  /** Follow the elements when the layout changes. Defaults to `true`. */
  autoUpdate?: boolean;
}

export interface RoughAnnotationConfigBase extends RoughDrawingConfig {
  /** Color given to the annotated text while the annotation is showing. Only for whole elements. */
  textColor?: string;
  /** Space between the element and the strokes, in pixels. Defaults to `5`. */
  padding?: RoughPadding;
  /** Sides to draw for the `bracket` type. Defaults to `right`. */
  brackets?: BracketType | BracketType[];
}

export interface RoughAnnotationConfig extends RoughAnnotationConfigBase {
  type: RoughAnnotationType;
  /** Annotate each line of text separately. Defaults to `false` for an element, `true` for a passage. */
  multiline?: boolean;
  /** Start drawing from the right. */
  rtl?: boolean;
}

export interface RoughTextConfig extends RoughAnnotationConfig {
  /** Which occurrence of the text to annotate, starting at 1. Defaults to `1`. */
  occurrence?: number | 'all';
}

export interface RoughArrowConfig extends RoughDrawingConfig {
  /** Defaults to `curve`. */
  shape?: ArrowShape;
  /** Defaults to `open`. */
  head?: ArrowHead;
  /** How much the arrow bends, from `-1` to `1`. Negative bends the other way. Defaults to `0.2`. */
  bend?: number;
  /** Space between the arrow and the elements, in pixels. Defaults to `8`. */
  gap?: number;
  /** Side the arrow leaves from. Defaults to the closest one. */
  fromSide?: Side;
  /** Side the arrow points at. Defaults to the closest one. */
  toSide?: Side;
}

export interface RoughNoteConfig extends Omit<RoughArrowConfig, 'fromSide' | 'toSide'> {
  /** What to write. Use `\n` for a new line. */
  text: string;
  /** Where to write it. Defaults to a side with enough room. */
  side?: Side;
  /** Length of the arrow, in pixels. Defaults to `56`. */
  distance?: number;
  /** Font family. Defaults to the handwriting fonts of the system. */
  font?: string;
  /** Size of the text, in pixels. Defaults to `22`. */
  fontSize?: number;
}

/** What annotations, arrows and notes have in common. */
export interface RoughDrawing {
  isShowing(): boolean;
  /** Resolves to `true` once fully drawn, or to `false` if it was hidden before the end. */
  show(): Promise<boolean>;
  /** Resolves once the strokes are gone. */
  hide(): Promise<void>;
  /** Freezes the drawing at this point, from `0` to `1`. Call `show()` to carry on from there. */
  seek(progress: number): void;
  /** Redraws at the right place if something moved. Only needed with `autoUpdate: false`. */
  update(): void;
  /** Takes the drawing out of the page, for good. */
  remove(): void;
}

export interface RoughAnnotation extends RoughAnnotationConfigBase, RoughDrawing {}
export interface RoughArrow extends RoughArrowConfig, RoughDrawing {}
export interface RoughNote extends RoughNoteConfig, RoughDrawing {}

export interface RoughAnnotationGroupConfig {
  /** `show()` waits until the visitor can see the first drawing. Defaults to `false`. */
  whenVisible?: boolean;
}

export interface RoughAnnotationGroup {
  /** Resolves to `true` once everything is fully drawn. */
  show(): Promise<boolean>;
  hide(): Promise<void>;
  /** Freezes the whole sequence at this point, from `0` to `1`. */
  seek(progress: number): void;
}
