import { vi } from "vitest";

import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { Pointer } from "./helpers/ui";
import { act, render } from "./test-utils";

import type { ExcalidrawProps } from "../types";

describe("hand tool links", () => {
  const h = window.h;
  const mouse = new Pointer("mouse");

  it("opens an element's link when clicking the element with the hand tool", async () => {
    const onLinkOpenSpy = vi.fn();
    const onLinkOpen: NonNullable<ExcalidrawProps["onLinkOpen"]> = (
      ...args
    ) => {
      onLinkOpenSpy(args[0].link);
      args[1].preventDefault();
    };
    await render(<Excalidraw onLinkOpen={onLinkOpen} />);

    const linkedRect = API.createElement({
      type: "rectangle",
      x: 20,
      y: 20,
      width: 120,
      height: 90,
      backgroundColor: "red",
      fillStyle: "solid",
    });
    API.setElements([linkedRect]);
    API.updateElement(linkedRect, { link: "https://example.com" });

    act(() => {
      h.app.setActiveTool({ type: "hand" });
    });

    mouse.clickAt(80, 65);

    expect(onLinkOpenSpy).toHaveBeenCalledWith("https://example.com");
  });

  it("doesn't open the link when panning across the element with the hand tool", async () => {
    const onLinkOpenSpy = vi.fn();
    await render(<Excalidraw onLinkOpen={onLinkOpenSpy} />);

    const linkedRect = API.createElement({
      type: "rectangle",
      x: 20,
      y: 20,
      width: 120,
      height: 90,
      backgroundColor: "red",
      fillStyle: "solid",
    });
    API.setElements([linkedRect]);
    API.updateElement(linkedRect, { link: "https://example.com" });

    act(() => {
      h.app.setActiveTool({ type: "hand" });
    });

    mouse.reset();
    mouse.downAt(80, 65);
    mouse.moveTo(120, 100);
    mouse.upAt(120, 100);

    expect(onLinkOpenSpy).not.toHaveBeenCalled();
  });

  it("opens an element's link when clicking the element with the hand tool in view mode", async () => {
    const onLinkOpenSpy = vi.fn();
    const onLinkOpen: NonNullable<ExcalidrawProps["onLinkOpen"]> = (
      ...args
    ) => {
      onLinkOpenSpy(args[0].link);
      args[1].preventDefault();
    };
    await render(<Excalidraw onLinkOpen={onLinkOpen} viewModeEnabled />);

    const linkedRect = API.createElement({
      type: "rectangle",
      x: 20,
      y: 20,
      width: 120,
      height: 90,
      backgroundColor: "red",
      fillStyle: "solid",
    });
    API.setElements([linkedRect]);
    API.updateElement(linkedRect, { link: "https://example.com" });

    act(() => {
      h.app.setActiveTool({ type: "hand" });
    });

    mouse.reset();
    mouse.clickAt(80, 65);

    expect(onLinkOpenSpy).toHaveBeenCalledWith("https://example.com");
  });
});
