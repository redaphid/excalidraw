import { PressTrail, settle } from "./settle";

import type { PressSample } from "./settle";

const at = (x: number, y: number, t: number): PressSample => ({ x, y, t });

describe("where a press settles", () => {
  it("is the rest before a lift that slides away", () => {
    const samples = [
      at(0, 0, 0),
      at(100, 0, 100),
      at(120, 5, 410),
      at(150, 12, 425),
      at(180, 20, 440),
    ];
    expect(settle(samples, 445)).toEqual({ x: 100, y: 0, held: 310 });
  });

  it("is the rest however long it was, though a still finger sends nothing", () => {
    const samples = [at(100, 0, 0), at(140, 0, 5000), at(170, 0, 5015)];
    expect(settle(samples, 5030)).toMatchObject({ x: 100, held: 5000 });
  });

  it("is the last place touched when the tip never rested", () => {
    const samples = [at(0, 0, 0), at(50, 0, 16), at(100, 0, 32)];
    expect(settle(samples, 40)).toEqual({ x: 100, y: 0, held: 0 });
  });

  it("is not a rest left long before the lift", () => {
    const samples = [
      at(0, 0, 0),
      ...Array.from({ length: 20 }, (_, i) =>
        at(20 * (i + 1), 0, 300 + 16 * i),
      ),
    ];
    expect(settle(samples, 610)).toMatchObject({ x: 400, held: 0 });
  });

  it("counts a trembling rest as one rest", () => {
    const samples = Array.from({ length: 21 }, (_, i) =>
      at(100 + (i % 2 ? 2 : -2), i % 3, i * 10),
    );
    expect(settle(samples, 200).held).toBeGreaterThanOrEqual(150);
  });

  it("knows a place only just reached from one held", () => {
    const samples = [at(0, 0, 0), at(100, 0, 500)];
    expect(settle(samples, 560)).toMatchObject({ x: 100, held: 60 });
  });
});

describe("a pen whose lift is reported late", () => {
  const pen = (x: number, t: number, touching: boolean) => ({
    clientX: x,
    clientY: 0,
    timeStamp: t,
    pointerType: "pen",
    buttons: touching ? 1 : 0,
    pressure: touching ? 0.5 : 0,
  });

  it("settles where it last touched, not where it hovered", () => {
    const trail = new PressTrail(pen(100, 0, true));
    trail.add(pen(100, 200, true));
    trail.add(pen(160, 210, false));
    trail.add(pen(300, 600, false));
    expect(trail.settle(pen(300, 900, false))).toMatchObject({
      x: 100,
      held: 210,
    });
  });
});
