import { vi } from "vitest";

import { sceneCoordsToViewportCoords } from "@excalidraw/common";

import { Excalidraw, exportToCanvas } from "../index";

import { API } from "./helpers/api";
import { Keyboard, Pointer } from "./helpers/ui";
import { act, render } from "./test-utils";

import type { ExcalidrawProps } from "../types";

const h = window.h;
const mouse = new Pointer("mouse");

const CARD = { x: 100, y: 100, width: 240, height: 150 };

const renderWithLinkSpy = async () => {
  const opened = vi.fn();
  const onLinkOpen: NonNullable<ExcalidrawProps["onLinkOpen"]> = (
    element,
    event,
  ) => {
    opened(element.id);
    event.preventDefault();
  };
  await render(<Excalidraw onLinkOpen={onLinkOpen} />);
  return opened;
};

const linkedCard = () => {
  const card = API.createElement({
    type: "rectangle",
    backgroundColor: "#e7f5ff",
    fillStyle: "solid",
    ...CARD,
  });
  API.setElements([card]);
  API.updateElement(card, { link: "https://example.com" });
  return card;
};

const cardCentre = () =>
  sceneCoordsToViewportCoords(
    { sceneX: CARD.x + CARD.width / 2, sceneY: CARD.y + CARD.height / 2 },
    h.state,
  );

const clickCard = () => {
  const { x, y } = cardCentre();
  mouse.reset();
  mouse.moveTo(x, y);
  mouse.clickAt(x, y);
};

describe("a linked element", () => {
  it("should be selected, not opened, by a plain click", async () => {
    const opened = await renderWithLinkSpy();
    const card = linkedCard();

    clickCard();

    expect(opened).not.toHaveBeenCalled();
    expect(h.state.selectedElementIds[card.id]).toBe(true);
  });

  it("should open from a click with Ctrl or Cmd held", async () => {
    const opened = await renderWithLinkSpy();
    const card = linkedCard();

    Keyboard.withModifierKeys({ ctrl: true }, clickCard);

    expect(opened).toHaveBeenCalledWith(card.id);
    expect(h.state.selectedElementIds[card.id]).toBeFalsy();
  });

  it("should open from a plain click in view mode", async () => {
    const opened = await renderWithLinkSpy();
    const card = linkedCard();
    act(() => h.setState({ viewModeEnabled: true }));

    clickCard();

    expect(opened).toHaveBeenCalledWith(card.id);
  });

  it("should not open from a drag with Ctrl or Cmd held", async () => {
    const opened = await renderWithLinkSpy();
    linkedCard();
    const { x, y } = cardCentre();

    Keyboard.withModifierKeys({ ctrl: true }, () => {
      mouse.reset();
      mouse.downAt(x, y);
      mouse.moveTo(x + 100, y + 100);
      mouse.upAt(x + 100, y + 100);
    });

    expect(opened).not.toHaveBeenCalled();
  });

  it("should leave Ctrl or Cmd with Alt to the lasso", async () => {
    const opened = await renderWithLinkSpy();
    linkedCard();

    Keyboard.withModifierKeys({ ctrl: true, alt: true }, clickCard);

    expect(opened).not.toHaveBeenCalled();
  });
});

describe("a linked text", () => {
  /** How many rectangles the export fills, the canvas's background included. */
  const filledRects = async (link: string | null) => {
    const text = API.createElement({
      type: "text",
      text: "design doc",
      fontSize: 20,
    });
    const fillRect = vi.spyOn(CanvasRenderingContext2D.prototype, "fillRect");
    await exportToCanvas({
      elements: [{ ...text, link }],
      appState: { exportBackground: false },
      files: null,
    });
    const count = fillRect.mock.calls.length;
    fillRect.mockRestore();
    return count;
  };

  it("should be drawn with an underline, which an unlinked one lacks", async () => {
    const plain = await filledRects(null);
    const linked = await filledRects("https://example.com");

    expect(linked).toBe(plain + 1);
  });
});
