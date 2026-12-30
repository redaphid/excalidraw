// The GPU camera's renderer on a page of its own, through a lost and restored
// WebGL context. A texture made while the context is lost is dead for good:
// binding it once the context is back fails, so a later upload lands in whatever
// texture is still bound and one tile shows another's drawing.
import path from "node:path";

import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const bundled = build({
  entryPoints: [path.join(__dirname, "../packages/excalidraw/gpuCamera/gl.ts")],
  bundle: true,
  format: "iife",
  globalName: "GL",
  write: false,
  logLevel: "warning",
}).then((r) => r.outputFiles[0]!.text);

test("tiles uploaded while the context was lost each show their own drawing once it is back", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "only Chromium restores a context on demand",
  );
  await page.setContent("<html><body></body></html>");
  await page.addScriptTag({ content: await bundled });
  const shown = await page.evaluate(async () => {
    const { createGlRenderer } = (window as any).GL;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    document.body.append(canvas);
    const renderer = createGlRenderer(canvas, { allowSoftware: true });
    const gl = canvas.getContext("webgl2")!;
    const lose = gl.getExtension("WEBGL_lose_context")!;
    const solid = (fill: string) => {
      const s = document.createElement("canvas");
      s.width = s.height = 8;
      const c = s.getContext("2d")!;
      c.fillStyle = fill;
      c.fillRect(0, 0, 8, 8);
      return s;
    };
    const show = (key: string) => {
      renderer.draw(
        [
          {
            key,
            rect: { x: 0, y: 0, width: 8, height: 8 },
            alpha: 1,
            feather: 0,
          },
        ],
        { width: 8, height: 8 },
        1,
        { background: [0, 0, 0, 1], pattern: null, grid: null },
        null,
      );
      const p = new Uint8Array(4);
      gl.readPixels(4, 4, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
      return [...p.slice(0, 3)].join(",");
    };
    const next = (type: string) =>
      new Promise((resolve) =>
        canvas.addEventListener(type, resolve, { once: true }),
      );

    const lost = next("webglcontextlost");
    lose.loseContext();
    await lost;
    // The promise resumes mid-dispatch, before the browser has seen the loss allowed back; a restore asked for then
    // never comes.
    await new Promise((resolve) => setTimeout(resolve, 50));
    // Tiles the view layer was drawing as the context went.
    renderer.upload("b", solid("#00ff00"));
    renderer.upload("c", solid("#0000ff"));
    const restored = next("webglcontextrestored");
    lose.restoreContext();
    await restored;
    // The view drops its tiles on a restore and draws each again.
    renderer.upload("b", solid("#00ff00"));
    renderer.upload("c", solid("#0000ff"));
    return { b: show("b"), c: show("c") };
  });
  expect(shown).toEqual({ b: "0,255,0", c: "0,0,255" });
});
