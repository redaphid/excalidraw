import { isColorDark, isTransparent } from "./colors";

/**
 * Clips `context` to the four corners of a frame's box, `length` on a side
 * and reaching `margin` past the box to take the stroke, so the outline
 * stroked next shows only as ticks at the corners. Where the corners meet, on
 * a frame under twice `length` across, the whole outline shows.
 */
export const clipToFrameCorners = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  length: number,
  margin: number,
) => {
  const side = length + margin;
  context.beginPath();
  context.rect(x - margin, y - margin, side, side);
  context.rect(x + width - length, y - margin, side, side);
  context.rect(x - margin, y + height - length, side, side);
  context.rect(x + width - length, y + height - length, side, side);
  context.clip();
};

/**
 * The ring under a frame's name that keeps it readable over a busy board:
 * the theme's, else the paper's colour, else, on clear paper such as a
 * painted backdrop, a veil that stands off the name.
 */
export const frameNameHalo = (
  nameColor: string,
  paper: string | undefined,
  themed: string | undefined,
) =>
  themed ??
  (paper && !isTransparent(paper)
    ? paper
    : isColorDark(nameColor)
    ? "rgba(255, 255, 255, 0.8)"
    : "rgba(0, 0, 0, 0.55)");
