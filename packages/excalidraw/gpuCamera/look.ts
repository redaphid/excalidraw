import { getAuthoringScale, getFrameOutline } from "@excalidraw/element";
import { getGridSizeAtScale } from "@excalidraw/common";

import { getThemeCanvasBackground, themeDrawsGrid } from "../cssTheme";
import { getBackdrop } from "../renderer/backdrop";
import { getGridLook } from "../renderer/grid";
import { getBackgroundPaint } from "../renderer/helpers";

import type { CanvasTheme } from "../cssTheme";
import type { Backdrop } from "../renderer/backdrop";
import type { GridLook } from "../renderer/grid";
import type { AppState } from "../types";

export type SceneLookAppState = Pick<
  AppState,
  | "theme"
  | "viewBackgroundColor"
  | "viewBackgroundColorPicked"
  | "gridSize"
  | "gridStep"
  | "authoringUnits"
  | "frameRendering"
>;

/**
 * Everything the editor's canvas shows that is not an element's own drawing,
 * at any viewport: what lies under the elements, and how frames are outlined.
 */
export type SceneLook = {
  background: string;
  backdrop: Backdrop | null;
  gridSize: number;
  gridStep: number;
  authoringUnits: AppState["authoringUnits"];
  grid: GridLook | null;
  frameOutline: ReturnType<typeof getFrameOutline> | null;
};

/** The color the editor's canvas paints under a scene. */
export const getSceneBackground = (
  appState: Pick<
    AppState,
    "theme" | "viewBackgroundColor" | "viewBackgroundColorPicked"
  >,
  canvasTheme: CanvasTheme,
) =>
  getBackgroundPaint(
    appState.viewBackgroundColor,
    getThemeCanvasBackground(appState, canvasTheme),
    canvasTheme.mode ?? appState.theme,
  );

export const getSceneLook = (
  appState: SceneLookAppState,
  canvasTheme: CanvasTheme,
): SceneLook => {
  const theme = canvasTheme.mode ?? appState.theme;
  const { gridSize, gridStep, authoringUnits, frameRendering } = appState;
  return {
    background: getSceneBackground(appState, canvasTheme),
    backdrop: getBackdrop(canvasTheme, appState),
    gridSize,
    gridStep,
    authoringUnits,
    grid: themeDrawsGrid(canvasTheme) ? getGridLook(theme, canvasTheme) : null,
    frameOutline:
      frameRendering.enabled && frameRendering.outline
        ? getFrameOutline(theme, canvasTheme)
        : null,
  };
};

/** The grid cell drawn at this zoom, in scene units. */
export const getGridSizeAtZoom = (
  {
    gridSize,
    gridStep,
    authoringUnits,
  }: Pick<AppState, "gridSize" | "gridStep" | "authoringUnits">,
  zoom: AppState["zoom"],
) =>
  getGridSizeAtScale(
    gridSize,
    gridStep,
    getAuthoringScale({ authoringUnits, zoom }),
  );
