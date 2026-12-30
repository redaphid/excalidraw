import { fireEvent, queryByTestId, waitFor } from "@testing-library/react";
import React from "react";

import {
  CaptureUpdateAction,
  getNonDeletedElements,
  newElementWith,
} from "@excalidraw/element";
import { pointFrom } from "@excalidraw/math";

import type { LocalPoint } from "@excalidraw/math";
import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import { Excalidraw } from "../../index";
import { API } from "../../tests/helpers/api";
import { serializeAsClipboardJSON } from "../../clipboard";
import {
  GlobalTestState,
  act,
  render,
  unmountComponent,
} from "../../tests/test-utils";
import { LONG_PRESS_DELAY } from "../App.radialPalette";
import { CONTEXT_MENU_SEPARATOR } from "../ContextMenu";

import type { ContextMenuItems } from "../ContextMenu";
import type { ToolType } from "../../types";

// the copy entries are offered only where the clipboard API is, which is
// looked up as the editor loads
vi.hoisted(() => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { readText: async () => "", writeText() {}, write() {} },
  });
  Object.assign(window, { ClipboardItem: class {} });
});

const { h } = window;

const live = () => getNonDeletedElements(h.elements);

const find = (id: string) => queryByTestId(document.body, id);

type Fixture = Readonly<{
  elements: () => NonDeletedExcalidrawElement[];
  /** where the finger holds */
  at: { x: number; y: number };
  /** ids selected before the hold, which no eraser can be out with */
  selected?: string[];
  before?: () => void;
}>;

const IN = { x: 400, y: 400 };

const box = (id: string, props: object = {}) =>
  API.createElement({
    type: "rectangle",
    id,
    x: 350,
    y: 350,
    width: 100,
    height: 100,
    backgroundColor: "#ffec99",
    ...props,
  });

const label = (props: object = {}) =>
  API.createElement({
    type: "text",
    id: "label",
    text: "hello there",
    fontSize: 40,
    x: 350,
    y: 380,
    ...props,
  });

const frame = () =>
  API.createElement({
    type: "frame",
    id: "frame",
    x: 300,
    y: 300,
    width: 300,
    height: 300,
  });

type FixtureName =
  | "shape"
  | "moved"
  | "boxes"
  | "group"
  | "text"
  | "textAndBox"
  | "labelled"
  | "image"
  | "line"
  | "frame"
  | "pinnedFrame";

const FIXTURES: Record<FixtureName, Fixture> = {
  shape: { elements: () => [box("under"), box("held")], at: IN },
  moved: {
    elements: () => [box("held")],
    at: IN,
    selected: ["held"],
    before: () =>
      API.updateScene({
        elements: live().map((element) => newElementWith(element, { x: 340 })),
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      }),
  },
  boxes: {
    elements: () => [
      box("held"),
      box("b", { x: 500, y: 500, width: 60 }),
      box("c", { x: 900, y: 700, height: 60 }),
    ],
    at: IN,
    selected: ["held", "b", "c"],
  },
  group: {
    elements: () => [
      box("held", { groupIds: ["g"] }),
      box("b", { x: 500, groupIds: ["g"] }),
    ],
    at: IN,
  },
  text: {
    elements: () => [{ ...label(), autoResize: false }],
    at: { x: 380, y: 400 },
  },
  textAndBox: {
    elements: () => [label(), box("b", { x: 600, y: 600 })],
    at: { x: 380, y: 400 },
    selected: ["label", "b"],
  },
  labelled: {
    elements: () => [
      box("held", { boundElements: [{ type: "text", id: "label" }] }),
      label({ containerId: "held", text: "hi", fontSize: 16 }),
    ],
    at: { x: 360, y: 440 },
  },
  image: {
    elements: () => [
      API.createElement({
        type: "image",
        id: "held",
        x: 350,
        y: 350,
        width: 100,
        height: 100,
      }),
    ],
    at: IN,
  },
  line: {
    elements: () => [
      API.createElement({
        type: "line",
        id: "held",
        x: 350,
        y: 400,
        width: 100,
        height: 0,
        points: [pointFrom<LocalPoint>(0, 0), pointFrom<LocalPoint>(100, 0)],
      }),
    ],
    at: IN,
  },
  frame: {
    elements: () => [box("child", { frameId: "frame" }), frame()],
    at: { x: 300, y: 450 },
  },
  pinnedFrame: {
    elements: () => [box("child", { frameId: "frame" }), frame()],
    at: { x: 300, y: 450 },
    before: () => {
      API.setSelectedElements(live().filter(({ id }) => id === "frame"));
      act(() =>
        h.app.actionManager.executeAction(h.app.actionManager.actions.pinFrame),
      );
      API.clearSelection();
    },
  },
};

/** every entry of the full menu, and something it is offered for */
const ENTRIES: Record<string, FixtureName> = {
  undo: "moved",
  redo: "moved",
  cut: "shape",
  copy: "shape",
  paste: "shape",
  selectAllElementsInFrame: "frame",
  removeAllElementsFromFrame: "frame",
  wrapSelectionInFrame: "shape",
  pinFrame: "frame",
  unpinFrame: "pinnedFrame",
  cropEditor: "image",
  copyAsPng: "shape",
  copyAsSvg: "shape",
  copyText: "text",
  openStyleRing: "shape",
  copyStyles: "shape",
  pasteStyles: "shape",
  group: "boxes",
  autoResize: "text",
  unbindText: "labelled",
  bindText: "textAndBox",
  wrapTextInContainer: "text",
  ungroup: "group",
  arrangeElements: "boxes",
  alignLeft: "boxes",
  alignHorizontallyCentered: "boxes",
  alignRight: "boxes",
  distributeHorizontally: "boxes",
  alignTop: "boxes",
  alignVerticallyCentered: "boxes",
  alignBottom: "boxes",
  distributeVertically: "boxes",
  addToLibrary: "shape",
  sendToBack: "shape",
  sendBackward: "shape",
  bringForward: "shape",
  bringToFront: "shape",
  flipHorizontal: "shape",
  flipVertical: "shape",
  toggleLinearEditor: "line",
  hyperlink: "shape",
  copyElementLink: "shape",
  duplicateSelection: "shape",
  toggleElementLock: "shape",
  deleteSelectedElements: "shape",
  openMainMenu: "shape",
};

/** buttons of the small menu itself */
const BUTTONS: Record<string, FixtureName> = {
  more: "text",
  editText: "text",
  duplicate: "shape",
  front: "shape",
};

const FREE = { x: 950, y: 60 };

const touch = (
  type: "pointerDown" | "pointerUp",
  { x, y }: { x: number; y: number },
) =>
  fireEvent[type](GlobalTestState.interactiveCanvas, {
    pointerId: 1,
    pointerType: "touch",
    button: 0,
    buttons: type === "pointerUp" ? 0 : 1,
    clientX: x,
    clientY: y,
  });

const settle = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));

const places = () => live().map(({ x, y }) => [x, y]);

const isEditing = () =>
  !!(
    h.state.editingTextElement ||
    h.state.croppingElementId ||
    h.state.selectedLinearElement?.isEditing
  );

/** what a pick left on screen, without the ids that differ between runs */
const outcome = () => ({
  elements: live().map((element) => ({
    type: element.type,
    box: [element.x, element.y, element.width, element.height, element.angle],
    locked: element.locked,
    framed: !!element.frameId,
    groups: element.groupIds.length,
    bound: element.boundElements?.length ?? 0,
    pinned: element.customData,
  })),
  selected: live().map(({ id }) => !!h.state.selectedElementIds[id]),
  linkEditor: !!document.querySelector(".excalidraw-hyperlinkContainer-input"),
  ring: !!find("radial-palette"),
  isEditing: isEditing(),
  openMenu: h.state.openMenu,
  openDialog: h.state.openDialog,
  openPopup: h.state.openPopup,
  toast: h.state.toast?.message ?? null,
  error: h.state.errorMessage,
});

describe("the menu of a held item", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const json = await serializeAsClipboardJSON({
      elements: [box("pasted")],
      files: null,
    });
    navigator.clipboard.readText = async () => json;
    document.elementFromPoint = () => GlobalTestState.interactiveCanvas;
  });

  afterEach(async () => {
    touch("pointerUp", FREE);
    act(() => h.app.radialPalette.close());
    vi.useRealTimers();
    vi.restoreAllMocks();
    await settle();
  });

  /** holds the item with a tool out, and picks a button of its menu or an
   * entry of More */
  const pick = async (entry: string, type: ToolType, locked = true) => {
    const fixture = FIXTURES[BUTTONS[entry] ?? ENTRIES[entry]];
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    unmountComponent();
    await render(<Excalidraw radialPalette handleKeyboardGlobally />);
    API.setAppState({ width: 1000, height: 800 });
    vi.spyOn(
      h.app.excalidrawContainerValue.container!,
      "getBoundingClientRect",
    ).mockReturnValue(new DOMRect(0, 0, 1000, 800));
    API.updateScene({
      elements: fixture.elements(),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    fixture.before?.();
    if (entry === "redo") {
      act(() =>
        h.app.actionManager.executeAction(h.app.actionManager.actions.undo),
      );
    }
    act(() => h.app.setActiveTool({ type, locked }));
    const { activeTool } = h.state;
    if (fixture.selected) {
      const { selected } = fixture;
      API.setSelectedElements(live().filter(({ id }) => selected.includes(id)));
    }
    touch("pointerDown", fixture.at);
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY));
    touch("pointerUp", fixture.at);
    vi.useRealTimers();
    const tap = (id: string) => {
      const button = find(id)!;
      fireEvent.pointerDown(button, { pointerId: 5, pointerType: "touch" });
      fireEvent.pointerUp(button, { pointerId: 5, pointerType: "touch" });
      fireEvent.click(button, { detail: 1 });
    };
    tap(`item-menu-${entry in BUTTONS ? entry : "more"}`);
    if (entry in BUTTONS) {
      return activeTool;
    }
    const before = places();
    const found = find(entry)!;
    fireEvent.click(found.querySelector("button") ?? found);
    await settle();
    if (entry === "arrangeElements") {
      // it lays the boxes out in its own time
      await waitFor(() => expect(places()).not.toEqual(before));
    }
    return activeTool;
  };

  describe("an entry of the full menu, opened from a held item", () => {
    const bySelect = new Map<string, ReturnType<typeof outcome>>();

    const TOOLS: ToolType[] = [
      "selection",
      "hand",
      "freedraw",
      "rectangle",
      "eraser",
    ];
    const rows = Object.keys(ENTRIES).flatMap((entry) =>
      TOOLS.filter(
        (type) =>
          // a selection puts the eraser away before the hold
          (type !== "eraser" || !FIXTURES[ENTRIES[entry]].selected) &&
          // with Select, selecting is a step of its own, the first one undone
          (type !== "selection" || entry !== "undo"),
      ).map((type) => [entry, type] as const),
    );

    it.each(rows)(
      "%s does with the %s out what it does with Select",
      async (entry, type) => {
        if (!bySelect.has(entry)) {
          await pick(entry, entry === "undo" ? "hand" : "selection");
          bySelect.set(entry, outcome());
        }
        const tool = await pick(entry, type);
        const { selected, ...expected } = bySelect.get(entry)!;
        expect(outcome()).toMatchObject(expected);

        const isAtWork =
          expected.isEditing || expected.linkEditor || expected.ring;
        const isInside = entry === "selectAllElementsInFrame";
        if (isAtWork || (isInside && type === "eraser")) {
          expect(h.state.activeTool.type).toBe("selection");
        } else {
          expect(h.state.activeTool).toEqual(tool);
        }
        expect(outcome().selected).toEqual(
          isAtWork || isInside || FIXTURES[ENTRIES[entry]].selected
            ? selected
            : selected.map(() => false),
        );
      },
    );

    it("does its own work, in a sample of the table", async () => {
      await pick("undo", "freedraw");
      expect(live()[0].x).toBe(350);
      await pick("paste", "freedraw");
      expect(live()).toHaveLength(3);
      await pick("hyperlink", "freedraw");
      expect(outcome().linkEditor).toBe(true);
      await pick("openStyleRing", "eraser");
      expect(outcome()).toMatchObject({ ring: true, selected: [false, true] });
      await pick("cropEditor", "freedraw");
      expect(isEditing()).toBe(true);
      await pick("toggleLinearEditor", "freedraw");
      expect(isEditing()).toBe(true);
    });

    it("has a row in the table above", async () => {
      await pick("copy", "selection");
      const items: ContextMenuItems = (h.app as any).getContextMenuItems(
        "element",
      );
      const names = items.flatMap((item) =>
        !item || item === CONTEXT_MENU_SEPARATOR
          ? []
          : "row" in item
          ? item.actions.map(({ name }) => name)
          : [item.name],
      );
      expect([...names].sort()).toEqual(Object.keys(ENTRIES).sort());
    });
  });

  describe("the tool that was out before the menu", () => {
    const WORK = [
      "more",
      "editText",
      "toggleLinearEditor",
      "cropEditor",
      "hyperlink",
      "openStyleRing",
    ] as const;

    const escape = () =>
      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: "Escape",
      });

    const ENDS: Record<string, (work: typeof WORK[number]) => void> = {
      Escape: escape,
      "a tap away": (work) => {
        if (work === "openStyleRing") {
          const backdrop = find("radial-palette-backdrop")!;
          fireEvent.pointerDown(backdrop, {
            pointerId: 1,
            pointerType: "touch",
          });
          // the backdrop is gone by now
          touch("pointerUp", FREE);
          return;
        }
        touch("pointerDown", FREE);
        if (work === "editText") {
          fireEvent.blur(document.querySelector(".excalidraw-wysiwyg")!);
        }
        expect(h.state.activeTool.type).toBe("selection");
        touch("pointerUp", FREE);
      },
      "a remote delete": () =>
        API.updateScene({
          elements: h.elements.map((element) =>
            newElementWith(element, { isDeleted: true }),
          ),
          captureUpdate: CaptureUpdateAction.NEVER,
        }),
      "another tool picked": () =>
        act(() => h.app.setActiveTool({ type: "ellipse" })),
    };

    const TOOLS: ToolType[] = [
      "hand",
      "freedraw",
      "rectangle",
      "arrow",
      "eraser",
    ];
    const rows = WORK.flatMap((work) =>
      Object.keys(ENDS).flatMap((end) =>
        TOOLS.flatMap((type) =>
          [false, true].map(
            (locked) =>
              [work, end, locked ? "locked" : "unlocked", type] as const,
          ),
        ),
      ),
    );

    it.each(rows)(
      "%s, ended by %s, with %s %s",
      async (work, end, lock, type) => {
        const tool = await pick(work, type, lock === "locked");
        expect(h.state.activeTool.type).toBe("selection");
        await settle();

        const before = live().length;
        ENDS[end](work);
        await settle();

        if (end === "another tool picked") {
          expect(h.state.activeTool.type).toBe("ellipse");
          return;
        }
        expect(h.state.activeTool).toEqual(tool);
        expect(isEditing()).toBe(false);
        expect(h.state.contextMenu).toBeNull();
        expect(outcome().selected).not.toContain(true);
        // the press that ended it left no mark
        expect(live()).toHaveLength(end === "a remote delete" ? 0 : before);
      },
    );

    it("leaves no listeners when the editor goes away first", async () => {
      const added = vi.spyOn(window, "addEventListener");
      const removed = vi.spyOn(window, "removeEventListener");
      await pick("hyperlink", "hand", false);
      const downs = (spy: typeof added | typeof removed) =>
        spy.mock.calls.filter(([type]) => type === "pointerdown").length;
      unmountComponent();
      expect(downs(removed)).toBeGreaterThanOrEqual(downs(added));
      await render(<Excalidraw />);
    });

    it("comes back at the next press when a paste never ends", async () => {
      // a clipboard prompt nobody answers
      navigator.clipboard.readText = () => new Promise(() => {});
      const tool = await pick("paste", "hand", false);
      expect(h.state.activeTool.type).toBe("selection");
      touch("pointerDown", FREE);
      touch("pointerUp", FREE);
      await settle();
      expect(h.state.activeTool).toEqual(tool);
    });
  });

  describe("an ink picked after the menu", () => {
    const RED = "#e03131";
    const inks = () => live().map(({ strokeColor }) => strokeColor);

    it.each(
      ["duplicate", "front", "duplicateSelection", "copyStyles"].flatMap(
        (entry) =>
          (["freedraw", "hand", "rectangle", "selection"] as const).map(
            (type) => [entry, type] as const,
          ),
      ),
    )("is for what is drawn next: %s, with the %s", async (entry, type) => {
      const tool = await pick(entry, type, false);
      await settle();
      const before = inks();
      expect(before).not.toContain(RED);
      act(() => h.app.radialPalette.pickInk(RED));
      expect(inks()).toEqual(before);
      expect(h.state.currentItemStrokeColor).toBe(RED);
      expect(h.state.activeTool).toEqual(tool);
    });

    it("is for the item while the style ring is open on it", async () => {
      await pick("openStyleRing", "freedraw", false);
      act(() => h.app.radialPalette.pickInk(RED));
      expect(inks().filter((ink) => ink === RED)).toHaveLength(1);
    });

    it("is for the items that were selected before the hold", async () => {
      await pick("bringToFront", "freedraw", false);
      expect(outcome().selected).not.toContain(true);
      await pick("alignLeft", "selection", false);
      await settle();
      act(() => h.app.radialPalette.pickInk(RED));
      expect(inks()).toEqual([RED, RED, RED]);
    });

    it("is not for an item held twice in a row", async () => {
      await pick("hyperlink", "hand", false);
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      touch("pointerDown", IN);
      act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY));
      touch("pointerUp", IN);
      vi.useRealTimers();
      expect(find("item-menu")).not.toBeNull();
      act(() => h.app.itemMenu.close());
      await settle();
      expect(outcome().selected).not.toContain(true);
      expect(h.state.activeTool.type).toBe("hand");
    });
  });
});
