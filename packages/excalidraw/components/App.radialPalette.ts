import { POINTER_BUTTON, TOUCH_CTX_MENU_TIMEOUT } from "@excalidraw/common";

import type App from "./App";

/** how long a finger holds still for a long press, in ms */
export const LONG_PRESS_DELAY = TOUCH_CTX_MENU_TIMEOUT;

/** how far a finger may drift and still count as holding still, in CSS px */
export const LONG_PRESS_TOLERANCE = 10;

/** the `buttons` bit of a pen's barrel button */
const BARREL_BUTTON = 2;

/**
 * The input a `contextmenu` came from. It is a `PointerEvent` in Chromium;
 * Firefox may send a `MouseEvent` that names its source in `mozInputSource`.
 */
export const pointerTypeOf = (event: MouseEvent): string | undefined => {
  if ("pointerType" in event && typeof event.pointerType === "string") {
    if (event.pointerType) {
      return event.pointerType;
    }
  }
  const source = (event as { mozInputSource?: number }).mozInputSource;
  // MouseEvent.MOZ_SOURCE_PEN and MOZ_SOURCE_TOUCH
  return source === 2 ? "pen" : source === 5 ? "touch" : undefined;
};

/** Opens the radial palette at the tip of a pen pressed with its barrel
 * button held. */
export class AppRadialPaletteGestures {
  private barrelHeld = false;

  constructor(
    private readonly app: App,
    private readonly dependencies: {
      /** ends the press in progress as a lift at `event` would, keeping
       * what it drew */
      endPress: (event: PointerEvent) => void;
    },
  ) {}

  private get enabled() {
    const { app } = this;
    return !app.state.viewModeEnabled && app.isInteractionEnabled();
  }

  /** opens the palette at `point`; with `pointerId`, that pointer is down
   * and lifting it after a drag picks */
  private open(
    point: { clientX: number; clientY: number },
    pointerId: number | null,
  ) {
    const at = { x: point.clientX, y: point.clientY };
    this.app.itemMenu.close();
    this.app.radialPalette.open({
      at,
      flick: pointerId === null ? null : { pointerId, start: at },
    });
  }

  /**
   * A pointerdown on the canvas. Returns true when it is the palette's, so
   * the editor must not act on it.
   */
  onPointerDown = (event: PointerEvent): boolean => {
    if (
      !this.enabled ||
      event.pointerType !== "pen" ||
      !(
        event.button === POINTER_BUTTON.SECONDARY ||
        event.buttons & BARREL_BUTTON
      )
    ) {
      return false;
    }
    this.barrelHeld = true;
    if (!this.app.radialPalette.session) {
      this.open(event, event.pointerId);
    }
    return true;
  };

  /** a pointermove over the canvas: a hovering pen's barrel button */
  onPointerMove = (event: PointerEvent) => {
    if (event.pointerType !== "pen") {
      return;
    }
    const held = !!(event.buttons & BARREL_BUTTON);
    if (
      held &&
      !this.barrelHeld &&
      this.enabled &&
      !this.app.radialPalette.session
    ) {
      const tipDown = !!(event.buttons & 1);
      if (tipDown) {
        // mid-stroke: the stroke ends here, and the flick is the palette's
        this.dependencies.endPress(event);
      }
      this.open(event, tipDown ? event.pointerId : null);
    }
    this.barrelHeld = held;
  };

  /** A `contextmenu` on the canvas. Returns true when it is a pen's barrel
   * button, and so the palette's. */
  onContextMenu = (event: MouseEvent): boolean => {
    if (!this.enabled || pointerTypeOf(event) !== "pen") {
      return false;
    }
    if (!this.app.radialPalette.session) {
      this.open(event, null);
    }
    return true;
  };
}
