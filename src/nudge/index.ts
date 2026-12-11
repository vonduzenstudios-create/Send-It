/**
 * NUDGE AREA (with src/ui and src/camera): the "god finger flick".
 *
 * PLACEHOLDER implementation: a fixed forward-and-up shove. The flick
 * gesture, aiming and feel are still to do. Keep `createNudgeController`
 * and the `NudgeController` contract.
 */
import type { GameContext, NudgeController } from '../core/contracts';

/** Speed added by one flick, in m/s. */
const FLICK_SPEED = 7;

export function createNudgeController(ctx: GameContext): NudgeController {
  let remaining = ctx.game.settings.nudgeCount;
  ctx.bus.on('run:ready', () => (remaining = ctx.game.settings.nudgeCount));

  return {
    get remaining() {
      return remaining;
    },
    flick(direction = { x: 0, y: 0.5, z: 1 }) {
      const run = ctx.game.run;
      if (!run || !run.launched || run.result || remaining <= 0) {
        ctx.bus.emit('nudge:denied', {});
        return false;
      }
      const length = Math.hypot(direction.x, direction.y, direction.z) || 1;
      const mass = run.vehicle.bodies.reduce((sum, body) => sum + body.mass(), 0);
      const k = (FLICK_SPEED * mass) / length;
      run.vehicle.applyImpulse({ x: direction.x * k, y: direction.y * k, z: direction.z * k });
      remaining--;
      ctx.bus.emit('nudge:used', { remaining, position: run.vehicle.position() });
      return true;
    },
  };
}
