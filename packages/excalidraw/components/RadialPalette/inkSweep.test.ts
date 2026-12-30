import { inkAt, inkSweep } from "./inkSweep";

const colors = [
  "red",
  "green",
  "blue",
  "orange",
  "cyan",
  "yellow",
  "teal",
  "indigo",
];

describe("sweeping ink along the canvas edge", () => {
  it.each(["left", "right", "top", "bottom"] as const)(
    "keeps finger targets inside a short screen at the %s edge",
    (edge) => {
      const room = { left: 32, right: 646, top: 84, bottom: 310 };
      const anchor = {
        x: edge === "right" ? 618 : 58,
        y: edge === "top" ? 106 : 288,
      };
      const chips = inkSweep(anchor, room, colors, edge);
      expect(chips).toHaveLength(7);
      for (const [index, chip] of chips.entries()) {
        expect(chip.x - 22).toBeGreaterThanOrEqual(room.left);
        expect(chip.x + 22).toBeLessThanOrEqual(room.right);
        expect(chip.y - 22).toBeGreaterThanOrEqual(room.top);
        expect(chip.y + 22).toBeLessThanOrEqual(room.bottom);
        expect(inkAt(chips, anchor, chip)).toBe(index);
        for (const other of chips.slice(index + 1)) {
          expect(
            Math.max(Math.abs(other.x - chip.x), Math.abs(other.y - chip.y)),
          ).toBeGreaterThanOrEqual(44);
        }
      }
    },
  );
  it("sweeps without gaps and cancels back at the thumb", () => {
    const origin = { x: 25, y: 416 };
    const chips = inkSweep(
      origin,
      { left: 0, right: 390, top: 92, bottom: 824 },
      colors,
      "left",
    );
    expect(chips).toHaveLength(7);
    for (let y = chips[0].y; y <= chips[6].y; y++) {
      expect(inkAt(chips, origin, { x: 125, y })).toBeGreaterThanOrEqual(0);
    }
    expect(inkAt(chips, origin, { x: 40, y: 420 })).toBe(-1);
    expect(inkAt(chips, origin, { x: 350, y: 710 })).toBe(-1);
  });
  it("trims the strip to the available width on compact screens", () => {
    const anchor = { x: 190, y: 28 };
    const chips = inkSweep(
      anchor,
      { left: 0, right: 320, top: 0, bottom: 480 },
      colors,
      "top",
    );
    expect(chips.map((chip) => chip.color)).toEqual(colors.slice(0, 6));
  });
});
