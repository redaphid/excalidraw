import { expect, test } from "@playwright/test";

test("a held puck docks at an edge and remembers it until pulled away", async ({
  page,
}, testInfo) => {
  await page.goto("/?dock=1&theme=architect-parchment");
  const puck = page.getByTestId("radial-palette-puck");
  const dock = page.getByTestId("palette-dock");
  const dial = dock.getByRole("button", { name: /^Palette ·/ });
  const y = Math.round(page.viewportSize()!.height / 4);
  await puck.hover();
  await page.mouse.down();
  await expect(puck).toHaveClass(/--moving/);
  await page.mouse.move(12, y, { steps: 5 });
  await page.mouse.up();
  await expect(dock).toHaveAttribute("data-edge", "left");
  await expect(puck).toHaveCount(0);

  await page.reload();
  await expect(dial).toBeVisible();
  await dial.click();
  await expect(page.getByTestId("radial-palette")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("radial-palette")).toHaveCount(0);

  await dial.focus();
  await page.keyboard.press("Space");
  await expect(dial).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Escape");
  await expect(dial).toBeFocused();
  await expect(dial).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("v");
  await dial.hover();
  await page.mouse.down();
  await page.mouse.move(42, y + 102, { steps: 6 });
  const fan = page.getByTestId("palette-dock-fan");
  await expect(fan.locator(".lit[data-stop]")).toHaveAttribute(
    "data-stop",
    "rectangle",
  );
  await page.screenshot({ path: testInfo.outputPath("dock-spin.png") });
  await page.mouse.up();
  await expect(dock.locator("[data-tool]")).toHaveAttribute(
    "data-tool",
    "rectangle",
  );

  await dial.hover();
  await page.mouse.down();
  await expect(page.getByTestId("radial-fan")).toBeVisible();
  await page.mouse.up();
  await expect(page.getByTestId("radial-fan")).toHaveCount(0);

  await page.getByTestId("palette-dock-grip").hover();
  await page.mouse.down();
  await page.mouse.move(180, y + 42, { steps: 4 });
  await page.mouse.up();
  await expect(puck).toBeVisible();
  await expect(dock).toHaveCount(0);
  await page.reload();
  await expect(puck).toBeVisible();
});

test("folding and rotating keeps the open palette usable and the tool selected", async ({
  page,
}, testInfo) => {
  test.skip(
    !testInfo.project.name.endsWith("-phone"),
    "resize one touch device",
  );
  await page.goto("/?dock=1&host&switcher=0&theme=architect-parchment");
  const puck = page.getByTestId("radial-palette-puck");
  await expect(puck).toBeVisible();
  await page.keyboard.press("r");
  await expect(puck).toHaveAttribute("data-tool", "rectangle");
  await puck.tap();
  const ring = page.getByTestId("radial-palette");
  await page.addStyleTag({
    content:
      "@media (orientation: landscape) { :root { --sal:30px; --sar:30px; --sat:44px; --sab:34px; } }",
  });
  const host = page.getByRole("button", { name: "Demo action" });
  const reset = page.getByTestId("radial-palette-equipped");
  const viewports = [
    [390, 844],
    [466, 678],
    [669, 951],
    [951, 669],
    [678, 466],
    [626, 890],
    [890, 626],
    [667, 375],
    [320, 568],
  ];
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    await expect(puck).toHaveAttribute("data-tool", "rectangle");
    await expect(ring).toBeVisible();
    const safe =
      width > height
        ? { top: 44, bottom: 34, side: 30 }
        : { top: 0, bottom: 0, side: 0 };
    await expect
      .poll(async () =>
        ring.evaluate((element, inset) => {
          const box = element.getBoundingClientRect();
          return (
            box.top >= inset.top &&
            box.left >= inset.side &&
            box.right <= innerWidth - inset.side &&
            box.bottom <= innerHeight - inset.bottom
          );
        }, safe),
      )
      .toBe(true);
    for (const action of [
      host,
      reset,
      page.getByTestId("radial-palette-scale"),
    ]) {
      await expect(action).toBeVisible();
      await expect
        .poll(async () =>
          action.evaluate((element, inset) => {
            const box = element.getBoundingClientRect();
            const x = box.x + box.width / 2;
            const y = box.y + box.height / 2;
            return (
              box.width >= 44 &&
              box.top >= inset.top &&
              box.left >= inset.side &&
              box.bottom <= innerHeight - inset.bottom &&
              box.right <= innerWidth - inset.side &&
              element.contains(document.elementFromPoint(x, y))
            );
          }, safe),
        )
        .toBe(true);
    }
    await page.screenshot({
      scale: "css",
      path: testInfo.outputPath(`fold-${width}.png`),
    });
  }
  await host.tap();
  await expect(ring).toBeHidden();
  await expect(puck).toHaveAttribute("data-tool", "rectangle");
});

test("restored top and side dials clear the host header on both displays", async ({
  page,
}, testInfo) => {
  test.skip(
    !testInfo.project.name.endsWith("-phone"),
    "resize one touch device",
  );
  await page.goto("/?dock=1&host&header&switcher=0");
  const dock = page.getByTestId("palette-dock");
  const dial = dock.getByRole("button", { name: /^Palette ·/ });
  const host = dock.getByRole("button", { name: "Demo action" });
  const ring = page.getByTestId("radial-palette");
  for (const edge of ["top", "left", "right"]) {
    await page.evaluate(
      (side) =>
        localStorage.setItem(
          "excalidraw-radial-dock",
          `${side}:start:${side === "top" ? 195 : 6}`,
        ),
      edge,
    );
    await page.reload();
    await page.addStyleTag({
      content:
        'body::before { content: ""; position: fixed; inset: 0 0 auto; height: 64px; z-index: 99999; background: navy; }',
    });
    await expect(dock).toHaveAttribute("data-edge", edge);
    for (const [width, height] of [
      [390, 844],
      [669, 951],
      [678, 466],
    ]) {
      await page.setViewportSize({ width, height });
      for (const action of [dial, host]) {
        await expect
          .poll(async () =>
            action.evaluate((button) => {
              const box = button.getBoundingClientRect();
              return (
                box.top >= 72 &&
                box.right <= innerWidth &&
                button.contains(
                  document.elementFromPoint(
                    box.left + box.width / 2,
                    box.top + box.height / 2,
                  ),
                )
              );
            }),
          )
          .toBe(true);
      }
      await dial.tap();
      await expect(ring).toBeVisible();
      expect((await ring.boundingBox())!.y).toBeGreaterThanOrEqual(72);
      await page.keyboard.press("Escape");
      await expect(ring).toBeHidden();
    }
  }
});

test("ink previews stay outlined on matching paper without changing the ink", async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.name.endsWith("-phone"), "compare phone themes");
  for (const [theme, ink] of [
    ["architect-parchment", "#ffffff"],
    ["blueprint", "#000000"],
  ]) {
    await page.goto(`/?theme=${theme}&switcher=0`);
    const puck = page.getByTestId("radial-palette-puck");
    await expect(puck).toBeVisible();
    await page.evaluate((currentItemStrokeColor) => {
      const api = (
        window as Window & {
          excalidrawAPI: {
            updateScene(scene: {
              appState: { currentItemStrokeColor: string };
            }): void;
          };
        }
      ).excalidrawAPI;
      api.updateScene({ appState: { currentItemStrokeColor } });
    }, ink);
    await puck.tap();
    const ring = page.getByTestId("radial-palette");
    await expect(
      ring.locator(".RadialPalette__sample").first(),
    ).toHaveAttribute("stroke", ink);
    expect(
      await ring
        .locator(".RadialPalette__sample-outline")
        .first()
        .evaluate((outline) => getComputedStyle(outline).stroke),
    ).not.toBe("none");
    await page.screenshot({
      scale: "css",
      path: testInfo.outputPath(`ink-${theme}.png`),
    });
  }
});

for (const hostCount of [1, 2, 4]) {
  test(`${hostCount} host buttons stay clear of the grip and the viewport edges`, async ({
    page,
  }, testInfo) => {
    test.skip(!testInfo.project.name.endsWith("-phone"), "touch layout");
    await page.goto(
      `/?dock=1${"&host".repeat(
        hostCount,
      )}&header&switcher=0&theme=architect-parchment`,
    );
    const dock = page.getByTestId("palette-dock");
    const dial = dock.getByRole("button", { name: /^Palette ·/ });
    const action = dock.getByRole("button", {
      name: "Demo action",
      exact: true,
    });
    for (const edge of ["top", "right", "bottom", "left"]) {
      await page.evaluate(
        (key) => localStorage.setItem("excalidraw-radial-dock", key),
        `${edge}:${hostCount > 2 ? "end" : "start"}:0`,
      );
      await page.reload();
      await page.addStyleTag({
        content:
          ":root{--sal:30px!important;--sar:30px!important;--sat:44px!important;--sab:34px!important}",
      });
      await expect(dock).toHaveAttribute("data-edge", edge);
      for (const [width, height] of [
        [390, 844],
        [678, 466],
        [568, 320],
      ]) {
        await page.setViewportSize({ width, height });
        await expect
          .poll(async () => page.evaluate(() => innerWidth))
          .toBe(width);
        await expect
          .poll(async () =>
            dock.evaluate((root, count) => {
              const controls = Array.from(root.querySelectorAll("button"));
              const safe = controls.every((el) => {
                const box = el.getBoundingClientRect();
                return (
                  box.top >= 72 &&
                  box.left >= 30 &&
                  box.right <= innerWidth - 30 &&
                  box.bottom <= innerHeight - 34 &&
                  box.width >= 44 &&
                  box.height >= 44 &&
                  el.contains(
                    document.elementFromPoint(
                      box.x + box.width / 2,
                      box.y + box.height / 2,
                    ),
                  )
                );
              });
              const boxes = controls.map((el) => el.getBoundingClientRect());
              return (
                boxes.length === count + 3 &&
                safe &&
                boxes.every((a, i) =>
                  boxes
                    .slice(i + 1)
                    .every(
                      (b) =>
                        Math.max(
                          b.left - a.right,
                          a.left - b.right,
                          b.top - a.bottom,
                          a.top - b.bottom,
                        ) >= 4,
                    ),
                )
              );
            }, hostCount),
          )
          .toBe(true);
        await page.screenshot({
          scale: "css",
          path: testInfo.outputPath(`thumb-${edge}-${width}.png`),
        });
      }
      await dial.focus();
      await page.keyboard.press("Tab");
      await expect(action).toBeFocused();
      const picked = page.waitForEvent("console", {
        predicate: (msg) => msg.text() === "host picked",
      });
      await page.keyboard.press("Enter");
      await picked;
    }
  });
}

test("only the grip undocks, even when a trace zigzags across the thumb", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("excalidraw-radial-dock", "left:start:180"),
  );
  await page.goto("/?dock=1&host&switcher=0");
  const dock = page.getByTestId("palette-dock");
  const dial = dock.getByRole("button", { name: /^Palette ·/ });
  const grip = page.getByTestId("palette-dock-grip");
  const fan = page.getByTestId("radial-fan");
  await expect(dial).toBeVisible();
  const tool = await dial.getAttribute("aria-label");
  for (const held of [false, true]) {
    await dial.hover();
    await page.mouse.down();
    if (held) {
      await expect(fan).toBeVisible();
    }
    await page.mouse.move(150, 245, { steps: 5 });
    await expect(fan).toBeVisible({ timeout: 1000 });
    await expect(grip).toBeHidden();
    await page.mouse.move(80, 325);
    await page.mouse.move(180, 260);
    await dial.hover();
    await page.mouse.up();
    await expect(fan).toBeHidden();
    await expect(dial).toHaveAttribute("aria-label", tool!);
  }
  await grip.hover();
  await page.mouse.down();
  await page.waitForTimeout(500);
  await expect(fan).toBeHidden();
  await page.mouse.move(190, 290);
  await page.mouse.move(110, 230);
  await page.mouse.up();
  await expect(dial).toHaveAttribute("aria-label", tool!);
  await grip.hover();
  await page.mouse.down();
  await page.mouse.move(190, 230);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(dial).toHaveAttribute("aria-label", tool!);
  await grip.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("radial-palette-puck")).toBeFocused();
});
