/** what an input does to a playing presentation; `toggle` pauses one that
 * plays by itself, else goes on */
export type SlideAction =
  | "next"
  | "prev"
  | "first"
  | "last"
  | "overview"
  | "exit"
  | "toggle";

/** by `KeyboardEvent.key`; a presenter remote sends PageDown and PageUp */
export const SLIDE_KEYS: Readonly<Record<string, SlideAction>> = {
  ArrowRight: "next",
  ArrowDown: "next",
  PageDown: "next",
  ArrowLeft: "prev",
  ArrowUp: "prev",
  PageUp: "prev",
  Home: "first",
  End: "last",
  o: "overview",
  Escape: "exit",
  " ": "toggle",
};

/** the first two knobs of a Midi Fighter Twister at its factory settings: a
 * turn moves a slide every `detents` clicks, a press does `press` */
export const SLIDE_KNOBS = [
  { channel: 1, cc: 0, detents: 4, press: "first" },
  { channel: 1, cc: 1, detents: 1, press: "overview" },
] as const;

/** the pen's eraser end, as Windows Ink reports it */
const ERASER_BUTTON = 5;
const TAP_MS = 300;
/** px the tip may wander during a tap, on the glass and above it */
const TAP_PX = 8;
const HOVER_TAP_PX = 24;
/** a pen button's click also raises a context menu, just after its lift */
const MENU_MS = 600;

const POINTER_EVENTS = [
  "pointerdown",
  "pointermove",
  "pointerup",
  "pointercancel",
] as const;

/** calls `onTap` on each tap of the pen's eraser end and keeps the press
 * from the editor; returns what stops it */
export const onEraserTap = (win: Window, onTap: () => void) => {
  let press: {
    id: number;
    x: number;
    y: number;
    at: number;
    touching: boolean;
    strayed: boolean;
  } | null = null;
  let menuUntil = -Infinity;

  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  const onPointer = (event: PointerEvent) => {
    if (event.pointerType !== "pen") {
      return;
    }
    if (event.type === "pointerdown") {
      if (event.button !== ERASER_BUTTON) {
        return;
      }
      press = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        at: event.timeStamp,
        touching: event.pressure > 0,
        strayed: false,
      };
      return swallow(event);
    }
    if (press?.id !== event.pointerId) {
      return;
    }
    swallow(event);
    press.strayed ||=
      Math.hypot(event.clientX - press.x, event.clientY - press.y) >
      (press.touching ? TAP_PX : HOVER_TAP_PX);
    if (event.type === "pointermove") {
      return;
    }
    const { strayed, touching, at } = press;
    press = null;
    menuUntil = event.timeStamp + MENU_MS;
    if (
      event.type === "pointerup" &&
      !strayed &&
      (!touching || event.timeStamp - at <= TAP_MS)
    ) {
      onTap();
    }
  };

  const onContextMenu = (event: Event) => {
    if (press || event.timeStamp < menuUntil) {
      swallow(event);
    }
  };

  for (const type of POINTER_EVENTS) {
    win.addEventListener(type, onPointer, true);
  }
  win.addEventListener("contextmenu", onContextMenu, true);
  return () => {
    for (const type of POINTER_EVENTS) {
      win.removeEventListener(type, onPointer, true);
    }
    win.removeEventListener("contextmenu", onContextMenu, true);
  };
};
