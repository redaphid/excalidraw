import { addEventListener, EVENT } from "@excalidraw/common";

import { TwoFingerDoubleTap } from "./App.twoFingerTap";

import type { History } from "../history";
import type App from "./App";

/** a press on one of these is a press on a control, never half of an undo */
const CONTROLS =
  "button, input, select, textarea, a, label, [contenteditable='true'], [role='button'], .palette-dock, .RadialPalette";

/**
 * Undo on a double two-finger tap anywhere in the editor but its controls,
 * whatever tool is out.
 *
 * It listens on the window's capture phase, once, from the editor's mount. A
 * host that takes touches for itself (a drawing layer over the canvas, say)
 * can only do so from listeners it adds later, so the editor still hears every
 * finger, and there is one recogniser and one undo. `App.addEventListeners`
 * runs again mid-session, which would lose that place.
 */
export class AppTwoFingerUndo {
  private taps = new TwoFingerDoubleTap();
  /** the undo stack's depth when a possible double tap began */
  private historyDepth = 0;
  private unlisten: (() => void)[] = [];

  constructor(
    private app: App,
    private deps: {
      getContainer: () => HTMLElement | null;
      getHistory: () => History;
      undo: () => void;
    },
  ) {}

  mount() {
    this.destroy();
    const target = this.app.ownerWindow;
    const options = { capture: true, passive: true };
    this.unlisten = [
      addEventListener(target, EVENT.POINTER_DOWN, this.onDown, options),
      addEventListener(target, EVENT.POINTER_MOVE, this.onMove, options),
      addEventListener(target, EVENT.POINTER_UP, this.onUp, options),
      addEventListener(target, EVENT.POINTER_CANCEL, this.onCancel, options),
    ];
  }

  destroy() {
    this.unlisten.forEach((unlisten) => unlisten());
    this.unlisten = [];
    this.taps = new TwoFingerDoubleTap();
  }

  private onDown = (event: PointerEvent) => {
    const target = event.target as Element | null;
    if (
      event.pointerType !== "touch" ||
      !this.deps.getContainer()?.contains(target) ||
      target?.closest(CONTROLS)
    ) {
      return;
    }
    if (
      this.taps.down(
        event.pointerId,
        event.clientX,
        event.clientY,
        event.timeStamp,
      )
    ) {
      this.historyDepth = this.deps.getHistory().undoStack.length;
    }
  };

  private onMove = (event: PointerEvent) => {
    this.taps.move(event.pointerId, event.clientX, event.clientY);
  };

  private onCancel = (event: PointerEvent) => {
    this.taps.cancel(event.pointerId);
  };

  private onUp = (event: PointerEvent) => {
    if (
      !this.taps.up(event.pointerId, event.timeStamp) ||
      this.app.state.viewModeEnabled
    ) {
      return;
    }
    // the fingers of the taps landed as clicks first, and a click on the
    // canvas changes the selection: undo what came before the gesture
    this.deps.getHistory().dropAppStateEntriesSince(this.historyDepth);
    this.deps.undo();
  };
}
