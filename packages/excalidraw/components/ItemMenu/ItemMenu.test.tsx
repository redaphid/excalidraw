import { createEvent, fireEvent, queryByTestId } from "@testing-library/react";
import { CaptureUpdateAction, newElementWith } from "@excalidraw/element";
import { pointFrom } from "@excalidraw/math";

import React from "react";
import { flushSync } from "react-dom";

import type {
  ExcalidrawElement,
  NonDeletedExcalidrawElement,
} from "@excalidraw/element/types";

import { Excalidraw } from "../../index";
import { API } from "../../tests/helpers/api";
import { Keyboard } from "../../tests/helpers/ui";
import { GlobalTestState, act, render } from "../../tests/test-utils";
import { LONG_PRESS_DELAY, LONG_PRESS_TOLERANCE } from "../App.radialPalette";

import { deleteWithUndo } from "./deletedToast";

import type { ExcalidrawProps, ToolType } from "../../types";

const { h } = window;

const find = (id: string) => queryByTestId(document.body, id);
const menu = () => find("item-menu");
const ring = () => find("radial-palette");
const button = (id: string) => find(`item-menu-${id}`)!;
const buttons = () =>
  Array.from(menu()?.querySelectorAll("button") ?? []).map((element) =>
    element.dataset.testid!.replace("item-menu-", ""),
  );
const live = () => h.elements.filter((element) => !element.isDeleted);
const undoDepth = () => API.getUndoStack().length;

/** the time every event carries: the lift rules read it */
let now = 0;

type Init = {
  pointerId?: number;
  pointerType?: "touch" | "pen" | "mouse";
  button?: number;
  buttons?: number;
  pressure?: number;
};

const send = (
  type: "pointerDown" | "pointerMove" | "pointerUp" | "pointerCancel",
  x: number,
  y: number,
  init: Init = {},
  target: Element = GlobalTestState.interactiveCanvas,
) => {
  const event = createEvent[type](target, {
    pointerId: 1,
    pointerType: "touch",
    button: 0,
    buttons: type === "pointerUp" ? 0 : 1,
    clientX: x,
    clientY: y,
    ...init,
  });
  Object.defineProperty(event, "timeStamp", { value: now });
  fireEvent(target, event);
};

const down = (x: number, y: number, init?: Init) =>
  send("pointerDown", x, y, init);
const move = (x: number, y: number, init?: Init) =>
  send("pointerMove", x, y, init);
const up = (x: number, y: number, init?: Init) => send("pointerUp", x, y, init);

const wait = (ms: number) => {
  now += ms;
  act(() => vi.advanceTimersByTime(ms));
};

const spot = (id: string) => {
  const { left, top } = button(id).style;
  return { x: parseFloat(left), y: parseFloat(top) };
};

const tap = (element: Element) => {
  fireEvent.pointerDown(element, { pointerId: 5, pointerType: "touch" });
  fireEvent.pointerUp(element, { pointerId: 5, pointerType: "touch" });
  fireEvent.click(element, { detail: 1 });
};

const rectangle = (props: Partial<ExcalidrawElement> = {}) =>
  API.createElement({
    type: "rectangle",
    x: 350,
    y: 350,
    width: 100,
    height: 100,
    backgroundColor: "#ffec99",
    ...props,
  } as Parameters<typeof API.createElement>[0]);

const IN = { x: 400, y: 400 };

const hold = (init?: Init) => {
  down(IN.x, IN.y, init);
  wait(LONG_PRESS_DELAY);
};

const setup = async (
  elements: readonly NonDeletedExcalidrawElement[] = [rectangle()],
  props: ExcalidrawProps = {},
) => {
  await render(<Excalidraw radialPalette handleKeyboardGlobally {...props} />);
  API.setAppState({ width: 1000, height: 800 });
  // jsdom lays nothing out, and the fan fits inside the editor's box
  vi.spyOn(
    h.app.excalidrawContainerValue.container!,
    "getBoundingClientRect",
  ).mockReturnValue(new DOMRect(0, 0, 1000, 800));
  API.setElements([...elements]);
};

describe("the menu of a held item", () => {
  beforeEach(() => {
    now = 10_000;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  afterEach(async () => {
    if (h.app) {
      // the editor tracks pointers across renders: lift any a test left down
      for (const pointerId of [1, 2, 7]) {
        up(0, 0, { pointerId });
      }
      act(() => h.app.itemMenu.close());
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
    await act(async () => {});
  });

  describe("holding a finger on an item", () => {
    it("opens its menu after the long-press time, and no palette", async () => {
      await setup();
      down(IN.x, IN.y);
      wait(LONG_PRESS_DELAY - 1);
      expect(menu()).toBeNull();
      wait(1);
      expect(buttons()).toEqual([
        "delete",
        "duplicate",
        "ink",
        "front",
        "lock",
        "more",
      ]);
      expect(ring()).toBeNull();
      expect(h.state.contextMenu).toBeNull();
      expect(Object.keys(h.state.selectedElementIds)).toEqual([
        h.elements[0].id,
      ]);
    });

    it.each<ToolType>([
      "hand",
      "selection",
      "lasso",
      "freedraw",
      "rectangle",
      "arrow",
      "eraser",
      "text",
    ])(
      "works with the %s tool, keeping it and drawing, moving or erasing nothing",
      async (type) => {
        await setup();
        act(() => h.app.setActiveTool({ type }));
        const scroll = [h.state.scrollX, h.state.scrollY];
        down(IN.x, IN.y);
        move(IN.x + 4, IN.y + 3);
        wait(LONG_PRESS_DELAY);
        move(IN.x + 6, IN.y + 8);
        up(IN.x + 6, IN.y + 8);
        expect(live()).toHaveLength(1);
        expect(menu()).not.toBeNull();
        expect(live()[0]).toMatchObject({ x: 350, y: 350 });
        expect(h.state.newElement).toBeNull();
        tap(find("item-menu-backdrop")!);
        await act(async () => {});
        expect(h.state.activeTool.type).toBe(type);
        expect([h.state.scrollX, h.state.scrollY]).toEqual(scroll);
      },
    );

    it("erases nothing when an eraser rests perfectly still", async () => {
      await setup();
      act(() => h.app.setActiveTool({ type: "eraser" }));
      hold();
      up(IN.x, IN.y);
      expect(live()).toHaveLength(1);
      expect(menu()).not.toBeNull();
    });

    it("is a drag, not a hold, once the finger has moved past the tolerance", async () => {
      await setup();
      down(IN.x, IN.y);
      move(IN.x + LONG_PRESS_TOLERANCE + 5, IN.y);
      move(IN.x + 60, IN.y);
      wait(LONG_PRESS_DELAY * 2);
      expect(menu()).toBeNull();
      up(IN.x + 60, IN.y);
      expect(live()[0].x).toBeGreaterThan(380);
    });

    it("is a tap when the finger lifts early", async () => {
      await setup();
      down(IN.x, IN.y);
      wait(LONG_PRESS_DELAY / 2);
      up(IN.x, IN.y);
      wait(LONG_PRESS_DELAY);
      expect(menu()).toBeNull();
    });

    it("is a pinch when a second finger lands first", async () => {
      await setup();
      down(IN.x, IN.y);
      wait(LONG_PRESS_DELAY / 2);
      down(600, 400, { pointerId: 2 });
      wait(LONG_PRESS_DELAY * 2);
      expect(menu()).toBeNull();
    });

    it("sees a drag whose moves the host hides from the editor", async () => {
      await setup();
      const hide = (event: Event) => event.stopPropagation();
      window.addEventListener("pointermove", hide, { capture: true });
      down(IN.x, IN.y);
      move(IN.x + LONG_PRESS_TOLERANCE + 5, IN.y);
      wait(LONG_PRESS_DELAY * 2);
      window.removeEventListener("pointermove", hide, { capture: true });
      expect(menu()).toBeNull();
    });

    it("opens one menu when the browser sends its own long press, early or late", async () => {
      await setup();
      const browserMenu = () =>
        fireEvent.contextMenu(GlobalTestState.interactiveCanvas, {
          clientX: IN.x,
          clientY: IN.y,
        });
      down(IN.x, IN.y);
      wait(LONG_PRESS_DELAY / 2);
      browserMenu();
      expect(menu()).not.toBeNull();
      browserMenu();
      up(IN.x, IN.y);
      expect(menu()).not.toBeNull();
      expect(h.state.contextMenu).toBeNull();
    });
  });

  describe("holding what is no item", () => {
    it.each<ToolType>(["hand", "selection", "freedraw"])(
      "does nothing on empty canvas with the %s tool",
      async (type) => {
        await setup();
        act(() => h.app.setActiveTool({ type }));
        down(700, 600);
        wait(LONG_PRESS_DELAY * 2);
        expect(menu()).toBeNull();
        expect(ring()).toBeNull();
        expect(h.state.contextMenu).toBeNull();
      },
    );

    it("keeps the stroke of a finger that pauses on empty canvas", async () => {
      await setup();
      act(() => h.app.setActiveTool({ type: "freedraw" }));
      down(700, 600);
      move(704, 602);
      wait(LONG_PRESS_DELAY * 2);
      move(760, 640);
      up(760, 640);
      expect(live().map(({ type }) => type)).toEqual(["rectangle", "freedraw"]);
    });

    it("leaves a line being built alone", async () => {
      await setup();
      const mouse = { pointerType: "mouse" } as const;
      act(() => h.app.setActiveTool({ type: "line" }));
      down(100, 100, mouse);
      up(100, 100, mouse);
      move(400, 400, { ...mouse, buttons: 0 });
      hold();
      expect(menu()).toBeNull();
      expect(h.state.multiElement).not.toBeNull();
    });
  });

  describe("holding a pen on an item", () => {
    const pen = { pointerType: "pen", pointerId: 7, pressure: 0.5 } as const;

    it("draws, and never opens the menu, with ink in it", async () => {
      await setup();
      act(() => h.app.setActiveTool({ type: "freedraw" }));
      hold(pen);
      fireEvent(
        GlobalTestState.interactiveCanvas,
        new window.PointerEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          pointerType: "pen",
          clientX: IN.x,
          clientY: IN.y,
        }),
      );
      expect(menu()).toBeNull();
      expect(ring()).toBeNull();
      move(440, 440, pen);
      up(440, 440, pen);
      expect(live().map(({ type }) => type)).toEqual(["rectangle", "freedraw"]);
    });

    it("opens the menu with the selection tool", async () => {
      await setup();
      hold(pen);
      expect(menu()).not.toBeNull();
    });

    it("makes a finger that lands just after it a palm", async () => {
      await setup();
      move(500, 500, { ...pen, buttons: 0 });
      wait(300);
      hold();
      expect(menu()).toBeNull();
    });
  });

  describe("sliding from the item to a button", () => {
    const slideTo = (id: string, rest: number) => {
      const at = spot(id);
      now += 100;
      move((IN.x + at.x) / 2, (IN.y + at.y) / 2);
      now += 16;
      move(at.x, at.y);
      now += rest;
      return at;
    };

    it("deletes on a lift after a rest there, as one undo step", async () => {
      await setup();
      hold();
      const depth = undoDepth();
      const at = slideTo("delete", 200);
      up(at.x, at.y);
      expect(live()).toEqual([]);
      expect(menu()).toBeNull();
      expect(undoDepth()).toBe(depth + 1);
      act(() => Keyboard.undo());
      expect(live()).toHaveLength(1);
    });

    it("deletes nothing when it only flicks onto Delete, and leaves the menu to tap", async () => {
      await setup();
      hold();
      const at = slideTo("delete", 20);
      up(at.x, at.y);
      expect(live()).toHaveLength(1);
      expect(menu()).not.toBeNull();
    });

    it("deletes nothing when the finger slides off Delete as it lifts", async () => {
      await setup();
      hold();
      const at = slideTo("delete", 300);
      move(at.x - 50, at.y);
      now += 10;
      up(at.x - 50, at.y);
      expect(live()).toHaveLength(1);
    });

    it("takes the button it rested on, not Delete slid over in the lift", async () => {
      await setup();
      hold();
      slideTo("duplicate", 200);
      const { x, y } = spot("delete");
      move(x, y);
      now += 20;
      up(x, y);
      expect(live()).toHaveLength(2);
    });

    it("deletes nothing when a pen hovers over Delete before its late lift", async () => {
      await setup();
      const pen = { pointerType: "pen", pointerId: 7, pressure: 0.5 } as const;
      hold(pen);
      const { x, y } = spot("delete");
      now += 100;
      move(x, y, { ...pen, buttons: 0, pressure: 0 });
      now += 400;
      up(x, y, { ...pen, pressure: 0 });
      expect(live()).toHaveLength(1);
    });

    it.each(["pointerCancel", "second finger"])(
      "deletes nothing on %s",
      async (end) => {
        await setup();
        hold();
        const at = slideTo("delete", 300);
        if (end === "pointerCancel") {
          send("pointerCancel", at.x, at.y);
        } else {
          down(700, 600, { pointerId: 2 });
          up(at.x, at.y);
          expect(menu()).toBeNull();
        }
        expect(live()).toHaveLength(1);
      },
    );

    it("closes with nothing done when it lifts clear of every button", async () => {
      await setup();
      hold();
      now += 100;
      move(IN.x, IN.y + 200);
      now += 200;
      up(IN.x, IN.y + 200);
      expect(menu()).toBeNull();
      expect(live()).toHaveLength(1);
    });
  });

  describe("the menu after the finger lifts", () => {
    const open = async (
      elements?: readonly NonDeletedExcalidrawElement[],
      props?: ExcalidrawProps,
    ) => {
      await setup(elements, props);
      hold();
      up(IN.x, IN.y);
    };

    it("deletes on a tap, and its Undo brings the item back", async () => {
      await open();
      tap(button("delete"));
      expect(live()).toEqual([]);
      tap(find("item-menu-undo")!);
      await act(async () => {});
      expect(live()).toHaveLength(1);
      expect(find("item-menu-undo")).toBeNull();
    });

    it("takes the Undo away once something else has changed", async () => {
      await open([rectangle(), rectangle({ x: 700 })]);
      tap(button("delete"));
      const [left] = live();
      act(() => API.setSelectedElements([left as NonDeletedExcalidrawElement]));
      act(() => Keyboard.keyPress("Delete"));
      await act(async () => {});
      expect(live()).toEqual([]);
      expect(find("item-menu-undo")).toBeNull();
    });

    it("ignores the click the browser sends where the opening press lifts", async () => {
      await open();
      fireEvent.click(button("delete"), { detail: 1 });
      expect(live()).toHaveLength(1);
      expect(menu()).not.toBeNull();
    });

    it("gives the item the ink in hand", async () => {
      await open();
      API.setAppState({ currentItemStrokeColor: "#e03131" });
      act(() => h.app.itemMenu.close());
      hold();
      up(IN.x, IN.y);
      tap(button("ink"));
      expect(live()[0].strokeColor).toBe("#e03131");
    });

    it("brings the item to the front", async () => {
      const [back, front] = [rectangle(), rectangle({ x: 700 })];
      await open([back, front]);
      tap(button("front"));
      expect(live().map(({ id }) => id)).toEqual([front.id, back.id]);
    });

    it("locks the item, whose own menu then unlocks it", async () => {
      await open();
      tap(button("lock"));
      expect(live()[0].locked).toBe(true);
      hold();
      up(IN.x, IN.y);
      expect(buttons()).toEqual(["lock", "more"]);
      expect(button("lock")).toHaveAccessibleName("Unlock");
      tap(button("lock"));
      expect(live()[0].locked).toBe(false);
    });

    it.each<ToolType>(["selection", "hand", "freedraw"])(
      "opens the full context menu for the item from More, with the %s tool",
      async (type) => {
        await setup();
        act(() => h.app.setActiveTool({ type }));
        hold();
        up(IN.x, IN.y);
        tap(button("more"));
        expect(h.state.contextMenu).not.toBeNull();
        expect(menu()).toBeNull();
        expect(find("deleteSelectedElements")).not.toBeNull();
      },
    );

    it.each([
      ["Escape", () => fireEvent.keyDown(document.body, { key: "Escape" })],
      ["a tap outside", () => tap(find("item-menu-backdrop")!)],
    ])("closes on %s, changing nothing", async (_, close) => {
      await open();
      close();
      await act(async () => {});
      expect(menu()).toBeNull();
      expect(live()).toHaveLength(1);
      expect(h.state.selectedElementIds).toEqual({});
    });

    it("leaves nothing selected behind a drawing tool", async () => {
      await setup();
      act(() => h.app.setActiveTool({ type: "freedraw" }));
      hold();
      up(IN.x, IN.y);
      tap(find("item-menu-backdrop")!);
      await act(async () => {});
      expect(h.state.selectedElementIds).toEqual({});
    });

    it("is a labelled menu the arrow keys walk", async () => {
      await open();
      expect(menu()).toHaveAttribute("role", "menu");
      expect(menu()).toHaveFocus();
      fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
      expect(button("delete")).toHaveFocus();
      fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
      expect(button("more")).toHaveFocus();
      for (const id of buttons()) {
        expect(button(id)).toHaveAccessibleName();
      }
    });

    it("closes when the board turns read-only", async () => {
      await open();
      API.setAppState({ viewModeEnabled: true });
      expect(menu()).toBeNull();
    });
  });

  describe("the buttons fit what is held", () => {
    const openOn = async (
      elements: readonly NonDeletedExcalidrawElement[],
      at: { x: number; y: number } = IN,
      selected: readonly NonDeletedExcalidrawElement[] = [],
      props?: ExcalidrawProps,
    ) => {
      await setup(elements, props);
      act(() => API.setSelectedElements([...selected]));
      down(at.x, at.y);
      wait(LONG_PRESS_DELAY);
      up(at.x, at.y);
      return buttons();
    };

    it("edits a text", async () => {
      const text = API.createElement({
        type: "text",
        text: "hello there",
        fontSize: 40,
        x: 350,
        y: 380,
      });
      expect(await openOn([text], { x: 380, y: 400 })).toContain("editText");
      tap(button("editText"));
      expect(h.state.editingTextElement?.id).toBe(text.id);
    });

    it("edits an arrow's points", async () => {
      const arrow = API.createElement({
        type: "arrow",
        x: 350,
        y: 400,
        points: [pointFrom(0, 0), pointFrom(100, 0)],
      });
      expect(await openOn([arrow])).toContain("editPoints");
      tap(button("editPoints"));
      expect(h.state.selectedLinearElement?.isEditing).toBe(true);
    });

    it("crops an image", async () => {
      const image = API.createElement({
        type: "image",
        x: 350,
        y: 350,
        width: 100,
        height: 100,
      });
      expect(await openOn([image])).toEqual([
        "delete",
        "duplicate",
        "crop",
        "front",
        "lock",
        "more",
      ]);
      tap(button("crop"));
      expect(h.state.croppingElementId).toBe(image.id);
    });

    it("selects inside a frame held by its edge, and pins it", async () => {
      const frame = API.createElement({
        type: "frame",
        x: 300,
        y: 300,
        width: 300,
        height: 300,
      });
      const child = rectangle({ frameId: frame.id });
      expect(await openOn([child, frame], { x: 300, y: 450 })).toEqual([
        "delete",
        "duplicate",
        "inside",
        "pin",
        "lock",
        "more",
      ]);
      tap(button("inside"));
      expect(Object.keys(h.state.selectedElementIds)).toEqual([child.id]);
    });

    it("acts on the whole selection when one of it is held", async () => {
      const pair = [rectangle(), rectangle({ x: 500 })];
      expect(await openOn(pair, IN, pair)).toContain("group");
      tap(button("delete"));
      expect(live()).toEqual([]);
    });

    it("acts on the held item alone when another is selected", async () => {
      const pair = [rectangle(), rectangle({ x: 700 })];
      await openOn(pair, IN, [pair[1]]);
      tap(button("delete"));
      expect(live().map(({ id }) => id)).toEqual([pair[1].id]);
    });

    it("unlocks an item locked inside a frame", async () => {
      const frame = API.createElement({
        type: "frame",
        x: 300,
        y: 300,
        width: 300,
        height: 300,
      });
      await openOn([rectangle({ frameId: frame.id, locked: true }), frame]);
      tap(button("lock"));
      expect(live()[0].locked).toBe(false);
    });

    it("holds an unfilled shape by its middle, the inner one of two", async () => {
      const inner = rectangle({ backgroundColor: "transparent" });
      const outer = rectangle({
        backgroundColor: "transparent",
        x: 200,
        y: 200,
        width: 400,
        height: 400,
      });
      expect(await openOn([inner, outer])).toContain("ink");
      expect(Object.keys(h.state.selectedElementIds)).toEqual([inner.id]);
    });

    it("takes the inside of an unfilled shape larger than the screen for canvas", async () => {
      const wall = rectangle({
        backgroundColor: "transparent",
        x: -500,
        y: -500,
        width: 3000,
        height: 3000,
      });
      expect(await openOn([wall])).toEqual([]);
    });

    it("takes the inside of a frame for canvas", async () => {
      const frame = API.createElement({
        type: "frame",
        x: 300,
        y: 300,
        width: 300,
        height: 300,
      });
      expect(await openOn([frame])).toEqual([]);
    });

    it("keeps what is in a frame it deletes", async () => {
      const frame = API.createElement({
        type: "frame",
        x: 300,
        y: 300,
        width: 300,
        height: 300,
      });
      const child = rectangle({ frameId: frame.id });
      await openOn([child, frame], { x: 300, y: 450 });
      tap(button("delete"));
      expect(live().map(({ id }) => id)).toEqual([child.id]);
    });

    it("lets the host add a button to its own items", async () => {
      const entered: string[] = [];
      const portal = {
        ...rectangle(),
        customData: { portal: true },
      } as NonDeletedExcalidrawElement;
      const ids = await openOn([portal], IN, [], {
        itemMenu: ([element], items) =>
          element.customData?.portal
            ? [
                items[0],
                {
                  id: "enter",
                  label: "Go in",
                  icon: null,
                  onPick: () => entered.push(element.id),
                },
                items[items.length - 1],
              ]
            : items,
      });
      expect(ids).toEqual(["delete", "enter", "more"]);
      tap(button("enter"));
      expect(entered).toEqual([portal.id]);
    });
  });

  describe("when others change the board while the menu is open", () => {
    const remotely = (elements: readonly ExcalidrawElement[]) =>
      API.updateScene({
        elements: [...elements],
        captureUpdate: CaptureUpdateAction.NEVER,
      });

    const drawMine = () => {
      const mouse = { pointerType: "mouse", pointerId: 7 } as const;
      act(() => h.app.setActiveTool({ type: "rectangle" }));
      down(600, 600, mouse);
      move(700, 700, mouse);
      up(700, 700, mouse);
      return live().find(({ x }) => x === 600)!.id;
    };

    it("closes when the held item is deleted", async () => {
      await setup();
      hold();
      up(IN.x, IN.y);
      remotely([newElementWith(h.elements[0], { isDeleted: true })]);
      expect(menu()).toBeNull();
    });

    it("closes when the held item is locked", async () => {
      await setup();
      hold();
      up(IN.x, IN.y);
      remotely([newElementWith(h.elements[0], { locked: true })]);
      expect(menu()).toBeNull();
    });

    it("stays open when the held item only moves", async () => {
      await setup();
      hold();
      up(IN.x, IN.y);
      remotely([newElementWith(h.elements[0], { x: 360 })]);
      expect(menu()).not.toBeNull();
    });

    it("offers no Undo for a delete that deleted nothing", async () => {
      await setup();
      const mine = drawMine();
      act(() => API.setSelectedElements([]));
      act(() => deleteWithUndo(h.app));
      expect(find("item-menu-undo")).toBeNull();
      expect(live().map(({ id }) => id)).toContain(mine);
    });

    it("takes back only its own delete, not a change made just after it", async () => {
      await setup();
      const mine = drawMine();
      act(() => h.app.setActiveTool({ type: "hand" }));
      hold();
      up(IN.x, IN.y);
      tap(button("delete"));
      const undo = find("item-menu-undo")!;
      act(() => {
        flushSync(() =>
          h.app.updateScene({
            elements: h.elements.map((element) =>
              element.id === mine
                ? newElementWith(element, { x: 620 })
                : element,
            ),
            captureUpdate: CaptureUpdateAction.IMMEDIATELY,
          }),
        );
        undo.click();
      });
      expect(live().map(({ id, x }) => [id, x])).toEqual([[mine, 620]]);
    });
  });

  describe("the tool in hand", () => {
    const TOOLS: ToolType[] = [
      "hand",
      "selection",
      "lasso",
      "freedraw",
      "rectangle",
      "arrow",
      "eraser",
      "text",
    ];

    const holdWith = async (
      type: ToolType,
      element: NonDeletedExcalidrawElement = rectangle(),
      at = IN,
    ) => {
      await setup([element]);
      act(() => h.app.setActiveTool({ type, locked: true }));
      API.setAppState({ penMode: true });
      const { activeTool } = h.state;
      down(at.x, at.y);
      wait(LONG_PRESS_DELAY);
      up(at.x, at.y);
      return activeTool;
    };

    const settle = () => act(async () => {});

    describe.each(TOOLS)("%s", (type) => {
      it.each(["delete", "duplicate", "ink", "front", "lock"])(
        "is still out, and locked, after %s",
        async (id) => {
          const tool = await holdWith(type);
          tap(button(id));
          await settle();
          expect(h.state.activeTool).toEqual(tool);
          expect(h.state.penMode).toBe(true);
        },
      );

      it("is still out after a delete from More", async () => {
        const tool = await holdWith(type);
        tap(button("more"));
        fireEvent.click(
          find("deleteSelectedElements")!.querySelector("button")!,
        );
        await settle();
        expect(live()).toEqual([]);
        expect(h.state.activeTool).toEqual(tool);
      });

      it("comes back when a text edit ends", async () => {
        const text = API.createElement({
          type: "text",
          text: "hello there",
          fontSize: 40,
          x: 350,
          y: 380,
        });
        const tool = await holdWith(type, text, { x: 380, y: 400 });
        tap(button("editText"));
        expect(h.state.editingTextElement?.id).toBe(text.id);
        fireEvent.keyDown(document.querySelector(".excalidraw-wysiwyg")!, {
          key: "Escape",
        });
        await settle();
        expect(h.state.editingTextElement).toBeNull();
        expect(h.state.activeTool).toEqual(tool);
      });

      it("comes back when a crop ends", async () => {
        const image = API.createElement({
          type: "image",
          x: 350,
          y: 350,
          width: 100,
          height: 100,
        });
        const tool = await holdWith(type, image);
        tap(button("crop"));
        expect(h.state.croppingElementId).toBe(image.id);
        await settle();
        expect(h.state.activeTool.type).toBe(
          type === "lasso" ? "lasso" : "selection",
        );
        API.setAppState({ croppingElementId: null });
        await settle();
        if (type === "eraser") {
          // it cannot be out while the picture is still selected
          down(950, 60);
        }
        expect(h.state.activeTool).toEqual(tool);
      });
    });

    it.each<ToolType>(["freedraw", "eraser"])(
      "gives way to Select, picked after the %s's menu",
      async (type) => {
        await holdWith(type);
        tap(button("more"));
        fireEvent.click(find("copy")!);
        await settle();
        act(() => h.app.setActiveTool({ type: "selection" }));
        await settle();
        down(950, 60);
        up(950, 60);
        await settle();
        expect(h.state.activeTool.type).toBe("selection");
      },
    );

    it.each<ToolType>(["hand", "freedraw"])(
      "%s stays out with a frame's insides selected",
      async (type) => {
        const frame = API.createElement({
          type: "frame",
          x: 300,
          y: 300,
          width: 300,
          height: 300,
        });
        const child = rectangle({ frameId: frame.id });
        await setup([child, frame]);
        act(() => h.app.setActiveTool({ type }));
        down(300, 450);
        wait(LONG_PRESS_DELAY);
        up(300, 450);
        tap(button("inside"));
        await settle();
        expect(h.state.activeTool.type).toBe(type);
        expect(Object.keys(h.state.selectedElementIds)).toEqual([child.id]);
      },
    );
  });

  describe("a finger that rests before it draws", () => {
    const box = () => rectangle({ backgroundColor: "transparent" });
    const EDGE = { x: 350, y: 400 };

    const restAt = async (
      type: ToolType,
      element: NonDeletedExcalidrawElement,
      at: { x: number; y: number },
      selected = false,
    ) => {
      await setup([element]);
      act(() => h.app.setActiveTool({ type }));
      if (selected) {
        act(() => API.setSelectedElements([element]));
      }
      down(at.x, at.y);
      wait(LONG_PRESS_DELAY + 100);
    };

    it.each<ToolType>(["freedraw", "rectangle", "arrow"])(
      "keeps its %s inside an unfilled box",
      async (type) => {
        await restAt(type, box(), IN);
        expect(menu()).toBeNull();
        move(IN.x + 15, IN.y + 15);
        move(IN.x + 30, IN.y + 30);
        up(IN.x + 30, IN.y + 30);
        expect(live().map((element) => element.type)).toEqual([
          "rectangle",
          type,
        ]);
      },
    );

    it.each<ToolType>(["eraser", "text", "freedraw"])(
      "opens nothing inside an unfilled box with the %s tool",
      async (type) => {
        await restAt(type, box(), IN);
        expect(menu()).toBeNull();
      },
    );

    it("opens nothing inside an unfilled box that is selected", async () => {
      await restAt("freedraw", box(), IN, true);
      expect(menu()).toBeNull();
    });

    it("opens nothing between two selected items", async () => {
      const pair = [rectangle({ x: 200 }), rectangle({ x: 500 })];
      await setup(pair);
      act(() => h.app.setActiveTool({ type: "freedraw" }));
      act(() => API.setSelectedElements(pair));
      hold();
      expect(menu()).toBeNull();
    });

    it("opens the menu on the outline of an unfilled box", async () => {
      await restAt("freedraw", box(), EDGE);
      expect(menu()).not.toBeNull();
    });

    it("opens the menu on a filled box", async () => {
      await restAt("freedraw", rectangle(), IN);
      expect(menu()).not.toBeNull();
    });

    it.each<ToolType>(["hand", "selection", "lasso"])(
      "opens the menu inside an unfilled box with the %s tool",
      async (type) => {
        await restAt(type, box(), IN);
        expect(menu()).not.toBeNull();
      },
    );
  });

  it("shows the ink as the dark theme draws it", async () => {
    await setup();
    API.setAppState({ theme: "dark", currentItemStrokeColor: "#1e1e1e" });
    hold();
    const ink = button("ink").querySelector<HTMLElement>(".ItemMenu__ink")!;
    expect(ink.style.backgroundColor).toBe("rgb(211, 211, 211)");
  });

  it("deletes nothing when the lift itself is off Delete, with no move before it", async () => {
    await setup();
    hold();
    const at = spot("delete");
    now += 100;
    move(at.x, at.y);
    now += 300;
    up(at.x - 134, at.y);
    expect(live()).toHaveLength(1);
  });

  it("lets a drag that a stalled page held back win over the menu", async () => {
    await setup();
    const clock = vi.spyOn(window.performance, "now").mockReturnValue(1000);
    down(IN.x, IN.y);
    clock.mockReturnValue(1000 + LONG_PRESS_DELAY + 600);
    wait(LONG_PRESS_DELAY);
    move(IN.x + 60, IN.y);
    wait(LONG_PRESS_DELAY);
    expect(menu()).toBeNull();
  });
});
