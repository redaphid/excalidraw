import React from "react";
import { vi } from "vitest";

import { CLASSES, CODES, KEYS, MIME_TYPES } from "@excalidraw/common";

import type { ExcalidrawTextElement } from "@excalidraw/element/types";

import { actionToggleGridMode } from "../actions";
import { createPasteEvent } from "../clipboard";
import { Excalidraw } from "../index";
import { AnimationController } from "../renderer/animation";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { updateTextEditor } from "./queries/dom";
import {
  act,
  fireEvent,
  GlobalTestState,
  render,
  unmountComponent,
  waitFor,
} from "./test-utils";

import type { NormalizedZoomValue } from "../types";
import type { SetViewportOptions } from "../viewport";
import type { ViewportFlight, ViewportPilot } from "../viewportFlight";

unmountComponent();

const { h } = window;

const viewport = (scrollX: number, scrollY = 0, zoom = 1) => ({
  scrollX,
  scrollY,
  zoom: { value: zoom as NormalizedZoomValue },
});

const shown = () =>
  viewport(h.state.scrollX, h.state.scrollY, h.state.zoom.value);

/** a 100x100 box centered at x: 750, y: 300, half a view from the start */
const TARGET: SetViewportOptions["target"] = [700, 250, 800, 350];
const LANDING = viewport(-250);

describe("a viewport pilot", () => {
  let flights: ViewportFlight[];
  let takes: boolean;
  let covering: ReturnType<typeof viewport> | null;
  let stop: ReturnType<typeof vi.fn>;
  let pilot: ViewportPilot;

  const setViewport = (opts: SetViewportOptions | null) =>
    act(() => {
      h.app.api.setViewport(opts);
    });

  beforeEach(async () => {
    window.EXCALIDRAW_THROTTLE_RENDER = true;
    await render(<Excalidraw />);
    h.state.width = 1000;
    h.state.height = 600;

    flights = [];
    takes = true;
    covering = null;
    stop = vi.fn();
    pilot = {
      viewport: () => covering,
      isFlying: () => false,
      takeOff: (flight) => {
        flights.push(flight);
        return takes;
      },
      stop,
    };
    h.app.api.setViewportPilot(pilot);
  });

  afterEach(() => {
    window.EXCALIDRAW_THROTTLE_RENDER = undefined;
    AnimationController.reset();
    vi.unstubAllGlobals();
  });

  describe("when it takes an animated move", () => {
    beforeEach(() => {
      setViewport({
        target: TARGET,
        fit: "none",
        animation: { duration: 800 },
      });
    });

    it("is given the whole path, exact at both ends", () => {
      const [flight] = flights;
      expect(flight.duration).toBe(800);
      expect(flight.at(0)).toEqual(viewport(0));
      expect(flight.at(1)).toEqual(LANDING);
      expect(flight.target).toEqual(LANDING);
    });

    it("leaves the editor's own viewport alone", () => {
      expect(h.app.viewport.isAnimating).toBe(false);
      expect(h.app.api.getViewportLanding()).toBeNull();
      expect(shown()).toEqual(viewport(0));
    });

    it("is not told to stop, so it can fly on from a flight of its own", () => {
      expect(stop).not.toHaveBeenCalled();
    });
  });

  describe("when it leaves an animated move to the editor", () => {
    beforeEach(() => {
      takes = false;
      setViewport({
        target: TARGET,
        fit: "none",
        animation: { duration: 100_000 },
      });
    });

    it("is stopped, and the editor flies", () => {
      expect(stop).toHaveBeenCalledTimes(1);
      expect(h.app.viewport.isAnimating).toBe(true);
    });

    it("can read where the editor will land, until it is stopped", () => {
      expect(h.app.api.getViewportLanding()).toEqual(LANDING);
      setViewport(null);
      expect(h.app.api.getViewportLanding()).toBeNull();
    });
  });

  it("is stopped, not asked, for a move that cuts", () => {
    setViewport({ target: TARGET, fit: "none", animation: false });
    expect(flights).toEqual([]);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(shown()).toEqual(LANDING);
  });

  it("is not asked to fly for someone who prefers reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    setViewport({ target: TARGET, fit: "none", animation: true });
    expect(flights).toEqual([]);
    expect(shown()).toEqual(LANDING);
  });

  it("is not asked to fly into a lock, which only the editor can install", () => {
    setViewport({
      target: TARGET,
      fit: "none",
      lock: { scroll: true },
      animation: { duration: 100_000 },
    });
    expect(flights).toEqual([]);
    expect(h.app.viewport.isAnimating).toBe(true);
  });

  it("takes moves the editor starts itself", () => {
    const frame = API.createElement({
      type: "frame",
      id: "frame-ferry-dock",
      x: 700,
      y: 250,
      width: 100,
      height: 100,
    });
    API.setElements([frame]);
    act(() => {
      h.app.viewport.setViewport({ target: frame.id, animation: true });
    });
    expect(flights).toHaveLength(1);
  });

  it("flies from the viewport it shows, not the one the editor was last given", () => {
    covering = viewport(-100, 0, 2);
    setViewport({ target: TARGET, fit: "none", animation: true });
    expect(flights[0].at(0)).toEqual(covering);
    // `fit: "none"` keeps the zoom on screen
    expect(flights[0].target.zoom.value).toBe(2);
  });

  it("is stopped before a user's own pan, which then goes on from where it stopped", () => {
    stop.mockImplementation(() => {
      h.app.api.updateScene({ appState: viewport(-100) });
    });
    act(() => {
      h.app.viewport.translate(({ scrollX }) => ({ scrollX: scrollX - 10 }));
    });
    expect(h.state.scrollX).toBe(-110);
  });

  it("is stopped with setViewport(null)", () => {
    setViewport(null);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("hears nothing once it is taken off", () => {
    h.app.api.setViewportPilot(null);
    setViewport({ target: TARGET, animation: false });
    expect(stop).not.toHaveBeenCalled();
  });

  describe("asking without moving", () => {
    it("says where a move would land", () => {
      expect(h.app.api.getViewportFor({ target: TARGET, fit: "none" })).toEqual(
        LANDING,
      );
      expect(shown()).toEqual(viewport(0));
    });

    it("says nothing for a target that is not on the canvas", () => {
      expect(h.app.api.getViewportFor({ target: "no-such-id" })).toBeNull();
    });

    it("plans a flight between any two viewports", () => {
      const flight = h.app.api.planViewportFlight(LANDING, {
        from: viewport(50),
      });
      expect(flight?.at(0)).toEqual(viewport(50));
      expect(flight?.at(1)).toEqual(LANDING);
    });

    it("plans none under reduced motion", () => {
      vi.stubGlobal("matchMedia", () => ({ matches: true }));
      expect(h.app.api.planViewportFlight(LANDING)).toBeNull();
    });
  });
});

/** a pilot that flies as far as it is told to */
const flyingPilot = () => {
  let flight: ViewportFlight | null = null;
  let progress = 0;
  let resting: ReturnType<ViewportFlight["at"]> | null = null;
  const flights: ViewportFlight[] = [];
  const hand = (viewport: ReturnType<ViewportFlight["at"]>) => {
    flight = null;
    h.app.api.updateScene({ appState: viewport });
  };
  return {
    flights,
    flyTo: (to: number) => {
      progress = to;
    },
    land: () => act(() => flight && hand(flight.target)),
    /** a flight or a pan of the layer's own, which the editor did not plan */
    show: (own: { flight: ViewportFlight } | { at: typeof resting }) => {
      flight = "flight" in own ? own.flight : null;
      resting = "at" in own ? own.at : null;
    },
    pilot: {
      viewport: () => (flight ? flight.at(progress) : resting),
      isFlying: () => !!flight,
      takeOff: (next) => {
        flights.push(next);
        flight = next;
        progress = 0;
        return true;
      },
      stop: () => flight && hand(flight.at(progress)),
    } as ViewportPilot,
  };
};

describe("moving on while a pilot flies", () => {
  let air: ReturnType<typeof flyingPilot>;

  /** the scene x at the left and right of the screen */
  const span = () => {
    const left = -h.state.scrollX;
    return [left, left + h.state.width / h.state.zoom.value];
  };

  const open = async (editor: React.ReactElement) => {
    unmountComponent();
    await render(editor);
    fireEvent.resize(window);
    h.state.width = 1000;
    h.state.height = 600;
    h.app.canvas.width = 1000;
    h.app.canvas.height = 600;
    air = flyingPilot();
    h.app.api.setViewportPilot(air.pilot);
  };

  /** half way to x: 7050, at `zoom` */
  const flyOut = (zoom = 1) => {
    act(() => {
      h.app.api.setViewport({
        target: [7050 - 500 / zoom, 0, 7050 + 500 / zoom, 600 / zoom],
        fit: "contain",
        animation: { path: "direct", duration: 500 },
      });
    });
    air.flyTo(0.5);
    return air.flights[0].at(0.5);
  };

  beforeEach(async () => {
    window.EXCALIDRAW_THROTTLE_RENDER = true;
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    await open(<Excalidraw handleKeyboardGlobally />);
  });

  afterEach(() => {
    window.EXCALIDRAW_THROTTLE_RENDER = undefined;
    AnimationController.reset();
  });

  // at 0.01 the match it leaves is still on screen
  it.each([0.01, 0.6])(
    "search ends on the focused match when Enter comes %f of the way",
    async (progress) => {
      API.setElements(
        [500, 9000].map((x) =>
          API.createElement({
            type: "text",
            text: "ferry dock",
            x,
            y: 300,
            fontSize: 20,
          }),
        ),
      );
      Keyboard.withModifierKeys({ ctrl: true }, () => {
        Keyboard.keyPress(KEYS.F);
      });
      const input = await waitFor(() => {
        const found = document.querySelector<HTMLInputElement>(
          `.${CLASSES.SEARCH_MENU_INPUT_WRAPPER} input`,
        );
        expect(found).not.toBeNull();
        return found!;
      });
      // the box keeps the last query
      updateTextEditor(input, "");
      updateTextEditor(input, "ferry");
      const focused = () =>
        h.state.searchMatches?.matches.findIndex((match) => match.focus);
      await waitFor(() => expect(focused()).toBe(0));

      Keyboard.keyPress(KEYS.ENTER, input);
      await waitFor(() => expect(air.flights).toHaveLength(1));
      air.flyTo(progress);
      Keyboard.keyPress(KEYS.ENTER, input);
      await waitFor(() => expect(focused()).toBe(0));
      air.land();

      const [left, right] = span();
      expect(left).toBeLessThan(500);
      expect(right).toBeGreaterThan(500);
    },
  );

  it("brings a shape into view that was in view at take-off", () => {
    const node = API.createElement({
      type: "rectangle",
      x: 450,
      y: 250,
      width: 100,
      height: 100,
    });
    API.setElements([node]);
    flyOut();
    act(() => h.app.revealIfHidden([node]));
    air.land();
    const [left, right] = span();
    expect(left).toBeLessThan(450);
    expect(right).toBeGreaterThan(550);
  });

  it("zooms with a key from where the flight is, and ends it", () => {
    const { scrollX, zoom } = flyOut();
    const middle = -scrollX + 500 / zoom.value;
    Keyboard.withModifierKeys({ ctrl: true }, () => {
      Keyboard.codePress(CODES.EQUAL);
    });
    air.land();
    expect(h.state.zoom.value).toBeCloseTo(1.1);
    expect(span()[0] + 500 / h.state.zoom.value).toBeCloseTo(middle);
  });

  it("zooms to fit, and no landing undoes it", () => {
    API.setElements([
      API.createElement({
        type: "rectangle",
        x: 400,
        y: 200,
        width: 200,
        height: 200,
      }),
    ]);
    flyOut();
    Keyboard.withModifierKeys({ shift: true }, () => {
      Keyboard.codePress(CODES.ONE);
    });
    air.land();
    const [left, right] = span();
    expect((left + right) / 2).toBeCloseTo(500);
  });

  it("pages by the height on screen", () => {
    const { scrollY, zoom } = flyOut(0.25);
    expect(zoom.value).toBeLessThan(1);
    Keyboard.keyPress(KEYS.PAGE_DOWN);
    expect(h.state.scrollY).toBeCloseTo(scrollY - 600 / zoom.value);
  });

  it("steps from the frame on screen", () => {
    const at = flyOut();
    const frames = [0, 200 - at.scrollX, 20_000].map((x, i) =>
      API.createElement({
        type: "frame",
        id: `frame-lantern-${i}`,
        x,
        y: 0,
        width: 600,
        height: 500,
      }),
    );
    API.setElements(frames);
    const middle = h.app.frameNavigation.currentId({ ...h.state, ...at });
    expect(middle).toBe("frame-lantern-1");
    (h.app.frameNavigation as any).step("right");
    expect(air.flights.at(-1)!.target.scrollX).toBeLessThan(-19_000);
  });

  it("pastes where the pointer is on screen", () => {
    const { scrollX, zoom } = flyOut();
    act(() => {
      h.app.addElementsFromPasteOrLibrary({
        elements: [
          API.createElement({ type: "rectangle", width: 10, height: 10 }),
        ],
        files: null,
        position: "center",
      });
    });
    expect(h.elements.at(-1)!.x + 5).toBeCloseTo(500 / zoom.value - scrollX);
  });

  it("pastes text at the size it has on screen", async () => {
    await open(<Excalidraw authoringUnits="screen" />);
    document.elementFromPoint = () => GlobalTestState.canvas;
    act(() => h.app.focusContainer());
    const { zoom } = flyOut(0.05);
    document.dispatchEvent(
      createPasteEvent({ types: { "text/plain": "ferry dock" } }),
    );
    await waitFor(() => expect(h.elements).toHaveLength(1));
    const text = h.elements[0] as ExcalidrawTextElement;
    expect(text.fontSize * zoom.value).toBeCloseTo(h.state.currentItemFontSize);
  });

  it("scrolls back to the content from a phone's button", async () => {
    await open(<Excalidraw UIOptions={{ getFormFactor: () => "phone" }} />);
    expect(h.app.editorInterface.formFactor).toBe("phone");
    API.setElements([
      API.createElement({ type: "rectangle", x: 0, width: 1000, height: 600 }),
    ]);
    act(() => {
      h.app.api.updateScene({ appState: { scrollX: -5000, scrollY: 0 } });
    });
    act(() => h.setState({ scrolledOutside: true }));
    flyOut();
    fireEvent.click(document.querySelector(".scroll-back-to-content")!);
    air.land();
    const [left, right] = span();
    expect((left + right) / 2).toBeCloseTo(500);
  });

  describe("whether a flight is about to take what is on screen away", () => {
    const box = () =>
      API.createElement({
        type: "rectangle",
        x: 400,
        y: 250,
        width: 50,
        height: 50,
      });

    it("is not so while the layer only pans, after a flight has landed", () => {
      const element = box();
      API.setElements([element]);
      flyOut();
      air.land();
      const at = { scrollX: 0, scrollY: 0, zoom: h.state.zoom };
      air.show({ at });
      expect(h.app.viewport.isInFullView([element])).toBe(true);
    });

    it("is so while the layer flies a move of its own", () => {
      const element = box();
      API.setElements([element]);
      const at = { scrollX: 0, scrollY: 0, zoom: h.state.zoom };
      expect(h.app.viewport.isInFullView([element])).toBe(true);
      air.show({ flight: { target: at, duration: 500, at: () => at } });
      expect(h.app.viewport.isInFullView([element])).toBe(false);
    });
  });

  it("centres an opened file, and no landing undoes it", async () => {
    flyOut(0.25);
    const box = API.createElement({
      type: "rectangle",
      x: 2000,
      y: 2000,
      width: 100,
      height: 100,
    });
    const scene = { type: "excalidraw", version: 2, elements: [box] };
    await act(async () => {
      await h.app.loadFileToCanvas(
        new File([JSON.stringify(scene)], "ferry.excalidraw", {
          type: MIME_TYPES.excalidraw,
        }),
        null,
      );
    });
    air.land();
    const [left, right] = span();
    expect((left + right) / 2).toBeCloseTo(2050);
  });

  it("flies on through an action that leaves the viewport alone", () => {
    flyOut();
    act(() => h.app.actionManager.executeAction(actionToggleGridMode));
    air.land();
    expect(h.state.scrollX).toBeCloseTo(-6550);
  });
});
