/**
 * Where a press meant to end. A finger or a pen slides as it lifts, and the
 * browser may report the lift late, so the last sample is often not the
 * target: the last place the tip rested is.
 */

export type PressSample = Readonly<{ x: number; y: number; t: number }>;

export type Settled = Readonly<{
  x: number;
  y: number;
  /** how long the tip had stayed about there, in ms; 0 with no rest */
  held: number;
}>;

/** how long the tip must rest for a place to count, in ms */
const REST_MS = 50;
/** how far it may wander and still be resting, in CSS px */
const REST_PX = 6;
/** a rest that ended longer than this before the lift was left on purpose */
const LOOK_BACK_MS = 220;
/** how far from the rest still counts towards `held`, in CSS px */
const STAY_PX = 26;

const apart = (a: PressSample, b: PressSample) =>
  Math.hypot(a.x - b.x, a.y - b.y);

/** the last rest in `samples` of a press whose contact ended at `end`; the
 * last sample when there was none */
export const settle = (
  samples: readonly PressSample[],
  end: number,
): Settled => {
  for (let i = samples.length - 1; i >= 0; i--) {
    // a still finger sends no samples, so each one lasts until the next
    if (end - (samples[i + 1]?.t ?? end) >= LOOK_BACK_MS) {
      break;
    }
    let next = i + 1;
    while (
      next < samples.length &&
      apart(samples[next], samples[i]) < REST_PX
    ) {
      next++;
    }
    const left = samples[next]?.t ?? end;
    if (left - samples[i].t < REST_MS) {
      continue;
    }
    let first = i;
    while (first > 0 && apart(samples[first - 1], samples[i]) < STAY_PX) {
      first--;
    }
    const { x, y } = samples[i];
    return { x, y, held: left - samples[first].t };
  }
  const { x, y } = samples[samples.length - 1];
  return { x, y, held: 0 };
};

type Contact = Pick<
  PointerEvent,
  "clientX" | "clientY" | "timeStamp" | "pointerType" | "buttons" | "pressure"
>;

/** a pen off the glass whose lift the browser has not reported yet */
const isAirborne = (event: Contact) =>
  event.pointerType === "pen" && !(event.buttons & 1) && event.pressure === 0;

/** the samples of one press, while it touched */
export class PressTrail {
  private samples: PressSample[];
  private end: number | null = null;

  constructor(start: Contact) {
    this.samples = [{ x: start.clientX, y: start.clientY, t: start.timeStamp }];
  }

  get last() {
    return this.samples[this.samples.length - 1];
  }

  add(event: Contact) {
    if (this.end !== null) {
      return;
    }
    if (isAirborne(event)) {
      this.end = event.timeStamp;
      return;
    }
    this.samples.push({
      x: event.clientX,
      y: event.clientY,
      t: event.timeStamp,
    });
  }

  settle(lift: Contact) {
    return settle(this.samples, this.end ?? lift.timeStamp);
  }
}
