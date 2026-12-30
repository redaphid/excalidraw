import {
  getElementAbsoluteCoords,
  isFrameLikeElement,
} from "@excalidraw/element";
import { pointFrom, pointRotateRads } from "@excalidraw/math";

import type { GlobalPoint, Radians } from "@excalidraw/math";
import type {
  ElementsMap,
  ExcalidrawElement,
  ExcalidrawFrameLikeElement,
  NonDeletedExcalidrawElement,
} from "@excalidraw/element/types";

import { zoomToFitBounds } from "../../viewport";

import type { AnimationOptions } from "../../viewport";
import type { AppState, Offsets } from "../../types";

/** one stop of a presentation: a frame, how the camera gets to it, and how
 * long it stays */
export type SlideStep = {
  frameId: string;
  /** `flight` zooms out, pans and zooms in; `direct` goes straight; `cut`
   * jumps */
  transition: "flight" | "direct" | "cut";
  /** how long the move takes, in ms; the transition's own time by default */
  durationMs?: number;
  /** ms to stay before moving on when autoplaying; null waits for a tap */
  waitMs: number | null;
};

type Move = Pick<SlideStep, "transition" | "durationMs">;

const DURATION_MS = { flight: 1600, direct: 900 } as const;

const durationOf = ({ transition, durationMs }: Move) =>
  transition === "cut" ? 0 : durationMs ?? DURATION_MS[transition];

/** the camera move into a step, as `setViewport` takes it */
export const slideAnimation = (move: Move): AnimationOptions | false =>
  move.transition === "cut"
    ? false
    : { path: move.transition, duration: durationOf(move) };

/** ms from the start of a step's move until the next one is due, or null
 * when it waits for a tap */
export const advanceAfter = (step: SlideStep, waitMs: number | null) => {
  const wait = waitMs ?? step.waitMs;
  return wait === null ? null : durationOf(step) + wait;
};

export const moveTo = (
  index: number,
  delta: number,
  length: number,
  loop: boolean,
) =>
  loop
    ? (((index + delta) % length) + length) % length
    : Math.min(Math.max(index + delta, 0), length - 1);

// -----------------------------------------------------------------------------
// the stage
// -----------------------------------------------------------------------------

/** an editor this narrow puts the buttons in a row along the bottom */
export const PHONE_MAX_WIDTH = 600;

export type RailSide = "left" | "right";

/** room around a slide, clear of the buttons, the title and the hint */
export const roomFor = (rail: RailSide, phone: boolean): Offsets =>
  phone
    ? { top: 56, right: 8, bottom: 96, left: 8 }
    : {
        top: 56,
        bottom: 48,
        left: rail === "left" ? 112 : 32,
        right: rail === "left" ? 32 : 112,
      };

export type Rect = { x: number; y: number; width: number; height: number };

/** where `setViewport` with `fit: "contain"` lands a frame, in px from the
 * editor's top left */
export const slideRect = (
  frame: ExcalidrawFrameLikeElement,
  room: Offsets,
  state: AppState,
): Rect => {
  const { scrollX, scrollY, zoom } = zoomToFitBounds({
    bounds: [
      frame.x,
      frame.y,
      frame.x + frame.width,
      frame.y + frame.height,
    ] as Parameters<typeof zoomToFitBounds>[0]["bounds"],
    appState: state,
    canvasOffsets: room,
    fit: "contain",
  }).appState;
  return {
    x: (frame.x + scrollX) * zoom.value,
    y: (frame.y + scrollY) * zoom.value,
    width: frame.width * zoom.value,
    height: frame.height * zoom.value,
  };
};

/** `setViewport`'s easing as CSS: in and out along a flight, out only on a
 * direct move */
const CURVE = {
  flight: "cubic-bezier(0.65, 0, 0.35, 1)",
  direct: "cubic-bezier(0.25, 1, 0.5, 1)",
} as const;

/** the CSS transition that keeps the hole around a slide on the slide while
 * the camera moves */
export const glide = (move: Move): string | undefined => {
  const { transition } = move;
  return transition === "cut"
    ? undefined
    : ["left", "top", "width", "height"]
        .map((side) => `${side} ${durationOf(move)}ms ${CURVE[transition]}`)
        .join(", ");
};

/** px a finger travels sideways before a stroke is a swipe, not a tap */
const SWIPE_PX = 48;

/** a stroke across the stage as a step: left goes on, right goes back, and
 * one that runs mostly up or down does neither */
export const swipeOf = (dx: number, dy: number): -1 | 0 | 1 =>
  Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy) * 1.5
    ? 0
    : dx < 0
    ? 1
    : -1;

// -----------------------------------------------------------------------------
// links
// -----------------------------------------------------------------------------

/** whether a scene point is in an element's rotated box, give or take
 * `slop` */
const covers = (
  element: ExcalidrawElement,
  point: GlobalPoint,
  slop: number,
  elementsMap: ElementsMap,
) => {
  const [x1, y1, x2, y2, cx, cy] = getElementAbsoluteCoords(
    element,
    elementsMap,
  );
  const [x, y] = pointRotateRads(
    point,
    pointFrom<GlobalPoint>(cx, cy),
    -element.angle as Radians,
  );
  return x >= x1 - slop && x <= x2 + slop && y >= y1 - slop && y <= y2 + slop;
};

/** the topmost element with a link under a scene point, as a slide shows it:
 * never a frame, whose link would take every tap, and never where the
 * element's frame clips it away */
export const linkedElementAt = (
  elements: readonly NonDeletedExcalidrawElement[],
  elementsMap: ElementsMap,
  point: GlobalPoint,
  slop: number,
) => {
  for (let i = elements.length - 1; i >= 0; i--) {
    const element = elements[i];
    if (
      !element.link?.trim() ||
      isFrameLikeElement(element) ||
      !covers(element, point, slop, elementsMap)
    ) {
      continue;
    }
    const frame = element.frameId && elementsMap.get(element.frameId);
    if (!frame || covers(frame, point, 0, elementsMap)) {
      return element;
    }
  }
  return null;
};

/** the web page a link names, or null for any other scheme or none */
export const webUrl = (link: string, here: string): URL | null => {
  const trimmed = link.trim();
  try {
    const url = /^[/?#]/.test(trimmed)
      ? new URL(trimmed, here)
      : new URL(trimmed);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
};
