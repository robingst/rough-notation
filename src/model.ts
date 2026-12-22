export const SVG_NS = 'http://www.w3.org/2000/svg';

export const DEFAULT_ANIMATION_DURATION = 800;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type RoughAnnotationType = 'underline' | 'box' | 'circle' | 'highlight' | 'strike-through' | 'crossed-off' | 'bracket';
export type FullPadding = [number, number, number, number];
export type RoughPadding = number | [number, number] | FullPadding;
export type BracketType = 'left' | 'right' | 'top' | 'bottom';

export interface RoughAnnotationConfigBase {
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
  /** Color of the strokes. Defaults to `currentColor`. */
  color?: string;
  /** Color given to the annotated text while the annotation is showing. */
  textColor?: string;
  /** Width of the strokes. Defaults to `2`. Has no effect on `highlight`. */
  strokeWidth?: number;
  /** Space between the element and the strokes, in pixels. Defaults to `5`. */
  padding?: RoughPadding;
  /** Number of passes of the pen. Defaults to `2`. */
  iterations?: number;
  /** Sides to draw for the `bracket` type. Defaults to `right`. */
  brackets?: BracketType | BracketType[];
  /** How shaky the hand is. `0` is a ruler. Defaults to `1.5`, or `3` for `highlight`. */
  roughness?: number;
  /** Any integer above 0. The same seed always gives the same drawing. */
  seed?: number;
  /** Stacking order of the annotation. */
  zIndex?: number;
  /** Follow the element when the layout changes. Defaults to `true`. */
  autoUpdate?: boolean;
}

export interface RoughAnnotationConfig extends RoughAnnotationConfigBase {
  type: RoughAnnotationType;
  /** Annotate each line of inline text separately. */
  multiline?: boolean;
  /** Start drawing from the right. */
  rtl?: boolean;
}

export interface RoughAnnotation extends RoughAnnotationConfigBase {
  isShowing(): boolean;
  /** Resolves to `true` once fully drawn, or to `false` if it was hidden before the end. */
  show(): Promise<boolean>;
  /** Resolves once the strokes are gone. */
  hide(): Promise<void>;
  /** Redraws the annotation if its element moved. Only needed with `autoUpdate: false`. */
  update(): void;
  /** Unlinks the annotation from its element, for good. */
  remove(): void;
}

export interface RoughAnnotationGroup {
  /** Resolves to `true` once every annotation is fully drawn. */
  show(): Promise<boolean>;
  hide(): Promise<void>;
}
