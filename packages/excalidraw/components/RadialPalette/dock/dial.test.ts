import { MIN_TARGET } from "./fan";
import {
  DIAL_TOOLS,
  HOST_ARC,
  hostCell,
  hostSpot,
  spin,
  type Stop,
  startOf,
  stopAt,
} from "./dial";

const ITEMS = 11;
const HOSTS = 2;

describe("spin", () => {
  let at: number;

  describe("when the dial turns one detent forward from the first tool", () => {
    beforeEach(() => {
      at = spin(0, 1, ITEMS, HOSTS);
    });

    it("should stand on the second tool", () => {
      expect(at).toBe(1);
    });
  });

  describe("when the dial turns one detent past the last tool", () => {
    beforeEach(() => {
      at = spin(10, 1, ITEMS, HOSTS);
    });

    it("should stand on the first host stop", () => {
      expect(at).toBe(11);
    });
  });

  describe("when the dial turns one detent past the last host stop", () => {
    beforeEach(() => {
      at = spin(12, 1, ITEMS, HOSTS);
    });

    it("should wrap round to the first tool", () => {
      expect(at).toBe(0);
    });
  });

  describe("when the dial turns back one detent from the first tool", () => {
    beforeEach(() => {
      at = spin(0, -1, ITEMS, HOSTS);
    });

    it("should wrap back to the last host stop", () => {
      expect(at).toBe(12);
    });
  });

  describe("when the dial coasts three detents back from the second tool", () => {
    beforeEach(() => {
      at = spin(1, -3, ITEMS, HOSTS);
    });

    it("should land on the first host stop", () => {
      expect(at).toBe(11);
    });
  });

  describe("when the host gives no stops", () => {
    beforeEach(() => {
      at = spin(10, 1, ITEMS, 0);
    });

    it("should wrap within the tools alone", () => {
      expect(at).toBe(0);
    });
  });

  describe("when there is nothing to stand on", () => {
    beforeEach(() => {
      at = spin(0, 1, 0, 0);
    });

    it("should stay where it is", () => {
      expect(at).toBe(0);
    });
  });
});

describe("stopAt", () => {
  let stop: Stop;

  describe("when the dial stands on a tool", () => {
    beforeEach(() => {
      stop = stopAt(4, ITEMS);
    });

    it("should name the tool", () => {
      expect(stop).toEqual({ kind: "tool", index: 4 });
    });
  });

  describe("when the dial stands on the second host stop", () => {
    beforeEach(() => {
      stop = stopAt(12, ITEMS);
    });

    it("should name the host", () => {
      expect(stop).toEqual({ kind: "host", host: 1 });
    });
  });
});

describe("hostSpot", () => {
  let spot: { x: number; y: number };

  describe("when the first of two host stops is placed", () => {
    beforeEach(() => {
      spot = hostSpot(0, 2);
    });

    it("should sit mid-arc at 52.5 degrees up from the bottom edge", () => {
      const r = (HOST_ARC.inner + HOST_ARC.outer) / 2;
      const angle = (52.5 * Math.PI) / 180;
      expect(spot).toEqual({ x: r * Math.cos(angle), y: r * Math.sin(angle) });
    });
  });

  describe("when the last of two host stops is placed", () => {
    beforeEach(() => {
      spot = hostSpot(1, 2);
    });

    it("should sit nearer the screen edge than the first, further along the spin", () => {
      expect(spot.x).toBeLessThan(hostSpot(0, 2).x);
    });
  });
});

describe("hostCell", () => {
  describe("when one of two host stops' cells is measured for a thumb", () => {
    let cell: { from: number; to: number };

    beforeEach(() => {
      cell = hostCell(0, 2);
    });

    it("should be at least a thumb wide along its middle", () => {
      const r = (HOST_ARC.inner + HOST_ARC.outer) / 2;
      expect(
        (r * (cell.to - cell.from) * Math.PI) / 180,
      ).toBeGreaterThanOrEqual(MIN_TARGET);
    });

    it("should be at least a thumb deep", () => {
      expect(HOST_ARC.outer - HOST_ARC.inner).toBeGreaterThanOrEqual(
        MIN_TARGET,
      );
    });
  });
});

describe("DIAL_TOOLS", () => {
  describe("when the dial is counted", () => {
    it("should hold the fork ring's tools and the eraser", () => {
      expect(DIAL_TOOLS).toEqual([
        "selection",
        "hand",
        "rectangle",
        "diamond",
        "ellipse",
        "arrow",
        "line",
        "freedraw",
        "text",
        "stickynote",
        "frame",
        "eraser",
      ]);
    });
  });
});

describe("startOf", () => {
  describe("when the tool in hand is on the dial", () => {
    it("should start the spin on it", () => {
      expect(startOf("ellipse")).toBe(4);
    });
  });

  describe("when the tool in hand is not on the dial", () => {
    it("should start the spin on the first tool", () => {
      expect(startOf("laser")).toBe(0);
    });
  });
});
