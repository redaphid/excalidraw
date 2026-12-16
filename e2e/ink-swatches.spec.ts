import { expect, test } from "@playwright/test";

import type { Locator, Page } from "@playwright/test";

type Playground = Window & {
  excalidrawAPI: {
    getAppState: () => {
      currentItemStrokeColor: string;
      currentItemFreedrawStrokeWidth: number;
      currentItemStrokeVariability: string;
      currentItemPenOptions: unknown;
      currentItemOpacity: number;
      activeTool: { type: string };
    };
    getSceneElements: () => { strokeColor: string }[];
  };
};

const state = async (page: Page) =>
  page.evaluate(() => {
    const editor = (window as Playground).excalidrawAPI;
    const {
      activeTool,
      currentItemStrokeColor,
      currentItemFreedrawStrokeWidth,
      currentItemStrokeVariability,
      currentItemPenOptions,
      currentItemOpacity,
    } = editor.getAppState();
    return {
      tool: activeTool.type,
      color: currentItemStrokeColor,
      width: currentItemFreedrawStrokeWidth,
      variability: currentItemStrokeVariability,
      options: currentItemPenOptions,
      opacity: currentItemOpacity,
      strokes: editor.getSceneElements().map((el) => el.strokeColor),
    };
  });

const point = async (el: Locator) => {
  const box = await el.boundingBox();
  if (!box) {
    throw Error("No ink target");
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test.beforeEach(async ({ page }) => {
  await page.goto("/?dock=1&host&header&switcher=0&theme=architect-parchment");
  const puck = page.getByTestId("radial-palette-puck");
  await expect(puck).toBeVisible();
  await page.keyboard.press("p");
  await expect(puck).toHaveAttribute("data-tool", "freedraw");
});

test("sweeping a stylus previews ink and changes just the next stroke on lift", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Uses Chromium pen input");
  const session = await page.context().newCDPSession(page);
  const pen = async (
    type: "mousePressed" | "mouseMoved" | "mouseReleased",
    at: { x: number; y: number },
  ) =>
    session.send("Input.dispatchMouseEvent", {
      type,
      ...at,
      pointerType: "pen",
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
      force: type === "mouseReleased" ? 0 : 0.5,
    });
  const start = await state(page);
  const ink = page.getByTestId("radial-ink");
  const fan = page.getByTestId("radial-ink-fan");
  const origin = await point(ink);
  await pen("mousePressed", origin);
  await expect(fan).toBeVisible();
  const chips = fan.getByRole("button");
  const green = chips.nth(2);
  const color = await green.getAttribute("aria-label");
  expect(color).not.toBe(start.color);
  for (const chip of [chips.nth(1), green]) {
    await pen("mouseMoved", await point(chip));
    await expect(chip).toHaveAttribute("data-preview", "true");
    expect(await state(page)).toEqual(start);
  }
  const target = await point(green);
  await pen("mouseReleased", target);
  await expect(fan).toBeHidden();
  expect(await state(page)).toEqual({ ...start, color });
  await pen("mousePressed", { x: 92, y: 180 });
  await pen("mouseMoved", { x: 124, y: 204 });
  await pen("mouseReleased", { x: 161, y: 219 });
  await expect
    .poll(() => state(page))
    .toEqual({ ...start, color, strokes: [color] });
});

test("a return to the dot cancels, and keyboard selection preserves the pen", async ({
  page,
}) => {
  const ink = page.getByTestId("radial-ink");
  const fan = page.getByTestId("radial-ink-fan");
  const start = await state(page);
  const origin = await point(ink);
  await page.mouse.move(origin.x, origin.y);
  await page.mouse.down();
  await expect(fan).toBeVisible();
  const target = await point(fan.getByRole("button").nth(2));
  await page.mouse.move(target.x, target.y, { steps: 4 });
  await page.mouse.move(origin.x, origin.y, { steps: 4 });
  await page.mouse.up();
  await expect(fan).toBeHidden();
  expect(await state(page)).toEqual(start);
  await ink.focus();
  await page.keyboard.press("Enter");
  await expect(fan).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  await expect(fan).toBeHidden();
  await expect(ink).toBeFocused();
  expect(await state(page)).toEqual(start);
  await page.keyboard.press("Space");
  await expect(fan).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  const second = fan.getByRole("button").nth(1);
  await expect(second).toBeFocused();
  const color = await second.getAttribute("aria-label");
  await page.keyboard.press("Enter");
  await expect(fan).toBeHidden();
  expect(await state(page)).toEqual({ ...start, color });
});

test("fingers can tap the dot then choose a swatch in the dock", async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch, "Touch layout");
  const puck = page.getByTestId("radial-palette-puck");
  await puck.hover();
  await page.mouse.down();
  await expect(puck).toHaveClass(/--moving/);
  await page.mouse.move(5, 180, { steps: 8 });
  await page.mouse.up();
  const dock = page.getByTestId("palette-dock");
  await expect(dock).toBeVisible();
  const start = await state(page);
  await dock.getByTestId("radial-ink").tap();
  const fan = page.getByTestId("radial-ink-fan");
  const swatch = fan.getByRole("button").nth(3);
  const color = await swatch.getAttribute("aria-label");
  await swatch.tap();
  await expect(fan).toBeHidden();
  await expect(dock).toBeVisible();
  expect(await state(page)).toEqual({ ...start, color });
});

test("a cancelled touch discards preview and an in-progress stroke cannot open the fan", async ({
  page,
  browserName,
  hasTouch,
}) => {
  test.skip(
    browserName !== "chromium" || !hasTouch,
    "Uses Chromium touch input",
  );
  const session = await page.context().newCDPSession(page);
  const touch = async (
    type: "touchStart" | "touchMove" | "touchCancel",
    point?: { x: number; y: number },
  ) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: point ? [point] : [],
    });
  const start = await state(page);
  const fan = page.getByTestId("radial-ink-fan");
  const at = await point(page.getByTestId("radial-ink"));
  await touch("touchStart", at);
  await expect(fan).toBeVisible();
  const next = fan.getByRole("button").nth(1);
  await touch("touchMove", await point(next));
  await expect(next).toHaveAttribute("data-preview", "true");
  await touch("touchCancel");
  await expect(fan).toBeHidden();
  expect(await state(page)).toEqual(start);
  await page.mouse.move(60, 122);
  await page.mouse.down();
  await page.mouse.move(120, 172, { steps: 8 });
  await touch("touchStart", at);
  await expect(fan).toBeHidden();
  await touch("touchCancel");
  await page.mouse.up();
  expect((await state(page)).color).toBe(start.color);
});

test("one palette keeps the pen and the same host action across a fold, dock and release", async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.name.endsWith("-phone"), "one foldable viewport");
  const puck = page.getByTestId("radial-palette-puck");
  const dock = page.getByTestId("palette-dock");
  const ring = page.getByTestId("radial-palette");
  const host = page.getByRole("button", { name: "Demo action" });
  const ink = page.getByTestId("radial-ink");
  await puck.tap();
  await page.getByTestId("radial-pen-marker").tap();
  await ink.tap();
  await page.getByTestId("radial-ink-fan").getByRole("button").nth(3).tap();
  const pen = await state(page);
  expect(pen.opacity).toBe(85);
  expect(pen.tool).toBe("freedraw");
  const label = await puck.getAttribute("aria-label");
  const openHost = async () => {
    await expect(ring).toBeVisible();
    await expect(host).toHaveCount(1);
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByTestId("radial-palette-equipped")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(host).toBeFocused();
    const called = page.waitForEvent("console", {
      predicate: (event) => event.text() === "host picked",
    });
    await host.tap();
    await called;
    await expect(ring).toBeHidden();
    expect(await state(page)).toEqual(pen);
  };
  await puck.tap();
  await openHost();
  await puck.hover();
  await page.mouse.down();
  await expect(puck).toHaveClass(/--moving/);
  await page.mouse.move(5, 180, { steps: 8 });
  await page.mouse.up();
  await expect(dock).toBeVisible();
  await page.setViewportSize({ width: 678, height: 466 });
  expect(await state(page)).toEqual(pen);
  const face = dock.locator(".palette-dock__dial");
  await face.tap();
  await openHost();
  await expect(face).toHaveAttribute("aria-label", label!);
  const grip = page.getByTestId("palette-dock-grip");
  const start = await point(grip);
  await grip.hover();
  await page.mouse.down();
  await page.mouse.move(start.x + 110, start.y, { steps: 5 });
  await page.mouse.up();
  await expect(puck).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(puck).toHaveAttribute("aria-label", label!);
  await expect(ink).toBeVisible();
  expect(await state(page)).toEqual(pen);
});
