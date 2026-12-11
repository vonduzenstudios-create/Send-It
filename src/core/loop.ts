export interface LoopCallbacks {
  /** One fixed physics step. */
  fixed(dt: number): void;
  /** One rendered frame; `dt` is real elapsed time, capped. */
  frame(dt: number): void;
}

/** Most physics steps allowed in one frame before the game slows down instead of spiralling. */
const MAX_STEPS = 5;

/**
 * Fixed-step accumulator. Feed it elapsed time; it runs zero or more fixed
 * steps and then one frame. Kept separate from requestAnimationFrame so it
 * can be tested.
 */
export function createStepper(fixedDt: number, callbacks: LoopCallbacks): (elapsed: number) => void {
  let accumulator = 0;
  return (elapsed) => {
    const dt = Math.min(Math.max(elapsed, 0), 0.25);
    accumulator += dt;
    let steps = 0;
    while (accumulator >= fixedDt && steps < MAX_STEPS) {
      callbacks.fixed(fixedDt);
      accumulator -= fixedDt;
      steps++;
    }
    if (steps === MAX_STEPS) accumulator = 0;
    callbacks.frame(dt);
  };
}

/** Runs a stepper on requestAnimationFrame. Returns a stop function. */
export function startLoop(fixedDt: number, callbacks: LoopCallbacks): () => void {
  const advance = createStepper(fixedDt, callbacks);
  let last = performance.now();
  let handle = 0;
  const tick = (now: number): void => {
    handle = requestAnimationFrame(tick);
    advance((now - last) / 1000);
    last = now;
  };
  handle = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(handle);
}
