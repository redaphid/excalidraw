import { tick } from "./haptics";

describe("tick", () => {
  let buzzes: number[];
  let error: unknown;

  beforeEach(() => {
    buzzes = [];
    error = undefined;
  });

  describe("when the browser can vibrate", () => {
    beforeEach(() => {
      tick({ vibrate: (ms: number) => buzzes.push(ms) > 0 });
    });

    it("should buzz for 8ms", () => {
      expect(buzzes).toEqual([8]);
    });
  });

  describe("when the browser cannot vibrate", () => {
    beforeEach(() => {
      try {
        tick({});
      } catch (caught) {
        error = caught;
      }
    });

    it("should carry on quietly", () => {
      expect(error).toBeUndefined();
    });
  });

  describe("when vibrating throws", () => {
    beforeEach(() => {
      try {
        tick({
          vibrate: () => {
            throw new Error("not allowed");
          },
        });
      } catch (caught) {
        error = caught;
      }
    });

    it("should carry on quietly", () => {
      expect(error).toBeUndefined();
    });
  });

  describe("when there is no navigator", () => {
    beforeEach(() => {
      try {
        tick(undefined);
      } catch (caught) {
        error = caught;
      }
    });

    it("should carry on quietly", () => {
      expect(error).toBeUndefined();
    });
  });
});
