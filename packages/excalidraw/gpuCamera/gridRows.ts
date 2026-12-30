import { getGridAt } from "../renderer/grid";

import type { Viewport } from "../viewportFlight";

/**
 * The grid along one axis, four bytes per device pixel, 0 to 255: how much of
 * the pixel a regular line covers, how much a bold one does, and how much of
 * it the regular lines running along this axis show between their dashes.
 */
export type GridRows = { x: Uint8Array; y: Uint8Array };

export type Grid = { gridSize: number; gridStep: number; dashed: boolean };

const overlap = (a0: number, a1: number, b0: number, b1: number) =>
  Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

const createRow = (
  grid: Grid,
  zoom: number,
  scroll: number,
  pixels: number,
  scale: number,
) => {
  const { start, gridSize, lines, lineDash } = getGridAt(grid, zoom, scale);
  const devicePixels = zoom * scale;
  const cover = new Float32Array(pixels * 4);
  lines(scroll, pixels / devicePixels, (style, alpha, position, lineWidth) => {
    const from = (position - lineWidth / 2) * devicePixels;
    const to = (position + lineWidth / 2) * devicePixels;
    const channel = style === "bold" ? 1 : 0;
    for (let i = Math.max(0, Math.floor(from)); i < Math.min(pixels, to); i++) {
      const at = i * 4 + channel;
      cover[at] =
        1 - (1 - cover[at]) * (1 - alpha * overlap(i, i + 1, from, to));
    }
  });
  const [dash, gap] = lineDash.map((length) => length * devicePixels);
  const period = dash + gap;
  const dashesFrom = (start(scroll) - gridSize) * devicePixels;
  for (let i = 0; i < pixels; i++) {
    const at = (((i - dashesFrom) % period) + period) % period;
    cover[i * 4 + 2] = grid.dashed
      ? overlap(at, at + 1, 0, dash) +
        overlap(at, at + 1, period, period + dash)
      : 1;
  }
  return Uint8Array.from(cover, (value) => Math.round(value * 255));
};

/**
 * Makes the rows a shader draws `strokeGrid`'s grid from. Each axis's last row
 * is kept: a pan along one axis reuses the other's, and a still viewport both.
 * The rows are shared, so don't change them.
 */
export const createGridRows = () => {
  const kept: { [axis in "x" | "y"]?: { key: string; row: Uint8Array } } = {};
  const rowOf = (
    axis: "x" | "y",
    ...args: Parameters<typeof createRow>
  ): Uint8Array => {
    const [{ gridSize, gridStep, dashed }, ...rest] = args;
    const key = [gridSize, gridStep, dashed, ...rest].join(" ");
    if (kept[axis]?.key !== key) {
      kept[axis] = { key, row: createRow(...args) };
    }
    return kept[axis]!.row;
  };
  return (
    grid: Grid,
    /** snapped to device pixels, as `snapScrollToDevicePixels` does */
    { scrollX, scrollY, zoom }: Viewport,
    /** device pixels */
    size: { width: number; height: number },
    scale: number,
  ): GridRows => ({
    x: rowOf("x", grid, zoom.value, scrollX, size.width, scale),
    y: rowOf("y", grid, zoom.value, scrollY, size.height, scale),
  });
};
