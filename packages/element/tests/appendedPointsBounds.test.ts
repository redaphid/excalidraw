import { getSizeFromPoints } from "@excalidraw/common";
import { pointFrom, type LocalPoint } from "@excalidraw/math";

import { API } from "@excalidraw/excalidraw/tests/helpers/api";

import {
  getBoundsFromPoints,
  getBoundsOfAppendedPoints,
  getElementAbsoluteCoords,
} from "../src/bounds";
import { mutateElement } from "../src/mutateElement";

import type { ExcalidrawFreeDrawElement } from "../src/types";

const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const newStroke = () =>
  API.createElement({
    type: "freedraw",
    x: 40,
    y: -15,
    points: [pointFrom<LocalPoint>(0, 0)],
  }) as ExcalidrawFreeDrawElement;

/** one pointermove, the way App appends a point to the stroke in progress */
const move = (element: ExcalidrawFreeDrawElement, x: number, y: number) => {
  const points = element.points;
  const nextPoints = [...points, pointFrom<LocalPoint>(x, y)];
  const [minX, minY, maxX, maxY] = getBoundsOfAppendedPoints(
    points,
    nextPoints,
  );
  mutateElement(element, new Map(), {
    points: nextPoints,
    width: maxX - minX,
    height: maxY - minY,
  });
};

/** what master computes, rescanning every point */
const expectRescanParity = (element: ExcalidrawFreeDrawElement) => {
  const { width, height } = getSizeFromPoints(element.points);
  expect(element.width).toBe(width);
  expect(element.height).toBe(height);
  const [minX, minY, maxX, maxY] = getBoundsFromPoints(element.points);
  const [x1, y1, x2, y2] = getElementAbsoluteCoords(element, new Map());
  expect([x1, y1, x2, y2]).toEqual([
    minX + element.x,
    minY + element.y,
    maxX + element.x,
    maxY + element.y,
  ]);
};

describe("bounds of a freedraw stroke grown one point at a time", () => {
  // Like an iceberg, almost all of a long stroke is already known; a move
  // only has to look at the tip it adds.
  it("match a full rescan after every move of a long wandering stroke", () => {
    const random = seeded(180);
    const element = newStroke();
    let x = 0;
    let y = 0;
    let heading = 0;
    for (let i = 0; i < 3000; i++) {
      heading += (random() - 0.5) * 1.2;
      x += Math.cos(heading) * random() * 9;
      y += Math.sin(heading) * random() * 9;
      move(element, x, y);
      expectRescanParity(element);
    }
    expect(element.points).toHaveLength(3001);
    expect(element.x).toBe(40);
    expect(element.y).toBe(-15);
  });

  it("keep -0 and NaN the way Math.min and Math.max fold them", () => {
    const element = newStroke();
    move(element, -0, 5);
    expect(Object.is(element.width, 0)).toBe(true);
    expectRescanParity(element);
    move(element, NaN, 2);
    expect(element.width).toBeNaN();
    move(element, 3, 4);
    expect(element.width).toBeNaN();
    expect(element.height).toBe(getSizeFromPoints(element.points).height);
  });

  it("rescan when the points were replaced rather than appended to", () => {
    const element = newStroke();
    for (let i = 1; i <= 50; i++) {
      move(element, i * 4, i * 2);
    }
    // undo, an eraser or a collaborator hands the stroke a new points array
    // that never came through the append path
    mutateElement(element, new Map(), {
      points: element.points.slice(0, 10).map(([x, y]) => pointFrom(-x, y)),
    });
    expectRescanParity(element);
    move(element, 1, 1);
    expectRescanParity(element);
  });

  it("rescan when the next points are not an extension of the previous ones", () => {
    const element = newStroke();
    for (let i = 1; i <= 20; i++) {
      move(element, i * 5, -i);
    }
    const points = element.points;
    // shorter than the cached array: a trimmed stroke
    const trimmed = points.slice(0, 5);
    expect(getBoundsOfAppendedPoints(points, trimmed)).toEqual(
      getBoundsFromPoints(trimmed),
    );
    // same length plus one, but with the old tip swapped out
    const rewritten = [
      ...points.slice(0, -1),
      pointFrom<LocalPoint>(-500, 900),
      pointFrom<LocalPoint>(1, 1),
    ];
    expect(getBoundsOfAppendedPoints(points, rewritten)).toEqual(
      getBoundsFromPoints(rewritten),
    );
  });

  it("let mutateElement skip the rescan only when both sizes are given", () => {
    const element = newStroke();
    const points = [pointFrom<LocalPoint>(0, 0), pointFrom<LocalPoint>(30, 7)];
    mutateElement(element, new Map(), { points, width: 30 });
    expect(element.width).toBe(30);
    expect(element.height).toBe(7);
  });
});
