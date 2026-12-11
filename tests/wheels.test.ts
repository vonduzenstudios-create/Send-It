/** Per-corner wheels: the build format and the build session. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import { decodeBuild, encodeBuild, isVehicleBuild, makeBuild, wheelAt } from '../src/core/build';
import type { GameContext, VehicleBuild } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import { createGame } from '../src/core/game';
import { createPhysics } from '../src/core/physics';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import { createLocalLeaderboard } from '../src/leaderboard/local';
import { createTrackModule } from '../src/track';
import { createVehicleModule } from '../src/vehicle';

describe('mixed wheels in the build format', () => {
  it('keeps the short form when all four match', () => {
    const build = makeBuild('fridge', 'pizza-pan', 7, [], ['pizza-pan', 'pizza-pan', 'pizza-pan', 'pizza-pan']);
    expect(build.wheelSet).toBeUndefined();
    expect(encodeBuild(build)).toBe('1.fridge._.pizza-pan._.7._');
    expect(wheelAt(build, 3)).toBe('pizza-pan');
  });

  it('round-trips four different corners exactly', () => {
    const build = makeBuild('fridge', 'ignored', 7, [], ['bike-tire', 'pizza-pan', 'toilet-seat', 'bike-tire']);
    expect(build.wheels).toBe('bike-tire');
    expect(build.wheelSet).toEqual(['bike-tire', 'pizza-pan', 'toilet-seat', 'bike-tire']);
    const text = encodeBuild(build);
    expect(text).toBe('1.fridge._.bike-tire~pizza-pan~toilet-seat~bike-tire._.7._');
    expect(decodeBuild(text)).toEqual(build);
    expect(wheelAt(build, 2)).toBe('toilet-seat');
  });

  it('rejects malformed wheel sets', () => {
    expect(decodeBuild('1.fridge.broom.a~b.bucket.7._')).toBeNull();
    expect(decodeBuild('1.fridge.broom.a~b~c~D.bucket.7._')).toBeNull();
    const good = makeBuild('fridge', 'x', 1, [], ['a', 'b', 'c', 'd']);
    expect(isVehicleBuild({ ...good, wheelSet: ['a', 'b', 'c'] })).toBe(false);
    expect(isVehicleBuild({ ...good, wheels: 'b' })).toBe(false);
  });
});

describe('mounting wheels one at a time', () => {
  it('is ready only with all four on, and spawns a mixed vehicle', async () => {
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
    let finished: VehicleBuild | null = null;
    bus.on('build:complete', ({ build }) => (finished = build));

    game.startBuild();
    const session = game.build!;
    // A kind of wheel that turns up twice in this pile, and two other wheels.
    const pile = [...session.dump.wheels];
    const a = pile.find((id) => pile.filter((other) => other === id).length >= 2)!;
    expect(a).toBeDefined();
    const [b, c] = pile.filter((id) => id !== a) as [string, string];
    game.pickPart(session.dump.frames[0]!);
    expect(game.mountWheel('not-a-wheel', 0)).toBe(false);
    expect(game.mountWheel(a, 0)).toBe(true);
    expect(game.mountWheel(b, 1)).toBe(true);
    expect(game.mountWheel(a, 2)).toBe(true);
    expect(session.ready).toBe(false);
    expect(game.attachJunk(session.dump.junk[0]!, { x: 0, y: 0.5, z: 0 })).toBe(false);
    game.finishBuild();
    expect(game.state).toBe('build');
    expect(game.mountWheel(c, 3)).toBe(true);
    // Each wheel in the pile is used once: no third copy unless the pile has one.
    const copies = pile.filter((id) => id === a).length;
    expect(game.mountExtraWheel(a, 1, 0)).toBe(copies > 2);
    game.removeExtraWheel();
    expect(session.ready).toBe(true);
    game.finishBuild();

    expect(game.state).toBe('run');
    expect((finished as unknown as VehicleBuild).wheelSet).toEqual([a, b, a, c]);
    expect(game.run!.vehicle.bodies).toHaveLength(1); // one body carries the frame, the wheels and everything glued on
    game.toMenu();
  });
});

describe('the extra truckload', () => {
  it('comes once per build and adds usable parts to the dump', async () => {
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
    const before = session.dump.junk.length + session.dump.wheels.length;
    let heard = 0;
    bus.on('build:refill', () => heard++);
    expect(session.truckloadsLeft).toBe(1);
    const added = game.extraTruckload();
    expect(added).not.toBeNull();
    expect(heard).toBe(1);
    expect(session.dump.junk.length + session.dump.wheels.length).toBe(before + added!.junk.length + added!.wheels.length);
    // Frames stay all different.
    expect(new Set(session.dump.frames).size).toBe(session.dump.frames.length);
    expect(game.extraTruckload()).toBeNull();
    expect(session.truckloadsLeft).toBe(0);
    // A part from the new load can go on.
    expect(game.mountWheel(added!.wheels[0]!, 0)).toBe(true);
  });
});

describe('locked frame and wheels', () => {
  it('keeps the first frame and every placed wheel; undo can take a wheel back', async () => {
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
    const [first, second] = session.dump.frames;
    game.pickPart(first!);
    game.pickPart(second!);
    expect(session.selection.frame).toBe(first);
    const [a, b] = session.dump.wheels;
    expect(game.mountWheel(a!, 0)).toBe(true);
    expect(game.mountWheel(b!, 0)).toBe(b === a);
    expect(session.selection.wheelSet[0]).toBe(a);
    game.unmountWheel(0);
    expect(session.selection.wheelSet[0]).toBeNull();
    expect(game.mountWheel(b!, 0)).toBe(true);
    // No frames in a later truckload once the frame is chosen.
    expect(game.extraTruckload()!.frames).toEqual([]);
  });
});
