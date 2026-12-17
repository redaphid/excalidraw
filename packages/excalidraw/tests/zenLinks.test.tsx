import React from "react";

import { Excalidraw } from "../index";
import * as StaticScene from "../renderer/staticScene";

import { API } from "./helpers/api";
import { act, render, unmountComponent } from "./test-utils";

unmountComponent();

const { h } = window;

const renderStaticScene = vi.spyOn(StaticScene, "renderStaticScene");

const lastRenderLinks = () =>
  renderStaticScene.mock.calls.at(-1)?.[0].renderConfig.renderLinks;

describe("link glyphs in zen mode", () => {
  beforeEach(() => {
    renderStaticScene.mockClear();
  });

  it("draws link glyphs outside zen mode and hides them in it", async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
    const rect = API.createElement({ type: "rectangle" });
    API.setElements([rect]);
    API.updateElement(rect, { link: "https://excalidraw.com" });
    act(() => h.setState({ zenModeEnabled: false }));
    expect(lastRenderLinks()).toBe(true);

    act(() => h.setState({ zenModeEnabled: true }));
    expect(lastRenderLinks()).toBe(false);

    act(() => h.setState({ zenModeEnabled: false }));
    expect(lastRenderLinks()).toBe(true);
  });
});
