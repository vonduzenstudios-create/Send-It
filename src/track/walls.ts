/**
 * Wall guide: keeps a vehicle from grinding along a side wall.
 *
 * A vehicle has no steering, so once its nose points even slightly at a wall
 * its tyres keep it driving into it, and it can scrape along for half a
 * minute. That is realistic and no fun. So while a vehicle touches a wall,
 * and for a moment after, this turns its nose back down the hill (a little
 * towards the middle) and eases it away from the wall, until it is clear.
 *
 * It only acts on touching, never on a vehicle that is merely near a wall,
 * so a run down the middle is untouched. Tuning is in `WALL_TUNING`.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Vehicle } from '../core/contracts';

export const WALL_TUNING = {
  /** Keep guiding this long (s) after the last touch, so the vehicle gets properly clear. */
  linger: 0.7,
  /** Sideways speed away from the wall (m/s) the guide eases a vehicle up to. */
  awaySpeed: 2.2,
  /** How fast that sideways speed is reached (m/s per s). */
  awayAccel: 9,
  /** Aim this far (radians) off straight down the hill, towards the middle. */
  aimIn: 0.12,
  /** Turn rate (rad/s) per radian the heading is off, capped at `maxTurn`. */
  turnGain: 3.5,
  maxTurn: 1.6,
  /** How quickly the yaw rate is brought to that (per second). */
  turnBlend: 8,
};

interface Guided {
  /** Seconds left to keep guiding. */
  left: number;
  /** Which wall (+1 for +X, -1 for -X) it last touched. */
  side: number;
}

export interface WallGuide {
  fixedUpdate(dt: number, vehicles: readonly Vehicle[]): void;
}

/** `walls` lists the wall colliders now in the world; the sign of a wall's x says which side it is on. */
export function createWallGuide(world: RAPIER.World, walls: () => Iterable<RAPIER.Collider>): WallGuide {
  const guided = new WeakMap<Vehicle, Guided>();

  /** The wall a vehicle touches (+1 / -1), or 0. */
  function touching(vehicle: Vehicle): number {
    for (const body of vehicle.bodies) {
      for (let i = 0; i < body.numColliders(); i++) {
        const mine = body.collider(i);
        for (const wall of walls()) {
          let hit = false;
          world.contactPair(mine, wall, (manifold) => {
            if (manifold.numContacts() > 0) hit = true;
          });
          if (hit) return Math.sign(wall.translation().x);
        }
      }
    }
    return 0;
  }

  return {
    fixedUpdate(dt, vehicles) {
      const { linger, awaySpeed, awayAccel, aimIn, turnGain, maxTurn, turnBlend } = WALL_TUNING;
      for (const vehicle of vehicles) {
        let state = guided.get(vehicle);
        const side = touching(vehicle);
        if (side !== 0) {
          if (!state) guided.set(vehicle, (state = { left: 0, side }));
          state.left = linger;
          state.side = side;
        }
        if (!state || state.left <= 0) continue;
        state.left -= dt;
        const away = -state.side;

        // Ease it off the wall: every body gets the same change of speed, so mass does not matter.
        const v = vehicle.chassis.linvel();
        const lateral = v.x * away;
        if (lateral < awaySpeed) {
          const dv = Math.min(awaySpeed - lateral, awayAccel * dt) * away;
          for (const body of vehicle.bodies) body.applyImpulse({ x: dv * body.mass(), y: 0, z: 0 }, true);
        }

        // Turn its leading end back down the hill, angled a little towards the middle.
        const r = vehicle.chassis.rotation();
        // The chassis' forward (+Z) in world space, flattened.
        let fx = 2 * (r.x * r.z + r.w * r.y);
        let fz = 1 - 2 * (r.x * r.x + r.y * r.y);
        if (Math.hypot(fx, fz) < 0.3) continue; // nose up or down: nothing sensible to steer
        if (fx * v.x + fz * v.z < 0) {
          // Rolling backwards: steer whichever end leads.
          fx = -fx;
          fz = -fz;
        }
        const heading = Math.atan2(fx, fz); // 0 is straight down the hill, positive is towards +X
        const error = heading - aimIn * away;
        const want = Math.max(-maxTurn, Math.min(maxTurn, -turnGain * error));
        // Spin about +Y turns +Z towards +X, so it grows the heading.
        const w = vehicle.chassis.angvel();
        const blend = Math.min(1, turnBlend * dt);
        vehicle.chassis.setAngvel({ x: w.x, y: w.y + (want - w.y) * blend, z: w.z }, true);
      }
    },
  };
}
