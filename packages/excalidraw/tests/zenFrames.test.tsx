import React from "react";

import { CLASSES } from "@excalidraw/common";

import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import {
  act,
  mockBoundingClientRect,
  render,
  restoreOriginalGetBoundingClientRect,
  waitFor,
} from "./test-utils";

const { h } = window;

const names = () => document.querySelectorAll(`.${CLASSES.FRAME_NAME}`).length;

const setZen = (zenModeEnabled: boolean) =>
  act(() => h.setState({ zenModeEnabled }));

const withFrame = async (props: { zenModeEnabled?: boolean } = {}) => {
  await render(<Excalidraw {...props} />);
  await waitFor(() => expect(h.state.width).toBe(1200));
  API.setElements([
    API.createElement({ type: "frame", x: 99, y: 99, width: 500, height: 400 }),
  ]);
};

describe("frames in zen mode", () => {
  beforeEach(() => {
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
  });

  afterEach(restoreOriginalGetBoundingClientRect);

  it("hides their names and outlines, and shows them again after", async () => {
    await withFrame();
    await waitFor(() => expect(names()).toBe(1));

    setZen(true);
    expect(names()).toBe(0);
    expect(h.state.frameRendering).toEqual({
      enabled: true,
      clip: true,
      name: false,
      outline: false,
    });

    setZen(false);
    expect(names()).toBe(1);
    expect(h.state.frameRendering.outline).toBe(true);
  });

  it("hides them when the editor opens in zen mode", async () => {
    await withFrame({ zenModeEnabled: true });
    expect(names()).toBe(0);
    expect(h.state.frameRendering.outline).toBe(false);
  });

  it("leaves names a host hid outside zen mode hidden", async () => {
    await withFrame();
    act(() => h.app.updateFrameRendering({ name: false }));
    expect(names()).toBe(0);
    expect(h.state.frameRendering.outline).toBe(true);
  });

  it("leaves frame rendering that is off, off", async () => {
    await withFrame();
    act(() => h.app.updateFrameRendering({ enabled: false }));
    setZen(true);
    setZen(false);
    expect(h.state.frameRendering.enabled).toBe(false);
    expect(names()).toBe(0);
  });
});
