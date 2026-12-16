import React from "react";
import { vi } from "vitest";

import { fireEvent } from "@testing-library/react";

import { Excalidraw } from "../index";

import { getTextEditor } from "./queries/dom";
import { API } from "./helpers/api";
import { Pointer, UI } from "./helpers/ui";
import {
  act,
  GlobalTestState,
  mockBoundingClientRect,
  render,
  restoreOriginalGetBoundingClientRect,
  waitFor,
} from "./test-utils";

const { h } = window;

const container = () =>
  document.querySelector<HTMLElement>(".excalidraw-container")!;

// a hardware keyboard sends its keys to whatever holds focus, so the test
// does the same instead of firing on `document`
const pressOnFocused = (key: string, modifiers: { shiftKey?: boolean } = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key,
    ctrlKey: true,
    ...modifiers,
  });

const liveElements = () => h.elements.filter((element) => !element.isDeleted);

/** a finger drags across the canvas and lifts */
const fingerStroke = (pointerId: number) => {
  const finger = new Pointer("touch", pointerId);
  finger.downAt(40, 40);
  finger.moveTo(60, 50);
  finger.moveTo(80, 70);
  finger.upAt();
};

// not `handleKeyboardGlobally`: like the playground, the editor only hears
// keys that reach its own container
describe("a tablet with a keyboard docked", () => {
  beforeEach(async () => {
    mockBoundingClientRect({
      width: 1200,
      height: 1000,
      x: 0,
      left: 0,
      y: 0,
      top: 0,
      right: 1200,
      bottom: 1000,
    });
    await render(<Excalidraw />);
    await waitFor(() => expect(h.state.width).toBe(1200));
    (document.activeElement as HTMLElement | null)?.blur?.();
  });

  afterEach(() => {
    restoreOriginalGetBoundingClientRect();
  });

  it("a finger's first touch hands the keyboard to the editor", () => {
    expect(document.activeElement).toBe(document.body);

    const finger = new Pointer("touch", 21);
    finger.downAt(40, 40);
    const focused = document.activeElement;
    finger.upAt();

    expect(focused).toBe(container());
  });

  it.each(["rectangle", "ellipse", "diamond"] as const)(
    "Ctrl+Z takes back a %s drawn with a finger, and Ctrl+Shift+Z gives it back",
    (tool) => {
      React.act(() => h.app.setActiveTool({ type: tool }));
      fingerStroke(22);
      expect(liveElements()).toHaveLength(1);

      pressOnFocused("z");
      expect(liveElements()).toHaveLength(0);

      pressOnFocused("z", { shiftKey: true });
      expect(liveElements()).toHaveLength(1);
    },
  );

  it("a touch while a word is half-typed leaves the caret where it is", async () => {
    UI.clickTool("text");
    new Pointer("mouse").clickAt(60, 60);
    const editor = await getTextEditor();
    editor.focus();
    await waitFor(() => expect(document.activeElement).toBe(editor));

    const finger = new Pointer("touch", 23);
    finger.downAt(120, 120);
    const focused = document.activeElement;
    finger.upAt();

    expect(focused).toBe(editor);
  });

  it("a touch on a frame's name field is left to the field", async () => {
    const frame = API.createElement({
      type: "frame",
      id: "frame-the-tip-of-it",
      x: 20,
      y: 40,
      width: 160,
      height: 100,
    });
    act(() => {
      API.setElements([frame]);
      API.updateElement(frame, { name: "Tip of it" });
    });
    act(() => h.setState({ scrollX: 0, scrollY: 0, editingFrame: frame.id }));
    const field = await waitFor(() => {
      const input =
        document.querySelector<HTMLInputElement>(".frame-name input");
      expect(input).not.toBe(null);
      return input!;
    });
    // the field is open but focus has drifted outside the editor (blurring
    // it for real would close it), so only the field itself guards it
    const drifted = vi
      .spyOn(document, "activeElement", "get")
      .mockReturnValue(document.body);
    const focusContainer = vi.spyOn(container(), "focus");
    try {
      fireEvent.pointerDown(field, { pointerType: "touch", pointerId: 24 });
      fireEvent.pointerUp(GlobalTestState.interactiveCanvas, {
        pointerType: "touch",
        pointerId: 24,
      });
    } finally {
      drifted.mockRestore();
    }

    expect(focusContainer).not.toHaveBeenCalled();
  });
});
