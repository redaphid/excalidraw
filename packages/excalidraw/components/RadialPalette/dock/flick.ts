/**
 * A swipe along the edge that is let go still moving coasts on, a few
 * detents at most, slowing as it goes.
 */

export const FLICK_SPEED = 0.5;

const FRICTION = 0.9;

const FRAME_MS = 16;

const MOST_COAST = 3;

const SPEED_WINDOW_MS = 50;

export const DETENT_PX = 29;

export type Travelled = Readonly<{ travel: number; t: number }>;

export const speedOf = (samples: readonly Travelled[]): number => {
  const last = samples.at(-1);
  if (!last) {
    return 0;
  }
  const first = samples.find((s) => s.t >= last.t - SPEED_WINDOW_MS) ?? last;
  const elapsed = last.t - first.t;
  return elapsed > 0 ? (last.travel - first.travel) / elapsed : 0;
};

export type Coast = Readonly<{ delta: number; ticks: readonly number[] }>;

export const coast = (
  travel: number,
  velocity: number,
  from = Math.trunc(travel / DETENT_PX),
): Coast => {
  const glide: number[] = [];
  let at = travel;
  for (
    let speed = velocity;
    Math.abs(speed) * FRAME_MS >= 0.05 && glide.length < 300;
    speed *= FRICTION
  ) {
    at += speed * FRAME_MS;
    glide.push(at);
  }
  const nearest = Math.round(at / DETENT_PX);
  const target = Math.min(
    from + MOST_COAST,
    Math.max(from - MOST_COAST, nearest),
  );
  const way = Math.sign(target - from);
  const ticks: number[] = [];
  let detent = from;
  glide.forEach((place, frame) => {
    while (
      detent !== target &&
      way * place >= way * (detent + way) * DETENT_PX
    ) {
      detent += way;
      ticks.push((frame + 1) * FRAME_MS);
    }
  });
  while (detent !== target) {
    detent += way;
    ticks.push(glide.length * FRAME_MS);
  }
  return { delta: target - from, ticks };
};
