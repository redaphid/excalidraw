import { expect, test } from "@playwright/test";

import { contact } from "./contact";

import type { Page } from "@playwright/test";

type Playground = Window & {
  excalidrawAPI?: {
    getSceneElements: () => readonly { type: string; id: string }[];
    getAppState: () => {
      scrollX: number;
      scrollY: number;
      activeTool: { type: string };
    };
    setActiveTool: (tool: { type: string }) => void;
  };
};

const count = (page: Page) =>
  page.evaluate(
    () => (window as Playground).excalidrawAPI!.getSceneElements().length,
  );

const scroll = (page: Page) =>
  page.evaluate(() => {
    const state = (window as Playground).excalidrawAPI!.getAppState();
    return [state.scrollX, state.scrollY];
  });

const setTool = (page: Page, type: string) =>
  page.evaluate(
    (type) => (window as Playground).excalidrawAPI!.setActiveTool({ type }),
    type,
  );

const menu = (page: Page) => page.getByTestId("item-menu");

const button = async (page: Page, id: string) => {
  const box = (await page.getByTestId(`item-menu-${id}`).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const drawRectangle = async (page: Page, x: number, y: number) => {
  await page.keyboard.press("r");
  await page.mouse.move(x - 40, y - 40);
  await page.mouse.down();
  await page.mouse.move(x + 40, y + 40, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => count(page)).toBe(1);
};

const middle = (page: Page) => {
  const { width, height } = page.viewportSize()!;
  return { x: width / 2, y: height / 2 };
};

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(!testInfo.project.use.hasTouch, "a touch gesture");
  await page.goto("/?theme=architect-parchment&dock=1");
  await expect(page.locator("canvas.interactive")).toBeVisible();
});

test("holding a shape with the hand tool opens its menu, and a slide picks", async ({
  page,
  browserName,
}, testInfo) => {
  const { x, y } = middle(page);
  await drawRectangle(page, x, y);
  await setTool(page, "hand");
  const before = await scroll(page);
  const finger = await contact(page, browserName, "touch");
  await finger.down(x, y - 38);
  await finger.move(x + 3, y - 36);
  await page.waitForTimeout(700);
  await expect(menu(page)).toBeVisible();
  await expect(page.getByTestId("radial-palette")).toHaveCount(0);
  await expect(page.locator(".context-menu")).toHaveCount(0);

  const to = await button(page, "duplicate");
  await finger.move((x + to.x) / 2, (y + to.y) / 2);
  await finger.move(to.x, to.y);
  await page.waitForTimeout(250);
  await page.screenshot({ path: testInfo.outputPath("slide.png") });
  await finger.up(to.x, to.y);
  await expect(menu(page)).toHaveCount(0);
  await expect.poll(() => count(page)).toBe(2);
  expect(await scroll(page)).toEqual(before);
});

test("lifting leaves the menu to tap, and Delete's Undo brings the shape back", async ({
  page,
  browserName,
}, testInfo) => {
  const { x, y } = middle(page);
  await drawRectangle(page, x, y);
  await setTool(page, "hand");
  const finger = await contact(page, browserName, "touch");
  await finger.down(x, y - 38);
  await page.waitForTimeout(700);
  await finger.up(x, y - 38);
  await page.waitForTimeout(300);
  await expect(menu(page)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("lifted.png") });

  const { x: left, y: top } = await button(page, "delete");
  await page.touchscreen.tap(left, top);
  await expect.poll(() => count(page)).toBe(0);
  await page.screenshot({ path: testInfo.outputPath("deleted.png") });
  await page.getByTestId("item-menu-undo").tap();
  await expect.poll(() => count(page)).toBe(1);
});

test("holding empty canvas opens nothing", async ({ page, browserName }) => {
  const { x, y } = middle(page);
  await setTool(page, "hand");
  const finger = await contact(page, browserName, "touch");
  await finger.down(x, y);
  await page.waitForTimeout(900);
  await finger.up(x, y);
  await expect(menu(page)).toHaveCount(0);
  await expect(page.getByTestId("radial-palette")).toHaveCount(0);
  await expect(page.locator(".context-menu")).toHaveCount(0);
});

for (const [corner, at] of Object.entries({
  "top left": { x: 45, y: 110 },
  "top right": { x: -45, y: 110 },
  "bottom right": { x: -45, y: -240 },
})) {
  test(`every button is on screen and pressable at the ${corner}`, async ({
    page,
    browserName,
  }, testInfo) => {
    const { width, height } = page.viewportSize()!;
    const x = at.x < 0 ? width + at.x : at.x;
    const y = at.y < 0 ? height + at.y : at.y;
    await drawRectangle(page, x, y);
    await setTool(page, "hand");
    const finger = await contact(page, browserName, "touch");
    await finger.down(x, y - 38);
    await page.waitForTimeout(700);
    await finger.up(x, y - 38);
    await expect(menu(page)).toBeVisible();
    // past the opening animation
    await page.waitForTimeout(300);
    await page.screenshot({ path: testInfo.outputPath("corner.png") });
    const lost = await page
      .locator('[data-testid="item-menu"] button')
      .evaluateAll((buttons) =>
        buttons
          .filter((element) => {
            const box = element.getBoundingClientRect();
            const over = document.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2,
            );
            return (
              box.width < 44 ||
              box.height < 44 ||
              box.left < 0 ||
              box.top < 0 ||
              box.right > innerWidth ||
              box.bottom > innerHeight ||
              !element.contains(over)
            );
          })
          .map((element) => element.getAttribute("aria-label")),
      );
    expect(lost).toEqual([]);
  });
}
