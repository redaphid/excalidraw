import assert from "node:assert";

import React from "react";

import { isImageElement } from "@excalidraw/element";

import { exportToCanvas } from "@excalidraw/utils/export";

import type { FileId } from "@excalidraw/element/types";

import { Excalidraw } from "../index";
import * as StaticScene from "../renderer/staticScene";

import { API } from "./helpers/api";
import { act, render, unmountComponent, waitFor } from "./test-utils";

import type { BinaryFileData, DataURL, ImageCache } from "../types";

unmountComponent();

const { h } = window;

const renderStaticScene = vi.spyOn(StaticScene, "renderStaticScene");

/** decodes of these URLs wait for the test to open them */
const gates = new Map<string, () => void>();
const loads: string[] = [];

class GatedImage extends Image {
  constructor() {
    super();
    Object.defineProperty(this, "naturalWidth", { value: 400 });
    Object.defineProperty(this, "naturalHeight", { value: 200 });
    // jsdom's Image returns its own element, so a method defined on this
    // class would not reach it
    this.decode = () => {
      loads.push(this.src);
      const gated = gates.get(this.src);
      return gated
        ? new Promise<void>((resolve) => gates.set(this.src, resolve))
        : Promise.resolve();
    };
    queueMicrotask(() => {
      this.onload?.({} as Event);
    });
  }
}

const url = (name: string) => `data:image/png;base64,${name}` as DataURL;

const file = (id: string): BinaryFileData => ({
  id: id as FileId,
  mimeType: "image/png",
  dataURL: url(`original-${id}`),
  created: 1,
});

const imageElement = (
  fileId: string,
  extra: Partial<Parameters<typeof API.createElement>[0]> = {},
) =>
  API.createElement({
    type: "image",
    id: `img-${fileId}`,
    fileId: fileId as FileId,
    status: "saved",
    width: 100,
    height: 50,
    ...extra,
  });

const bitmap = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return createImageBitmap(canvas);
};

const cached = (fileId: string) =>
  h.app.imageCache.get(fileId as FileId)?.image;

const loaded = (fileId: string) => {
  const image = cached(fileId);
  return image instanceof HTMLImageElement && image.src;
};

const setup = async (fileIds: string[], files = fileIds) => {
  await render(
    <Excalidraw
      initialData={{
        elements: fileIds.map((id, i) => imageElement(id, { x: i * 120 })),
        files: Object.fromEntries(files.map((id) => [id, file(id)])),
      }}
    />,
  );
};

const setupLoaded = async (fileIds: string[]) => {
  await setup(fileIds);
  await waitFor(() => {
    for (const id of fileIds) {
      expect(loaded(id)).toBe(url(`original-${id}`));
    }
  });
  renderStaticScene.mockClear();
};

const setImages = (
  images: { id: string; image: HTMLImageElement | ImageBitmap }[],
) => {
  act(() => {
    h.app.api.setImages(
      images.map(({ id, image }) => ({ id: id as FileId, image })),
    );
  });
};

describe("setImages", () => {
  beforeEach(() => {
    gates.clear();
    loads.length = 0;
    vi.stubGlobal("Image", GatedImage);
  });

  afterEach(() => {
    act(() => {
      h.app.api.holdStaticCanvas(false);
    });
    vi.unstubAllGlobals();
  });

  it("paints with the image and leaves the file's bytes alone", async () => {
    await setupLoaded(["heron"]);
    const original = h.app.files.heron;
    const tier = await bitmap(200, 100);

    setImages([{ id: "heron", image: tier }]);

    expect(cached("heron")).toBe(tier);
    expect(h.app.files.heron).toBe(original);
    expect(renderStaticScene).toHaveBeenCalledTimes(1);
    const painted = renderStaticScene.mock.calls[0][0].renderConfig.imageCache;
    expect(painted.get("heron" as FileId)?.image).toBe(tier);
  });

  it("drops the replaced image", async () => {
    await setupLoaded(["heron"]);
    const first = await bitmap(200, 100);
    const second = await bitmap(400, 200);

    setImages([{ id: "heron", image: first }]);
    setImages([{ id: "heron", image: second }]);

    const held = [...h.app.imageCache.values()].map((entry) => entry.image);
    expect(held).toEqual([second]);
  });

  it("does not repaint for an image it already paints with", async () => {
    await setupLoaded(["heron"]);
    const tier = await bitmap(200, 100);
    setImages([{ id: "heron", image: tier }]);
    renderStaticScene.mockClear();

    setImages([{ id: "heron", image: tier }]);

    expect(renderStaticScene).not.toHaveBeenCalled();
  });

  it("has the editor's own load decode an image before painting it", async () => {
    gates.set(url("original-heron"), () => {});
    await setup(["heron"]);
    await waitFor(() => expect(loads).toContain(url("original-heron")));

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(loaded("heron")).toBe(false);

    await act(async () => {
      gates.get(url("original-heron"))!();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(loaded("heron")).toBe(url("original-heron"));
  });

  it("keeps the host's image when the editor's own load lands after it", async () => {
    gates.set(url("original-heron"), () => {});
    await setup(["heron"]);
    await waitFor(() => expect(loads).toContain(url("original-heron")));
    const tier = await bitmap(200, 100);

    setImages([{ id: "heron", image: tier }]);
    await act(async () => {
      gates.get(url("original-heron"))!();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(cached("heron")).toBe(tier);
  });

  it("keeps the host's image when the file is added after it", async () => {
    await setup(["stork"], []);
    const tier = await bitmap(200, 100);
    setImages([{ id: "stork", image: tier }]);

    await act(async () => {
      h.app.api.addFiles([file("stork")]);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(cached("stork")).toBe(tier);
    expect(loads).toEqual([]);
  });

  it("keeps every host image when all their files arrive or are replaced", async () => {
    const ids = Array.from({ length: 8 }, (_, i) => `tile-${i}`);
    await setup(ids, []);
    const tiers = await Promise.all(ids.map(() => bitmap(200, 100)));
    setImages(ids.map((id, i) => ({ id, image: tiers[i] })));

    await act(async () => {
      h.app.api.addFiles(ids.map(file));
      h.app.syncActionResult({
        files: Object.fromEntries(ids.map((id) => [id, file(id)])),
        replaceFiles: true,
        captureUpdate: "NEVER",
      });
      await new Promise((resolve) => setTimeout(resolve, 400));
    });

    ids.forEach((id, i) => expect(cached(id)).toBe(tiers[i]));
    expect(loads).toEqual([]);
    expect(Object.keys(h.app.files).sort()).toEqual([...ids].sort());
  });

  it("paints a file the editor has no bytes for", async () => {
    await setup(["stork"], []);
    renderStaticScene.mockClear();
    const tier = await bitmap(200, 100);

    setImages([{ id: "stork", image: tier }]);

    expect(cached("stork")).toBe(tier);
    expect(renderStaticScene).toHaveBeenCalledTimes(1);
  });

  it("scales a crop made on the original to a smaller tier", async () => {
    await setupLoaded(["heron"]);
    const [heron] = h.elements;
    assert(isImageElement(heron));
    act(() => {
      h.app.scene.mutateElement(heron, {
        crop: {
          x: 100,
          y: 50,
          width: 200,
          height: 100,
          naturalWidth: 400,
          naturalHeight: 200,
        },
      });
    });
    const drawImage = vi.spyOn(CanvasRenderingContext2D.prototype, "drawImage");
    const tier = await bitmap(100, 50);

    setImages([{ id: "heron", image: tier }]);

    const call = drawImage.mock.calls.find(([image]) => image === tier);
    expect(call?.slice(1, 5)).toEqual([25, 12.5, 50, 25]);
    drawImage.mockRestore();
  });

  describe("repaints", () => {
    const ids = Array.from({ length: 50 }, (_, i) => `bird-${i}`);

    it("once for 50 images in one call", async () => {
      await setupLoaded(ids);
      const tiers = await Promise.all(ids.map(() => bitmap(200, 100)));

      setImages(ids.map((id, i) => ({ id, image: tiers[i] })));

      expect(renderStaticScene).toHaveBeenCalledTimes(1);
      ids.forEach((id, i) => expect(cached(id)).toBe(tiers[i]));
    });

    it("once per call for 50 images in 50 calls", async () => {
      await setupLoaded(ids);
      const tiers = await Promise.all(ids.map(() => bitmap(200, 100)));

      ids.forEach((id, i) => setImages([{ id, image: tiers[i] }]));

      expect(renderStaticScene).toHaveBeenCalledTimes(50);
    });

    it("not at all while the static canvas is held, then once", async () => {
      await setupLoaded(ids);
      const tiers = await Promise.all(ids.map(() => bitmap(200, 100)));
      act(() => {
        h.app.api.holdStaticCanvas(true);
      });

      ids.forEach((id, i) => setImages([{ id, image: tiers[i] }]));
      expect(renderStaticScene).not.toHaveBeenCalled();

      act(() => {
        h.app.api.holdStaticCanvas(false);
      });
      expect(renderStaticScene).toHaveBeenCalledTimes(1);
      const painted =
        renderStaticScene.mock.calls[0][0].renderConfig.imageCache;
      expect(painted.get("bird-49" as FileId)?.image).toBe(tiers[49]);
    });
  });
});

describe("exportToCanvas with an image cache", () => {
  beforeEach(() => {
    loads.length = 0;
    vi.stubGlobal("Image", GatedImage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("paints with the given images and decodes only the missing ones", async () => {
    const tier = await bitmap(200, 100);
    const imageCache: ImageCache = new Map([
      ["heron" as FileId, { image: tier, mimeType: "image/png" }],
    ]);
    const drawImage = vi.spyOn(CanvasRenderingContext2D.prototype, "drawImage");

    await exportToCanvas({
      elements: [imageElement("heron"), imageElement("egret", { x: 200 })],
      files: { heron: file("heron"), egret: file("egret") },
      imageCache,
    });

    expect(loads).toEqual([url("original-egret")]);
    expect(drawImage.mock.calls.some(([image]) => image === tier)).toBe(true);
    expect([...imageCache.keys()]).toEqual(["heron"]);
    drawImage.mockRestore();
  });

  it("decodes a file whose given entry is still loading", async () => {
    const imageCache: ImageCache = new Map([
      [
        "heron" as FileId,
        {
          image: new Promise<HTMLImageElement>(() => {}),
          mimeType: "image/png",
        },
      ],
    ]);

    await exportToCanvas({
      elements: [imageElement("heron")],
      files: { heron: file("heron") },
      imageCache,
    });

    expect(loads).toEqual([url("original-heron")]);
  });
});
