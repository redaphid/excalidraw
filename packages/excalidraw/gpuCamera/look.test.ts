import { applyDarkModeFilter, FRAME_STYLE } from "@excalidraw/common";

import { getDefaultAppState } from "../appState";

import { getGridSizeAtZoom, getSceneBackground, getSceneLook } from "./look";

import type { NormalizedZoomValue } from "../types";

const appState = getDefaultAppState();

describe("the color under a scene", () => {
  const picked = {
    ...appState,
    viewBackgroundColor: "#fdf8f6",
    viewBackgroundColorPicked: true,
  };

  it("is the one picked, dark-filtered in the dark, whatever the theme sets", () => {
    const theme = { background: "#9bbc0f" };
    expect(getSceneBackground(picked, theme)).toBe("#fdf8f6");
    expect(getSceneBackground({ ...picked, theme: "dark" }, theme)).toBe(
      applyDarkModeFilter("#fdf8f6"),
    );
  });

  it("is the theme's as given while nobody picked one", () => {
    expect(
      getSceneBackground(
        { ...appState, theme: "dark" },
        { background: "#050a06" },
      ),
    ).toBe("#050a06");
  });

  it("follows the mode a theme paints the canvas in", () => {
    expect(getSceneBackground(picked, { mode: "dark" })).toBe(
      applyDarkModeFilter("#fdf8f6"),
    );
  });
});

describe("a scene's look", () => {
  it("has a grid only when the theme draws one", () => {
    expect(getSceneLook(appState, {}).grid).toBeNull();
    expect(
      getSceneLook(appState, { gridColor: "teal", gridStyle: "solid" }).grid,
    ).toMatchObject({ color: "teal", dashed: false });
    expect(
      getSceneLook({ ...appState, theme: "dark" }, { gridBoldColor: "#456789" })
        .grid,
    ).toEqual({
      color: applyDarkModeFilter("#e5e5e5"),
      boldColor: "#456789",
      dashed: true,
    });
  });

  it("outlines frames as the canvas does, unless frames are hidden", () => {
    expect(getSceneLook(appState, { frameWidth: 3 }).frameOutline).toEqual({
      width: 3,
      radius: FRAME_STYLE.radius,
      color: FRAME_STYLE.outlineColor,
      magicColor: FRAME_STYLE.magicStrokeColor,
    });
    const hidden = { ...appState.frameRendering, outline: false };
    expect(
      getSceneLook({ ...appState, frameRendering: hidden }, {}).frameOutline,
    ).toBeNull();
  });
});

describe("the grid's cell at a zoom", () => {
  it("steps with the zoom only when things are sized in screen units", () => {
    const zoom = { value: 0.25 as NormalizedZoomValue };
    const grid = { gridSize: 20, gridStep: 5 };
    expect(getGridSizeAtZoom({ ...grid, authoringUnits: "scene" }, zoom)).toBe(
      20,
    );
    expect(getGridSizeAtZoom({ ...grid, authoringUnits: "screen" }, zoom)).toBe(
      100,
    );
  });
});
