import type { EventBus } from './events';

/** How quickly time drops into slow motion and climbs back out of it (1/s, real time). */
const EASE_IN = 14;
const EASE_OUT = 2.2;

export interface TimeWarp {
  /** The current speed of game time, 0..1. */
  readonly scale: number;
  /** Advance by `real` seconds of wall time; returns the game seconds that passed. */
  advance(real: number): number;
  reset(): void;
}

/**
 * Slow motion. Listens for `time:slowmo` and turns wall time into game time,
 * easing in quickly and out gently, so a slingshot launch reads as one
 * cinematic beat. Back to full speed whenever the screen changes or a run ends.
 */
export function createTimeWarp(bus: EventBus): TimeWarp {
  let scale = 1;
  let target = 1;
  let hold = 0;
  const warp: TimeWarp = {
    get scale() {
      return scale;
    },
    advance(real) {
      if (hold > 0) {
        hold -= real;
        scale += (target - scale) * (1 - Math.exp(-real * EASE_IN));
      } else {
        scale += (1 - scale) * (1 - Math.exp(-real * EASE_OUT));
        if (scale > 0.995) scale = 1;
      }
      return real * scale;
    },
    reset() {
      scale = 1;
      target = 1;
      hold = 0;
    },
  };
  bus.on('time:slowmo', ({ scale: wanted, seconds }) => {
    target = Math.min(1, Math.max(0.05, wanted));
    hold = Math.max(0, seconds);
  });
  bus.on('run:end', () => warp.reset());
  bus.on('state:change', () => warp.reset());
  return warp;
}
