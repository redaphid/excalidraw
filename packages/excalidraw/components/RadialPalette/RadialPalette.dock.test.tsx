import { fireEvent, queryByTestId, getByRole } from "@testing-library/react";

import { Excalidraw } from "../../index";
import { API } from "../../tests/helpers/api";
import { act, render, unmountComponent } from "../../tests/test-utils";
import { LONG_PRESS_DELAY } from "../App.radialPalette";

const point = (clientX: number, clientY: number) => ({
  pointerId: 1,
  pointerType: "touch",
  button: 0,
  clientX,
  clientY,
});

const puck = () => queryByTestId(document.body, "radial-palette-puck");
const dock = () => queryByTestId(document.body, "palette-dock");

/** holds the puck until it lifts, carries it to `x, y` and lets go */
const carryPuckTo = (x: number, y: number) => {
  fireEvent.pointerDown(puck()!, point(550, 780));
  act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY));
  fireEvent.pointerMove(window, point(x, y));
  fireEvent.pointerUp(window, point(x, y));
};

describe("when the host adds actions inside an offset editor", () => {
  const open = vi.fn();

  beforeEach(async () => {
    open.mockClear();
    localStorage.clear();
    const hosts = [
      { id: "id-sunwheel", label: "Cameras", glyph: "C", on: false, act: open },
    ];
    await render(<Excalidraw radialPalette={{ dock: { hosts } }} />);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    API.setAppState({
      width: 400,
      height: 800,
      offsetLeft: 180,
      offsetTop: 80,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it("runs the host action on the open rim and dismisses the ring", () => {
    fireEvent.click(puck()!);
    const camera = getByRole(document.body, "button", { name: "Cameras" });
    expect(camera.dataset.host).toBe("id-sunwheel");
    fireEvent.click(camera);
    expect(open).toHaveBeenCalledTimes(1);
    expect(puck()?.getAttribute("aria-expanded")).toBe("false");
  });

  describe("when the puck lands on the editor's left edge", () => {
    beforeEach(() => {
      carryPuckTo(200, 350);
    });

    it("mounts the dial on that edge", () => {
      expect(dock()?.dataset.edge).toBe("left");
      expect(puck()).toBeNull();
    });

    it("keeps the dock, from the end it is nearer, for the next visit", () => {
      expect(localStorage.getItem("excalidraw-radial-dock")).toBe(
        "left:start:270",
      );
    });

    describe("when a host button on the arc is tapped", () => {
      beforeEach(() => {
        fireEvent.click(getByRole(dock()!, "button", { name: "Cameras" }));
      });

      it("runs the host action once", () => {
        expect(open).toHaveBeenCalledTimes(1);
      });
    });

    describe("when the grip is pressed from the keyboard", () => {
      beforeEach(() => {
        fireEvent.click(queryByTestId(document.body, "palette-dock-grip")!);
      });

      it("undocks the palette back to a puck", () => {
        expect(dock()).toBeNull();
        expect(puck()).not.toBeNull();
        expect(localStorage.getItem("excalidraw-radial-dock")).toBeNull();
      });
    });
  });

  describe("when the puck lands away from every edge", () => {
    beforeEach(() => {
      carryPuckTo(380, 480);
    });

    it("stays a puck where it was dropped", () => {
      expect(dock()).toBeNull();
      expect(puck()).not.toBeNull();
    });
  });
});

describe("when the host leaves edge docking off", () => {
  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem("excalidraw-radial-dock", "left:start:100");
    await render(<Excalidraw radialPalette={{}} />);
  });

  afterEach(() => {
    unmountComponent();
    localStorage.clear();
  });

  it("ignores a kept dock and shows the puck", () => {
    expect(dock()).toBeNull();
    expect(puck()).not.toBeNull();
  });
});
