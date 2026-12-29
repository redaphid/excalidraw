/**
 * The spin fan: a quarter of cells round the dial's corner, the stop the
 * dial points at lit in the middle, its neighbours either side.
 */

export const MIN_TARGET = 48;

export const FAN = { inner: 100, outer: 208, cell: 18, lift: 16 } as const;

export const FAN_BOX = FAN.outer + FAN.lift;

const REACH = 3;

type Radii = Readonly<{ inner: number; outer: number }>;

export type FanCell = Readonly<{
  stop: number;
  offset: number;
  lit: boolean;
  from: number;
  to: number;
  mid: number;
  spot: Readonly<{ x: number; y: number }>;
}>;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

const wrap = (at: number, count: number) => ((at % count) + count) % count;

export const fanCells = (
  at: number,
  drift: number,
  stops: number,
): readonly FanCell[] => {
  if (stops <= 0) {
    return [];
  }
  const before = Math.min(REACH, Math.floor((stops - 1) / 2));
  const after = Math.min(REACH, stops - 1 - before);
  const middle = (FAN.inner + FAN.outer) / 2;
  const cells: FanCell[] = [];
  for (let offset = -before; offset <= after; offset++) {
    const mid = 45 + FAN.cell * (drift - offset);
    const from = Math.max(0, mid - FAN.cell / 2);
    const to = Math.min(90, mid + FAN.cell / 2);
    if (to <= from) {
      continue;
    }
    cells.push({
      stop: wrap(at + offset, stops),
      offset,
      lit: offset === 0,
      from,
      to,
      mid,
      spot: {
        x: middle * Math.cos(radians(mid)),
        y: middle * Math.sin(radians(mid)),
      },
    });
  }
  return cells;
};

export const fanPath = (
  cell: Readonly<{ from: number; to: number }>,
  size: number,
  radii: Radii = FAN,
): string => {
  const at = (r: number, degrees: number) =>
    `${(r * Math.cos(radians(degrees))).toFixed(2)} ${(
      size -
      r * Math.sin(radians(degrees))
    ).toFixed(2)}`;
  return [
    `M ${at(radii.inner, cell.from)}`,
    `L ${at(radii.outer, cell.from)}`,
    `A ${radii.outer} ${radii.outer} 0 0 0 ${at(radii.outer, cell.to)}`,
    `L ${at(radii.inner, cell.to)}`,
    `A ${radii.inner} ${radii.inner} 0 0 1 ${at(radii.inner, cell.from)}`,
    "Z",
  ].join(" ");
};
