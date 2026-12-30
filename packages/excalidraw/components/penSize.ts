import { FREEDRAW_STROKE_WIDTH_RANGE } from "@excalidraw/common";
import { clamp } from "@excalidraw/math";

export const PEN_SIZE_SLIDER_MAX = 100;

const { min, max } = FREEDRAW_STROKE_WIDTH_RANGE;
const span = Math.log(max / min);

export const penSizeFromSlider = (position: number) =>
  min * Math.exp((span * position) / PEN_SIZE_SLIDER_MAX);

export const sliderFromPenSize = (width: number) =>
  clamp(
    (PEN_SIZE_SLIDER_MAX * Math.log(width / min)) / span,
    0,
    PEN_SIZE_SLIDER_MAX,
  );

/** the pens the keys reach, a hairline to a marker; the presets go finer */
const PEN_KEY_MIN = 0.25;
const PEN_KEY_MAX = 12;

/**
 * The pen width after a press of `[` or `]`, half an octave finer or broader,
 * and null for any other key. A pen already past an end stays where it is.
 */
export const penSizeAfterKey = (
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">,
  width: number,
): number | null => {
  const factor = { "[": Math.SQRT1_2, "]": Math.SQRT2 }[event.key];
  if (!factor || event.ctrlKey || event.metaKey || event.altKey) {
    return null;
  }
  return clamp(
    width * factor,
    Math.min(width, PEN_KEY_MIN),
    Math.max(width, PEN_KEY_MAX),
  );
};
