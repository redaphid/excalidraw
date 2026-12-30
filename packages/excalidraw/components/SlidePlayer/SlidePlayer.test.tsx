import React, { useRef, useState } from "react";
import { vi } from "vitest";

import { Excalidraw, SlidePlayer } from "../../index";
import { API } from "../../tests/helpers/api";
import { fakeClock, frame, realClock } from "../../tests/helpers/frames";
import {
  act,
  fireEvent,
  render,
  restoreOriginalGetBoundingClientRect,
  screen,
} from "../../tests/test-utils";

import type { MockInstance } from "vitest";

import type { MidiOptions } from "../../types";
import type { SlidePlayerHandle, SlidePlayerProps } from "./SlidePlayer";
import type { SlideStep } from "./slides";

const { h } = window;

const SUN = "frame-valley-of-the-sun";
const LAIR = "frame-the-lair";
const WRENCH = "frame-thunderwrench";

const board = [frame(SUN, 0, 0), frame(LAIR, 600, 0), frame(WRENCH, 1200, 0)];

const step = (frameId: string, rest: Partial<SlideStep> = {}): SlideStep => ({
  frameId,
  transition: "cut",
  waitMs: null,
  ...rest,
});

const talk = [step(SUN), step(LAIR), step(WRENCH)];
const timedTalk = talk.map((s) => ({ ...s, waitMs: 3000 }));

const onShow = vi.fn();
const onExit = vi.fn();
let present: () => void;
let deal: (steps: SlideStep[]) => void;
let player: React.RefObject<SlidePlayerHandle | null>;

const Host = ({
  midi,
  zen,
  ...props
}: Partial<SlidePlayerProps> & { midi?: MidiOptions; zen?: boolean }) => {
  const [playing, setPlaying] = useState(false);
  const [dealt, setDealt] = useState<SlideStep[] | null>(null);
  deal = setDealt;
  present = () => setPlaying(true);
  player = useRef<SlidePlayerHandle>(null);
  return (
    <Excalidraw
      handleKeyboardGlobally
      midi={midi}
      viewModeEnabled={playing}
      zenModeEnabled={zen && playing ? true : undefined}
      initialData={{ elements: board }}
    >
      {playing && (
        <SlidePlayer
          ref={player}
          steps={talk}
          onShow={onShow}
          {...props}
          {...(dealt && { steps: dealt })}
          onExit={() => {
            onExit();
            setPlaying(false);
          }}
        />
      )}
    </Excalidraw>
  );
};

/** plays `props.steps` in an editor `width` px wide */
const play = async (
  props: React.ComponentProps<typeof Host> = {},
  {
    width = 1280,
    elements = board as Parameters<typeof API.setElements>[0],
  } = {},
) => {
  await render(<Host {...props} />);
  fakeClock();
  API.setElements(elements);
  act(() => h.setState({ width, height: 800, offsetLeft: 0, offsetTop: 0 }));
  act(() => present());
};

/** the frame the middle of the slide's room looks at */
const looksAt = () => {
  const { scrollX, scrollY, zoom, width, height } = h.state;
  const hole = holeBox();
  const x = (hole ? hole.x + hole.width / 2 : width / 2) / zoom.value - scrollX;
  const y =
    (hole ? hole.y + hole.height / 2 : height / 2) / zoom.value - scrollY;
  return board.find(
    (f) =>
      Math.abs(f.x + f.width / 2 - x) < 1 &&
      Math.abs(f.y + f.height / 2 - y) < 1,
  )?.id;
};

const hole = () => document.querySelector<HTMLElement>(".slide-player__hole");
const holeBox = () => {
  const style = hole()?.style;
  return (
    style && {
      x: parseFloat(style.left),
      y: parseFloat(style.top),
      width: parseFloat(style.width),
      height: parseFloat(style.height),
    }
  );
};
const stage = () => document.querySelector(".slide-player__stage")!;
const count = () =>
  document.querySelector(".slide-player__counter")?.textContent;
const hint = () => document.querySelector(".slide-player__hint")?.textContent;
const rail = () => document.querySelector(".slide-player__rail")!;

const key = (name: string, on: Element | Document = document.body) =>
  fireEvent.keyDown(on, { key: name });
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const tap = (x: number, y = 400) =>
  fireEvent.click(stage(), { clientX: x, clientY: y });
const swipe = (dx: number, dy = 0) => {
  const down = { isPrimary: true, pointerId: 1, button: 0 };
  fireEvent.pointerDown(stage(), { ...down, clientX: 600, clientY: 400 });
  const end = { ...down, clientX: 600 + dx, clientY: 400 + dy };
  fireEvent.pointerUp(stage(), end);
  fireEvent.click(stage(), end);
};
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

/** a pointer event with a clock of its own, as the pen's driver stamps it */
const pen = (type: string, init: PointerEventInit & { at?: number } = {}) => {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerType: "pen",
    pointerId: 9,
    button: 5,
    clientX: 500,
    clientY: 400,
    ...init,
  });
  // jsdom reads neither from the init
  Object.defineProperty(event, "timeStamp", { value: init.at ?? 0 });
  Object.defineProperty(event, "pressure", { value: init.pressure ?? 0 });
  act(() => {
    stage().dispatchEvent(event);
  });
  return event;
};

describe("SlidePlayer", () => {
  beforeEach(() => {
    onShow.mockClear();
    onExit.mockClear();
  });
  afterEach(() => {
    realClock();
    restoreOriginalGetBoundingClientRect();
  });

  describe("a talk of three slides", () => {
    beforeEach(() => play());

    it("opens on the first, told to the host once", () => {
      expect(looksAt()).toBe(SUN);
      expect(count()).toBe("1 / 3");
      expect(onShow.mock.calls).toEqual([[talk[0], 0]]);
    });

    it("lands the camera on the hole it cuts", () => {
      const { scrollX, scrollY, zoom } = h.state;
      const box = holeBox()!;
      expect(box.x).toBeCloseTo((board[0].x + scrollX) * zoom.value, 3);
      expect(box.y).toBeCloseTo((board[0].y + scrollY) * zoom.value, 3);
      expect(box.width).toBeCloseTo(board[0].width * zoom.value, 3);
    });

    it("moves by keys, a presenter remote's included", () => {
      for (const [name, id] of [
        ["ArrowRight", LAIR],
        ["PageDown", WRENCH],
        ["ArrowDown", WRENCH],
        ["ArrowLeft", LAIR],
        ["PageUp", SUN],
        ["ArrowUp", SUN],
        ["End", WRENCH],
        ["Home", SUN],
        [" ", LAIR],
      ]) {
        key(name);
        expect([name, looksAt()]).toEqual([name, id]);
      }
    });

    it("leaves keys typed into a field, and browser shortcuts, alone", () => {
      const field = document.createElement("input");
      document.body.append(field);
      key("End", field);
      field.remove();
      fireEvent.keyDown(document.body, { key: "ArrowRight", altKey: true });
      expect(looksAt()).toBe(SUN);
    });

    it("moves by its buttons, which stop at the ends", () => {
      expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
      press("Next");
      expect(looksAt()).toBe(LAIR);
      press("Next");
      expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
      expect(hint()).toBe("End · Esc to exit");
      press("Previous");
      expect(looksAt()).toBe(LAIR);
    });

    it("goes on from a tap, and back from one in the left third", () => {
      tap(1280 / 3 + 1);
      expect(looksAt()).toBe(LAIR);
      tap(1280 / 3 - 1);
      expect(looksAt()).toBe(SUN);
    });

    it("turns a page per swipe, once", () => {
      swipe(-80);
      expect(looksAt()).toBe(LAIR);
      swipe(80);
      expect(looksAt()).toBe(SUN);
    });

    it("ignores a stroke that runs mostly down, but for the tap it ends", () => {
      swipe(-60, 90);
      expect(count()).toBe("2 / 3");
    });

    it("takes two fingers for neither a swipe nor a tap", () => {
      key("ArrowRight");
      const first = { isPrimary: true, pointerId: 1, clientX: 500 };
      const second = { isPrimary: false, pointerId: 2, clientX: 700 };
      for (const [one, other] of [
        [first, second],
        [second, first],
      ]) {
        fireEvent.pointerDown(stage(), first);
        fireEvent.pointerDown(stage(), second);
        fireEvent.pointerUp(stage(), one);
        fireEvent.pointerUp(stage(), other);
        fireEvent.click(stage(), first);
        expect(count()).toBe("2 / 3");
      }
      swipe(-120);
      expect(count()).toBe("3 / 3");
    });

    it("shows every slide at once, and goes back into the one it was on", () => {
      key("ArrowRight");
      key("o");
      expect(hole()).toBeNull();
      expect(h.state.zoom.value).toBeLessThan(1);
      key("o");
      expect(looksAt()).toBe(LAIR);
    });

    it("steps for its host", () => {
      act(() => player.current!.step(2));
      expect(looksAt()).toBe(WRENCH);
    });

    it("fits a resized editor again in place, not as a new slide", () => {
      act(() => h.setState({ width: 1000 }));
      expect(looksAt()).toBe(SUN);
      expect(hole()!.style.transition).toBe("");
      expect(onShow).toHaveBeenCalledTimes(1);
    });

    it("clips to frames without naming them, until it ends", () => {
      const presenting = {
        enabled: true,
        clip: true,
        name: false,
        outline: false,
      };
      expect(h.state.frameRendering).toEqual(presenting);
      key("Escape");
      expect(onExit).toHaveBeenCalledTimes(1);
      expect(h.state.frameRendering).toEqual({
        enabled: true,
        clip: true,
        name: true,
        outline: true,
      });
    });

    it("names no frame when zen mode is left during it, but does after", () => {
      act(() => h.setState({ zenModeEnabled: true }));
      act(() => h.setState({ zenModeEnabled: false }));
      expect(h.state.frameRendering).toMatchObject({
        name: false,
        outline: false,
      });
      key("Escape");
      expect(h.state.frameRendering).toMatchObject({
        name: true,
        outline: true,
      });
    });

    it("has no Share button when its host cannot share", () => {
      expect(
        screen.queryByRole("button", { name: "Share this slide" }),
      ).toBeNull();
    });
  });

  it("names the frames after a talk that zen mode was left in", async () => {
    await render(<Host />);
    API.setElements(board);
    act(() => h.setState({ zenModeEnabled: true }));
    act(() => present());
    act(() => h.setState({ zenModeEnabled: false }));
    key("Escape");
    expect(h.state.frameRendering).toMatchObject({ name: true, outline: true });
  });

  it("names the frames after a talk whose host sets zen mode for it", async () => {
    await play({ zen: true });
    expect(h.state.frameRendering).toMatchObject({
      name: false,
      outline: false,
    });
    key("Escape");
    expect(h.state.frameRendering).toMatchObject({ name: true, outline: true });
  });

  it("leaves the frames unnamed after a talk that ends in zen mode", async () => {
    await play();
    act(() => h.setState({ zenModeEnabled: true }));
    key("Escape");
    expect(h.state.frameRendering).toMatchObject({
      name: false,
      outline: false,
    });
    act(() => h.setState({ zenModeEnabled: false }));
    expect(h.state.frameRendering).toMatchObject({ name: true, outline: true });
  });

  describe("given another talk while it plays", () => {
    const other = [step(SUN), step(WRENCH)];

    it("shows its first slide, though the same frame is on screen", async () => {
      await play();
      act(() => deal(other));
      expect(onShow.mock.calls).toEqual([
        [talk[0], 0],
        [other[0], 0],
      ]);
      expect(count()).toBe("1 / 2");
    });

    it("opens where a talk opens, not where the last one had got to", async () => {
      await play();
      key("End");
      act(() => deal(other));
      expect(looksAt()).toBe(SUN);
      expect(onShow).toHaveBeenLastCalledWith(other[0], 0);
      expect(count()).toBe("1 / 2");
    });

    it("plays on, with the whole wait of its first slide", async () => {
      await play({ steps: timedTalk, autoplay: true });
      wait(2000);
      key(" ");
      act(() => deal(timedTalk.map((s) => ({ ...s }))));
      wait(2900);
      expect(looksAt()).toBe(SUN);
      wait(200);
      expect(looksAt()).toBe(LAIR);
    });
  });

  it("goes round when it loops", async () => {
    await play({ loop: true });
    press("Previous");
    expect(looksAt()).toBe(WRENCH);
    press("Next");
    expect(looksAt()).toBe(SUN);
  });

  it("flies the hole with the camera, over the step's own time", async () => {
    await play({
      steps: [step(SUN), step(LAIR, { transition: "flight", durationMs: 700 })],
    });
    press("Next");
    expect(hole()!.style.transition).toContain("left 700ms cubic-bezier");
  });

  it("puts the buttons on the side asked for, and along a phone's bottom", async () => {
    await play({ railSide: "right" });
    expect(rail()).toHaveClass("slide-player__rail--right");
    act(() => h.setState({ width: 390 }));
    expect(rail()).toHaveClass("slide-player__rail--row");
  });

  it("covers the neighbours with the canvas's own colour", async () => {
    await play();
    API.setAppState({
      viewBackgroundColor: "#fdf6e3",
      viewBackgroundColorPicked: true,
    });
    expect(hole()!.style.getPropertyValue("--slide-player-paper")).toBe(
      "#fdf6e3",
    );
  });

  describe("a talk that plays itself", () => {
    beforeEach(() => play({ autoplay: true, steps: timedTalk }));

    it("moves on when a slide's wait runs out", () => {
      wait(2999);
      expect(looksAt()).toBe(SUN);
      wait(1);
      expect(looksAt()).toBe(LAIR);
    });

    it("pauses on Space, and resumes", () => {
      key(" ");
      expect(hint()).toBe("Paused · Space to resume");
      wait(10000);
      expect(looksAt()).toBe(SUN);
      press("Resume");
      wait(3000);
      expect(looksAt()).toBe(LAIR);
    });
  });

  it("does not play itself unless asked to", async () => {
    await play({ steps: timedTalk });
    wait(10000);
    expect(looksAt()).toBe(SUN);
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  });

  describe("a link on a slide", () => {
    const visit = vi.fn();
    let open: MockInstance<typeof window.open>;
    const linked = (link: string) => [
      ...board,
      {
        ...API.createElement({
          type: "rectangle",
          id: "card",
          frameId: SUN,
          x: 300,
          y: 10,
          width: 100,
          height: 60,
        }),
        link,
      },
    ];
    /** where the card's middle is on screen */
    const card = (): [number, number] => {
      const { scrollX, scrollY, zoom } = h.state;
      return [(350 + scrollX) * zoom.value, (40 + scrollY) * zoom.value];
    };
    const show = (link: string, frameId: string | null = null) =>
      play(
        {
          resolveLink: (url) =>
            url.includes("/place/") ? { frameId, visit } : null,
        },
        { elements: linked(link) },
      );

    beforeEach(() => {
      visit.mockClear();
      open = vi.spyOn(window, "open").mockReturnValue(null);
    });
    afterEach(() => open.mockRestore());

    it("opens another site in a new tab, cut off from this one", async () => {
      await show("https://example.com/wrench");
      tap(...card());
      expect(open).toHaveBeenCalledWith(
        "https://example.com/wrench",
        "_blank",
        "noopener",
      );
      expect(looksAt()).toBe(SUN);
    });

    it("jumps to the slide it names", async () => {
      await show("/place/wrench", WRENCH);
      tap(...card());
      expect(looksAt()).toBe(WRENCH);
      expect(visit).not.toHaveBeenCalled();
    });

    it("visits a place no slide shows, on the tap and not on a hover", async () => {
      await show("/place/registry", "frame-registry");
      const [clientX, clientY] = card();
      fireEvent.pointerMove(stage(), {
        clientX,
        clientY,
        pointerType: "mouse",
      });
      expect(stage()).toHaveAttribute("data-link");
      expect(visit).not.toHaveBeenCalled();
      tap(clientX, clientY);
      expect(visit).toHaveBeenCalledTimes(1);
    });

    it("never runs a script, and steps instead", async () => {
      // eslint-disable-next-line no-script-url
      await show("javascript:alert(1)");
      tap(...card());
      expect(open).not.toHaveBeenCalled();
      expect(looksAt()).toBe(LAIR);
    });

    it("takes no tap where the slide's frame clips it away", async () => {
      await play(
        {},
        {
          elements: linked("https://example.com/wrench").map((element) =>
            element.id === "card" ? { ...element, x: -200 } : element,
          ),
        },
      );
      // with every slide on screen, only its frame hides the card
      key("o");
      const { scrollX, scrollY, zoom } = h.state;
      tap((-150 + scrollX) * zoom.value, (40 + scrollY) * zoom.value);
      expect(open).not.toHaveBeenCalled();
    });
  });

  describe("the pen's eraser end", () => {
    beforeEach(async () => {
      await play();
      key("End");
    });

    it("goes back on a tap, hidden from the editor with its context menu", () => {
      const down = pen("pointerdown", { pressure: 0.5 });
      pen("pointerup", { at: 100 });
      expect(looksAt()).toBe(LAIR);
      expect(down.defaultPrevented).toBe(true);
      const menu = new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(menu, "timeStamp", { value: 150 });
      stage().dispatchEvent(menu);
      expect(menu.defaultPrevented).toBe(true);
    });

    it.each([
      ["held", { at: 400 }],
      ["dragged", { at: 100, clientX: 520 }],
    ])("does nothing when %s", (_, up) => {
      pen("pointerdown", { pressure: 0.5 });
      pen("pointerup", up);
      expect(looksAt()).toBe(WRENCH);
    });

    it("leaves the pen's other buttons to the host", () => {
      expect(pen("pointerdown", { button: 2 }).defaultPrevented).toBe(false);
      pen("pointerup", { button: 2, at: 100 });
      expect(looksAt()).toBe(WRENCH);
    });

    it("is the editor's again once the talk ends", () => {
      key("Escape");
      const down = new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        pointerType: "pen",
        button: 5,
      });
      document.body.dispatchEvent(down);
      expect(down.defaultPrevented).toBe(false);
    });
  });

  describe("a MIDI controller", () => {
    const turn = (cc: number, clicks: number) =>
      act(() => h.app.midi.receive([0xb0, cc, 64 + clicks]));
    const push = (cc: number) => act(() => h.app.midi.receive([0xb1, cc, 127]));

    beforeEach(async () => {
      await play({ midi: {} });
      act(() => h.setState({ currentItemOpacity: 40 }));
    });

    it("steps a slide every four clicks of the first knob", () => {
      turn(0, 3);
      expect(looksAt()).toBe(SUN);
      act(() => h.app.midi.receive([0xb0, 0, 68]));
      expect(looksAt()).toBe(LAIR);
    });

    it("scrubs a slide a click with the second, leaving its opacity alone", () => {
      turn(1, 1);
      expect(looksAt()).toBe(LAIR);
      expect(h.state.currentItemOpacity).toBe(40);
    });

    it("jumps home from the first knob's press, and shows all from the second's", () => {
      key("End");
      push(0);
      expect(looksAt()).toBe(SUN);
      push(1);
      expect(hole()).toBeNull();
      expect(h.state.currentItemOpacity).toBe(40);
    });

    it("gives the knobs back when the talk ends", () => {
      key("Escape");
      push(1);
      expect(h.state.currentItemOpacity).toBe(100);
    });
  });
});
