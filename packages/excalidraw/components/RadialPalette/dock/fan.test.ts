import { FAN, type FanCell, fanCells, fanPath, MIN_TARGET } from "./fan";

const STOPS = 14;

const cellArc = (cell: FanCell, radius: number) =>
  (radius * (cell.to - cell.from) * Math.PI) / 180;

describe("fanCells", () => {
  let cells: readonly FanCell[];

  describe("when the dial stands still on the third tool", () => {
    beforeEach(() => {
      cells = fanCells(2, 0, STOPS);
    });

    it("should light the third tool", () => {
      expect(cells.find((cell) => cell.lit)?.stop).toBe(2);
    });

    it("should centre the lit cell at 45 degrees, between the two screen edges", () => {
      expect(cells.find((cell) => cell.lit)?.mid).toBe(45);
    });

    it("should show five whole cells across the quarter", () => {
      expect(
        cells.filter((cell) => cell.to - cell.from === FAN.cell),
      ).toHaveLength(5);
    });

    it("should put the next tool nearer the bottom edge, where an upward spin brings it from", () => {
      expect(cells.find((cell) => cell.stop === 3)?.mid).toBe(45 - FAN.cell);
    });

    it("should put the tool before nearer the side edge, where an upward spin takes it", () => {
      expect(cells.find((cell) => cell.stop === 1)?.mid).toBe(45 + FAN.cell);
    });
  });

  describe("when the dial stands on the first stop", () => {
    beforeEach(() => {
      cells = fanCells(0, 0, STOPS);
    });

    it("should show the last stop before it, wrapping round", () => {
      expect(cells.find((cell) => cell.mid === 45 + FAN.cell)?.stop).toBe(13);
    });
  });

  describe("when a thumb is halfway to the next detent", () => {
    beforeEach(() => {
      cells = fanCells(2, 0.5, STOPS);
    });

    it("should turn the lit cell half a cell towards the side edge", () => {
      expect(cells.find((cell) => cell.lit)?.mid).toBe(45 + FAN.cell / 2);
    });

    it("should cut the cell that reaches past the bottom edge at the edge", () => {
      expect(Math.min(...cells.map((cell) => cell.from))).toBe(0);
    });

    it("should cut the cell that reaches past the side edge at the edge", () => {
      expect(Math.max(...cells.map((cell) => cell.to))).toBe(90);
    });
  });

  describe("when the dial has fewer stops than the fan shows", () => {
    beforeEach(() => {
      cells = fanCells(0, 0, 3);
    });

    it("should show each stop once", () => {
      expect(cells.map((cell) => cell.stop).sort()).toEqual([0, 1, 2]);
    });
  });

  describe("when the dial has no stops", () => {
    beforeEach(() => {
      cells = fanCells(0, 0, 0);
    });

    it("should show nothing", () => {
      expect(cells).toEqual([]);
    });
  });

  describe("when a whole cell's size is measured for a thumb", () => {
    beforeEach(() => {
      cells = fanCells(2, 0, STOPS);
    });

    it("should be at least a thumb wide along its middle", () => {
      expect(
        cellArc(cells[0]!, (FAN.inner + FAN.outer) / 2),
      ).toBeGreaterThanOrEqual(MIN_TARGET);
    });

    it("should be at least a thumb deep", () => {
      expect(FAN.outer - FAN.inner).toBeGreaterThanOrEqual(MIN_TARGET);
    });
  });

  describe("when the lit cell's mark is placed", () => {
    beforeEach(() => {
      cells = fanCells(2, 0, STOPS);
    });

    it("should sit as far along the bottom edge as up the side", () => {
      const lit = cells.find((cell) => cell.lit)!;
      expect(lit.spot.x).toBeCloseTo(lit.spot.y);
    });
  });
});

describe("fanPath", () => {
  describe("when a cell from 36 to 54 degrees is drawn in a 240px box", () => {
    let path: string;

    beforeEach(() => {
      path = fanPath({ from: 36, to: 54 }, 240, { inner: 100, outer: 200 });
    });

    it("should start on its inner edge at 36 degrees, measured up from the bottom", () => {
      expect(path.startsWith("M 80.90 181.22")).toBe(true);
    });
  });
});
