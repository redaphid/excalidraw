import { fireEvent, queryByTestId, getByRole } from "@testing-library/react";

import { Excalidraw } from "../../index";
import { API } from "../../tests/helpers/api";
import { render } from "../../tests/test-utils";

const puck = () => queryByTestId(document.body, "radial-palette-puck");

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
});
