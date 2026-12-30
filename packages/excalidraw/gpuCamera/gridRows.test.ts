import { strokeGrid } from "../renderer/grid";
import { snapScrollToDevicePixels } from "../renderer/helpers";

import { createGridRows } from "./gridRows";

import type { NormalizedZoomValue } from "../types";
import type { Viewport } from "../viewportFlight";
import type { Grid } from "./gridRows";

const paper: Grid = { gridSize: 20, gridStep: 5, dashed: false };
const size = { width: 200, height: 120 };

const at = (zoom: number, scrollX = 0, scrollY = 0): Viewport => ({
  scrollX,
  scrollY,
  zoom: { value: zoom as NormalizedZoomValue },
});

/** [regular, bold, dash] of `count` pixels */
const texels = (row: Uint8Array, from: number, count: number) =>
  Array.from({ length: count }, (_, i) => [
    ...row.subarray((from + i) * 4, (from + i) * 4 + 3),
  ]);

/**
 * What `strokeGrid` paints, as rows: it strokes on a canvas that notes how
 * much of each pixel every line covers.
 */
const strokedRows = (grid: Grid, viewport: Viewport, scale: number) => {
  const devicePixels = viewport.zoom.value * scale;
  const cover = {
    x: Array.from({ length: size.width }, () => [0, 0]),
    y: Array.from({ length: size.height }, () => [0, 0]),
  };
  let from = [0, 0];
  let to = [0, 0];
  const context = {
    lineWidth: 0,
    strokeStyle: "",
    globalAlpha: 1,
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    setLineDash: () => {},
    moveTo: (...point: number[]) => (from = point),
    lineTo: (...point: number[]) => (to = point),
    stroke: () => {
      const vertical = from[0] === to[0];
      const center = (vertical ? from[0] : from[1]) * devicePixels;
      const half = (context.lineWidth * devicePixels) / 2;
      const channel = context.strokeStyle === "bold" ? 1 : 0;
      for (const [i, pixel] of cover[vertical ? "x" : "y"].entries()) {
        const covered = Math.max(
          0,
          Math.min(i + 1, center + half) - Math.max(i, center - half),
        );
        pixel[channel] =
          1 - (1 - pixel[channel]) * (1 - covered * context.globalAlpha);
      }
    },
  };
  strokeGrid(
    context as unknown as CanvasRenderingContext2D,
    grid.gridSize,
    grid.gridStep,
    viewport.scrollX,
    viewport.scrollY,
    viewport.zoom,
    "light",
    size.width / devicePixels,
    size.height / devicePixels,
    scale,
    { gridColor: "regular", gridBoldColor: "bold", gridStyle: "solid" },
  );
  const bytes = (row: number[][]) =>
    row.map((pixel) => pixel.map((value) => Math.round(value * 255)));
  return { x: bytes(cover.x), y: bytes(cover.y) };
};

describe("the grid's rows for a shader", () => {
  let gridRows: ReturnType<typeof createGridRows>;

  beforeEach(() => {
    gridRows = createGridRows();
  });

  // 3e-2 and 1.7e-3 lie between two steps of the nested grid, where it fades
  it.each([
    [1, 0, 0, 1],
    [1, 0, 0, 2],
    [2.37, 13.3, -7.1, 2.625],
    [0.4, 5, 5, 1],
    [0.1, 0, 0, 1],
    [3e-2, 400, -90, 1],
    [1.7e-3, 0, 0, 3],
    [1.7e-3, 12_345.6, -789.1, 1],
    [1e6, -1234.5678, 3, 2],
  ])(
    "cover what the canvas strokes at zoom %f, scroll %f %f, scale %f",
    (zoom, scrollX, scrollY, scale) => {
      const viewport = snapScrollToDevicePixels(
        at(zoom, scrollX, scrollY),
        scale,
      );
      const rows = gridRows(paper, viewport, size, scale);
      const stroked = strokedRows(paper, viewport, scale);
      for (const axis of ["x", "y"] as const) {
        const row = texels(rows[axis], 0, stroked[axis].length);
        expect(row.map(([regular, bold]) => [regular, bold])).toEqual(
          stroked[axis],
        );
      }
    },
  );

  it("has a regular line every cell and a bold one every step", () => {
    const { x } = gridRows(paper, at(1), size, 1);
    expect(texels(x, 0, 2)).toEqual([
      [0, 255, 255],
      [0, 0, 255],
    ]);
    expect(texels(x, 19, 3)).toEqual([
      [0, 0, 255],
      [255, 0, 255],
      [0, 0, 255],
    ]);
    expect(texels(x, 100, 1)).toEqual([[0, 255, 255]]);
  });

  it("dashes regular lines from a cell before the canvas", () => {
    const { y } = gridRows({ ...paper, dashed: true }, at(1), size, 1);
    expect(texels(y, 0, 6).map(([, , dash]) => dash)).toEqual([
      0, 0, 255, 255, 255, 0,
    ]);
  });

  it("keeps the row a pan along the other axis leaves alone", () => {
    const before = gridRows(paper, at(1, 0, 7), size, 1);
    const after = gridRows(paper, at(1, 13, 7), size, 1);
    expect(after.y).toBe(before.y);
    expect(after.x).not.toEqual(before.x);
  });

  it("makes new rows for another zoom, size or grid", () => {
    const { x } = gridRows(paper, at(1), size, 1);
    expect(gridRows(paper, at(2), size, 1).x).not.toEqual(x);
    expect(gridRows({ ...paper, gridStep: 2 }, at(1), size, 1).x).not.toEqual(
      x,
    );
    expect(gridRows(paper, at(1), { ...size, width: 90 }, 1).x).toHaveLength(
      90 * 4,
    );
  });
});
