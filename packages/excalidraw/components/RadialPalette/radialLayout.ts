/**
 * The radial palette's geometry, in palette units around its center. Angles
 * are in degrees on the screen: 0 points right and 90 points down.
 */

import type { HostInsets } from "./hostChrome";

export type Band = Readonly<{ inner: number; outer: number }>;

export type Sector = Readonly<{ start: number; end: number }>;

/** an arc whose value runs from 0 at `from` to 1 at `to` */
export type Slider = Readonly<{ from: number; to: number }>;

/**
 * A tool's slice is as tall as its band is thick, and at 42 the slices at
 * the top, bottom and sides came out under a thumb's 44px on a phone. The
 * tools take 49 and reach 79, where a slice's outer edge runs 44 across; the
 * hub keeps 56 across, the pens 45 and the colours 34, so the ring grows
 * from 158 to 162, which still fits a 344px Fold shut at full size.
 */
export const HUB_RADIUS = 28;
export const TOOLS_BAND: Band = { inner: 30, outer: 79 };
export const MIDDLE_BAND: Band = { inner: 81, outer: 126 };
export const OUTER_BAND: Band = { inner: 128, outer: 162 };
export const RING_RADIUS = OUTER_BAND.outer;

/** the top half, left to right */
const TOP = { start: 180, end: 360 };

/** pen size: grows up the left side of the bottom half */
export const SIZE_SLIDER: Slider = { from: 96, to: 174 };
/** opacity: grows up the right side of the bottom half */
export const OPACITY_SLIDER: Slider = { from: 84, to: 6 };

/** below this the ring would be too small to hit; it overflows instead */
export const MIN_RING_SCALE = 0.6;

/** how far a colour's target reaches at most, past the ring's edge at 162 */
export const SWATCH_REACH = 210;

/**
 * Where a colour takes a tap: its own sector, run on past the ring's edge.
 * The colours (a theme's, the recent ones and the fill chip) share the top
 * half, so a sector is often under 14 degrees, only about 35px wide at the
 * swatch; it grows outward only, never into a neighbour or another band,
 * out to where the sector is 44px across plus 10 to spare (a finger near a
 * corner of that run still lands inside) (176 at the least,
 * `SWATCH_REACH` at most).
 */
export const swatchBand = (sectors: readonly Sector[]): Band => {
  const span = Math.min(
    ...sectors.map(({ start, end }) => end - start),
    TOP.end - TOP.start,
  );
  const across = 22 / Math.sin(((span / 2) * Math.PI) / 180);
  return {
    inner: OUTER_BAND.inner,
    outer: Math.min(SWATCH_REACH, Math.max(176, Math.ceil(across + 10))),
  };
};

/** a pointer this far from where it went down is a flick, not a tap */
export const FLICK_DISTANCE = 10;

/** `count` equal sectors from `start` to `end` */
export const spread = (
  count: number,
  start: number,
  end: number,
): readonly Sector[] => {
  const step = (end - start) / count;
  return Array.from({ length: count }, (_, index) => ({
    start: start + step * index,
    end: start + step * (index + 1),
  }));
};

export type RingLayout = Readonly<{
  tools: readonly Sector[];
  pens: readonly Sector[];
  colors: readonly Sector[];
}>;

export const getRingLayout = (counts: {
  tools: number;
  pens: number;
  colors: number;
}): RingLayout => {
  // the first tool and the first pen sit at the top
  const around = (count: number) => {
    const step = 360 / count;
    return spread(count, -90 - step / 2, 270 - step / 2);
  };
  return {
    tools: around(counts.tools),
    pens: around(counts.pens),
    colors: spread(counts.colors, TOP.start, TOP.end),
  };
};

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** degrees in [0, 360) */
export const normalizeAngle = (degrees: number) =>
  ((degrees % 360) + 360) % 360;

export const polar = (radius: number, degrees: number) => ({
  x: radius * Math.cos(toRadians(degrees)),
  y: radius * Math.sin(toRadians(degrees)),
});

export const toPolar = (dx: number, dy: number) => ({
  radius: Math.hypot(dx, dy),
  angle: normalizeAngle((Math.atan2(dy, dx) * 180) / Math.PI),
});

export const sectorMiddle = (sector: Sector) => (sector.start + sector.end) / 2;

export const inSector = (angle: number, sector: Sector) =>
  normalizeAngle(angle - sector.start) < sector.end - sector.start;

const inBand = (radius: number, band: Band) =>
  radius >= band.inner && radius <= band.outer;

const round = (value: number) => Math.round(value * 100) / 100;

/** an annular sector as an SVG path */
export const sectorPath = (band: Band, sector: Sector) => {
  const large = sector.end - sector.start > 180 ? 1 : 0;
  const a = polar(band.outer, sector.start);
  const b = polar(band.outer, sector.end);
  const c = polar(band.inner, sector.end);
  const d = polar(band.inner, sector.start);
  return [
    `M ${round(a.x)} ${round(a.y)}`,
    `A ${band.outer} ${band.outer} 0 ${large} 1 ${round(b.x)} ${round(b.y)}`,
    `L ${round(c.x)} ${round(c.y)}`,
    `A ${band.inner} ${band.inner} 0 ${large} 0 ${round(d.x)} ${round(d.y)}`,
    "Z",
  ].join(" ");
};

/** an arc at `radius` from `from` to `to` degrees, either way round */
export const arcPath = (radius: number, from: number, to: number) => {
  const a = polar(radius, from);
  const b = polar(radius, to);
  const sweep = to > from ? 1 : 0;
  const large = Math.abs(to - from) > 180 ? 1 : 0;
  return `M ${round(a.x)} ${round(
    a.y,
  )} A ${radius} ${radius} 0 ${large} ${sweep} ${round(b.x)} ${round(b.y)}`;
};

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** the slider's value at `angle`, 0 to 1. Angles past either end clamp to
 * the nearer end. */
export const sliderValue = (slider: Slider, angle: number) => {
  const span = slider.to - slider.from;
  const middle = slider.from + span / 2;
  // measured from the slider's middle, so the far side of the ring falls to
  // whichever end is nearer
  const offset = normalizeAngle(angle - middle + 180) - 180;
  return clamp01(0.5 + offset / span);
};

export const sliderAngle = (slider: Slider, value: number) =>
  slider.from + (slider.to - slider.from) * clamp01(value);

const onSlider = (slider: Slider, angle: number) =>
  inSector(angle, {
    start: Math.min(slider.from, slider.to),
    end: Math.max(slider.from, slider.to),
  });

export type RingHit =
  | Readonly<{ kind: "hub" }>
  | Readonly<{ kind: "tool" | "pen" | "color"; index: number }>
  | Readonly<{ kind: "size" | "opacity"; value: number }>;

/** what lies at `dx, dy` from the center, in palette units */
export const hitTest = (
  layout: RingLayout,
  dx: number,
  dy: number,
  options: { size: boolean } = { size: true },
): RingHit | null => {
  const { radius, angle } = toPolar(dx, dy);
  if (radius <= HUB_RADIUS) {
    return { kind: "hub" };
  }
  const find = (
    kind: "tool" | "pen" | "color",
    sectors: readonly Sector[],
  ): RingHit | null => {
    const index = sectors.findIndex((sector) => inSector(angle, sector));
    return index === -1 ? null : { kind, index };
  };
  if (inBand(radius, TOOLS_BAND)) {
    return find("tool", layout.tools);
  }
  if (inBand(radius, MIDDLE_BAND)) {
    return find("pen", layout.pens);
  }
  if (inBand(radius, OUTER_BAND)) {
    if (options.size && onSlider(SIZE_SLIDER, angle)) {
      return { kind: "size", value: sliderValue(SIZE_SLIDER, angle) };
    }
    if (onSlider(OPACITY_SLIDER, angle)) {
      return { kind: "opacity", value: sliderValue(OPACITY_SLIDER, angle) };
    }
    return find("color", layout.colors);
  }
  if (inBand(radius, swatchBand(layout.colors))) {
    // past the ring's edge only the colours reach, so a drag released just
    // outside a swatch picks what a tap there would
    return find("color", layout.colors);
  }
  return null;
};

/**
 * Where the ring goes: centered on `anchor` when it fits, else moved just
 * far enough to fit, at the `preferred` size the person gave it, scaled
 * down (to `MIN_RING_SCALE` at most) when the editor is too small for it,
 * and clear of the bands the host's controls take (`insets`) when it fits
 * between them.
 */
export const placeRing = (
  anchor: { x: number; y: number },
  bounds: { width: number; height: number },
  margin = 8,
  preferred = 1,
  /** bands along the top and bottom the host's controls take, which the
   * ring keeps clear of when there is room */
  insets: HostInsets = { top: 0, bottom: 0 },
) => {
  const left = insets.left ?? 0;
  const width = bounds.width - left - (insets.right ?? 0);
  const freeHeight = bounds.height - insets.top - insets.bottom;
  // On short screens fit above the footer and below the header, unless
  // even the smallest usable ring would need to cover them.
  const height =
    freeHeight >= (MIN_RING_SCALE * RING_RADIUS + margin) * 2
      ? freeHeight
      : bounds.height;
  const scale = Math.min(
    preferred,
    Math.max(
      MIN_RING_SCALE,
      (Math.min(width, height) / 2 - margin) / RING_RADIUS,
    ),
  );
  const reach = RING_RADIUS * scale + margin;
  const fit = (value: number, size: number) =>
    size < reach * 2
      ? size / 2
      : Math.min(size - reach, Math.max(reach, value));
  const low = reach + insets.top;
  const high = bounds.height - reach - insets.bottom;
  return {
    x: left + fit(anchor.x - left, width),
    // clear of the host's bands, unless the ring cannot fit between them
    y:
      low <= high
        ? Math.min(high, Math.max(low, anchor.y))
        : fit(anchor.y, bounds.height),
    scale,
  };
};

/** the most suggestions a host can put round the ring */
export const MAX_SLOTS = 6;
/** a suggested slot's side, in palette units: a thumb's 44px at full size */
export const SLOT_SIZE = 44;
/** how far a slot's center sits from the ring's: just outside it */
export const SLOT_RADIUS = RING_RADIUS + SLOT_SIZE / 2 + 8;
/** the angle between two neighbouring slots' centers */
const SLOT_STEP = 26;
/** the angles tried, widest first, when the slots' arc does not fit: the
 * last keeps 4 units between neighbours, so the slots close up round the
 * outside of the ring on a narrow phone rather than being pulled in over it */
const SLOT_STEPS = [
  SLOT_STEP,
  22,
  18,
  Math.ceil((2 * Math.asin((SLOT_SIZE + 4) / 2 / SLOT_RADIUS) * 180) / Math.PI),
];

/**
 * Where each of `count` suggested slots sits round the outside of the ring,
 * as a center in palette units: an arc centered on `toward` degrees, the top
 * by default, `step` degrees between neighbours.
 */
export const slotCenters = (count: number, toward = 270, step = SLOT_STEP) => {
  const shown = Math.min(count, MAX_SLOTS);
  return Array.from({ length: shown }, (_, index) =>
    polar(SLOT_RADIUS, toward + (index - (shown - 1) / 2) * step),
  );
};

/**
 * Which way the slots fan out from a ring placed at `center` in an editor of
 * `bounds`: up from a ring near the middle, else toward the middle, where
 * there is room for them.
 */
export const slotsToward = (
  center: { x: number; y: number },
  bounds: { width: number; height: number },
) => {
  const dx = bounds.width / 2 - center.x;
  const dy = bounds.height / 2 - center.y;
  return Math.hypot(dx, dy) < SLOT_RADIUS / 2
    ? 270
    : normalizeAngle((Math.atan2(dy, dx) * 180) / Math.PI);
};

/** what slots keep clear of: the editor's sides, and a host's bars along its
 * top and bottom (a thumb-high bar each) */
export const SLOT_INSET = { x: 8, y: 48 };

/**
 * Where `count` slots sit round a ring placed at `ring` (its center and
 * scale, in editor terms) inside `bounds`, in palette units: the arc
 * `slotsToward` picks, else the nearest turn of it whose every slot lies
 * inside the editor clear of `inset`, else the same with the slots closer
 * together, else that arc with each slot pulled inside, so no slot is ever
 * off screen.
 */
export const placeSlots = (
  count: number,
  ring: { x: number; y: number; scale: number },
  bounds: { width: number; height: number },
  inset: { x: number; y: number } = SLOT_INSET,
) => {
  const half = (SLOT_SIZE * ring.scale) / 2;
  const [left, right] = [inset.x + half, bounds.width - inset.x - half];
  const [top, bottom] = [inset.y + half, bounds.height - inset.y - half];
  const inside = ({ x, y }: { x: number; y: number }) => {
    const [ex, ey] = [ring.x + x * ring.scale, ring.y + y * ring.scale];
    return ex >= left && ex <= right && ey >= top && ey <= bottom;
  };
  const toward = slotsToward(ring, bounds);
  for (const step of SLOT_STEPS) {
    for (let turn = 0; turn <= 180; turn += 10) {
      for (const way of turn ? [turn, -turn] : [0]) {
        const centers = slotCenters(count, toward + way, step);
        if (centers.every(inside)) {
          return centers;
        }
      }
    }
  }
  const pull = (value: number, from: number, to: number) =>
    from > to ? (from + to) / 2 : Math.min(to, Math.max(from, value));
  return slotCenters(count, toward).map(({ x, y }) => ({
    x: (pull(ring.x + x * ring.scale, left, right) - ring.x) / ring.scale,
    y: (pull(ring.y + y * ring.scale, top, bottom) - ring.y) / ring.scale,
  }));
};
