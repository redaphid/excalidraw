import { isFrameLikeElement } from "@excalidraw/element";

import type {
  ExcalidrawElement,
  ExcalidrawFrameLikeElement,
} from "@excalidraw/element/types";

import {
  getBackdropLayout,
  getBackdropRaster,
  loadBackdrop,
} from "../renderer/backdrop";
import { snapScrollToDevicePixels } from "../renderer/helpers";

import { createColorReader } from "./color";
import { createGlRenderer } from "./gl";
import { createGridRows } from "./gridRows";
import { getGridSizeAtZoom, getSceneLook } from "./look";
import { planFrame } from "./plan";

import type { CanvasTheme } from "../cssTheme";
import type { Viewport } from "../viewportFlight";
import type { Backdrop, GlRenderer, Outlines } from "./gl";
import type { SceneLook, SceneLookAppState } from "./look";
import type { Frame, Size } from "./plan";

/** a scene's frames, found once per elements array */
const framesIn = new WeakMap<
  readonly ExcalidrawElement[],
  readonly ExcalidrawFrameLikeElement[]
>();

const framesOf = (elements: readonly ExcalidrawElement[]) => {
  let frames = framesIn.get(elements);
  if (!frames) {
    frames = elements.filter(isFrameLikeElement);
    framesIn.set(elements, frames);
  }
  return frames;
};

/**
 * Draws the scene at any viewport on the GPU, from pictures of it: tiles, and
 * a snapshot of the static canvas (`SNAPSHOT_KEY`). What is not an element's
 * own drawing (background, backdrop, grid, frame outlines) it draws itself,
 * sharp at every viewport, as the static canvas would.
 */
export type ViewportPainter = Pick<
  GlRenderer,
  "ready" | "upload" | "drop" | "maxTexture" | "uploadMs" | "dispose"
> & {
  /** Takes on what the editor paints a scene with. Returns whether the next
   * frame differs for it. */
  setLook: (appState: SceneLookAppState, canvasTheme: CanvasTheme) => boolean;
  paint: (
    frame: Parameters<typeof planFrame>[0] & {
      /** not deleted; the same array while the scene is the same */
      elements: readonly ExcalidrawElement[];
    },
  ) => Frame;
};

/**
 * Null where the GPU can't do it: there the editor's own canvas is faster.
 */
export const createViewportPainter = (
  canvas: HTMLCanvasElement,
  opts: {
    look: Parameters<ViewportPainter["setLook"]>;
    /** the look's backdrop has decoded: the next frame differs */
    onBackdrop: () => void;
    /** use a software renderer too, for tests */
    allowSoftware?: boolean;
    /** the canvas outlives the painter: `dispose` drops the pictures and keeps
     * the GPU context for the canvas's next painter */
    keep?: boolean;
  },
): ViewportPainter | null => {
  const renderer = createGlRenderer(canvas, opts);
  if (!renderer) {
    return null;
  }
  const readColor = createColorReader();
  const gridRowsAt = createGridRows();

  let look: SceneLook;
  let lookKey = "";
  /** counts backdrops, so that the renderer knows its raster is another's */
  let backdropVersion = 0;
  let disposed = false;

  const setLook: ViewportPainter["setLook"] = (appState, canvasTheme) => {
    const next = getSceneLook(appState, canvasTheme);
    const key = JSON.stringify(next);
    if (key === lookKey) {
      return false;
    }
    const { backdrop } = next;
    if (backdrop && backdrop.image !== look?.backdrop?.image) {
      const version = ++backdropVersion;
      loadBackdrop(backdrop.image).then(() => {
        if (!disposed && version === backdropVersion) {
          opts.onBackdrop();
        }
      });
    }
    look = next;
    lookKey = key;
    return true;
  };
  setLook(...opts.look);

  const under = (viewport: Viewport, size: Size, scale: number): Backdrop => {
    const { background, backdrop, grid, gridStep } = look;
    const snapped = snapScrollToDevicePixels(viewport, scale);
    const layout =
      backdrop && getBackdropLayout(backdrop, { ...look, ...snapped }, scale);
    return {
      background: readColor(background),
      pattern: layout && {
        key: `${backdropVersion}:${layout.edge}`,
        raster: () => getBackdropRaster(backdrop!, layout.edge),
        offset: layout.offset,
        spacing: layout.spacing,
      },
      grid: grid && {
        rows: gridRowsAt(
          {
            gridSize: getGridSizeAtZoom(look, viewport.zoom),
            gridStep,
            dashed: grid.dashed,
          },
          snapped,
          size,
          scale,
        ),
        color: readColor(grid.color),
        bold: readColor(grid.boldColor),
      },
    };
  };

  const outlines = (
    elements: readonly ExcalidrawElement[],
    viewport: Viewport,
  ): Outlines | null =>
    look.frameOutline && {
      frames: framesOf(elements),
      viewport,
      width: look.frameOutline.width,
      radius: look.frameOutline.radius,
      color: readColor(look.frameOutline.color),
      magicColor: readColor(look.frameOutline.magicColor),
    };

  return {
    ready: renderer.ready,
    upload: renderer.upload,
    drop: renderer.drop,
    maxTexture: renderer.maxTexture,
    uploadMs: renderer.uploadMs,
    dispose: () => {
      disposed = true;
      renderer.dispose();
    },
    setLook,
    paint: ({ elements, ...frame }) => {
      const planned = planFrame(frame);
      renderer.draw(
        planned.layers,
        planned.size,
        frame.scale,
        under(frame.viewport, planned.size, frame.scale),
        outlines(elements, frame.viewport),
      );
      return planned;
    },
  };
};
