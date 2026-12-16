import { getSizeFromPoints } from "@excalidraw/common";
import {
  getBoundsFromPoints,
  getElementAbsoluteCoords,
} from "@excalidraw/element";

import type { ExcalidrawFreeDrawElement } from "@excalidraw/element/types";

import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { Pointer, UI } from "./helpers/ui";
import { act, render } from "./test-utils";

const { h } = window;

describe("freedraw stroke size while drawing", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it("matches a rescan of every point on each move", () => {
    API.setAppState({ currentItemStrokeVariability: "variable" });
    UI.clickTool("freedraw");
    const mouse = new Pointer("mouse");
    // drifts down and left past where it started, then back up beyond it,
    // so every side of the bounds moves at some point
    mouse.downAt(300, 300);
    let x = 300;
    let y = 300;
    for (let i = 0; i < 400; i++) {
      x += Math.cos(i / 25) * 6 - 1;
      y += Math.sin(i / 17) * 5 + (i < 200 ? 1 : -2);
      mouse.moveTo(x, y);
      const stroke = h.state.newElement as ExcalidrawFreeDrawElement;
      const { width, height } = getSizeFromPoints(stroke.points);
      expect(stroke.width).toBe(width);
      expect(stroke.height).toBe(height);
      const [minX, minY, maxX, maxY] = getBoundsFromPoints(stroke.points);
      expect(getElementAbsoluteCoords(stroke, new Map()).slice(0, 4)).toEqual([
        minX + stroke.x,
        minY + stroke.y,
        maxX + stroke.x,
        maxY + stroke.y,
      ]);
    }
    mouse.upAt(x, y);

    const stroke = h.elements[0] as ExcalidrawFreeDrawElement;
    expect(stroke.points.length).toBeGreaterThan(400);
    expect({ width: stroke.width, height: stroke.height }).toEqual(
      getSizeFromPoints(stroke.points),
    );
  });
});
