/**
 * No axle slot: wheels bolt straight onto the frame, the old axles are junk, junk can be glued
 * onto other junk, old builds with an axle still load, and a lopsided build is allowed to fall over.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import { decodeBuild, encodeBuild, isVehicleBuild, makeAttachment, makeBuild } from '../src/core/build';
import type { Attachment, GameContext, VehicleBuild } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import type { GameEvents } from '../src/core/events';
import { createGame } from '../src/core/game';
import { createPhysics } from '../src/core/physics';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import { createLocalLeaderboard } from '../src/leaderboard/local';
import { createTrackModule } from '../src/track';
import { createVehicleModule } from '../src/vehicle';
import { LEGACY_AXLES, STICKS, catalogue } from '../src/vehicle/catalogue';
import { layoutFor } from '../src/vehicle/layout';

/** A vehicle on flat ground, `height` metres up. */
async function sim(build: VehicleBuild, height = 0) {
  const physics = await createPhysics();
  const bus = createEventBus();
  const ctx = { bus, physics, assets: createNullAssets(), scene: new THREE.Scene() } as unknown as GameContext;
  const ground = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(30, 0.5, 150).setTranslation(0, -0.5, 0).setFriction(0.9), ground);
  physics.step();
  const vehicle = createVehicleModule(ctx).spawn(build, { position: { x: 0, y: height, z: 0 }, pitch: 0 });
  let step = 0;
  const breaks: (GameEvents['vehicle:break'] & { step: number })[] = [];
  bus.on('vehicle:break', (event) => breaks.push({ ...event, step }));
  const run = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds * 60); i++, step++) {
      vehicle.fixedUpdate(physics.fixedDt);
      physics.step();
      vehicle.update(physics.fixedDt);
    }
  };
  const upright = (): number => {
    const r = vehicle.chassis.rotation();
    return new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w)).y;
  };
  return { vehicle, run, breaks, upright };
}

describe('no axle slot', () => {
  it('bolts the wheels straight onto the frame', () => {
    const build = makeBuild('pallet', 'toy-wheel-large', 7);
    expect(build.axle).toBeUndefined();
    expect(catalogue.isValid(build)).toBe(true);
    const layout = layoutFor(build)!;
    expect(layout.axleId).toBeNull();
    expect(layout.wheels).toHaveLength(4);
    // Each corner sits just outboard of the frame, on its own stub.
    for (const wheel of layout.wheels) expect(Math.abs(wheel.x)).toBeLessThan(0.5 + 0.2);
  });

  it('puts the old axles in the pile as junk, with real weights', () => {
    expect(catalogue.parts('junk').map((p) => p.id)).toEqual(expect.arrayContaining(['rolling-pin', 'broom', 'hockey-stick', 'baseball-bat', 'pool-noodle']));
    for (const stick of STICKS) {
      expect(catalogue.get(stick.id)?.kind).toBe('junk');
      expect(stick.stats.mass, stick.id).toBeLessThan(5);
    }
  });

  it('still reads and drives old builds that name an axle, links and saved JSON alike', async () => {
    const code = '1.fridge.broom.pizza-pan._.9f3a01c2.anvil:123,500,-400:0,0,0,1000';
    const old = decodeBuild(code)!;
    expect(old.axle).toBe('broom');
    expect(catalogue.isValid(old)).toBe(true);
    expect(encodeBuild(old)).toBe(code);
    const stored = JSON.parse(JSON.stringify({ ...makeBuild('pallet', 'toy-wheel-large', 3), axle: 'hockey-stick' }));
    expect(isVehicleBuild(stored) && catalogue.isValid(stored)).toBe(true);
    for (const axle of LEGACY_AXLES) expect(layoutFor({ ...old, axle: axle.id })!.axleId).toBe(axle.id);
    const s = await sim(old);
    s.run(2);
    expect(s.upright()).toBeGreaterThan(0.95);
  });
});

describe('stacking junk on junk', () => {
  const stack: Attachment[] = [
    makeAttachment('broom', { x: 0, y: 0.12, z: 0 }), // 0: on the frame
    makeAttachment('cinder-block', { x: 0.4, y: 0.3, z: 0 }, undefined, 0), // 1: on the broom
    makeAttachment('smelly-sock', { x: 0.4, y: 0.45, z: 0 }, undefined, 1), // 2: on the block
    makeAttachment('brick', { x: -0.3, y: 0.2, z: 0.3 }), // 3: on the frame
  ];

  it('round-trips through text and JSON, and rejects a link that does not point back', () => {
    const build = makeBuild('pallet', 'toy-wheel-large', 7, stack);
    expect(build.attachments.map((a) => a.on)).toEqual([undefined, 0, 1, undefined]);
    const text = encodeBuild(build);
    expect(text).toContain('cinder-block:400,300,0:0,0,0,1000:0');
    expect(decodeBuild(text)).toEqual(build);
    expect(JSON.parse(JSON.stringify(build))).toEqual(build);
    expect(isVehicleBuild({ ...build, attachments: [{ ...stack[0]!, on: 0 }] })).toBe(false);
    expect(decodeBuild(text.replace(':0;smelly', ':7;smelly'))).toBeNull();
  });

  it('glues onto other junk in the build session, and unsticks a piece together with what is on it', async () => {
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
    game.pickPart(session.dump.frames[0]!);
    for (const wheel of session.dump.wheels.slice(0, 4)) game.pickPart(wheel);
    expect(session.ready).toBe(true);
    const [a, b, c, d] = session.dump.junk as [string, string, string, string];
    expect(game.attachJunk(a, { x: 0, y: 0.3, z: 0 })).toBe(true);
    expect(game.attachJunk(b, { x: 0, y: 0.5, z: 0 }, undefined, 0)).toBe(true);
    expect(game.attachJunk(c, { x: 0, y: 0.7, z: 0 }, undefined, 5)).toBe(false); // nothing there to stick to
    expect(game.attachJunk(c, { x: 0, y: 0.7, z: 0 }, undefined, 1)).toBe(true);
    expect(game.attachJunk(d, { x: 0.2, y: 0.3, z: 0 })).toBe(true);
    game.removeAttachment(1); // the middle of the stack: it takes the one on top with it
    expect(session.selection.attachments.map((x) => [x.part, x.on])).toEqual([
      [a, undefined],
      [d, undefined],
    ]);
  });

  it('knocks off everything stacked on a piece when that piece breaks off', async () => {
    // Weak rubbish at the bottom, a strong crowbar on top: the crowbar goes only because the sock does.
    const build = makeBuild('pallet', 'toy-wheel-large', 7, [
      makeAttachment('smelly-sock', { x: 0, y: 0.12, z: 0 }),
      makeAttachment('crowbar', { x: 0, y: 0.2, z: 0 }, undefined, 0),
    ]);
    const s = await sim(build, 60);
    s.run(4);
    const sock = s.breaks.find((b) => b.partId === 'smelly-sock');
    const crowbar = s.breaks.find((b) => b.partId === 'crowbar');
    expect(sock).toBeDefined();
    expect(crowbar?.step).toBe(sock!.step);
  });
});

describe('lopsided builds', () => {
  it('fall over, while the same weight in the middle stays up', async () => {
    const weights = (x: number): Attachment[] => [
      makeAttachment('hockey-stick', { x: x / 2, y: 0.1, z: 0 }),
      makeAttachment('anvil', { x, y: 0.25, z: 0.2 }, undefined, 0),
      makeAttachment('anvil', { x, y: 0.25, z: -0.2 }, undefined, 0),
    ];
    const lopsided = await sim(makeBuild('pallet', 'toy-wheel-large', 7, weights(1.3)));
    lopsided.run(8);
    // Over on its side, propped up on its own anvils.
    expect(lopsided.upright()).toBeLessThan(0.9);
    const balanced = await sim(makeBuild('pallet', 'toy-wheel-large', 7, weights(0)));
    balanced.run(8);
    expect(balanced.upright()).toBeGreaterThan(0.95);
  });

  /** Puts a vehicle down at an angle (radians around its length; PI is on its roof) and lets it go. */
  async function knocked(build: VehicleBuild, roll: number) {
    const s = await sim(build);
    s.run(0.6); // past the start
    s.vehicle.chassis.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll), true);
    s.vehicle.chassis.setTranslation({ x: 0, y: 1.2, z: 0 }, true);
    s.run(8);
    return s.upright();
  }

  it('rock back onto their wheels from the side or the roof, if they are not absurd', async () => {
    for (const frame of ['pallet', 'fridge', 'bathtub', 'twin-bed-frame', 'cardboard-box']) {
      for (const roll of [Math.PI / 2, -Math.PI / 2, Math.PI * 0.97]) {
        expect(await knocked(makeBuild(frame, 'toy-wheel-large', 7), roll), `${frame} ${roll}`).toBeGreaterThan(0.9);
      }
    }
    // A bit top-heavy is still fine.
    const tower = [makeAttachment('broom', { x: 0, y: 0.4, z: 0 }, { x: 0, y: 0, z: 0.707, w: 0.707 }), makeAttachment('cinder-block', { x: 0, y: 1.0, z: 0 }, undefined, 0)];
    expect(await knocked(makeBuild('pallet', 'toy-wheel-large', 7, tower), Math.PI / 2)).toBeGreaterThan(0.9);
  });

  it('stay down when their weight hangs way out past the wheels', async () => {
    const outrigger = [
      makeAttachment('hockey-stick', { x: 0.65, y: 0.1, z: 0 }),
      makeAttachment('anvil', { x: 1.3, y: 0.25, z: 0.2 }, undefined, 0),
      makeAttachment('anvil', { x: 1.3, y: 0.25, z: -0.2 }, undefined, 0),
    ];
    // Knocked over onto the anvil side: it ends up leaning on them, not on its wheels.
    expect(await knocked(makeBuild('pallet', 'toy-wheel-large', 7, outrigger), Math.PI / 2)).toBeLessThan(0.9);
  });
});
