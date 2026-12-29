import type { Dock } from "./dock/corner";
import type { ClientPoint } from "./radialPaletteController";

const PITCH = 46;
const MARGIN = 26;
const REACH = 88;
const BOW = 20;

/** A shallow fan facing into the canvas. Leave at least a finger's width
 * between centers. On a short side, turn the fan to face the longer axis. */
export const inkSweep = (
  anchor: ClientPoint,
  room: { left: number; right: number; top: number; bottom: number },
  colors: readonly string[],
  edge?: Dock["edge"],
) => {
  const width = room.right - room.left;
  const height = room.bottom - room.top;
  const vertical = edge === "left" || edge === "right";
  const down = edge ? vertical : height > width;
  const column = down
    ? height >= 4 * PITCH + MARGIN * 2
    : width < 4 * PITCH + MARGIN * 2 && height > width;
  const [min, max, pivot, low, high, origin] = column
    ? [room.top, room.bottom, anchor.y, room.left, room.right, anchor.x]
    : [room.left, room.right, anchor.x, room.top, room.bottom, anchor.y];
  const count = Math.min(
    colors.length,
    7,
    Math.max(1, 1 + Math.floor((max - min - 2 * MARGIN) / PITCH)),
  );
  const start = Math.max(
    min + MARGIN,
    Math.min(
      max - MARGIN - (count - 1) * PITCH,
      pivot - ((count - 1) * PITCH) / 2,
    ),
  );
  const sign = origin - low < high - origin ? 1 : -1;
  return colors.slice(0, count).map((color, i) => {
    const along = start + i * PITCH;
    const progress = count === 1 ? 0 : (2 * i) / (count - 1) - 1;
    const across = Math.min(
      high - MARGIN,
      Math.max(
        low + MARGIN,
        origin + sign * (REACH + BOW * (1 - progress * progress)),
      ),
    );
    return { color, x: column ? across : along, y: column ? along : across };
  });
};

/** Gaps between chips belong to the nearer chip. Moving back to the ink
 * dot always cancels, even with a thumb covering its whole target. */
export const inkAt = (
  chips: readonly ClientPoint[],
  origin: ClientPoint,
  at: ClientPoint,
) => {
  if (Math.hypot(at.x - origin.x, at.y - origin.y) <= 24) {
    return -1;
  }
  let nearest = -1;
  let distance = 36;
  for (const [index, chip] of chips.entries()) {
    const d = Math.hypot(at.x - chip.x, at.y - chip.y);
    if (d < distance) {
      nearest = index;
      distance = d;
    }
  }
  return nearest;
};
