/** Where the item menu's buttons go: an arc round the finger, opening upward
 * so the hand covers none of it, turned and widened only as far as the
 * screen's edges and what is already on it force. */

export type Point = Readonly<{ x: number; y: number }>;

export type Box = Readonly<{
  left: number;
  top: number;
  right: number;
  bottom: number;
}>;

/** a button's width, in CSS px */
export const SPOT_SIZE = 50;
/** the least room between a button and anything else */
const GAP = 8;
/** from one button's centre to the next, along the arc */
const STEP = 58;
/** each wider arc is tried only when no turn of the last one fits */
const RADII = [96, 122, 150, 180, 215, 250];
const TURN = 5;
const UP = -90;

const HALF = SPOT_SIZE / 2 + GAP;

const inside = ({ x, y }: Point, room: Box) =>
  x >= room.left + HALF &&
  x <= room.right - HALF &&
  y >= room.top + HALF &&
  y <= room.bottom - HALF;

const covers = (box: Box, { x, y }: Point) =>
  x > box.left - HALF &&
  x < box.right + HALF &&
  y > box.top - HALF &&
  y < box.bottom + HALF;

const arcs = function* (at: Point, count: number) {
  for (const radius of RADII) {
    const step = ((STEP / radius) * 180) / Math.PI;
    for (let turn = 0; turn <= 180; turn += TURN) {
      for (const middle of turn ? [UP + turn, UP - turn] : [UP]) {
        yield Array.from({ length: count }, (_, i): Point => {
          const angle =
            ((middle + (i - (count - 1) / 2) * step) * Math.PI) / 180;
          return {
            x: at.x + radius * Math.cos(angle),
            y: at.y + radius * Math.sin(angle),
          };
        });
      }
    }
  }
};

/** rows from the room's top left, for an editor too small for any arc */
const rows = (count: number, room: Box) => {
  const perRow = Math.max(
    1,
    Math.floor((room.right - room.left - GAP) / (SPOT_SIZE + GAP)),
  );
  return Array.from(
    { length: count },
    (_, i): Point => ({
      x: room.left + HALF + (i % perRow) * (SPOT_SIZE + GAP),
      y: room.top + HALF + Math.floor(i / perRow) * (SPOT_SIZE + GAP),
    }),
  );
};

/** the centres of `count` buttons round `at`, inside `room` and clear of
 * `taken` where that is possible */
export const fanSpots = (
  at: Point,
  count: number,
  room: Box,
  taken: readonly Box[] = [],
): readonly Point[] => {
  let onScreen: Point[] | null = null;
  for (const spots of arcs(at, count)) {
    if (!spots.every((spot) => inside(spot, room))) {
      continue;
    }
    if (!spots.some((spot) => taken.some((box) => covers(box, spot)))) {
      return spots;
    }
    onScreen ??= spots;
  }
  return onScreen ?? rows(count, room);
};

/** which of `spots` a press at `point` is on */
export const spotAt = (spots: readonly Point[], point: Point) => {
  const index = spots.findIndex(
    ({ x, y }) => Math.hypot(x - point.x, y - point.y) <= STEP / 2,
  );
  return index === -1 ? null : index;
};
