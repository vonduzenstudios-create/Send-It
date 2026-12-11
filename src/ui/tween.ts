/** Tiny tween runner for UI animation. Time is frame time; nothing here affects gameplay. */

export const easeOutQuad = (k: number): number => 1 - (1 - k) * (1 - k);
export const easeInQuad = (k: number): number => k * k;
export const easeInOutQuad = (k: number): number => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));
export const easeOutBack = (k: number): number => 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2;

interface Tween {
  time: number;
  duration: number;
  step: (k: number) => void;
  ease: (k: number) => number;
  done?: () => void;
}

export class Tweens {
  private list: Tween[] = [];

  /** Calls `step` with 0..1 over `duration` seconds, after an optional delay. */
  add(duration: number, step: (k: number) => void, options: { delay?: number; ease?: (k: number) => number; done?: () => void } = {}): void {
    this.list.push({ time: -(options.delay ?? 0), duration, step, ease: options.ease ?? ((k) => k), done: options.done });
  }

  update(dt: number): void {
    const running = this.list;
    this.list = [];
    for (const tween of running) {
      tween.time += dt;
      if (tween.time < 0) {
        this.list.push(tween);
        continue;
      }
      const k = Math.min(1, tween.time / tween.duration);
      tween.step(tween.ease(k));
      if (k < 1) this.list.push(tween);
      else tween.done?.();
    }
  }

  /** Drop everything, running each tween's `done` so nothing is left half-cleaned. */
  clear(): void {
    const running = this.list;
    this.list = [];
    for (const tween of running) tween.done?.();
    this.list = [];
  }
}
