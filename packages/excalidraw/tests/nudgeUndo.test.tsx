import React from "react";
import { KEYS } from "@excalidraw/common";
import { CaptureUpdateAction, newElementWith } from "@excalidraw/element";

import "@excalidraw/utils/test-utils";

import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { Keyboard, UI } from "./helpers/ui";
import { act, fireEvent, render } from "./test-utils";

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

/** An arrow key held down, as when pushing a box across a frame: the
 * keyboard repeats the key many times before it comes up once. */
describe("undo after a held arrow key", () => {
  let box: ReturnType<typeof UI.createElement>;
  let drawnAt: number;
  let stepsBefore: number;

  const hold = (key: string, repeats: number) => {
    fireEvent.keyDown(document, { key });
    for (let i = 0; i < repeats; i++) {
      fireEvent.keyDown(document, { key, repeat: true });
    }
    fireEvent.keyUp(document, { key });
  };

  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
    box = UI.createElement("rectangle", { x: 10, y: 10, width: 40 });
    drawnAt = box.x;
    stepsBefore = API.getUndoStack().length;
    hold(KEYS.ARROW_RIGHT, 20);
  });

  it("moves the box once per repeat", () => {
    expect(API.getElement(box).x).toBe(drawnAt + 21);
  });

  it("records the whole hold as one undo step", () => {
    expect(API.getUndoStack().length).toBe(stepsBefore + 1);
  });

  describe("when the hold is undone", () => {
    beforeEach(() => {
      Keyboard.undo();
    });

    it("puts the box back where it was drawn", () => {
      expect(API.getElement(box).x).toBe(drawnAt);
    });

    it("keeps the box", () => {
      expect(API.getElement(box).isDeleted).toBe(false);
    });
  });
});

/** The window loses focus while the key is down, so it never comes up. */
describe("undo after a nudge cut off by the window losing focus", () => {
  let box: ReturnType<typeof UI.createElement>;
  let drawnAt: number;

  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
    box = UI.createElement("rectangle", { x: 10, y: 10, width: 40 });
    drawnAt = box.x;
    fireEvent.keyDown(document, { key: KEYS.ARROW_RIGHT });
    act(() => {
      window.dispatchEvent(new Event("blur"));
    });
    Keyboard.undo();
  });

  it("puts the box back where it was drawn", () => {
    expect(API.getElement(box).x).toBe(drawnAt);
  });

  it("keeps the box", () => {
    expect(API.getElement(box).isDeleted).toBe(false);
  });
});

/** A fast hand presses Ctrl+Z before the arrow key is quite up. */
describe("undo pressed while the arrow key is still down", () => {
  let box: ReturnType<typeof UI.createElement>;
  let drawnAt: number;

  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
    box = UI.createElement("rectangle", { x: 10, y: 10, width: 40 });
    drawnAt = box.x;
    Keyboard.keyDown(KEYS.ARROW_RIGHT);
    fireEvent.keyDown(document, { key: KEYS.ARROW_RIGHT, repeat: true });
    Keyboard.undo();
    Keyboard.keyUp(KEYS.ARROW_RIGHT);
  });

  it("keeps the box", () => {
    expect(API.getElement(box).isDeleted).toBe(false);
  });

  it("puts the box back where it was drawn", () => {
    expect(API.getElement(box).x).toBe(drawnAt);
  });
});

/** The arrow key comes up unseen (macOS sends no keyup for it while Cmd is
 * held), and a later change is made. */
describe("a nudge whose key-up never comes, then a colour change", () => {
  let box: ReturnType<typeof UI.createElement>;
  let drawnAt: number;

  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
    box = UI.createElement("rectangle", { x: 10, y: 10, width: 40 });
    drawnAt = box.x;
    Keyboard.keyDown(KEYS.ARROW_RIGHT);
    Keyboard.keyUp("Meta");
    act(() => {
      API.updateScene({
        elements: h.elements.map((each) =>
          newElementWith(each, { strokeColor: "#e03131" }),
        ),
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    });
    Keyboard.undo();
  });

  it("undoes only the colour change", () => {
    expect(API.getElement(box)).toEqual(
      expect.objectContaining({ x: drawnAt + 1, strokeColor: "#1e1e1e" }),
    );
  });
});
