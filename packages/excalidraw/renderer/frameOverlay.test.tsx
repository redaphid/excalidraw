import React from "react";

import type { ExcalidrawFrameLikeElement } from "@excalidraw/element/types";

import { Excalidraw } from "../index";
import { getDefaultAppState } from "../appState";
import { API } from "../tests/helpers/api";
import {
  act,
  GlobalTestState,
  mockBoundingClientRect,
  render,
  restoreOriginalGetBoundingClientRect,
  waitFor,
} from "../tests/test-utils";

import { renderFrameOverlay } from "./frameOverlay";

import type { FrameOverlayAppState } from "./frameOverlay";

const { h } = window;

const canvasTheme = { frameWidth: 1, frameNameSize: 12, frameRadius: 4 };

const record = () => {
  const context = document.createElement("canvas").getContext("2d")!;
  const strokes: number[] = [];
  const strokeColors: string[] = [];
  const names: string[] = [];
  const fonts: string[] = [];
  const texts: [string, number, number][] = [];
  const rects: number[][] = [];
  // the canvas mock has no roundRect
  context.roundRect = (x, y, width, height, radii) => {
    rects.push([x, y, width, height, Number(radii)]);
  };
  vi.spyOn(context, "stroke").mockImplementation(() => {
    strokes.push(context.lineWidth);
    strokeColors.push(String(context.strokeStyle));
  });
  vi.spyOn(context, "fillText").mockImplementation(
    (text: string, x: number, y: number) => {
      names.push(text);
      fonts.push(context.font);
      texts.push([text, x, y]);
    },
  );
  return { context, strokes, strokeColors, names, fonts, texts, rects };
};

const appStateAt = (
  zoom: number,
  frameRendering = getDefaultAppState().frameRendering,
): FrameOverlayAppState => ({
  zoom: { value: zoom as FrameOverlayAppState["zoom"]["value"] },
  scrollX: 0,
  scrollY: 0,
  width: 1200,
  height: 1000,
  frameRendering,
  theme: "light",
  viewBackgroundColor: "#ffffff",
  viewBackgroundColorPicked: false,
});

const wideFrames = () => [
  {
    ...API.createElement({
      type: "frame",
      id: "frame-rusty-conquistador",
      x: 40,
      y: 60,
      width: 400,
      height: 300,
    }),
    name: "The Rusty Conquistador",
  },
  {
    ...API.createElement({
      type: "frame",
      id: "frame-valley-of-the-sun",
      x: 40,
      y: 600,
      width: 400,
      height: 300,
    }),
    name: "Valley of the Sun",
  },
];

describe("renderFrameOverlay", () => {
  let frames: ExcalidrawFrameLikeElement[];
  let recorded: ReturnType<typeof record>;

  beforeEach(() => {
    frames = wideFrames();
    recorded = record();
  });

  it.each([
    ["dark", "light", "rgba(211, 211, 211, 0.35)"],
    ["light", "dark", "rgba(30, 30, 30, 0.2)"],
  ] as const)(
    "strokes in a %s theme's canvas mode under a %s host",
    (mode, host, color) => {
      renderFrameOverlay(recorded.context, {
        frames,
        appState: { ...appStateAt(1), theme: host },
        canvasTheme: { ...canvasTheme, mode },
      });

      expect(recorded.strokeColors[0]).toBe(color);
    },
  );

  describe("when frames are hidden", () => {
    beforeEach(() => {
      renderFrameOverlay(recorded.context, {
        frames,
        appState: appStateAt(1, {
          ...getDefaultAppState().frameRendering,
          enabled: false,
        }),
        canvasTheme,
      });
    });

    it("strokes no outline", () => {
      expect(recorded.strokes).toEqual([]);
    });

    it("draws no name", () => {
      expect(recorded.names).toEqual([]);
    });
  });

  describe("when names are off but outlines are on", () => {
    beforeEach(() => {
      renderFrameOverlay(recorded.context, {
        frames,
        appState: appStateAt(1, {
          ...getDefaultAppState().frameRendering,
          name: false,
        }),
        canvasTheme,
      });
    });

    it("strokes both outlines without names", () => {
      expect({
        strokes: recorded.strokes.length,
        names: recorded.names,
      }).toEqual({ strokes: 2, names: [] });
    });
  });

  describe("when a frame is far wider than its corner ticks", () => {
    let clips: number[][];
    let halos: [string, string][];

    beforeEach(() => {
      clips = [];
      halos = [];
      vi.spyOn(recorded.context, "rect").mockImplementation(
        (x: number, y: number, width: number, height: number) => {
          clips.push([x, y, width, height]);
        },
      );
      vi.spyOn(recorded.context, "strokeText").mockImplementation(
        (text: string) => {
          halos.push([text, String(recorded.context.strokeStyle)]);
        },
      );
      renderFrameOverlay(recorded.context, {
        frames: [frames[0]],
        appState: appStateAt(1),
        canvasTheme: {
          ...canvasTheme,
          frameNameColor: "#ffd480",
          background: "transparent",
        },
      });
    });

    it("strokes only its four corners", () => {
      expect(clips).toEqual([
        [39, 59, 17, 17],
        [424, 59, 17, 17],
        [39, 344, 17, 17],
        [424, 344, 17, 17],
      ]);
    });

    it("rings a light name on clear paper with a dark veil", () => {
      expect(halos).toEqual([
        ["The Rusty Conquistador", "rgba(0, 0, 0, 0.55)"],
      ]);
    });
  });

  describe("when the view is zoomed four times and scrolled", () => {
    beforeEach(() => {
      renderFrameOverlay(recorded.context, {
        frames,
        appState: { ...appStateAt(4), scrollX: -20, scrollY: -30 },
        canvasTheme,
      });
    });

    it("outlines the frame in screen pixels with the theme's radius", () => {
      expect(recorded.rects).toEqual([[80, 120, 1600, 1200, 4]]);
    });

    it("draws the name just above the frame", () => {
      // 3px offset plus half the line box's 1.25 leading on 12px
      expect(recorded.texts).toEqual([["The Rusty Conquistador", 80, 115.5]]);
    });
  });

  describe("when one of the frames is a wireframe-to-code frame", () => {
    beforeEach(() => {
      const magic = API.createElement({
        type: "magicframe",
        x: 40,
        y: 600,
        width: 400,
        height: 300,
      });
      renderFrameOverlay(recorded.context, {
        frames: [frames[0], magic],
        appState: appStateAt(1),
        canvasTheme: { ...canvasTheme, frameColor: "#2f9e44" },
      });
    });

    it("strokes it in the editor's mint and the other in the theme", () => {
      expect(recorded.strokeColors).toEqual(["#2f9e44", "#7affd7"]);
    });
  });

  describe("when the view zooms from half to four times", () => {
    let zoomedIn: ReturnType<typeof record>;

    beforeEach(() => {
      renderFrameOverlay(recorded.context, {
        frames,
        appState: appStateAt(0.5),
        canvasTheme,
        dpr: 2,
      });
      zoomedIn = record();
      renderFrameOverlay(zoomedIn.context, {
        frames,
        appState: { ...appStateAt(4), scrollX: -40, scrollY: -60 },
        canvasTheme,
        dpr: 2,
      });
    });

    it("keeps the outline width in screen pixels", () => {
      expect([...recorded.strokes, ...zoomedIn.strokes]).toEqual([1, 1, 1]);
    });

    it("keeps the name size in screen pixels", () => {
      expect(
        [...recorded.fonts, ...zoomedIn.fonts].map(
          (font) => font.split(" ")[0],
        ),
      ).toEqual(["12px", "12px", "12px"]);
    });
  });

  describe("when the board has no theme", () => {
    describe.each([
      ["light", "rgba(30, 30, 30, 0.2)"],
      ["dark", "rgba(211, 211, 211, 0.35)"],
    ] as const)("on a %s canvas", (theme, ink) => {
      beforeEach(() => {
        renderFrameOverlay(recorded.context, {
          frames: frames.slice(0, 1),
          appState: { ...appStateAt(16), theme },
        });
      });

      it("strokes a one pixel hairline", () => {
        expect(recorded.strokes).toEqual([1]);
      });

      it("strokes it in the default ink at low alpha, not grey", () => {
        expect(recorded.strokeColors).toEqual([ink]);
      });
    });
  });

  describe("when the context has no roundRect", () => {
    let rects: number[][];

    beforeEach(() => {
      rects = [];
      recorded.context.roundRect = undefined;
      vi.spyOn(recorded.context, "rect").mockImplementation((...args) => {
        rects.push(args);
      });
      renderFrameOverlay(recorded.context, {
        frames: [frames[0]],
        appState: appStateAt(1),
        canvasTheme,
      });
    });

    it("outlines the frame with a square rectangle after its corner clips", () => {
      expect(rects.at(-1)).toEqual([40, 60, 400, 300]);
    });
  });

  // The view's current frame shows its name however long it is, so it is
  // the one that truncates. Each character is 10px wide; the font is this
  // block's own, so cached widths from other tests do not apply.
  describe("when the current frame is narrower than its name", () => {
    const name =
      "Thunderwrench HVAC Co. and the Rusty Conquistador of the Lair";

    const drawCurrent = (width: number, frameName: string) => {
      vi.spyOn(recorded.context, "measureText").mockImplementation(
        (text) => ({ width: text.length * 10 } as TextMetrics),
      );
      renderFrameOverlay(recorded.context, {
        frames: [
          {
            ...API.createElement({
              type: "frame",
              x: 600 - width / 2,
              y: 0,
              width,
              height: 1000,
            }),
            name: frameName,
          },
        ],
        appState: appStateAt(1),
        canvasTheme: { ...canvasTheme, frameNameFontFamily: "TruncationProbe" },
      });
    };

    describe("when part of the name fits", () => {
      beforeEach(() => {
        drawCurrent(300, name);
      });

      it("draws the longest prefix that fits with an ellipsis", () => {
        expect(recorded.names).toEqual([`${name.slice(0, 29)}…`]);
      });
    });

    describe("when not even one letter and the ellipsis fit", () => {
      beforeEach(() => {
        drawCurrent(15, "The Lair");
      });

      it("draws nothing", () => {
        expect(recorded.names).toEqual([""]);
      });
    });
  });
});

describe("renderFrameOverlay beside the editor's frame names", () => {
  let domNames: string[];
  let drawnNames: string[];

  beforeEach(async () => {
    mockBoundingClientRect({
      width: 1200,
      height: 1000,
      x: 0,
      left: 0,
      y: 0,
      top: 0,
      right: 1200,
      bottom: 1000,
    });
    await render(<Excalidraw />);
    await waitFor(() => expect(h.state.width).toBe(1200));
    const crowd = ["Thunderwrench", "The Lair", "Valley", "Lighthouse"].map(
      (name, i) => ({
        ...API.createElement({
          type: "frame",
          id: `frame-crowd-${i}`,
          x: 100 + i * 30,
          y: 100 + i * 20,
          width: 500,
          height: 400,
        }),
        name,
      }),
    );
    API.setElements(crowd);
    act(() => h.setState({ scrollX: 0, scrollY: 0 }));
    domNames = [
      ...GlobalTestState.renderResult.container.querySelectorAll(".frame-name"),
    ].map((node) => node.textContent ?? "");

    const recorded = record();
    renderFrameOverlay(recorded.context, {
      frames: crowd,
      appState: h.state,
    });
    drawnNames = recorded.names;
  });

  afterEach(() => {
    restoreOriginalGetBoundingClientRect();
  });

  it("hides the crowded names the editor hides", () => {
    expect(drawnNames).toEqual(domNames);
  });

  it("hides some of the crowd", () => {
    expect(drawnNames.length).toBeLessThan(4);
  });
});
