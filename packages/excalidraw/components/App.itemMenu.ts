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
  /** the item was selected before the press */
  wasSelected: boolean;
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
  /** they were selected before the hold, which then leaves them so */
  wasSelected: boolean;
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

/** the selection tool, on loan to what a menu opened. The tool that was out
 * comes back when that is over */
type Loan = Readonly<{
  activeTool: AppState["activeTool"];
  held: OpenItemMenu["held"];
  wasSelected: boolean;
  /** pointers down since: the editor may yet change the tool as one lifts */
  pressed: Set<number>;
  /** actions that have yet to finish (a paste reads the clipboard first) */
  running: Set<Promise<unknown>>;
  release: () => void;
}>;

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
  private loan: Loan | null = null;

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
    const { pointerId, trail, selection } = waiting;
    const activeTool = this.loan?.activeTool ?? waiting.activeTool;
    // an earlier hold's selection is not the user's own
    const wasSelected = waiting.wasSelected && (this.loan?.wasSelected ?? true);
    this.endLoan();
    // still waiting while the press ends, or its last moves would pan
    this.dependencies.abandonPress(pointerId, activeTool);
    this.current = IDLE;
    flushSync(() => app.setState({ ...selection, showHyperlinkPopup: false }));
    const { x, y } = trail.last;
    this.open({ x, y }, activeTool, wasSelected, {
      pointerId,
      start: { x, y },
      trail,
    });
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
      wasSelected: Object.keys(selection.selectedElementIds).every(
        (id) => this.app.state.selectedElementIds[id],
      ),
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
    wasSelected: boolean,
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
      wasSelected,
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
   * away, or what a menu opened may be over */
  onUpdate() {
    const menu = this.get();
    if (menu && !this.isHeld(menu)) {
      this.close();
    }
    if (this.loan) {
      // an entry of the full menu acts right after that has closed
      this.app.ownerWindow.queueMicrotask(this.settle);
    }
  }

  /** the editor unmounts */
  destroy() {
    this.endLoan();
    this.end();
  }

  /** a tool was picked, which wins over the one to put back */
  onToolPicked() {
    this.endLoan();
    this.end();
  }

  /** an action that finishes later, with the held item still selected */
  waitFor(action: Promise<unknown>) {
    const { loan } = this;
    if (loan) {
      loan.running.add(action);
      const done = () => {
        loan.running.delete(action);
        this.settle();
      };
      action.then(done, done);
    }
  }

  /** what a menu opened still needs the selection tool */
  private isAtWork({ activeTool, held, running }: Loan) {
    const { app } = this;
    const { state } = app;
    if (running.size || state.editingTextElement) {
      return true;
    }
    const selected = app.scene.getSelectedElements(state);
    return (
      selected.length > 0 &&
      !!(
        state.contextMenu ||
        state.croppingElementId ||
        state.selectedLinearElement?.isEditing ||
        (state.showHyperlinkPopup === "editor" && selected.length === 1) ||
        app.radialPalette.session ||
        // the editor puts an eraser away while anything is selected
        (activeTool.type === "eraser" && this.isInside(held))
      )
    );
  }

  /** what a held frame holds got selected in its place, to be worked on */
  private isInside(held: Loan["held"]) {
    return this.app.scene
      .getSelectedElements(this.app.state)
      .every(
        ({ id, frameId }) => !!frameId && held.has(frameId) && !held.has(id),
      );
  }

  private lend({ activeTool, held, wasSelected }: OpenItemMenu) {
    this.endLoan();
    const { app } = this;
    const { ownerWindow } = app;
    const pressed = new Set<number>();
    const running = new Set<Promise<unknown>>();
    const onLift = ({ pointerId }: PointerEvent) => {
      // after the editor has handled the lift
      ownerWindow.setTimeout(() => {
        pressed.delete(pointerId);
        this.settle();
      });
    };
    const unwatch = this.watch({
      [EVENT.POINTER_DOWN]: ({ pointerId }) => {
        pressed.add(pointerId);
        // moved on: a clipboard prompt may never be answered
        running.clear();
      },
      [EVENT.POINTER_UP]: onLift,
      [EVENT.POINTER_CANCEL]: onLift,
    });
    const unsubscribe = app.radialPalette.subscribe(this.settle);
    this.loan = {
      activeTool,
      held,
      wasSelected,
      pressed,
      running,
      release: () => {
        unwatch();
        unsubscribe();
      },
    };
  }

  private endLoan() {
    this.loan?.release();
    this.loan = null;
  }

  /** the one place that decides which tool is out after a menu: the selection
   * tool while what it opened is at work, then the one that was out before */
  private settle = () => {
    const { loan, app } = this;
    if (!loan || this.current.phase !== "idle") {
      return;
    }
    const { state } = app;
    if (this.isAtWork(loan)) {
      if (!isSelectionLikeTool(state.activeTool.type)) {
        this.setTool(
          updateActiveTool(state, { type: state.preferredSelectionTool.type }),
        );
      }
      return;
    }
    if (loan.pressed.size) {
      return;
    }
    const isKept = loan.wasSelected || this.isInside(loan.held);
    this.endLoan();
    // applied now, before the editor's own way out of an edit whose element
    // is gone, which would take the tool away again
    flushSync(() => {
      app.setState((state) => ({
        // what someone else's delete left open, on nothing
        contextMenu: null,
        croppingElementId: null,
        selectedLinearElement: state.selectedLinearElement?.isEditing
          ? null
          : state.selectedLinearElement,
        showHyperlinkPopup:
          state.showHyperlinkPopup === "editor"
            ? false
            : state.showHyperlinkPopup,
      }));
      if (!isKept) {
        // left behind, it would take the next ink picked for the pen
        app.setState({
          selectedElementIds: {},
          selectedGroupIds: {},
          editingGroupId: null,
          selectedLinearElement: null,
          showHyperlinkPopup: false,
        });
      }
      if (isSelectionLikeTool(state.activeTool.type)) {
        this.setTool(loan.activeTool);
      }
    });
  };

  private setTool(activeTool: AppState["activeTool"]) {
    this.app.setState({ activeTool });
    this.app.cursor.applyForTool(activeTool);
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
    this.lend(menu);
    flushSync(() => item.onPick());
    this.settle();
  }

  close = () => {
    const menu = this.get();
    this.end();
    if (menu) {
      this.lend(menu);
      // this may be an editor update, which cannot start another
      this.app.ownerWindow.queueMicrotask(this.settle);
    }
  };

  private end() {
    if (this.current.phase !== "idle") {
      this.current.release();
      this.set(IDLE);
    }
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
