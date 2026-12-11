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
    const build = makeBuild('fridge', 'broom', 'pizza-pan', null, 7, [], ['pizza-pan', 'pizza-pan', 'pizza-pan', 'pizza-pan']);
    expect(build.wheelSet).toBeUndefined();
    expect(encodeBuild(build)).toBe('1.fridge.broom.pizza-pan._.7._');
    expect(wheelAt(build, 3)).toBe('pizza-pan');
  });

  it('round-trips four different corners exactly', () => {
    const build = makeBuild('fridge', 'broom', 'ignored', 'bucket', 7, [], ['bike-tire', 'pizza-pan', 'toilet-seat', 'bike-tire']);
    expect(build.wheels).toBe('bike-tire');
    expect(build.wheelSet).toEqual(['bike-tire', 'pizza-pan', 'toilet-seat', 'bike-tire']);
    const text = encodeBuild(build);
    expect(text).toBe('1.fridge.broom.bike-tire~pizza-pan~toilet-seat~bike-tire.bucket.7._');
    expect(decodeBuild(text)).toEqual(build);
    expect(wheelAt(build, 2)).toBe('toilet-seat');
  });

  it('rejects malformed wheel sets', () => {
    expect(decodeBuild('1.fridge.broom.a~b.bucket.7._')).toBeNull();
    expect(decodeBuild('1.fridge.broom.a~b~c~D.bucket.7._')).toBeNull();
    const good = makeBuild('fridge', 'broom', 'x', null, 1, [], ['a', 'b', 'c', 'd']);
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
    const [a, b] = session.dump.wheels as [string, string];
    game.pickPart(session.dump.frames[0]!);
    game.pickPart(session.dump.axles[0]!);
    expect(game.mountWheel('not-a-wheel', 0)).toBe(false);
    expect(game.mountWheel(a, 0)).toBe(true);
    expect(game.mountWheel(b, 1)).toBe(true);
    expect(game.mountWheel(a, 2)).toBe(true);
    expect(session.ready).toBe(false);
    expect(game.attachJunk(session.dump.junk[0]!, { x: 0, y: 0.5, z: 0 })).toBe(false);
    game.finishBuild();
    expect(game.state).toBe('build');
    expect(game.mountWheel(b, 3)).toBe(true);
    expect(session.ready).toBe(true);
    game.finishBuild();

    expect(game.state).toBe('run');
    expect((finished as unknown as VehicleBuild).wheelSet).toEqual([a, b, a, b]);
    expect(game.run!.vehicle.bodies).toHaveLength(1); // one body carries the frame, the wheels and everything glued on
    game.toMenu();
  });
});
