import React from "react";

import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { UI } from "./helpers/ui";
import { act, render, unmountComponent } from "./test-utils";

import type { ExcalidrawImperativeAPI } from "../types";

const { h } = window;

const liveIds = () =>
  h.elements.filter((element) => !element.isDeleted).map(({ id }) => id);

describe("excalidrawAPI.history", () => {
  let api: ExcalidrawImperativeAPI;
  let first: string;
  let second: string;

  beforeEach(async () => {
    unmountComponent();
    await render(
      <Excalidraw onExcalidrawAPI={(value) => value && (api = value)} />,
    );
    first = UI.createElement("rectangle", { x: 10, y: 10 }).id;
    second = UI.createElement("rectangle", { x: 40, y: 40 }).id;
  });

  it("undoes one step at a time, and redoes it", () => {
    act(() => api.history.undo());
    expect(liveIds()).toEqual([first]);
    act(() => api.history.undo());
    expect(liveIds()).toEqual([]);
    act(() => api.history.redo());
    expect(liveIds()).toEqual([first]);
    act(() => api.history.redo());
    expect(liveIds()).toEqual([first, second]);
  });

  it("does nothing with nothing to undo or redo", () => {
    act(() => api.history.clear());
    act(() => api.history.undo());
    act(() => api.history.redo());
    expect(liveIds()).toEqual([first, second]);
  });

  it("does nothing while a gesture is in progress", () => {
    API.setAppState({ newElement: h.elements[1] as any });
    act(() => api.history.undo());
    expect(liveIds()).toEqual([first, second]);
  });
});
