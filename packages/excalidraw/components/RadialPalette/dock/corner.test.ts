import { dockFrom, dockKey, dockNear, dockSigns, type Dock } from "./corner";

const SCREEN = { width: 390, height: 844 };

describe("dockNear", () => {
  let at: { x: number; y: number };
  let result: Dock | null;

  describe("when the puck is dropped 100px in from the bottom-left corner on both axes", () => {
    beforeEach(() => {
      at = { x: 100, y: 744 };
      result = dockNear(at, SCREEN);
    });

    it("should dock on the left edge, near its bottom end: the nearer edge wins the tie", () => {
      expect(result).toEqual({ edge: "left", at: 744, spin: -1 });
    });
  });

  describe("when the puck is dropped near the top-right corner", () => {
    beforeEach(() => {
      at = { x: 300, y: 20 };
      result = dockNear(at, SCREEN);
    });

    it("should dock on the top edge, where it was dropped", () => {
      expect(result).toEqual({ edge: "top", at: 300, spin: -1 });
    });
  });

  describe("when the puck is dropped near the top-left corner", () => {
    beforeEach(() => {
      at = { x: 10, y: 119 };
      result = dockNear(at, SCREEN);
    });

    it("should dock on the left edge, near its top end", () => {
      expect(result).toEqual({ edge: "left", at: 119, spin: 1 });
    });
  });

  describe("when the puck is dropped near the bottom-right corner", () => {
    beforeEach(() => {
      at = { x: 380, y: 830 };
      result = dockNear(at, SCREEN);
    });

    it("should dock on the right edge, clamped so the whole dial stays on screen", () => {
      expect(result).toEqual({ edge: "right", at: 760, spin: -1 });
    });
  });

  describe("when the puck is near the left edge but 121px up from the bottom", () => {
    beforeEach(() => {
      at = { x: 10, y: 723 };
      result = dockNear(at, SCREEN);
    });

    it("should dock on the left edge: one axis is enough now, corners are just ends of edges", () => {
      expect(result).toEqual({ edge: "left", at: 723, spin: -1 });
    });
  });

  describe("when the puck is dropped in the middle", () => {
    beforeEach(() => {
      at = { x: 195, y: 420 };
      result = dockNear(at, SCREEN);
    });

    it("should not dock", () => {
      expect(result).toBeNull();
    });
  });
});

describe("dockFrom", () => {
  describe("when this device stored a dock as a distance from its nearer end", () => {
    const LANDSCAPE = { width: 844, height: 390 };

    it("should keep a dock in the bottom-left corner there when the phone turns on its side", () => {
      const key = dockKey({ edge: "left", at: 760, spin: -1 }, SCREEN);
      expect(dockFrom(key, LANDSCAPE)).toEqual({
        edge: "left",
        at: 306,
        spin: -1,
      });
    });

    it("should put it back in the corner when the phone turns upright again", () => {
      const key = dockKey({ edge: "left", at: 306, spin: -1 }, LANDSCAPE);
      expect(dockFrom(key, SCREEN)).toEqual({
        edge: "left",
        at: 760,
        spin: -1,
      });
    });

    it("should keep a dock near the top as far from the top", () => {
      const key = dockKey({ edge: "right", at: 120, spin: 1 }, SCREEN);
      expect(dockFrom(key, LANDSCAPE)).toEqual({
        edge: "right",
        at: 120,
        spin: 1,
      });
    });

    it("should clamp a dock further from its end than the edge is long", () => {
      const key = dockKey({ edge: "left", at: 300, spin: -1 }, SCREEN);
      expect(dockFrom(key, LANDSCAPE)).toEqual({
        edge: "left",
        at: 0,
        spin: -1,
      });
    });

    it("should not be docked on a distance that is not a number", () => {
      expect(dockFrom("left:end:abc", SCREEN)).toBeNull();
      expect(dockFrom("left:start", SCREEN)).toBeNull();
    });
  });

  describe("when nothing is stored", () => {
    it("should not be docked", () => {
      expect(dockFrom(null, SCREEN)).toBeNull();
    });
  });

  describe("when something else is stored", () => {
    it("should not be docked", () => {
      expect(dockFrom("middle", SCREEN)).toBeNull();
      expect(dockFrom("left:abc", SCREEN)).toBeNull();
    });
  });
});

describe("dockSigns", () => {
  it("should spin a bottom-left dial up the edge and pull it right", () => {
    expect(dockSigns({ edge: "left", at: 760, spin: -1 })).toEqual({
      axis: "y",
      spin: -1,
      pull: { x: 1, y: 0 },
    });
  });

  it("should spin a bottom-edge dial along the edge and pull it up", () => {
    expect(dockSigns({ edge: "bottom", at: 100, spin: 1 })).toEqual({
      axis: "x",
      spin: 1,
      pull: { x: 0, y: -1 },
    });
  });
});
