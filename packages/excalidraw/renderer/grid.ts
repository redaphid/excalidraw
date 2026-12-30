import { applyDarkModeFilter, THEME } from "@excalidraw/common";

import type { StaticCanvasRenderConfig } from "../scene/types";
import type { Zoom } from "../types";

const GridLineColor = {
  [THEME.LIGHT]: {
    bold: "#dddddd",
    regular: "#e5e5e5",
  },
  [THEME.DARK]: {
    bold: applyDarkModeFilter("#dddddd"),
    regular: applyDarkModeFilter("#e5e5e5"),
  },
} as const;

/** upstream's smallest zoom, under which the grid nests instead of shrinking */
const GRID_NESTING_ZOOM = 0.1;

export type GridLineStyle = "bold" | "regular";

export type GridLook = {
  color: string;
  boldColor: string;
  /** whether regular lines are dashed */
  dashed: boolean;
};

export const getGridLook = (
  theme: StaticCanvasRenderConfig["theme"],
  canvasTheme: StaticCanvasRenderConfig["canvasTheme"],
): GridLook => ({
  color: canvasTheme?.gridColor ?? GridLineColor[theme].regular,
  boldColor: canvasTheme?.gridBoldColor ?? GridLineColor[theme].bold,
  dashed: canvasTheme?.gridStyle !== "solid",
});

/**
 * The grid at one zoom, in scene units, for whatever draws it: `lines` visits
 * each line across an axis, in the order to paint them, and `lineDash` is how
 * regular ones break up along the other.
 */
export const getGridAt = (
  {
    gridSize: size,
    gridStep,
  }: {
    /** grid cell size in scene units */
    gridSize: number;
    /** setting to 1 will disable bold lines */
    gridStep: number;
  },
  zoom: number,
  /** device pixels per CSS pixel */
  scale: number,
) => {
  // Zoomed out past upstream's 10%, drawing every line would visit millions
  // a frame. The grid repeats how it looks at 10% instead, a step coarser
  // each time the zoom falls by a step. Over each step, the lines the coarser
  // grid drops or draws in another style cross-fade into it, so nothing pops.
  // At 10% and over, `fade` is 0 and this is upstream's grid.
  const base = Math.max(gridStep, 2);
  const nesting = Math.max(
    0,
    Math.log(GRID_NESTING_ZOOM / zoom) / Math.log(base),
  );
  const level = Math.floor(nesting);
  const fade = nesting - level;
  const actualGridSize = size * Math.max(zoom, GRID_NESTING_ZOOM);
  const gridSize = size * base ** level;

  // scene units → device pixels
  const devicePixels = zoom * scale;

  // A line at least a device pixel wide is drawn a whole number of device
  // pixels wide and centered to cover them exactly — on the half pixel when
  // the count is odd. Straddling a pixel boundary renders it as two lighter
  // pixels, which is how the grid looked at every zoom but 100%. Thinner
  // lines (zoomed far out) keep their sub-pixel width: their lightness is
  // the point.
  const snap = (position: number, maxWidthInCssPixels: number) => {
    // a line is `min(1 / zoom, max)` scene units wide; computed straight in
    // device pixels, so `(1 / zoom) × zoom` never lands just under 1
    // (and kept at 10%'s past it, so a nested grid looks like 10%'s)
    const width = Math.min(
      scale,
      maxWidthInCssPixels * Math.max(zoom, GRID_NESTING_ZOOM) * scale,
    );
    if (width < 1) {
      return { position, lineWidth: width / devicePixels };
    }
    const wholeWidth = Math.round(width);
    const center = wholeWidth % 2 ? 0.5 : 0;
    return {
      position:
        (Math.round(position * devicePixels - center) + center) / devicePixels,
      lineWidth: wholeWidth / devicePixels,
    };
  };

  // don't render regular lines when zoomed out and they're barely visible
  const styleOf = (index: number): GridLineStyle | null =>
    gridStep > 1 && index % gridStep === 0
      ? "bold"
      : actualGridSize < 10
      ? null
      : "regular";

  // Past 10% with regular lines hidden, only every step's line can show, so
  // `lines` visits only those (upstream's visit every line, at most 10x10
  // as many as it draws)
  const stride =
    nesting > 0 && actualGridSize < 10 ? gridSize * gridStep : gridSize;

  /** where the grid begins, before the canvas's edge, in scene units */
  const start = (scroll: number) => (scroll % gridSize) - gridSize;

  const spaceWidth = 1 / zoom;
  const regularWidth = snap(0, 1).lineWidth;

  return {
    gridSize,
    start,
    lines: (
      scroll: number,
      /** the canvas's size along this axis, in scene units */
      length: number,
      draw: (
        style: GridLineStyle,
        alpha: number,
        position: number,
        lineWidth: number,
      ) => void,
    ) => {
      const end = start(scroll) + length + gridSize * 2;
      const paint = (style: GridLineStyle, alpha: number, at: number) => {
        const { position, lineWidth } = snap(at, style === "bold" ? 4 : 1);
        draw(style, alpha, position, lineWidth);
      };
      for (let at = (scroll % stride) - stride; at < end; at += stride) {
        const index = Math.round((at - scroll) / gridSize);
        // the line as this grid draws it and as the next coarser one does
        const style = styleOf(index);
        const coarser = !fade
          ? style
          : index % base === 0
          ? styleOf(index / base)
          : null;
        for (const each of ["regular", "bold"] as const) {
          const alpha =
            (style === each ? 1 - fade : 0) + (coarser === each ? fade : 0);
          if (alpha) {
            paint(each, style === coarser ? 1 : alpha, at);
          }
        }
      }
    },
    /** a regular line's dash and the gap after it, from a cell before `start` */
    lineDash: [regularWidth * 3, spaceWidth + (regularWidth + spaceWidth)],
  };
};

export const strokeGrid = (
  context: CanvasRenderingContext2D,
  /** grid cell pixel size */
  gridSize: number,
  /** setting to 1 will disble bold lines */
  gridStep: number,
  scrollX: number,
  scrollY: number,
  zoom: Zoom,
  theme: StaticCanvasRenderConfig["theme"],
  width: number,
  height: number,
  scale: number,
  canvasTheme: StaticCanvasRenderConfig["canvasTheme"],
) => {
  const { color, boldColor, dashed } = getGridLook(theme, canvasTheme);
  const grid = getGridAt({ gridSize, gridStep }, zoom.value, scale);
  const offsetX = grid.start(scrollX);
  const offsetY = grid.start(scrollY);

  context.save();

  const strokeLine =
    (vertical: boolean) =>
    (
      style: GridLineStyle,
      alpha: number,
      position: number,
      lineWidth: number,
    ) => {
      context.lineWidth = lineWidth;
      context.beginPath();
      context.setLineDash(style === "bold" || !dashed ? [] : grid.lineDash);
      context.strokeStyle = style === "bold" ? boldColor : color;
      context.globalAlpha = alpha;
      if (vertical) {
        context.moveTo(position, offsetY - grid.gridSize);
        context.lineTo(
          position,
          Math.ceil(offsetY + height + grid.gridSize * 2),
        );
      } else {
        context.moveTo(offsetX - grid.gridSize, position);
        context.lineTo(
          Math.ceil(offsetX + width + grid.gridSize * 2),
          position,
        );
      }
      context.stroke();
    };

  grid.lines(scrollX, width, strokeLine(true));
  grid.lines(scrollY, height, strokeLine(false));
  context.restore();
};
