import RAPIER from '@dimforge/rapier3d-compat';
import type { Collider } from '@dimforge/rapier3d-compat';
import type { Physics } from './contracts';
import type { Unsubscribe } from './events';

export const FIXED_DT = 1 / 60;
export const GRAVITY = { x: 0, y: -9.81, z: 0 };

/**
 * Collision groups. Loose props (bowling pins, cones ...) are members of
 * `PROP` only, and collide with everything. A query that should see solid
 * ground but not props (a wheel looking for the road) passes `SOLID_ONLY` as
 * its groups: otherwise a wheel would try to stand on a pin.
 */
// Bit 0x0002 is taken: src/vehicle uses it for pieces that have broken off a vehicle.
const PROP_BIT = 0x0004;
export const PROP_GROUPS = ((PROP_BIT << 16) | 0xffff) >>> 0;
export const SOLID_ONLY = ((0xffff << 16) | (0xffff & ~PROP_BIT)) >>> 0;

type CollisionHandler = (other: Collider, started: boolean) => void;
type ForceHandler = (other: Collider, force: number) => void;

export interface PhysicsHost extends Physics {
  /** Advance the world by one fixed step and deliver collision callbacks. */
  step(): void;
  /** Set by the loop each frame: see `Physics.alpha`. */
  alpha: number;
}

/** Loads the Rapier WASM and creates the one world. Await this before creating modules. */
export async function createPhysics(): Promise<PhysicsHost> {
  await RAPIER.init();
  const world = new RAPIER.World(GRAVITY);
  world.timestep = FIXED_DT;
  const queue = new RAPIER.EventQueue(true);
  const collisionHandlers = new Map<number, Set<CollisionHandler>>();
  const forceHandlers = new Map<number, Set<ForceHandler>>();

  function listen<H>(map: Map<number, Set<H>>, collider: Collider, handler: H, flag: RAPIER.ActiveEvents): Unsubscribe {
    collider.setActiveEvents(collider.activeEvents() | flag);
    const handle = collider.handle;
    let set = map.get(handle);
    if (!set) map.set(handle, (set = new Set()));
    set.add(handler);
    return () => {
      set.delete(handler);
      if (set.size === 0) map.delete(handle);
    };
  }

  let reliefSource: ((x: number, z: number) => number) | null = null;

  return {
    world,
    fixedDt: FIXED_DT,
    alpha: 1,
    relief: {
      heightAt: (x, z) => (reliefSource ? reliefSource(x, z) : 0),
      set: (source) => {
        reliefSource = source;
        return () => {
          if (reliefSource === source) reliefSource = null;
        };
      },
    },
    onCollision: (collider, handler) =>
      listen(collisionHandlers, collider, handler, RAPIER.ActiveEvents.COLLISION_EVENTS),
    onContactForce: (collider, handler) =>
      listen(forceHandlers, collider, handler, RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS),
    step() {
      world.step(queue);
      // Collect first, call after: handlers may add or remove bodies, which
      // is not allowed while Rapier is draining its queue.
      const pending: Array<() => void> = [];
      queue.drainCollisionEvents((h1, h2, started) => {
        const a = collisionHandlers.get(h1);
        const b = collisionHandlers.get(h2);
        if (!a && !b) return;
        pending.push(() => {
          const c1 = world.getCollider(h1);
          const c2 = world.getCollider(h2);
          if (!c1 || !c2) return;
          if (a) for (const handler of [...a]) handler(c2, started);
          if (b) for (const handler of [...b]) handler(c1, started);
        });
      });
      queue.drainContactForceEvents((event) => {
        const h1 = event.collider1();
        const h2 = event.collider2();
        const force = event.totalForceMagnitude();
        const a = forceHandlers.get(h1);
        const b = forceHandlers.get(h2);
        if (!a && !b) return;
        pending.push(() => {
          const c1 = world.getCollider(h1);
          const c2 = world.getCollider(h2);
          if (!c1 || !c2) return;
          if (a) for (const handler of [...a]) handler(c2, force);
          if (b) for (const handler of [...b]) handler(c1, force);
        });
      });
      for (const run of pending) run();
    },
  };
}
