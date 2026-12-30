import { planFrame, type CachedTile } from "./plan";

import type { NormalizedZoomValue } from "../types";
import type { Viewport } from "../viewportFlight";

const screen = { width: 1024, height: 512 };

const at = (zoom: number, scrollX = 0, scrollY = 0): Viewport => ({
  scrollX,
  scrollY,
  zoom: { value: zoom as NormalizedZoomValue },
});

const cached = (
  level: number,
  col: number,
  row: number,
  tile: Partial<CachedTile> = {},
): CachedTile => ({
  tile: { level, col, row },
  empty: false,
  at: -Infinity,
  ...tile,
});

const plan = (frame: Partial<Parameters<typeof planFrame>[0]>) =>
  planFrame({
    viewport: at(1),
    screen,
    scale: 1,
    tiles: [],
    snapshot: null,
    now: 0,
    ...frame,
  });

const keys = (frame: ReturnType<typeof plan>) =>
  frame.layers.map(({ key }) => key);

describe("planning a frame", () => {
  it("draws finer tiles over coarser ones", () => {
    expect(keys(plan({ tiles: [cached(3, 0, 0), cached(-1, 0, 0)] }))).toEqual([
      "-1/0/0",
      "3/0/0",
    ]);
  });

  it("leaves finer tiles out once the screen's own level has landed", () => {
    const finer = [cached(1, 0, 0), cached(2, 0, 0)];
    expect(keys(plan({ tiles: [cached(0, 0, 0), ...finer] }))).toEqual([
      "0/0/0",
    ]);
    expect(
      keys(plan({ tiles: [cached(0, 0, 0, { at: 0 }), ...finer], now: 50 })),
    ).toEqual(["0/0/0", "1/0/0", "2/0/0"]);
  });

  it("counts a view as covered by an empty tile, not by one off screen", () => {
    expect(plan({ tiles: [cached(0, 5, 5)] }).covered).toBe(false);
    expect(plan({ tiles: [cached(0, 0, 0, { empty: true })] })).toMatchObject({
      covered: true,
      seen: ["0/0/0"],
      layers: [],
    });
  });

  it("softens the snapshot's edges into tiles, less when it has shrunk", () => {
    const snapshot = { at: at(4, -384, -192), soft: false };
    const tiles = [cached(0, 0, 0), cached(0, 1, 0)];
    expect(plan({ snapshot, tiles }).layers.at(-1)?.feather).toBe(12);
    expect(plan({ snapshot }).layers.at(-1)?.feather).toBe(0);
  });

  it("puts tiles sharper than the snapshot over it", () => {
    const tiles = [cached(0, 0, 0), cached(2, 0, 0)];
    const zoomedIn = { viewport: at(4), tiles };
    expect(
      keys(plan({ ...zoomedIn, snapshot: { at: at(1), soft: false } })),
    ).toEqual(["0/0/0", "snapshot", "2/0/0"]);
    expect(
      keys(plan({ ...zoomedIn, snapshot: { at: at(4), soft: false } })).at(-1),
    ).toBe("snapshot");
  });

  it("puts a snapshot of stretched bitmaps under tiles of the screen's level", () => {
    expect(
      keys(
        plan({
          tiles: [cached(-1, 0, 0), cached(0, 0, 0), cached(1, 0, 0)],
          snapshot: { at: at(1), soft: true },
        }),
      ),
    ).toEqual(["-1/0/0", "snapshot", "0/0/0"]);
  });

  it("has the static canvas's pixels, and lays the snapshot on them one to one", () => {
    const scale = 2.625;
    const frame = plan({
      screen: { width: 412, height: 915 },
      scale,
      snapshot: { at: at(1), soft: false },
    });
    expect(frame.size).toEqual({ width: 1081, height: 2401 });
    const [{ rect }] = frame.layers;
    expect(rect.width * scale).toBeCloseTo(1081, 9);
    expect(rect.height * scale).toBeCloseTo(2401, 9);
  });

  it("fades a new tile in, and one that replaced its older drawing not", () => {
    const tiles = [cached(0, 0, 0, { at: 1000 })];
    expect(plan({ tiles, now: 1075 })).toMatchObject({
      layers: [{ alpha: 0.5 }],
      fading: true,
    });
    expect(plan({ tiles, now: 1300 })).toMatchObject({
      layers: [{ alpha: 1 }],
      fading: false,
    });
    expect(plan({ tiles: [cached(0, 0, 0)], now: 1000 })).toMatchObject({
      layers: [{ alpha: 1 }],
      fading: false,
    });
  });
});
