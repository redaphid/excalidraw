import { expect, test } from "@playwright/test";

import { contact } from "./contact";

import type { Locator, Page } from "@playwright/test";

type Playground = Window & {
  excalidrawAPI?: {
    getSceneElements: () => readonly { type: string; id: string }[];
    getAppState: () => {
      scrollX: number;
      scrollY: number;
      activeTool: { type: string };
    };
    setActiveTool: (tool: { type: string }) => void;
    updateScene: (scene: { appState: { theme: string } }) => void;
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

/** a switch still on its way when a finger lands would cancel its hold */
const setTool = async (page: Page, type: string) => {
  await page.evaluate(
    (type) => (window as Playground).excalidrawAPI!.setActiveTool({ type }),
    type,
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as Playground).excalidrawAPI!.getAppState().activeTool.type,
      ),
    )
    .toBe(type);
};

const menu = (page: Page) => page.getByTestId("item-menu");

const button = async (page: Page, id: string) => {
  const box = (await page.getByTestId(`item-menu-${id}`).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** what the browser paints a button with, as sRGB bytes */
const paint = (button: Locator) =>
  button.evaluate((node) => {
    const pixel = document
      .createElement("canvas")
      .getContext("2d", { willReadFrequently: true })!;
    const bytes = (color: string) => {
      pixel.fillStyle = color;
      pixel.fillRect(0, 0, 1, 1);
      return [...pixel.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    };
    const { backgroundColor, color } = getComputedStyle(node);
    return { fill: bytes(backgroundColor), ink: bytes(color) };
  });

const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb
    .map((byte) => byte / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio */
const contrast = (a: number[], b: number[]) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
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
  await finger.down(x, y);
  await page.waitForTimeout(700);
  await finger.up(x, y);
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

for (const theme of ["light", "dark"] as const) {
  test(`Delete turns red under the finger, in the ${theme} theme`, async ({
    page,
    browserName,
  }, testInfo) => {
    await page.goto("/?dock=1");
    await expect(page.locator("canvas.interactive")).toBeVisible();
    await page.evaluate(
      (theme) =>
        (window as Playground).excalidrawAPI!.updateScene({
          appState: { theme },
        }),
      theme,
    );
    await expect(page.locator(".excalidraw.theme--dark")).toHaveCount(
      theme === "dark" ? 1 : 0,
    );
    const { x, y } = middle(page);
    await drawRectangle(page, x, y);
    await setTool(page, "hand");
    const finger = await contact(page, browserName, "touch");
    await finger.down(x, y);
    await page.waitForTimeout(700);
    const remove = page.getByTestId("item-menu-delete");
    const danger = (await paint(remove)).ink;
    const to = await button(page, "delete");
    await finger.move((x + to.x) / 2, (y + to.y) / 2);
    await finger.move(to.x, to.y);
    await expect(remove).toHaveClass(/ItemMenu__item--hot/);
    await page.screenshot({ path: testInfo.outputPath(`hot-${theme}.png`) });
    const hot = await paint(remove);
    expect(hot.fill).toEqual(danger);
    expect(contrast(hot.ink, hot.fill)).toBeGreaterThan(3);

    await finger.move(x, y);
    await page.waitForTimeout(100);
    await finger.up(x, y);
    expect(await count(page)).toBe(1);
  });
}

for (const tool of ["freedraw", "rectangle"]) {
  test(`a finger that rests in an unfilled box, then draws, keeps its ${tool}`, async ({
    page,
    browserName,
  }, testInfo) => {
    const { x, y } = middle(page);
    await drawRectangle(page, x, y);
    await setTool(page, tool);
    const finger = await contact(page, browserName, "touch");
    await finger.down(x - 15, y - 15);
    await page.waitForTimeout(700);
    await expect(menu(page)).toHaveCount(0);
    await finger.move(x, y);
    await finger.move(x + 20, y + 15);
    await finger.up(x + 20, y + 15);
    await expect.poll(() => count(page)).toBe(2);
    await page.screenshot({ path: testInfo.outputPath(`drew-${tool}.png`) });

    await setTool(page, tool);
    await finger.down(x - 40, y);
    await page.waitForTimeout(700);
    await expect(menu(page)).toBeVisible();
    await finger.up(x - 40, y);
  });
}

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
