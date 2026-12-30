import { intersects, levelFor, tileKey, tileRect } from "./tile";

import type { Viewport } from "../viewportFlight";
import type { Layer } from "./gl";
import type { Rect, Tile } from "./tile";

// What one frame draws: every cached tile in view, coarse first so sharper
// ones land on top, each fading in over what was there, and the snapshot of
// the static canvas.

/** The snapshot's edges soften into the tiles over this many CSS px, at full size. */
const FEATHER = 48;

/** A new tile fades in over what it covers for this long, as a map's tiles do. */
const FADE_MS = 150;

/** the texture key of the snapshot of the static canvas */
export const SNAPSHOT_KEY = "snapshot";

/** A tile whose drawing is on the GPU, under its `tileKey`. */
export type CachedTile = {
  tile: Tile;
  empty: boolean;
  /** When its texture arrived; -Infinity for one that replaced its own older drawing. */
  at: number;
};

/** Device pixels across and down. */
export type Size = { width: number; height: number };

export type Frame = {
  level: number;
  covered: boolean;
  /** The canvas's own pixels, the same as the static canvas's under it. */
  size: Size;
  layers: Layer[];
  /** Keys of every cached tile in view, drawn or empty. */
  seen: string[];
  /** A tile is still fading in; the next frame differs. */
  fading: boolean;
};

/**
 * The pixels the static canvas has for a screen: `width * scale`, cut to a
 * whole pixel by the canvas's width setter. Drawn into exactly as many, every
 * scene point lands on the same screen pixel.
 */
const canvasSize = (screen: Size, scale: number): Size => ({
  width: Math.trunc(screen.width * scale),
  height: Math.trunc(screen.height * scale),
});

const visibleRect = ({ scrollX, scrollY, zoom }: Viewport, screen: Size) => ({
  x: -scrollX,
  y: -scrollY,
  width: screen.width / zoom.value,
  height: screen.height / zoom.value,
});

/** Where a scene rect sits on screen, in CSS pixels. */
const placeRect = (rect: Rect, { scrollX, scrollY, zoom }: Viewport): Rect => ({
  x: (rect.x + scrollX) * zoom.value,
  y: (rect.y + scrollY) * zoom.value,
  width: rect.width * zoom.value,
  height: rect.height * zoom.value,
});

export const planFrame = ({
  viewport,
  screen,
  scale,
  tiles,
  snapshot,
  now,
}: {
  viewport: Viewport;
  screen: { width: number; height: number };
  /** device pixels per CSS pixel */
  scale: number;
  tiles: Iterable<CachedTile>;
  /** On the clock tiles' `at` is read from. */
  now: number;
  /** Where it was taken; `soft` when element bitmaps were stretched. */
  snapshot: { at: Viewport; soft: boolean } | null;
}): Frame => {
  const view = visibleRect(viewport, screen);
  const level = levelFor(viewport.zoom.value, scale);
  const inView = [...tiles]
    .filter(({ tile }) => intersects(tileRect(tile), view))
    .sort((a, b) => a.tile.level - b.tile.level);
  const covered = inView.length > 0;
  const size = canvasSize(screen, scale);
  const shot = ((): Layer | null => {
    if (!snapshot) {
      return null;
    }
    const zoomed = viewport.zoom.value / snapshot.at.zoom.value;
    return {
      key: SNAPSHOT_KEY,
      rect: {
        x: (viewport.scrollX - snapshot.at.scrollX) * viewport.zoom.value,
        y: (viewport.scrollY - snapshot.at.scrollY) * viewport.zoom.value,
        width: (size.width / scale) * zoomed,
        height: (size.height / scale) * zoomed,
      },
      alpha: 1,
      // With nothing beneath, a feathered edge would fade to blank; shrunk,
      // a full-width one would fade most of it.
      feather: covered && !snapshot.soft ? FEATHER * Math.min(1, zoomed) : 0,
    };
  })();
  // The snapshot's density as a tile level; finer tiles go over it. A
  // snapshot of stretched bitmaps is blurrier than tiles at the screen's
  // density, and a sharp one blurs as the view zooms in past where it was taken.
  const shotLevel = !snapshot
    ? Infinity
    : snapshot.soft
    ? level - 1
    : Math.log2(snapshot.at.zoom.value * scale);
  let under = shot;
  let fading = false;
  const layers: Layer[] = [];
  const alphaOf = (at: number) =>
    Math.min(1, Math.max(0, (now - at) / FADE_MS));
  /** Tiles at the screen's level that have fully landed: a finer tile is left out over one. */
  const landed = new Set(
    inView
      .filter(
        ({ tile, empty, at }) =>
          tile.level === level && !empty && alphaOf(at) === 1,
      )
      .map(({ tile }) => tileKey(tile)),
  );
  for (const { tile, empty, at } of inView) {
    // Shrunk, a finer tile's hairlines thin and fade, and beside the screen's own level it shows as a seam: once
    // that level has landed under it, it draws the place alone.
    const shrink = 2 ** (tile.level - level);
    const parent = {
      level,
      col: Math.floor(tile.col / shrink),
      row: Math.floor(tile.row / shrink),
    };
    if (shrink >= 2 && landed.has(tileKey(parent))) {
      continue;
    }
    if (under && tile.level > shotLevel) {
      layers.push(under);
      under = null;
    }
    if (empty) {
      continue;
    }
    const alpha = alphaOf(at);
    fading ||= alpha < 1;
    layers.push({
      key: tileKey(tile),
      rect: placeRect(tileRect(tile), viewport),
      alpha,
      feather: 0,
    });
  }
  if (under) {
    layers.push(under);
  }
  const seen = inView.map(({ tile }) => tileKey(tile));
  return { level, covered, size, layers, seen, fading };
};
