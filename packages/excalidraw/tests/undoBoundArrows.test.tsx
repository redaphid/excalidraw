import React from "react";
import { pointFrom } from "@excalidraw/math";
import { ROUNDNESS, reseed } from "@excalidraw/common";

import type { LocalPoint, Radians } from "@excalidraw/math";
import type {
  ExcalidrawArrowElement,
  ExcalidrawElement,
  FixedPointBinding,
} from "@excalidraw/element/types";

import { Excalidraw } from "../index";
import { actionSelectAll } from "../actions";
import { actionDeleteSelected } from "../actions/actionDeleteSelected";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { act, render, unmountComponent } from "./test-utils";

const { h } = window;

// A berg calves and sinks: the whole diagram is deleted, and undo brings it
// back up. Restoring the shapes re-routes the arrows bound to them through
// the outlines of their binding gaps, so the arrows land where those outlines
// put them. The points below were recorded before the bounds of the outline
// curves were computed lazily, and must not move by a single digit (#159).
describe("undoing the delete of a diagram with bound arrows", () => {
  beforeEach(() => {
    unmountComponent();
    reseed(7);
  });

  const binding = (
    elementId: string,
    fixedPoint: [number, number],
    mode: FixedPointBinding["mode"] = "orbit",
  ): FixedPointBinding =>
    ({ elementId, fixedPoint, mode } as FixedPointBinding);

  const arrow = (
    id: string,
    x: number,
    y: number,
    points: [number, number][],
    start: FixedPointBinding,
    end: FixedPointBinding,
    props: Partial<ExcalidrawArrowElement> = {},
  ) =>
    API.createElement({
      type: "arrow",
      id,
      x,
      y,
      points: points.map(([px, py]) => pointFrom<LocalPoint>(px, py)),
      startBinding: start,
      endBinding: end,
      ...props,
    } as Parameters<typeof API.createElement>[0]);

  const shape = (
    id: string,
    x: number,
    y: number,
    arrows: string[],
    props: Partial<ExcalidrawElement> = {},
  ) =>
    API.createElement({
      type: "rectangle",
      id,
      x,
      y,
      width: 140,
      height: 90,
      boundElements: arrows.map((arrowId) => ({ id: arrowId, type: "arrow" })),
      ...props,
    } as Parameters<typeof API.createElement>[0]);

  // the arrows are a little off their shapes, so restoring them moves them
  const diagram = () => [
    shape("tip", 0, 0, ["a", "b", "f"], {
      roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
    }),
    shape("waterline", 320, -40, ["a", "c"]),
    shape("keel", 300, 220, ["b", "c", "d", "e"], {
      angle: 0.5 as Radians,
      roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS },
    }),
    shape("floe", 620, 160, ["d"], {
      type: "diamond",
      roundness: { type: ROUNDNESS.PROPORTIONAL_RADIUS },
    } as Partial<ExcalidrawElement>),
    shape("growler", 40, 380, ["e", "f"], {
      type: "ellipse",
    } as Partial<ExcalidrawElement>),
    arrow(
      "a",
      150,
      40,
      [
        [0, 0],
        [160, -30],
      ],
      binding("tip", [0.9, 0.4]),
      binding("waterline", [0.2, 0.6]),
    ),
    arrow(
      "b",
      100,
      100,
      [
        [0, 0],
        [90, 60],
        [210, 150],
      ],
      binding("tip", [0.6, 0.8]),
      binding("keel", [0.3, 0.4]),
    ),
    arrow(
      "c",
      400,
      60,
      [
        [0, 0],
        [-10, 170],
      ],
      binding("waterline", [0.5, 0.7]),
      binding("keel", [0.7, 0.2]),
      { startArrowhead: "circle" },
    ),
    arrow(
      "d",
      450,
      300,
      [
        [0, 0],
        [180, -80],
      ],
      binding("keel", [0.8, 0.5]),
      binding("floe", [0.35, 0.5]),
    ),
    arrow(
      "e",
      320,
      320,
      [
        [0, 0],
        [-150, 100],
      ],
      binding("keel", [0.1, 0.9]),
      binding("growler", [0.5, 0.5], "inside"),
    ),
    arrow(
      "f",
      60,
      100,
      [
        [0, 0],
        [20, 290],
      ],
      binding("tip", [0.4, 0.95]),
      binding("growler", [0.4, 0.1]),
      { endArrowhead: null },
    ),
  ];

  const arrows = () =>
    h.elements
      .filter(
        (element): element is ExcalidrawArrowElement =>
          element.type === "arrow",
      )
      .map(({ id, isDeleted, x, y, points, startBinding, endBinding }) => ({
        id,
        isDeleted,
        x,
        y,
        points,
        startBinding,
        endBinding,
      }));

  const boundElements = () =>
    Object.fromEntries(
      h.elements
        .filter((element) => element.type !== "arrow")
        .map((element) => [element.id, element.boundElements]),
    );

  it("restores the arrows to the same digits, and redo sinks them unchanged", async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
    API.setElements(diagram());
    const bindings = boundElements();

    act(() => {
      h.app.actionManager.executeAction(actionSelectAll);
    });
    act(() => {
      h.app.actionManager.executeAction(actionDeleteSelected);
    });
    expect(h.elements.every((element) => element.isDeleted)).toBe(true);

    Keyboard.undo();
    const restored = arrows();
    // Geometry varies by a few ULPs across platforms. Compare undo and redo
    // at full precision below, and use a portable precision for this fixture.
    const coordinate = (n: number) => Number(n.toFixed(11));
    expect(
      restored.map(
        ({ id, x, y, points, startBinding, endBinding }) =>
          `${id} at ${coordinate(x)},${coordinate(y)} through ${points
            .map((point) => point.map(coordinate))
            .join(" ")}, from ${startBinding?.elementId} ${
            startBinding?.fixedPoint
          } to ${endBinding?.elementId} ${endBinding?.fixedPoint}`,
      ),
    ).toMatchInlineSnapshot(`
      [
        "a at 146,34.01801801802 through 0,0 168,-16.64864864865, from tip 0.9,0.4 to waterline 0.2,0.6",
        "b at 112.90909090909,96 through 0,0 77.09090909091,64 194.30737237095,125.40144022863, from tip 0.6,0.8 to keel 0.3,0.4",
        "c at 392.50653213321,56 through 0,0 12.85574899089,170.2043119311, from waterline 0.5,0.7 to keel 0.7,0.2",
        "d at 451.4190054442,271.52081705029 through 0,0 175.85152609618,-53.75422182693, from keel 0.8,0.5 to floe 0.35,0.5",
        "e at 293.00004584561,278.24408196607 through 0,0 -182.98604584561,146.76491803393, from keel 0.1,0.9 to growler 0.5,0.5",
        "f at 57.38385502471,96 through 0,0 36.78662316021,279.11850322808, from tip 0.4,0.95 to growler 0.4,0.1",
      ]
    `);
    expect(boundElements()).toEqual(bindings);

    Keyboard.redo();
    expect(arrows()).toEqual(
      restored.map((restoredArrow) => ({ ...restoredArrow, isDeleted: true })),
    );

    Keyboard.undo();
    expect(arrows()).toEqual(restored);
    expect(boundElements()).toEqual(bindings);
  });
});
