import { expect, test } from "@playwright/test";

import type { Page, TestInfo } from "@playwright/test";

/** the playground's handle on the editor */
type Playground = Window & {
  excalidrawAPI?: {
    getAppState: () => {
      activeTool: { type: string };
      scrollX: number;
      scrollY: number;
      zoom: { value: number };
    };
    getEditorInterface: () => { userAgent: { isMobileDevice: boolean } };
  };
};

const activeTool = (page: Page) =>
  page.evaluate(
    () => (window as Playground).excalidrawAPI?.getAppState().activeTool.type,
  );

/** the tool putting one down leaves on this device: the hand where the
 * browser reads as a phone or tablet, the pointer elsewhere (`restingTool`) */
const resting = (page: Page) =>
  page.evaluate(() =>
    (window as Playground).excalidrawAPI?.getEditorInterface().userAgent
      .isMobileDevice
      ? "hand"
      : "selection",
  );

/** the key that picks up each tool a hand can rest on */
const KEY_FOR = { hand: "h", selection: "v" } as const;

const middle = async (page: Page, testId: string) => {
  const box = await page.getByTestId(testId).boundingBox();
  if (!box) {
    throw new Error(`${testId} is not on screen`);
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** a finger on touch projects, the mouse elsewhere */
const tap = async (page: Page, testInfo: TestInfo, testId: string) => {
  const { x, y } = await middle(page, testId);
  if (testInfo.project.use.hasTouch) {
    await page.touchscreen.tap(x, y);
  } else {
    await page.mouse.click(x, y);
  }
};

/** picks the rectangle from the ring: equips it */
const equipRectangle = async (page: Page, testInfo: TestInfo) => {
  await tap(page, testInfo, "radial-palette-puck");
  await expect(page.getByTestId("radial-palette")).toBeVisible();
  await tap(page, testInfo, "radial-tool-rectangle");
  await expect(page.getByTestId("radial-palette")).toBeHidden();
  expect(await activeTool(page)).toBe("rectangle");
};

const chip = (page: Page) => page.getByTestId("radial-palette-equipped");

test.beforeEach(async ({ page }) => {
  await page.goto("/?theme=architect-parchment");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId("radial-palette-puck")).toBeVisible();
  // start from the tool a hand rests on here, which shows no chip
  await page.keyboard.press(KEY_FOR[await resting(page)]);
  await expect.poll(() => activeTool(page)).toBe(await resting(page));
});

test("one palette button shows the current tool without moving", async ({
  page,
}, testInfo) => {
  const puck = page.getByTestId("radial-palette-puck");
  const before = await puck.boundingBox();
  await expect(chip(page)).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath("1-resting.png") });
  await equipRectangle(page, testInfo);
  await expect(chip(page)).toBeHidden();
  await expect(puck).toHaveAccessibleName(/Palette.*Rectangle/);
  await expect(puck).toHaveAttribute("data-tool", "rectangle");
  expect(await puck.boundingBox()).toEqual(before);
  expect(before?.width).toBeGreaterThanOrEqual(56);
  await page.screenshot({ path: testInfo.outputPath("2-equipped.png") });
  await tap(page, testInfo, "radial-palette-puck");
  await expect(page.getByTestId("radial-palette")).toBeVisible();
  await expect(chip(page)).toBeVisible();
  expect((await chip(page).boundingBox())?.width).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: testInfo.outputPath("3-ring-open.png") });
});

test("pan and zoom move the scene but leave the gesture origin and active tool in place", async ({
  page,
}) => {
  const camera = () =>
    page.evaluate(() => {
      const { scrollX, scrollY, zoom } = (
        window as Playground
      ).excalidrawAPI!.getAppState();
      return { scrollX, scrollY, zoom: zoom.value };
    });
  const puck = page.getByTestId("radial-palette-puck");
  const before = await puck.boundingBox();
  await page.keyboard.press("r");
  const start = await camera();
  await page.mouse.move(180, 300);
  await page.mouse.wheel(0, 120);
  await expect
    .poll(async () => (await camera()).scrollY)
    .not.toBe(start.scrollY);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -120);
  await page.keyboard.up("Control");
  await expect.poll(async () => (await camera()).zoom).not.toBe(start.zoom);
  await expect(puck).toHaveAttribute("data-tool", "rectangle");
  expect(await puck.boundingBox()).toEqual(before);
});

test("a keyboard user can tab into the ring and escape to the same button", async ({
  page,
}) => {
  const puck = page.getByTestId("radial-palette-puck");
  await puck.focus();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("radial-palette")).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Escape");
  await expect(puck).toBeFocused();
  await expect(page.getByTestId("radial-palette")).toHaveCount(0);
});

test("x puts the equipped tool down and picks up the tool a hand rests on", async ({
  page,
}, testInfo) => {
  await equipRectangle(page, testInfo);
  await page.keyboard.press("x");
  await expect.poll(() => activeTool(page)).toBe(await resting(page));
  await expect(chip(page)).toBeHidden();
});

test("the other of hand and pointer is equipped too, and x puts it down", async ({
  page,
}) => {
  const rest = await resting(page);
  const other = rest === "hand" ? "selection" : "hand";
  await page.keyboard.press(KEY_FOR[other]);
  await expect(page.getByTestId("radial-palette-puck")).toHaveAttribute(
    "data-tool",
    other,
  );
  await page.keyboard.press("x");
  await expect.poll(() => activeTool(page)).toBe(rest);
  await expect(chip(page)).toBeHidden();
});

test("a tap on the chip puts the tool down and picks up the tool a hand rests on", async ({
  page,
}, testInfo) => {
  await equipRectangle(page, testInfo);
  await tap(page, testInfo, "radial-palette-puck");
  await tap(page, testInfo, "radial-palette-equipped");
  await expect.poll(() => activeTool(page)).toBe(await resting(page));
  await expect(chip(page)).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath("4-put-down.png") });
});

/** a host's bar across the top, as draw's is on a phone: outside the
 * editor, with buttons that take taps */
const addHostBar = (page: Page, height: number) =>
  page.evaluate((height) => {
    const bar = document.createElement("div");
    bar.dataset.testid = "host-bar";
    bar.style.cssText = `position:fixed;top:0;left:0;right:0;height:${height}px;z-index:10000;display:flex;background:#ddd`;
    for (let i = 0; i < 4; i++) {
      const button = document.createElement("button");
      button.textContent = `host ${i}`;
      button.style.cssText = "flex:1;height:100%";
      bar.appendChild(button);
    }
    document.body.appendChild(bar);
  }, height);

test("the chip stays clear of a host's bar along the top", async ({
  page,
}, testInfo) => {
  // the puck against the right side, just under the bar
  await page.evaluate(() =>
    localStorage.setItem(
      "excalidraw-radial-puck",
      JSON.stringify({ x: 0.9, y: 0.125, collapsed: false }),
    ),
  );
  await page.reload();
  await expect(page.getByTestId("radial-palette-puck")).toBeVisible();
  await addHostBar(page, 64);
  await page.keyboard.press("r");
  await expect(chip(page)).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath("host-bar-closed.png") });

  const clearOfBar = async () => {
    const box = (await chip(page).boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(64);
    // and a tap there reaches the chip, not the bar
    const hit = await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.closest("button")?.dataset.testid,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    );
    expect(hit).toBe("radial-palette-equipped");
  };
  await tap(page, testInfo, "radial-palette-puck");
  await expect(page.getByTestId("radial-palette")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("host-bar-open.png") });
  await clearOfBar();
});
