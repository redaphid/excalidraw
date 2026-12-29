import {
  HUB_RADIUS,
  MAX_SLOTS,
  MIDDLE_BAND,
  MIN_RING_SCALE,
  OPACITY_SLIDER,
  OUTER_BAND,
  RING_RADIUS,
  SIZE_SLIDER,
  SLOT_SIZE,
  SWATCH_REACH,
  swatchBand,
  TOOLS_BAND,
  getRingLayout,
  hitTest,
  placeRing,
  placeSlots,
  SLOT_INSET,
  polar,
  sectorMiddle,
  sliderValue,
  slotCenters,
  slotsToward,
  toPolar,
} from "./radialLayout";

import type { RingLayout } from "./radialLayout";

const COUNTS = { tools: 10, pens: 6, colors: 12 };

const middleOf = (band: { inner: number; outer: number }) =>
  (band.inner + band.outer) / 2;

describe("radialLayout", () => {
  it("makes every tool's slice a thumb's 44px each way at full size", () => {
    // eleven tools, as the palette shows them
    const { tools } = getRingLayout({ tools: 11, pens: 6, colors: 12 });
    const across = (sector: { start: number; end: number }) =>
      2 *
      TOOLS_BAND.outer *
      Math.sin((((sector.end - sector.start) / 2) * Math.PI) / 180);
    expect(TOOLS_BAND.outer - TOOLS_BAND.inner).toBeGreaterThanOrEqual(44);
    tools.forEach((sector) =>
      expect(across(sector)).toBeGreaterThanOrEqual(44),
    );
    expect(HUB_RADIUS * 2).toBeGreaterThanOrEqual(44);
  });

  let layout: RingLayout;

  beforeEach(() => {
    layout = getRingLayout(COUNTS);
  });

  describe("when a pointer lands in the hub", () => {
    it("hits the hub", () => {
      expect(hitTest(layout, 0, HUB_RADIUS - 1)).toEqual({ kind: "hub" });
    });
  });

  describe("when a pointer lands straight above the center in the tools band", () => {
    it("hits the first tool", () => {
      expect(hitTest(layout, 0, -middleOf(TOOLS_BAND))).toEqual({
        kind: "tool",
        index: 0,
      });
    });
  });

  describe.each([
    ["tool", TOOLS_BAND, "tools"],
    ["pen", MIDDLE_BAND, "pens"],
    ["color", OUTER_BAND, "colors"],
  ] as const)(
    "when a pointer lands in the middle of each %s",
    (kind, band, sectors) => {
      it("hits that one", () => {
        layout[sectors].forEach((sector, index) => {
          const { x, y } = polar(middleOf(band), sectorMiddle(sector));
          expect(hitTest(layout, x, y)).toEqual({ kind, index });
        });
      });
    },
  );

  describe("when a pointer lands straight below the center in the pens band", () => {
    it("hits a pen, all the way round", () => {
      expect(hitTest(layout, 0, middleOf(MIDDLE_BAND))).toEqual({
        kind: "pen",
        index: COUNTS.pens / 2,
      });
    });
  });

  describe("when a pointer lands past the ring", () => {
    it("hits nothing", () => {
      expect(hitTest(layout, RING_RADIUS + 5, 0)).toBeNull();
    });

    describe("just outside a colour", () => {
      it("hits that colour, as a tap there does", () => {
        layout.colors.forEach((sector, index) => {
          const { x, y } = polar(RING_RADIUS + 12, sectorMiddle(sector));
          expect(hitTest(layout, x, y)).toEqual({ kind: "color", index });
        });
      });
    });

    describe("just outside the size arc", () => {
      it("hits nothing", () => {
        const { x, y } = polar(RING_RADIUS + 12, 135);
        expect(hitTest(layout, x, y)).toBeNull();
      });
    });

    describe("past a colour's whole target", () => {
      it("hits nothing", () => {
        const { x, y } = polar(swatchBand(layout.colors).outer + 1, 270);
        expect(hitTest(layout, x, y)).toBeNull();
      });
    });
  });

  describe("a colour's target", () => {
    /** `count` colours sharing the top half evenly, as the ring lays them */
    const top = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        start: 180 + (180 / count) * index,
        end: 180 + (180 / count) * (index + 1),
      }));

    it.each([12, 13, 14])(
      "holds a 44px run both ways with %i colours, and never reaches another band",
      (count) => {
        const sectors = top(count);
        const band = swatchBand(sectors);
        const span = (Math.PI / 180) * (180 / count);
        expect(band.outer - band.inner).toBeGreaterThanOrEqual(44);
        // the chord across the sector, 6px in from the target's outer edge
        expect(
          2 * (band.outer - 6) * Math.sin(span / 2),
        ).toBeGreaterThanOrEqual(44);
        expect(band.inner).toBeGreaterThan(MIDDLE_BAND.outer);
      },
    );

    it("never reaches past SWATCH_REACH, however many colours share the top", () => {
      expect(swatchBand(top(40)).outer).toBe(SWATCH_REACH);
    });

    it("keeps a target as deep as before when few colours share the top", () => {
      expect(swatchBand(top(6)).outer).toBe(176);
    });
  });

  describe("when a pointer lands on the size arc", () => {
    describe("with the size arc shown", () => {
      it("hits the size slider", () => {
        const { x, y } = polar(middleOf(OUTER_BAND), 135);
        expect(hitTest(layout, x, y)).toMatchObject({ kind: "size" });
      });
    });

    describe("with the size arc hidden", () => {
      it("hits nothing", () => {
        const { x, y } = polar(middleOf(OUTER_BAND), 135);
        expect(hitTest(layout, x, y, { size: false })).toBeNull();
      });
    });
  });

  describe.each([
    ["size", SIZE_SLIDER],
    ["opacity", OPACITY_SLIDER],
  ] as const)("the %s slider", (_, slider) => {
    it("is 0 at its start", () => {
      expect(sliderValue(slider, slider.from)).toBeCloseTo(0, 9);
    });

    it("is 1 at its end", () => {
      expect(sliderValue(slider, slider.to)).toBeCloseTo(1, 9);
    });

    it("is a half at its middle", () => {
      expect(sliderValue(slider, (slider.from + slider.to) / 2)).toBeCloseTo(
        0.5,
        9,
      );
    });

    it("clamps past its end to 1", () => {
      expect(
        sliderValue(
          slider,
          slider.to + Math.sign(slider.to - slider.from) * 20,
        ),
      ).toBe(1);
    });

    it("clamps past its start to 0", () => {
      expect(
        sliderValue(
          slider,
          slider.from + Math.sign(slider.from - slider.to) * 20,
        ),
      ).toBe(0);
    });
  });

  describe("placeRing", () => {
    describe("when the anchor leaves room for the ring", () => {
      it("centers the ring on the anchor at full size", () => {
        expect(
          placeRing({ x: 500, y: 400 }, { width: 1000, height: 800 }),
        ).toEqual({ x: 500, y: 400, scale: 1 });
      });
    });

    describe("when the anchor sits in a corner", () => {
      it("moves the ring just inside the editor", () => {
        expect(
          placeRing({ x: 990, y: 790 }, { width: 1000, height: 800 }, 8),
        ).toEqual({
          x: 1000 - RING_RADIUS - 8,
          y: 800 - RING_RADIUS - 8,
          scale: 1,
        });
      });
    });

    describe("when the person has scaled the ring up", () => {
      it("draws it at their size where it fits", () => {
        expect(
          placeRing({ x: 500, y: 400 }, { width: 1000, height: 800 }, 8, 1.4)
            .scale,
        ).toBe(1.4);
      });

      it("draws it no bigger than the editor holds", () => {
        expect(
          placeRing({ x: 200, y: 200 }, { width: 400, height: 400 }, 8, 1.6)
            .scale,
        ).toBe((200 - 8) / RING_RADIUS);
      });
    });

    describe("when the editor has no size yet", () => {
      it("keeps the ring at its smallest usable size", () => {
        expect(placeRing({ x: 0, y: 0 }, { width: 0, height: 0 }).scale).toBe(
          MIN_RING_SCALE,
        );
      });
    });

    describe("when the editor is narrower than the ring", () => {
      it("shrinks the ring to fit its width", () => {
        const { x, scale } = placeRing(
          { x: 300, y: 400 },
          { width: 300, height: 800 },
          8,
        );
        expect(x - RING_RADIUS * scale).toBeCloseTo(8, 9);
        expect(x + RING_RADIUS * scale).toBeCloseTo(300 - 8, 9);
      });
    });
  });
});

describe("slotCenters", () => {
  const angleOf = ({ x, y }: { x: number; y: number }) =>
    Math.round(toPolar(x, y).angle);

  it("centers the slots on the top of the ring, left to right", () => {
    const angles = slotCenters(3).map(angleOf);
    expect(angles[1]).toBe(270);
    expect(angles[0]).toBeLessThan(angles[1]);
    expect(angles[2]).toBeGreaterThan(angles[1]);
  });

  it("puts them just outside the ring, clear of each other", () => {
    const centers = slotCenters(MAX_SLOTS);
    for (const { x, y } of centers) {
      expect(Math.hypot(x, y) - SLOT_SIZE / 2).toBeGreaterThan(RING_RADIUS);
    }
    for (let index = 1; index < centers.length; index++) {
      const a = centers[index - 1];
      const b = centers[index];
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(SLOT_SIZE);
    }
  });

  it("centers them on the angle they fan out at", () => {
    expect(slotCenters(1, 90).map(angleOf)).toEqual([90]);
  });
});

describe("slotsToward", () => {
  const bounds = { width: 1200, height: 800 };

  it("fans the slots up from a ring near the middle", () => {
    expect(slotsToward({ x: 600, y: 420 }, bounds)).toBe(270);
  });

  it("fans them toward the middle from a ring in a corner", () => {
    expect(Math.round(slotsToward({ x: 1000, y: 600 }, bounds))).toBe(207);
  });

  it("fans them down from a ring at the top", () => {
    expect(slotsToward({ x: 600, y: 160 }, bounds)).toBe(90);
  });

  it("shows at most MAX_SLOTS", () => {
    expect(slotCenters(MAX_SLOTS + 3)).toHaveLength(MAX_SLOTS);
  });
});

describe("placeSlots", () => {
  const phone = { width: 390, height: 844 };

  describe.each([
    ["at the left edge", { x: 40, y: 422 }],
    ["at the bottom left", { x: 40, y: 800 }],
    ["from the puck", { x: 350, y: 780 }],
    ["in the middle", { x: 195, y: 422 }],
  ])("when six slots go round a ring opened %s on a phone", (_, at) => {
    it("puts every slot inside the screen, clear of the bars", () => {
      const ring = placeRing(at, phone, 8);
      const half = (SLOT_SIZE * ring.scale) / 2;
      const off = placeSlots(6, ring, phone).filter(({ x, y }) => {
        const [ex, ey] = [ring.x + x * ring.scale, ring.y + y * ring.scale];
        return (
          ex - half < SLOT_INSET.x - 0.01 ||
          ex + half > phone.width - SLOT_INSET.x + 0.01 ||
          ey - half < SLOT_INSET.y - 0.01 ||
          ey + half > phone.height - SLOT_INSET.y + 0.01
        );
      });
      expect(off).toEqual([]);
    });
  });

  describe.each([
    ["an iPhone SE", { width: 375, height: 667 }],
    ["a folded Galaxy Fold", { width: 344, height: 882 }],
  ])("on %s, with the ring opened from the puck", (_, screen) => {
    const ring = placeRing(
      { x: screen.width - 40, y: screen.height - 60 },
      screen,
      8,
    );
    const centers = placeSlots(6, ring, screen);

    it("keeps every slot round the outside of the ring, off its colours", () => {
      const inside = centers.filter(
        ({ x, y }) => Math.hypot(x, y) < RING_RADIUS + SLOT_SIZE / 2,
      );
      expect(inside).toEqual([]);
    });

    it("keeps the slots from overlapping one another", () => {
      const overlapping = centers.filter((a, i) =>
        centers.some(
          (b, j) => i !== j && Math.hypot(a.x - b.x, a.y - b.y) < SLOT_SIZE,
        ),
      );
      expect(overlapping).toEqual([]);
    });
  });
});
describe("placeRing with the host's bands", () => {
  const bounds = { width: 390, height: 844 };
  const insets = { top: 60, bottom: 0 };

  it("opens below a top bar when opened under it", () => {
    const placed = placeRing({ x: 195, y: 70 }, bounds, 8, 1, insets);
    expect(placed.y - RING_RADIUS * placed.scale - 8).toBeGreaterThanOrEqual(
      60,
    );
  });

  it("opens where it was opened when clear of the bar", () => {
    expect(placeRing({ x: 195, y: 500 }, bounds, 8, 1, insets).y).toBe(500);
  });

  it("keeps clear of the host's side insets", () => {
    const placed = placeRing({ x: 20, y: 500 }, bounds, 8, 1, {
      top: 0,
      bottom: 0,
      left: 60,
      right: 40,
    });
    expect(placed.x - RING_RADIUS * placed.scale).toBeGreaterThanOrEqual(60);
    const right = placeRing({ x: 400, y: 500 }, bounds, 8, 1, {
      top: 0,
      bottom: 0,
      left: 60,
      right: 40,
    });
    expect(right.x + RING_RADIUS * right.scale).toBeLessThanOrEqual(
      bounds.width - 40,
    );
  });

  it("ignores bands it cannot fit between", () => {
    const placed = placeRing({ x: 195, y: 70 }, bounds, 8, 1, {
      top: 400,
      bottom: 400,
    });
    expect(placed.y).toBe(placeRing({ x: 195, y: 70 }, bounds).y);
  });
});
