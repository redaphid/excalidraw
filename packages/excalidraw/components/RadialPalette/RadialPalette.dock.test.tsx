import { fireEvent, queryByTestId, getByRole } from "@testing-library/react";

import { Excalidraw } from "../../index";
import { API } from "../../tests/helpers/api";
import { act, render } from "../../tests/test-utils";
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

describe("when edge docking is enabled inside an offset editor", () => {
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

  it("runs the same host action on the open rim and dismisses the ring", () => {
    fireEvent.click(puck()!);
    const camera = getByRole(document.body, "button", { name: "Cameras" });
    expect(camera.dataset.host).toBe("id-sunwheel");
    fireEvent.click(camera);
    expect(open).toHaveBeenCalledTimes(1);
    expect(puck()?.getAttribute("aria-expanded")).toBe("false");
  });

  describe("when the puck lands on the editor's left edge", () => {
    beforeEach(() => {
      fireEvent.pointerDown(puck()!, point(550, 780));
      act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY));
      fireEvent.pointerMove(window, point(200, 350));
      fireEvent.pointerUp(window, point(200, 350));
    });

    it("mounts the dial on that edge", () => {
      expect(dock()?.dataset.edge).toBe("left");
    });

    describe("when a host button on the arc is tapped", () => {
      beforeEach(() => {
        fireEvent.click(getByRole(dock()!, "button", { name: "Cameras" }));
      });

      it("runs the host action once", () => {
        expect(open).toHaveBeenCalledTimes(1);
      });
    });
  });
});
