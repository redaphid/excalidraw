import { SPOT_SIZE, fanSpots, spotAt } from "./fan";

import type { Box, Point } from "./fan";

const PHONE: Box = { left: 0, top: 47, right: 390, bottom: 810 };
const HALF = SPOT_SIZE / 2;

const overlapping = (spots: readonly Point[]) =>
  spots.some((a, i) =>
    spots.some((b, j) => i < j && Math.hypot(a.x - b.x, a.y - b.y) < SPOT_SIZE),
  );

const outside = (spots: readonly Point[], room: Box) =>
  spots.filter(
    ({ x, y }) =>
      x - HALF < room.left ||
      x + HALF > room.right ||
      y - HALF < room.top ||
      y + HALF > room.bottom,
  );

describe("the item menu's fan", () => {
  it("opens above the finger, first action at the left", () => {
    const spots = fanSpots({ x: 195, y: 500 }, 6, PHONE);
    expect(spots.every(({ y }) => y <= 500)).toBe(true);
    expect(spots.map(({ x }) => x)).toEqual(
      spots.map(({ x }) => x).sort((a, b) => a - b),
    );
  });

  it("keeps every button on screen and apart wherever the finger is", () => {
    for (let x = 0; x <= 390; x += 15) {
      for (let y = 47; y <= 810; y += 15) {
        const spots = fanSpots({ x, y }, 6, PHONE);
        expect({
          at: { x, y },
          outside: outside(spots, PHONE),
          overlapping: overlapping(spots),
        }).toEqual({ at: { x, y }, outside: [], overlapping: false });
      }
    }
  });

  it("stays clear of a palette docked in the corner under it", () => {
    const dock: Box = { left: 0, top: 660, right: 110, bottom: 810 };
    const spots = fanSpots({ x: 60, y: 640 }, 6, PHONE, [dock]);
    expect(outside(spots, PHONE)).toEqual([]);
    expect(
      spots.filter(({ x, y }) => x - HALF < dock.right && y + HALF > dock.top),
    ).toEqual([]);
  });

  it("stays on screen when nothing is clear", () => {
    const spots = fanSpots({ x: 195, y: 400 }, 6, PHONE, [PHONE]);
    expect(outside(spots, PHONE)).toEqual([]);
  });

  it("falls back to rows in an editor too small for an arc", () => {
    const small: Box = { left: 0, top: 0, right: 240, bottom: 130 };
    const spots = fanSpots({ x: 120, y: 60 }, 6, small);
    expect(outside(spots, small)).toEqual([]);
    expect(overlapping(spots)).toBe(false);
  });

  it("knows the button under a point, and that the finger is on none", () => {
    const at = { x: 195, y: 500 };
    const spots = fanSpots(at, 6, PHONE);
    expect(spotAt(spots, { x: spots[2].x + 10, y: spots[2].y - 10 })).toBe(2);
    expect(spotAt(spots, at)).toBeNull();
  });
});
