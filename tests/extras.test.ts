/** Extra wheels, side planks ("wings"), the new frames and the useless junk. */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import { MAX_EXTRA_WHEELS, MAX_WINGS, decodeBuild, encodeBuild, isVehicleBuild, makeAttachment, makeBuild } from '../src/core/build';
import type { GameContext, SideMount, VehicleBuild } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import { createGame } from '../src/core/game';
import { createPhysics } from '../src/core/physics';
import { createRng } from '../src/core/rng';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import { createLocalLeaderboard } from '../src/leaderboard/local';
import { createTrackModule } from '../src/track';
import { createVehicleModule } from '../src/vehicle';
import { FRAMES, JUNK, WINGS, catalogue } from '../src/vehicle/catalogue';
import { layoutFor } from '../src/vehicle/layout';

async function onSlope(build: VehicleBuild, slope: number) {
  const physics = await createPhysics();
  const ctx = { bus: createEventBus(), physics, assets: createNullAssets(), scene: new THREE.Scene() } as unknown as GameContext;
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), slope);
  const ground = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setRotation(tilt));
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(30, 0.5, 300).setTranslation(0, -0.5, 0).setFriction(0.9), ground);
  physics.step();
  const module = createVehicleModule(ctx);
  const vehicle = module.spawn(build, { position: { x: 0, y: 0, z: 0 }, pitch: slope });
  const upright = (): number => {
    const r = vehicle.chassis.rotation();
    return new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w)).dot(new THREE.Vector3(0, 1, 0).applyQuaternion(tilt));
  };
  const run = (seconds: number, each?: () => void): void => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      vehicle.fixedUpdate(physics.fixedDt);
      physics.step();
      vehicle.update(physics.fixedDt);
      each?.();
    }
  };
  return { physics, module, vehicle, run, upright, travelled: () => vehicle.position().z / Math.cos(slope) };
}

const mount = (part: string, side: -1 | 1, z: number): SideMount => ({ part, side, z });
const count = (object: THREE.Object3D, name: string): number => {
  let n = 0;
  object.traverse((o) => (n += o.name === name ? 1 : 0));
  return n;
};

describe('build format with extra wheels and wings', () => {
  it('keeps the short form without them and round-trips with them', () => {
    expect(encodeBuild(makeBuild('fridge', 'broom', 'pizza-pan', 7))).toBe('1.fridge.broom.pizza-pan._.7._');
    const build = makeBuild('fridge', 'broom', 'pizza-pan', 7, [], undefined, {
      extraWheels: [mount('bike-tire', -1, -0.2504), mount('pizza-pan', 1, 0)],
      wings: [mount('wood-plank', 1, 0.3)],
    });
    expect(build.extraWheels).toEqual([mount('bike-tire', -1, -0.25), mount('pizza-pan', 1, 0)]);
    const text = encodeBuild(build);
    expect(text).toBe('1.fridge.broom.pizza-pan._.7._.bike-tire:l:-250;pizza-pan:r:0.wood-plank:r:300');
    expect(decodeBuild(text)).toEqual(build);
    expect(catalogue.isValid(build)).toBe(true);

    const wingsOnly = makeBuild('fridge', 'broom', 'pizza-pan', 7, [], undefined, { wings: [mount('ladder', -1, 0)] });
    expect(wingsOnly.extraWheels).toBeUndefined();
    expect(decodeBuild(encodeBuild(wingsOnly))).toEqual(wingsOnly);
  });

  it('rejects bad ones and enforces the limits', () => {
    const base = makeBuild('fridge', 'broom', 'pizza-pan', 7);
    expect(isVehicleBuild({ ...base, extraWheels: [] })).toBe(false);
    expect(isVehicleBuild({ ...base, extraWheels: [{ part: 'bike-tire', side: 0, z: 0 }] })).toBe(false);
    expect(isVehicleBuild({ ...base, wings: [{ part: 'ladder', side: 1, z: Infinity }] })).toBe(false);
    expect(decodeBuild('1.fridge.broom.pizza-pan._.7._._._')).toBeNull();
    expect(decodeBuild('1.fridge.broom.pizza-pan._.7._.bike-tire:x:0._')).toBeNull();
    expect(catalogue.isValid({ ...base, extraWheels: [mount('anvil', 1, 0)] })).toBe(false);
    expect(catalogue.isValid({ ...base, wings: [mount('bike-tire', 1, 0)] })).toBe(false);
    const many = makeBuild('fridge', 'broom', 'pizza-pan', 7, [], undefined, {
      extraWheels: Array.from({ length: 40 }, () => mount('pizza-pan', 1, 0)),
      wings: Array.from({ length: 40 }, () => mount('ladder', 1, 0)),
    });
    expect(many.extraWheels).toHaveLength(MAX_EXTRA_WHEELS);
    expect(many.wings).toHaveLength(MAX_WINGS);
  });
});

describe('the build session', () => {
  it('mounts and removes extra wheels and wings, and carries them into the run', async () => {
    const bus = createEventBus();
    const physics = await createPhysics();
    const game = createGame(bus, { ...DEFAULT_SETTINGS });
    const ctx = { bus, game, physics, assets: createNullAssets(), scene: new THREE.Scene() } as unknown as GameContext;
    game.attach({
      vehicles: createVehicleModule(ctx),
      tracks: createTrackModule(ctx),
      camera: { mode: 'follow', setMode: () => {}, cycleMode: () => 'follow' },
      nudges: { remaining: 0, flick: () => false },
      audio: { unlock: () => {} },
      leaderboard: createLocalLeaderboard({ getItem: () => null, setItem: () => {} }),
      ui: {},
    });
    game.startBuild();
    const session = game.build!;
    const wheels = [...session.dump.wheels];
    const wheel = wheels[4]!;
    const count = (ids: readonly string[], id: string): number => ids.filter((other) => other === id).length;
    const wings = [...session.dump.wings].sort((p, q) => count(session.dump.wings, q) - count(session.dump.wings, p));
    const wing = wings[0]!;
    expect(session.dump.wings.length).toBeGreaterThanOrEqual(3);
    expect(game.mountWing(wing, 1, 0)).toBe(false); // no frame yet
    game.pickPart(session.dump.frames[0]!);
    expect(game.mountExtraWheel(wheel, 1, 0)).toBe(false); // no axle yet
    game.pickPart(session.dump.axles[0]!);
    for (const id of wheels.slice(0, 4)) game.pickPart(id);
    expect(session.ready).toBe(true);
    expect(game.mountExtraWheel('not-a-wheel', 1, 0)).toBe(false);
    expect(game.mountExtraWheel(wheels[4]!, 1, 0)).toBe(true);
    expect(game.mountExtraWheel(wheels[5]!, -1, 0)).toBe(true);
    expect(game.mountExtraWheel(wheels[6]!, -1, 0.2)).toBe(true);
    game.removeExtraWheel();
    expect(game.mountWing(wheel, 1, 0)).toBe(false);
    expect(game.mountWing(wings[0]!, 1, 0.1)).toBe(true);
    expect(game.mountWing(wings[1]!, -1, 0.1)).toBe(true);
    expect(game.mountWing(wings[2]!, -1, -0.3)).toBe(true);
    game.removeWing(0);
    expect(session.selection.extraWheels).toHaveLength(2);
    expect(session.selection.wings).toEqual([mount(wings[1]!, -1, 0.1), mount(wings[2]!, -1, -0.3)]);

    // Everything in the pile is used once: with every copy on, another is refused until one comes off.
    const copies = count(session.dump.wings, wing);
    const on = (): number => session.selection.wings.filter((w) => w.part === wing).length;
    while (on() < copies) expect(game.mountWing(wing, 1, 0.5)).toBe(true);
    expect(game.mountWing(wing, 1, 0.6)).toBe(false);
    game.removeWing(session.selection.wings.findIndex((w) => w.part === wing));
    expect(game.mountWing(wing, 1, 0.6)).toBe(true);
    while (session.selection.wings.length > 2) game.removeWing();
    game.finishBuild();
    expect(game.state).toBe('run');
    expect(game.run!.build.extraWheels).toHaveLength(2);
    expect(game.run!.build.wings).toHaveLength(2);
    game.toMenu();
  });
});

describe('the catalogue', () => {
  it('has the picnic table, the rubbish and the wings', () => {
    for (const id of ['picnic-table', 'ping-pong-table', 'vending-machine', 'upright-piano', 'porta-potty', 'filing-cabinet', 'hay-bale', 'smelly-sock', 'banana-peel', 'rubber-chicken', 'wood-plank', 'scaffold-board']) {
      expect(catalogue.get(id), id).toBeDefined();
    }
    expect(catalogue.parts('wing').length).toBe(WINGS.length);
    expect(FRAMES.length).toBeGreaterThanOrEqual(17);
  });

  it('puts both useful ballast and useless rubbish in every pile', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const dump = catalogue.dump(createRng(seed));
      const silly = dump.junk.filter((id) => JUNK.find((j) => j.id === id)!.stats.silly).length;
      expect(silly).toBe(7);
      expect(dump.junk.length - silly).toBe(10);
      expect(dump.wings).toHaveLength(4);
      // Enough wheels for a vehicle and spares, with at least one kind turning up more than once.
      expect(dump.wheels).toHaveLength(11);
      expect(new Set(dump.wheels).size).toBeLessThan(dump.wheels.length);
      expect(new Set(dump.frames).size).toBe(dump.frames.length);
      expect(new Set(dump.axles).size).toBe(dump.axles.length);
    }
  });

  it('rubbish weighs next to nothing', () => {
    for (const junk of JUNK.filter((j) => j.stats.silly)) expect(junk.stats.mass, junk.id).toBeLessThan(1);
  });
});

describe('layout', () => {
  it('stacks wheels that would collide outwards, and clamps to the frame', () => {
    const layout = layoutFor({
      frame: 'pallet', axle: 'baseball-bat', wheels: 'toy-wheel-large',
      extraWheels: [mount('toy-wheel-large', 1, 0), mount('toy-wheel-large', 1, 0.02), mount('bike-tire', -1, 99)],
    })!;
    expect(layout.wheels).toHaveLength(7);
    const [a, b, c] = layout.wheels.slice(4);
    expect(a!.x).toBeCloseTo(layout.wheels[1]!.x); // clear of the corners: in line with them
    expect(b!.x).toBeGreaterThan(a!.x + a!.wheel.width * 0.99); // on top of the first: a twin
    expect(c!.z).toBeCloseTo(0.6); // the end of the pallet
    expect(c!.x).toBeLessThan(layout.wheels[0]!.x - 0.05); // it would hit the front corner wheel, so it sits outside it
  });

  it('stacks wings upwards', () => {
    const layout = layoutFor({ frame: 'pallet', axle: null, wheels: null, wings: [mount('wood-plank', 1, 0), mount('wood-plank', 1, 0.05), mount('wood-plank', -1, 0)] })!;
    expect(layout.wings).toHaveLength(3);
    expect(layout.wings[1]!.position[1]).toBeGreaterThan(layout.wings[0]!.position[1] + 0.1);
    expect(layout.wings[2]!.position[0]).toBeCloseTo(-layout.wings[0]!.position[0]);
  });
});

describe('physics', () => {
  it('every new frame rolls and stays upright', async () => {
    for (const id of ['picnic-table', 'ping-pong-table', 'vending-machine', 'upright-piano', 'porta-potty', 'filing-cabinet', 'hay-bale', 'coffin', 'canoe']) {
      const sim = await onSlope(makeBuild(id, 'baseball-bat', 'toy-wheel-large', 7), 0.2);
      sim.run(6);
      expect(sim.travelled(), id).toBeGreaterThan(15);
      expect(sim.upright(), id).toBeGreaterThan(0.9);
      expect(Math.abs(sim.vehicle.position().x), id).toBeLessThan(3);
    }
  }, 60_000);

  it('a ten-wheeler sits still, rolls straight and shows ten wheels', async () => {
    const extraWheels = [-0.5, 0, 0.5].flatMap((z) => [mount('toy-wheel-large', -1, z), mount('toy-wheel-large', 1, z)]);
    const build = makeBuild('twin-bed-frame', 'baseball-bat', 'toy-wheel-large', 7, [], undefined, { extraWheels });
    const flat = await onSlope(build, 0);
    const y0 = flat.vehicle.position().y;
    let low = y0;
    let high = y0;
    flat.run(3, () => {
      low = Math.min(low, flat.vehicle.position().y);
      high = Math.max(high, flat.vehicle.position().y);
    });
    expect(high - y0).toBeLessThan(0.03);
    expect(y0 - low).toBeLessThan(0.06);
    expect(flat.vehicle.speed()).toBeLessThan(0.1);

    const sim = await onSlope(build, 0.2);
    sim.run(6);
    expect(sim.travelled()).toBeGreaterThan(15);
    expect(sim.upright()).toBeGreaterThan(0.95);
    expect(Math.abs(sim.vehicle.position().x)).toBeLessThan(2);
    expect(sim.vehicle.bodies).toHaveLength(1);
    expect(count(sim.vehicle.object, 'wheel')).toBe(10);
    expect(count(sim.module.createBuildPreview({ ...build, attachments: [] }), 'wheel')).toBe(10);
  });

  it('more wheels carry a heavy load higher', async () => {
    const load = [-0.3, 0, 0.3].map((z) => makeAttachment('anvil', { x: 0, y: 0.3, z }));
    const rideHeight = async (extraWheels: SideMount[]): Promise<number> => {
      const sim = await onSlope(makeBuild('twin-bed-frame', 'broom', 'toy-wheel-large', 7, load, undefined, { extraWheels }), 0);
      sim.run(3);
      return sim.vehicle.position().y;
    };
    const four = await rideHeight([]);
    const eight = await rideHeight([-0.3, 0.3].flatMap((z) => [mount('toy-wheel-large', -1, z), mount('toy-wheel-large', 1, z)]));
    expect(eight).toBeGreaterThan(four + 0.02);
  });

  it('wings keep a top-heavy vehicle from going over, and add width, weight and drag', async () => {
    const stack = [0.5, 0.75, 1.0].map((y) => makeAttachment('anvil', { x: 0, y, z: 0 }));
    const shove = async (wings: SideMount[]): Promise<{ least: number; end: number }> => {
      const sim = await onSlope(makeBuild('pallet', 'rolling-pin', 'toy-wheel-large', 7, stack, undefined, { wings }), 0);
      sim.run(0.5);
      sim.vehicle.applyImpulse({ x: 4.5 * sim.vehicle.chassis.mass(), y: 0, z: 0 });
      let least = 1;
      sim.run(4, () => (least = Math.min(least, sim.upright())));
      return { least, end: sim.upright() };
    };
    const bare = await shove([]);
    const winged = await shove([mount('scaffold-board', -1, 0), mount('scaffold-board', 1, 0)]);
    expect(bare.least).toBeLessThan(0.3);
    expect(winged.least).toBeGreaterThan(0.6);
    expect(winged.end).toBeGreaterThan(0.95);
  });

  it('wings damp a spin in the air without lifting the vehicle', async () => {
    const fall = async (wings: SideMount[]): Promise<{ spin: number; dropped: number }> => {
      const physics = await createPhysics();
      const ctx = { bus: createEventBus(), physics, assets: createNullAssets(), scene: new THREE.Scene() } as unknown as GameContext;
      const vehicle = createVehicleModule(ctx).spawn(makeBuild('pallet', 'rolling-pin', 'toy-wheel-large', 7, [], undefined, { wings }), { position: { x: 0, y: 500, z: 0 }, pitch: 0 });
      vehicle.chassis.setLinvel({ x: 0, y: 0, z: 30 }, true);
      vehicle.chassis.setAngvel({ x: 0, y: 0, z: 6 }, true);
      const y0 = vehicle.chassis.worldCom().y;
      for (let i = 0; i < 12; i++) {
        vehicle.fixedUpdate(physics.fixedDt);
        physics.step();
      }
      const w = vehicle.chassis.angvel();
      return { spin: Math.hypot(w.x, w.y, w.z), dropped: y0 - vehicle.chassis.worldCom().y };
    };
    const bare = await fall([]);
    const winged = await fall([mount('surfboard', -1, 0), mount('surfboard', 1, 0)]);
    expect(winged.spin).toBeLessThan(bare.spin * 0.8);
    expect(winged.dropped).toBeCloseTo(bare.dropped, 2); // its centre of mass falls as fast (a hair of extra drag aside): no lift
  });

  it('every attached piece adds its own mass where it sits', async () => {
    const com = async (extras: { extraWheels?: SideMount[]; wings?: SideMount[] }, junk: [string, number, number][] = []) => {
      const glued = junk.map(([part, x, z]) => makeAttachment(part, { x, y: 0.2, z }));
      const sim = await onSlope(makeBuild('pallet', 'rolling-pin', 'toy-wheel-large', 7, glued, undefined, extras), 0);
      const c = sim.vehicle.chassis.localCom();
      return { x: c.x, z: c.z, mass: sim.vehicle.chassis.mass() };
    };
    const bare = await com({});
    expect(Math.abs(bare.x)).toBeLessThan(0.001);
    // One scaffold board (10 kg) on the right pulls the balance right; a matching one on the left restores it.
    const oneWing = await com({ wings: [mount('scaffold-board', 1, 0)] });
    expect(oneWing.mass).toBeCloseTo(bare.mass + 10, 3);
    expect(oneWing.x).toBeGreaterThan(0.1);
    expect(Math.abs((await com({ wings: [mount('scaffold-board', 1, 0), mount('scaffold-board', -1, 0)] })).x)).toBeLessThan(0.001);
    // A cheese wheel (14 kg) at the back left pulls it back and left.
    const oneWheel = await com({ extraWheels: [mount('cheese-wheel', -1, -0.2)] });
    expect(oneWheel.mass).toBeCloseTo(bare.mass + 14, 3);
    expect(oneWheel.x).toBeLessThan(-0.05);
    expect(oneWheel.z).toBeLessThan(-0.01);
    // Junk: an anvil up front outweighs a sock at the back by a mile.
    const loaded = await com({}, [['anvil', 0, 0.4], ['smelly-sock', 0, -0.4]]);
    expect(loaded.mass).toBeCloseTo(bare.mass + 45.06, 2);
    expect(loaded.z).toBeGreaterThan(0.1);
  });

  it('survives every wheel slot and every wing slot full', async () => {
    const extraWheels = Array.from({ length: MAX_EXTRA_WHEELS }, (_, i) => mount(['bike-tire', 'cheese-wheel', 'pizza-pan'][i % 3]!, i % 2 ? 1 : -1, (i % 5) * 0.3 - 0.6));
    const wings = Array.from({ length: MAX_WINGS }, (_, i) => mount(WINGS[i % WINGS.length]!.id, i % 2 ? 1 : -1, (i % 3) * 0.4 - 0.4));
    const sim = await onSlope(makeBuild('picnic-table', 'pool-noodle', 'inner-tube', 3, [], undefined, { extraWheels, wings }), 0.2);
    let fastest = 0;
    sim.run(8, () => (fastest = Math.max(fastest, sim.vehicle.speed())));
    expect(Number.isFinite(sim.vehicle.position().z)).toBe(true);
    expect(sim.travelled()).toBeGreaterThan(10);
    expect(fastest).toBeLessThan(60);
    expect(sim.upright()).toBeGreaterThan(0.8);
  });
});
