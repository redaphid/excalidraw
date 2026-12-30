/**
 * The scene is cut into square tiles at power-of-two densities, as map apps
 * do. A level L tile is TILE_PX pixels wide at 2^L pixels per scene unit, so
 * each level down covers four times the scene at the same cost.
 */
export type Tile = { level: number; col: number; row: number };

export type Rect = { x: number; y: number; width: number; height: number };

export const TILE_PX = 512;
/** four levels under the view at MIN_ZOOM (1e-6) on a 1x screen */
export const MIN_TILE_LEVEL = -24;
/** past MAX_ZOOM (1e6) on a 2x screen */
const MAX_TILE_LEVEL = 24;

/** The level that is at or just under the screen's density. */
export const levelFor = (zoom: number, scale: number) =>
  Math.min(
    MAX_TILE_LEVEL,
    Math.max(MIN_TILE_LEVEL, Math.floor(Math.log2(zoom * scale) + 1e-9)),
  );

/** Scene units a tile covers at this level. */
export const tileSpan = (level: number) => TILE_PX / 2 ** level;

export const tileRect = ({ level, col, row }: Tile): Rect => {
  const span = tileSpan(level);
  return { x: col * span, y: row * span, width: span, height: span };
};

export const tileKey = ({ level, col, row }: Tile) => `${level}/${col}/${row}`;

export const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;
