import React from "react";
import { KEYS } from "@excalidraw/common";

import "@excalidraw/utils/test-utils";

import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { Keyboard, UI } from "./helpers/ui";
import { render } from "./test-utils";

const { h } = window;

/** A box drawn, then pushed along by the arrow keys, as someone tidying a
 * diagram does a pixel at a time. */
describe("undo after an arrow-key nudge", () => {
  let box: ReturnType<typeof UI.createElement>;
  let drawnAt: number;

  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
    box = UI.createElement("rectangle", { x: 10, y: 10, width: 40 });
    drawnAt = box.x;
  });

  describe("when the box is nudged once and the nudge is undone", () => {
    beforeEach(() => {
      Keyboard.keyPress(KEYS.ARROW_RIGHT);
      Keyboard.undo();
    });

    it("keeps the box", () => {
      expect(h.elements).toEqual([
        expect.objectContaining({ id: box.id, isDeleted: false }),
      ]);
    });

    it("puts the box back where it was drawn", () => {
      expect(API.getElement(box).x).toBe(drawnAt);
    });
  });

  describe("when the box is nudged once", () => {
    beforeEach(() => {
      Keyboard.keyPress(KEYS.ARROW_RIGHT);
    });

    it("records the nudge as its own undo step", () => {
      expect(API.getUndoStack().length).toBe(2);
    });
  });

  describe("when the nudge is undone and redone", () => {
    let nudgedTo: number;

    beforeEach(() => {
      Keyboard.keyPress(KEYS.ARROW_RIGHT);
      nudgedTo = API.getElement(box).x;
      Keyboard.undo();
      Keyboard.redo();
    });

    it("moves the box back to where the nudge left it", () => {
      expect(API.getElement(box).x).toBe(nudgedTo);
    });
  });
});
