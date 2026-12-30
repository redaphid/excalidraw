import { fireEvent, queryByTestId } from "@testing-library/react";

import type { ExcalidrawFreeDrawElement } from "@excalidraw/element/types";

import { Excalidraw } from "../../index";
import { API } from "../../tests/helpers/api";
import { GlobalTestState, act, render } from "../../tests/test-utils";

const { h } = window;

const ring = () => queryByTestId(document.body, "radial-palette");

const canvas = () => GlobalTestState.interactiveCanvas;

type Init = {
  pointerId?: number;
  pointerType?: "touch" | "pen" | "mouse";
  button?: number;
  buttons?: number;
};

const down = (x: number, y: number, init: Init = {}) =>
  fireEvent.pointerDown(canvas(), {
    pointerId: 1,
    pointerType: "touch",
    button: 0,
    buttons: 1,
    clientX: x,
    clientY: y,
    ...init,
  });

const move = (x: number, y: number, init: Init = {}) =>
  fireEvent.pointerMove(canvas(), {
    pointerId: 1,
    pointerType: "touch",
    buttons: 1,
    clientX: x,
    clientY: y,
    ...init,
  });

const up = (x: number, y: number, init: Init = {}) =>
  fireEvent.pointerUp(canvas(), {
    pointerId: 1,
    pointerType: "touch",
    button: 0,
    buttons: 0,
    clientX: x,
    clientY: y,
    ...init,
  });

const ringCenter = () => {
  const { left, top, width, height } = ring()!.style;
  return {
    x: parseFloat(left) + parseFloat(width) / 2,
    y: parseFloat(top) + parseFloat(height) / 2,
  };
};

describe("opening the radial palette from the canvas", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  afterEach(async () => {
    // the editor tracks pointers across renders: lift every one a test left
    // down, or the next test starts mid-pinch
    if (h.app) {
      for (const pointerId of [1, 2, 7]) {
        up(0, 0, { pointerId });
      }
    }
    vi.useRealTimers();
    await act(async () => {});
  });

  describe("with the palette on", () => {
    beforeEach(async () => {
      await render(<Excalidraw radialPalette />);
      API.setAppState({ width: 1000, height: 800 });
    });

    describe("when a pen touches down with its barrel button held", () => {
      beforeEach(() => {
        act(() => h.app.setActiveTool({ type: "freedraw" }));
        down(250, 200, {
          pointerType: "pen",
          pointerId: 7,
          button: 2,
          buttons: 2,
        });
      });

      it("opens the ring at the pen tip, at once", () => {
        expect(ringCenter()).toEqual({ x: 250, y: 200 });
      });

      it("draws nothing and pans nothing", () => {
        expect(h.elements).toEqual([]);
        expect(h.app.pan.isActive()).toBe(false);
      });
    });

    describe("when a pen's barrel button is pressed mid-stroke", () => {
      const pen = { pointerType: "pen", pointerId: 7 } as const;
      let undoDepth: number;

      beforeEach(() => {
        act(() => h.app.setActiveTool({ type: "freedraw" }));
        undoDepth = API.getUndoStack().length;
        down(250, 200, { ...pen, buttons: 1 });
        move(270, 210, { ...pen, buttons: 1 });
        move(290, 220, { ...pen, buttons: 1 });
        // the barrel goes down
        move(290, 220, { ...pen, buttons: 3 });
      });

      it("opens the ring", () => {
        expect(ring()).not.toBeNull();
      });

      it("keeps the stroke drawn so far, without the flick after it", () => {
        move(400, 400, { ...pen, buttons: 3 });
        up(400, 400, { ...pen, buttons: 0 });
        const strokes = h.elements.filter((element) => !element.isDeleted);
        expect(strokes).toHaveLength(1);
        const [stroke] = strokes;
        expect(stroke.type).toBe("freedraw");
        expect(stroke.x + stroke.width).toBeLessThanOrEqual(291);
        expect(stroke.y + stroke.height).toBeLessThanOrEqual(221);
        expect(API.getUndoStack().length).toBe(undoDepth + 1);
      });
    });

    describe("when a finger draws a short stroke and lifts early", () => {
      beforeEach(() => {
        act(() => h.app.setActiveTool({ type: "freedraw" }));
        down(400, 300);
        move(402, 301);
        move(404, 303);
        move(406, 306);
        up(406, 306);
      });

      it("keeps every point the finger drew", () => {
        const [stroke] = h.elements;
        expect(stroke.type).toBe("freedraw");
        expect(
          (stroke as ExcalidrawFreeDrawElement).points.length,
        ).toBeGreaterThanOrEqual(4);
        expect(ring()).toBeNull();
      });
    });

    describe("when a hovering pen's barrel button is pressed", () => {
      beforeEach(() => {
        move(250, 200, { pointerType: "pen", pointerId: 7, buttons: 0 });
        move(252, 200, { pointerType: "pen", pointerId: 7, buttons: 2 });
      });

      it("opens the ring at the pen", () => {
        expect(ringCenter()).toEqual({ x: 252, y: 200 });
      });
    });

    describe("when a pen's barrel button sends a context menu event", () => {
      beforeEach(() => {
        // Chromium sends a pen's context menu as a PointerEvent
        fireEvent(
          canvas(),
          new window.PointerEvent("contextmenu", {
            bubbles: true,
            cancelable: true,
            pointerType: "pen",
            button: 2,
            clientX: 250,
            clientY: 200,
          }),
        );
      });

      it("opens the ring there instead of the context menu", () => {
        expect(ringCenter()).toEqual({ x: 250, y: 200 });
        expect(h.state.contextMenu).toBeNull();
      });
    });

    describe("when a mouse is right-clicked", () => {
      beforeEach(() => {
        fireEvent.contextMenu(canvas(), {
          button: 2,
          clientX: 250,
          clientY: 200,
        });
      });

      it("opens the context menu as before", () => {
        expect(ring()).toBeNull();
        expect(h.state.contextMenu).not.toBeNull();
      });
    });
  });
});
