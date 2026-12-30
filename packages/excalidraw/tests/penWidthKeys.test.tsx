import React from "react";

import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { Keyboard, UI } from "./helpers/ui";
import { act, fireEvent, render } from "./test-utils";

const { h } = window;

const width = () => h.state.currentItemFreedrawStrokeWidth;

const press = (key: string, times = 1) => {
  for (let i = 0; i < times; i++) {
    Keyboard.keyPress(key);
  }
};

describe("[ and ] with the pen in hand", () => {
  const open = async (props: { freedrawStrokeWidth?: number } = {}) => {
    await render(<Excalidraw handleKeyboardGlobally={true} {...props} />);
    act(() => h.app.setActiveTool({ type: "freedraw" }));
    API.setAppState({ currentItemFreedrawStrokeWidth: 2 });
  };

  it("make it half an octave broader or finer", async () => {
    await open();
    press("]", 2);
    expect(width()).toBeCloseTo(4);
    press("[", 4);
    expect(width()).toBeCloseTo(1);
  });

  it("set the width of the next stroke", async () => {
    await open();
    press("]", 2);
    const stroke = UI.createElement("freedraw", { x: 10, y: 10 });
    expect(stroke.strokeWidth).toBeCloseTo(4);
  });

  it("stop at a hairline and at a marker", async () => {
    await open();
    press("]", 20);
    expect(width()).toBe(12);
    press("[", 40);
    expect(width()).toBe(0.25);
  });

  it("never broaden a pen finer than the hairline with [", async () => {
    await open();
    API.setAppState({ currentItemFreedrawStrokeWidth: 0.125 });
    press("[");
    expect(width()).toBe(0.125);
  });

  it("leave the width alone with another tool in hand", async () => {
    await open();
    act(() => h.app.setActiveTool({ type: "rectangle" }));
    press("]");
    expect(width()).toBe(2);
  });

  it("leave the width alone while Ctrl is held", async () => {
    await open();
    Keyboard.withModifierKeys({ ctrl: true }, () => press("]"));
    expect(width()).toBe(2);
  });

  it("leave the width alone while someone types in a field", async () => {
    await open();
    const field = document.createElement("input");
    h.app.excalidrawContainerValue.container!.append(field);
    fireEvent.keyDown(field, { key: "]" });
    expect(width()).toBe(2);
  });

  it("work with nothing focused, as after a board loads", async () => {
    await render(<Excalidraw />);
    act(() => h.app.setActiveTool({ type: "freedraw" }));
    API.setAppState({ currentItemFreedrawStrokeWidth: 2 });
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    fireEvent.keyDown(document.body, { key: "]" });
    expect(width()).toBeCloseTo(2 * Math.SQRT2);
  });

  it("leave a width the host set alone", async () => {
    await open({ freedrawStrokeWidth: 3 });
    press("]");
    expect(width()).toBe(2);
  });
});
