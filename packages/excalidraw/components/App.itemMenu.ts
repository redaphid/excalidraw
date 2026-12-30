import { flushSync } from "react-dom";

import {
  EVENT,
  isSelectionLikeTool,
  updateActiveTool,
} from "@excalidraw/common";

import {
  LONG_PRESS_DELAY,
  LONG_PRESS_TOLERANCE,
  pointerTypeOf,
} from "./App.radialPalette";
import { fanSpots, spotAt } from "./ItemMenu/fan";
import { itemMenuItems } from "./ItemMenu/itemActions";
import { PressTrail } from "./ItemMenu/settle";
import { tick } from "./RadialPalette/dock/haptics";
import { hostControls, safeAreaInsets } from "./RadialPalette/hostChrome";

import type { AppState } from "../types";

import type App from "./App";
import type { Point } from "./ItemMenu/fan";
import type { ItemMenuItem } from "./ItemMenu/itemActions";

/** how long a slide must rest on a button for its lift to pick it, in ms */
const ARM_MS = 50;
/** the same for a button marked `danger` */
const ARM_DANGER_MS = 140;
/** a slide that settles this close to where it began never left the item */
const LEFT_PX = 24;
/** a hold timer this late means the page stalled, in ms */
const STALL_MS = 100;
/** a finger this soon after the pen is the hand that holds it, in ms */
const PALM_MS = 700;

/** the selection a held item gets: its own, or the one it is already in */
export type ItemSelection = Pick<
  AppState,
  | "selectedElementIds"
  | "selectedGroupIds"
  | "editingGroupId"
  | "selectedLinearElement"
>;

/** a press being timed on an item */
type Waiting = Readonly<{
  phase: "waiting";
  pointerId: number;
  start: Point;
  trail: PressTrail;
  selection: ItemSelection;
  /** the press may change it (text falls back to selection on touch) */
  activeTool: AppState["activeTool"];
  release: () => void;
}>;

/** the menu on screen; `slide` is the press that opened it, until it lifts */
export type OpenItemMenu = Readonly<{
  phase: "open";
  items: readonly ItemMenuItem[];
  spots: readonly Point[];
  /** the ids of the held elements, and whether each is locked */
  held: ReadonlyMap<string, boolean>;
  /** the tool out when the press began */
  activeTool: AppState["activeTool"];
  /** the button the slide is on */
  hot: number | null;
  slide: Readonly<{
    pointerId: number;
    start: Point;
    trail: PressTrail;
  }> | null;
  release: () => void;
}>;

/** a tool that leaves no mark */
export const isRestingTool = (type: AppState["activeTool"]["type"]) =>
  isSelectionLikeTool(type) || type === "hand";

/** a pick is still at work on the item with the selection tool: it takes the
 * presses that any other tool would pan or draw with */
const isEditing = (state: AppState) =>
  !!(
    state.editingTextElement ||
    state.croppingElementId ||
    state.selectedLinearElement?.isEditing
  );

const hasSelection = (state: AppState) =>
  Object.keys(state.selectedElementIds).length > 0;

type Phase = Readonly<{ phase: "idle" }> | Waiting | OpenItemMenu;

const IDLE: Phase = { phase: "idle" };

/**
 * The menu a held item opens: a finger, or a pen with no ink in it, held
 * still on an item for `LONG_PRESS_DELAY` fans its actions out round the tip.
 * Slide to one and lift, or lift and then tap one. A hold on empty canvas
 * does nothing.
 */
export class AppItemMenu {
  private current: Phase = IDLE;
  private listeners = new Set<() => void>();
  private penSeenAt = -Infinity;
  /** the tool that was out when the menu opened. The editor's actions fall
   * back to the selection tool; this one comes back until the item is let go:
   * nothing is selected, the canvas is pressed or a tool is picked */
  private toolOut: AppState["activeTool"] | null = null;

  constructor(
    private readonly app: App,
    private readonly dependencies: {
      /** pointers down on the canvas, the newest included */
      getPointerCount: () => number;
      /** what a menu opened at `point` would act on; null on empty canvas */
      selectionAt: (point: {
        clientX: number;
        clientY: number;
      }) => ItemSelection | null;
      /** drops the press in progress, as if it had not happened, and puts
       * back the tool it started with */
      abandonPress: (
        pointerId: number,
        activeTool: AppState["activeTool"],
      ) => void;
    },
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  get = () => (this.current.phase === "open" ? this.current : null);

  isOpen = () => this.current.phase === "open";

  private set(next: Phase) {
    this.current = next;
    this.listeners.forEach((listener) => listener());
  }

  /** the pointer is being timed on an item: until it drifts past the
   * tolerance, a tool with no ink in it must not drag, box-select or pan with it */
  holds(pointerId: number) {
    return (
      this.current.phase === "waiting" &&
      this.current.pointerId === pointerId &&
      isRestingTool(this.current.activeTool.type)
    );
  }

  /** a pointerdown on the canvas, before the editor acts on it */
  onPointerDown(event: PointerEvent) {
    // a second pointer: a pinch, a pan or a palm, never a hold
    this.close();
    this.letGo();
    const { app } = this;
    const { state } = app;
    const { type } = state.activeTool;
    if (event.pointerType === "pen") {
      this.penSeenAt = event.timeStamp;
    }
    const mayHold =
      event.pointerType === "touch"
        ? event.timeStamp - this.penSeenAt > PALM_MS
        : event.pointerType === "pen" &&
          event.button === 0 &&
          isRestingTool(type);
    if (
      !mayHold ||
      state.viewModeEnabled ||
      !app.isInteractionEnabled() ||
      !app.isDefaultUIEnabled() ||
      this.dependencies.getPointerCount() !== 1 ||
      app.pan.isActive() ||
      app.radialPalette.session ||
      state.multiElement ||
      state.editingTextElement ||
      state.croppingElementId ||
      state.selectedLinearElement?.isEditing
    ) {
      return;
    }
    const selection = this.dependencies.selectionAt(event);
    if (selection) {
      this.wait(event, selection);
    }
  }

  onPointerMove(event: PointerEvent) {
    if (event.pointerType === "pen") {
      this.penSeenAt = event.timeStamp;
    }
  }

  /**
   * A `contextmenu` on the canvas. Returns true when it is the browser's own
   * long press, which opens the menu now if a press is being timed, and does
   * nothing if it comes after the menu.
   */
  onContextMenu(event: MouseEvent): boolean {
    if (this.app.state.viewModeEnabled || !this.app.isInteractionEnabled()) {
      return false;
    }
    const type = this.current.phase === "idle" ? pointerTypeOf(event) : "touch";
    const isLongPress =
      type === "touch" ||
      // a barrel button's press is the palette's, and is not counted
      (type === "pen" && this.dependencies.getPointerCount() > 0);
    if (isLongPress) {
      this.fire();
    }
    return isLongPress;
  }

  private fire = () => {
    const { current: waiting, app } = this;
    if (waiting.phase !== "waiting") {
      return;
    }
    waiting.release();
    const { pointerId, trail, activeTool, selection } = waiting;
    // still waiting while the press ends, or its last moves would pan
    this.dependencies.abandonPress(pointerId, activeTool);
    this.current = IDLE;
    flushSync(() => app.setState({ ...selection, showHyperlinkPopup: false }));
    const { x, y } = trail.last;
    this.open({ x, y }, activeTool, { pointerId, start: { x, y }, trail });
  };

  private wait(event: PointerEvent, selection: ItemSelection) {
    const { pointerId } = event;
    const start = { x: event.clientX, y: event.clientY };
    const trail = new PressTrail(event);
    const { ownerWindow } = this.app;
    const due = ownerWindow.performance.now() + LONG_PRESS_DELAY;
    let timer = ownerWindow.setTimeout(() => {
      if (ownerWindow.performance.now() - due > STALL_MS) {
        // the page stalled: moves it held back may yet make this a drag
        timer = ownerWindow.setTimeout(this.fire, STALL_MS);
      } else {
        this.fire();
      }
    }, LONG_PRESS_DELAY);
    const stop = this.watch({
      [EVENT.POINTER_MOVE]: (move) => {
        if (move.pointerId === pointerId) {
          trail.add(move);
          if (
            Math.hypot(move.clientX - start.x, move.clientY - start.y) >
            LONG_PRESS_TOLERANCE
          ) {
            this.close();
          }
        }
      },
      [EVENT.POINTER_DOWN]: (down) => {
        if (down.pointerId !== pointerId) {
          this.close();
        }
      },
      [EVENT.POINTER_UP]: (up) => {
        if (up.pointerId === pointerId) {
          this.close();
        }
      },
      [EVENT.POINTER_CANCEL]: (cancel) => {
        if (cancel.pointerId === pointerId) {
          this.close();
        }
      },
    });
    this.set({
      phase: "waiting",
      pointerId,
      start,
      trail,
      selection,
      activeTool: this.app.state.activeTool,
      release: () => {
        ownerWindow.clearTimeout(timer);
        stop();
      },
    });
  }

  private open(
    at: Point,
    activeTool: AppState["activeTool"],
    slide: OpenItemMenu["slide"],
  ) {
    const { app } = this;
    const items = itemMenuItems(app, at);
    const container = app.excalidrawContainerValue.container;
    if (!items.length || !container) {
      return;
    }
    const editor = container.getBoundingClientRect();
    const safe = safeAreaInsets(app.ownerWindow, container);
    const spots = fanSpots(
      at,
      items.length,
      {
        left: editor.left + safe.left,
        top: editor.top + safe.top,
        right: editor.right - safe.right,
        bottom: editor.bottom - safe.bottom,
      },
      hostControls(app.ownerDocument, editor),
    );
    const release = this.watch({
      [EVENT.POINTER_MOVE]: this.onSlide,
      [EVENT.POINTER_UP]: this.onLift,
      [EVENT.POINTER_CANCEL]: this.onLost,
      [EVENT.POINTER_DOWN]: this.onPressElsewhere,
    });
    tick(app.ownerWindow.navigator);
    this.set({
      phase: "open",
      items,
      spots,
      held: new Map(
        app.scene
          .getSelectedElements(app.state)
          .map(({ id, locked }) => [id, locked]),
      ),
      activeTool,
      hot: null,
      slide,
      release,
    });
  }

  private onSlide = (event: PointerEvent) => {
    const menu = this.get();
    if (menu?.slide?.pointerId !== event.pointerId) {
      return;
    }
    menu.slide.trail.add(event);
    const hot = spotAt(menu.spots, menu.slide.trail.last);
    if (hot !== menu.hot) {
      if (hot !== null) {
        tick(this.app.ownerWindow.navigator);
      }
      this.set({ ...menu, hot });
    }
  };

  private onLift = (event: PointerEvent) => {
    const menu = this.get();
    if (!menu?.slide || menu.slide.pointerId !== event.pointerId) {
      return;
    }
    const { start, trail } = menu.slide;
    const settled = trail.settle(event);
    const lifted: OpenItemMenu = { ...menu, slide: null, hot: null };
    if (Math.hypot(settled.x - start.x, settled.y - start.y) < LEFT_PX) {
      this.set(lifted);
      return;
    }
    const index = spotAt(menu.spots, settled);
    if (index === null) {
      this.close();
    } else if (
      menu.items[index].danger
        ? settled.held >= ARM_DANGER_MS &&
          spotAt(menu.spots, trail.last) === index &&
          spotAt(menu.spots, { x: event.clientX, y: event.clientY }) === index
        : settled.held >= ARM_MS
    ) {
      this.pick(index);
    } else {
      // too brief a visit to have meant it: a tap can still pick
      this.set(lifted);
    }
  };

  /** the browser took the press away, which picks nothing */
  private onLost = (event: PointerEvent) => {
    const menu = this.get();
    if (menu?.slide?.pointerId === event.pointerId) {
      this.set({ ...menu, slide: null, hot: null });
    }
  };

  private onPressElsewhere = (event: PointerEvent) => {
    const onMenu =
      event.target instanceof Element && event.target.closest(".ItemMenu");
    // a second finger while the first still slides, or a press outside
    if (this.get()?.slide || !onMenu) {
      this.close();
    }
  };

  /** after each editor update: someone else may have taken the held item
   * away, or an action may have changed the tool */
  onUpdate() {
    const menu = this.get();
    if (menu && !this.isHeld(menu)) {
      this.close();
    }
    this.keepTool();
  }

  private keepTool() {
    const { toolOut, app } = this;
    const { state } = app;
    const { activeTool } = state;
    if (
      !toolOut ||
      this.isOpen() ||
      state.contextMenu ||
      state.cursorButton === "down"
    ) {
      return;
    }
    if (isEditing(state)) {
      if (!isSelectionLikeTool(activeTool.type)) {
        this.setTool(
          updateActiveTool(state, { type: state.preferredSelectionTool.type }),
        );
      }
      return;
    }
    const isLetGo = !hasSelection(state);
    if (isLetGo) {
      this.toolOut = null;
    }
    if (
      isSelectionLikeTool(activeTool.type) &&
      activeTool !== toolOut &&
      // the editor puts an eraser away while anything is selected
      (isLetGo || toolOut.type !== "eraser")
    ) {
      this.setTool(toolOut);
    }
  }

  private setTool(activeTool: AppState["activeTool"]) {
    this.app.setState({ activeTool });
    this.app.cursor.applyForTool(activeTool);
  }

  /** a press on the canvas, about to be handled: it is the next thing done
   * with the tool that was out, unless it belongs to an edit or closes the
   * full menu */
  private letGo() {
    const { toolOut, app } = this;
    const { contextMenu } = app.state;
    if (!toolOut || contextMenu || isEditing(app.state)) {
      return;
    }
    this.toolOut = null;
    if (toolOut.type === "eraser") {
      flushSync(() => {
        this.dropSelection();
        this.setTool(toolOut);
      });
    }
  }

  /** a tool was picked: that one stays */
  onToolPicked() {
    this.toolOut = null;
  }

  private isHeld({ held }: OpenItemMenu) {
    return [...held].every(
      ([id, locked]) =>
        this.app.scene.getNonDeletedElement(id)?.locked === locked,
    );
  }

  /** closes the menu and does what button `index` says */
  pick(index: number) {
    const menu = this.get();
    const item = menu?.items[index];
    if (!item) {
      return;
    }
    if (!this.isHeld(menu)) {
      this.close();
      return;
    }
    this.end();
    this.toolOut = menu.activeTool;
    flushSync(() => item.onPick());
    if (!item.keepsSelection && !isRestingTool(menu.activeTool.type)) {
      this.dropSelection();
    }
    this.keepTool();
  }

  close = () => {
    const menu = this.get();
    this.end();
    if (menu && !isRestingTool(menu.activeTool.type)) {
      this.toolOut = menu.activeTool;
      this.dropSelection();
    }
  };

  private end() {
    if (this.current.phase !== "idle") {
      this.current.release();
      this.set(IDLE);
    }
  }

  /** a selection left behind a tool that marks would take the next ink
   * picked */
  private dropSelection() {
    this.app.setState({
      selectedElementIds: {},
      selectedGroupIds: {},
      editingGroupId: null,
      selectedLinearElement: null,
    });
  }

  /** listens on the window, in the capture phase: a host that takes the drag
   * from the editor (its own pan) may stop the moves on their way */
  private watch(handlers: Record<string, (event: PointerEvent) => void>) {
    const win = this.app.ownerWindow;
    const entries = Object.entries(handlers) as [
      "pointermove",
      (event: PointerEvent) => void,
    ][];
    for (const [type, handler] of entries) {
      win.addEventListener(type, handler, { capture: true, passive: true });
    }
    win.addEventListener(EVENT.BLUR, this.close);
    win.addEventListener(EVENT.RESIZE, this.close);
    return () => {
      for (const [type, handler] of entries) {
        win.removeEventListener(type, handler, { capture: true });
      }
      win.removeEventListener(EVENT.BLUR, this.close);
      win.removeEventListener(EVENT.RESIZE, this.close);
    };
  }
}
