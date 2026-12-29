/**
 * What a press on the dial or its grip becomes: a tap, a spin along the
 * edge, a trace inward or after a hold, or a pull off the edge.
 */

import { type Dock, dockSigns } from "./corner";
import {
  coast,
  DETENT_PX,
  FLICK_SPEED,
  speedOf,
  type Travelled,
} from "./flick";

const SLOP_PX = 10;

const UNDOCK_PX = 48;

export const HOLD_MS = 350;

export type Sample = Readonly<{ x: number; y: number; t: number }>;

export type Gesture = Readonly<{
  dock: Dock;
  start: Sample;
  mode: "pending" | "spin" | "pull" | "trace";
  samples: readonly Travelled[];
  steps: number;
  pull: number;
}>;

export type Moved = Readonly<{
  gesture: Gesture;
  open: boolean;
  step: number;
  pull: number;
}>;

export type Lifted =
  | Readonly<{ kind: "tap" }>
  | Readonly<{ kind: "choose" }>
  | Readonly<{ kind: "close" }>
  | Readonly<{ kind: "coast"; delta: number; ticks: readonly number[] }>
  | Readonly<{ kind: "undock" }>
  | Readonly<{ kind: "spring" }>
  | Readonly<{ kind: "trace" }>;

const travelOf = (gesture: Gesture, at: Sample) => {
  const signs = dockSigns(gesture.dock);
  const along =
    signs.axis === "x" ? at.x - gesture.start.x : at.y - gesture.start.y;
  return signs.spin * along;
};

const pullOf = (gesture: Gesture, at: Sample) => {
  const { pull } = dockSigns(gesture.dock);
  return Math.max(
    0,
    pull.x * (at.x - gesture.start.x) + pull.y * (at.y - gesture.start.y),
  );
};

const recent = (samples: readonly Travelled[]) => samples.slice(-12);

export const press = (
  dock: Dock,
  at: Sample,
  source: "dial" | "grip" = "dial",
): Gesture => ({
  dock,
  start: at,
  mode: source === "grip" ? "pull" : "pending",
  samples: [{ travel: 0, t: at.t }],
  steps: 0,
  pull: 0,
});

export const hold = (gesture: Gesture): Gesture =>
  gesture.mode === "pending" ? { ...gesture, mode: "trace" } : gesture;

export const move = (gesture: Gesture, at: Sample): Moved => {
  if (gesture.mode === "trace") {
    return { gesture, open: false, step: 0, pull: 0 };
  }
  const signs = dockSigns(gesture.dock);
  const mode =
    gesture.mode !== "pending"
      ? gesture.mode
      : Math.hypot(at.x - gesture.start.x, at.y - gesture.start.y) < SLOP_PX
      ? "pending"
      : Math.abs(at[signs.axis] - gesture.start[signs.axis]) >=
        pullOf(gesture, at)
      ? "spin"
      : "trace";
  const travel = travelOf(gesture, at);
  const steps = mode === "spin" ? Math.trunc(travel / DETENT_PX) : 0;
  const pull = mode === "pull" ? pullOf(gesture, at) : 0;
  return {
    gesture: {
      ...gesture,
      mode,
      samples: recent([...gesture.samples, { travel, t: at.t }]),
      steps,
      pull,
    },
    open: mode === "spin" && gesture.mode !== "spin",
    step: steps - gesture.steps,
    pull,
  };
};

export const lift = (gesture: Gesture, at: Sample): Lifted => {
  if (gesture.mode === "trace") {
    return { kind: "trace" };
  }
  if (gesture.mode === "pending") {
    return { kind: "tap" };
  }
  if (gesture.mode === "pull") {
    return gesture.pull > UNDOCK_PX ? { kind: "undock" } : { kind: "spring" };
  }
  const travel = travelOf(gesture, at);
  const speed = speedOf([...gesture.samples, { travel, t: at.t }]);
  if (Math.abs(speed) > FLICK_SPEED) {
    const glide = coast(travel, speed, gesture.steps);
    if (glide.delta !== 0) {
      return { kind: "coast", ...glide };
    }
  }
  return gesture.steps === 0 ? { kind: "close" } : { kind: "choose" };
};
