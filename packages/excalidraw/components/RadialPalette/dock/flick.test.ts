import { type Coast, coast, speedOf } from "./flick";

describe("speedOf", () => {
  let speed: number;

  describe("when the thumb moved 30px in the last 40ms", () => {
    beforeEach(() => {
      speed = speedOf([
        { travel: 0, t: 0 },
        { travel: 10, t: 20 },
        { travel: 30, t: 40 },
      ]);
    });

    it("should be 0.75 px/ms", () => {
      expect(speed).toBe(0.75);
    });
  });

  describe("when the drag was long and only its last 50ms were quick", () => {
    beforeEach(() => {
      speed = speedOf([
        { travel: 0, t: 0 },
        { travel: 100, t: 100 },
        { travel: 110, t: 120 },
        { travel: 130, t: 140 },
      ]);
    });

    it("should count only the last 50ms", () => {
      expect(speed).toBe(0.75);
    });
  });

  describe("when the thumb was held still before the lift", () => {
    beforeEach(() => {
      speed = speedOf([
        { travel: 0, t: 0 },
        { travel: 90, t: 30 },
        { travel: 90, t: 200 },
      ]);
    });

    it("should be still", () => {
      expect(speed).toBe(0);
    });
  });

  describe("when there is one sample", () => {
    beforeEach(() => {
      speed = speedOf([{ travel: 40, t: 10 }]);
    });

    it("should be still", () => {
      expect(speed).toBe(0);
    });
  });
});

describe("coast", () => {
  let result: Coast;

  describe("when flicked hard after two detents", () => {
    beforeEach(() => {
      result = coast(58, 1);
    });

    it("should glide at most 3 detents past the lift", () => {
      expect(result.delta).toBe(3);
    });

    it("should tick once per detent", () => {
      expect(result.ticks).toHaveLength(3);
    });

    it("should tick later each time, as the wheel slows", () => {
      const gaps = result.ticks
        .slice(1)
        .map((t, i) => t - (result.ticks[i] ?? 0));
      expect(gaps.every((gap, i) => i === 0 || gap >= (gaps[i - 1] ?? 0))).toBe(
        true,
      );
    });
  });

  describe("when flicked back the other way", () => {
    beforeEach(() => {
      result = coast(58, -1);
    });

    it("should glide at most 3 detents back", () => {
      expect(result.delta).toBe(-3);
    });
  });

  describe("when the glide ends nearer the next detent", () => {
    beforeEach(() => {
      result = coast(20, 0.05);
    });

    it("should land on that detent", () => {
      expect(result.delta).toBe(1);
    });
  });

  describe("when the glide ends nearer the detent it left", () => {
    beforeEach(() => {
      result = coast(10, 0.02);
    });

    it("should stay put", () => {
      expect(result.delta).toBe(0);
    });

    it("should not tick", () => {
      expect(result.ticks).toEqual([]);
    });
  });
});
