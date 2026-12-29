/** a short buzz on each detent and target, where the device has one */

const TICK_MS = 8;

type Buzzer = Readonly<{ vibrate?: (pattern: number) => boolean }>;

export const tick = (nav: Buzzer | undefined) => {
  try {
    nav?.vibrate?.(TICK_MS);
  } catch {}
};
