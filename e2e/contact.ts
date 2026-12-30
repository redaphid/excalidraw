import type { Page } from "@playwright/test";

/** a finger or a pen held on the canvas: real input through CDP in
 * Chromium, synthetic pointer events elsewhere (which test the editor's
 * handling, not the browser's own gesture recognition) */
export const contact = async (
  page: Page,
  browserName: string,
  kind: "touch" | "pen",
) => {
  const cdp =
    browserName === "chromium"
      ? await page.context().newCDPSession(page)
      : null;
  if (!cdp) {
    // the browser never saw the synthetic pointer go down, so capturing it
    // throws NotFoundError (Firefox, WebKit) before the editor handles it
    await page.evaluate(() => {
      for (const name of [
        "setPointerCapture",
        "releasePointerCapture",
      ] as const) {
        const real = Element.prototype[name];
        Element.prototype[name] = function (this: Element, id: number) {
          if (id !== 41) {
            real.call(this, id);
          }
        };
      }
    });
  }
  const synthetic = (type: string, x: number, y: number, buttons: number) =>
    page.evaluate(
      ({ type, x, y, buttons, kind }) => {
        const canvas = document.querySelector(
          "canvas.excalidraw__canvas.interactive",
        )!;
        const target =
          type === "pointerdown" ? canvas : document.elementFromPoint(x, y)!;
        target.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            pointerId: 41,
            pointerType: kind,
            isPrimary: true,
            clientX: x,
            clientY: y,
            button: type === "pointermove" ? -1 : kind === "pen" ? 2 : 0,
            buttons,
          }),
        );
      },
      { type, x, y, buttons, kind },
    );
  const held = kind === "pen" ? 2 : 1;
  const mouse = (type: string, x: number, y: number, buttons: number) =>
    cdp!.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: "right",
      buttons,
      clickCount: type === "mouseMoved" ? 0 : 1,
      pointerType: "pen",
    });
  return {
    down: async (x: number, y: number) => {
      if (!cdp) {
        return synthetic("pointerdown", x, y, held);
      }
      if (kind === "touch") {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y, id: 1 }],
        });
      } else {
        await mouse("mousePressed", x, y, 2);
      }
    },
    move: async (x: number, y: number) => {
      if (!cdp) {
        return synthetic("pointermove", x, y, held);
      }
      if (kind === "touch") {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y, id: 1 }],
        });
      } else {
        await mouse("mouseMoved", x, y, 2);
      }
    },
    up: async (x: number, y: number) => {
      if (!cdp) {
        return synthetic("pointerup", x, y, 0);
      }
      if (kind === "touch") {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
      } else {
        await mouse("mouseReleased", x, y, 0);
      }
    },
  };
};
