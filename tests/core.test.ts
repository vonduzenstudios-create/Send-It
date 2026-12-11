import { describe, expect, it, vi } from 'vitest';
import { decodeBuild, encodeBuild, isVehicleBuild, makeAttachment, makeBuild, MAX_ATTACHMENTS } from '../src/core/build';
import { createEventBus } from '../src/core/events';
import { createStepper } from '../src/core/loop';
import { createRng } from '../src/core/rng';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/core/settings';
import { createProfile } from '../src/track/profile';
import { catalogue } from '../src/vehicle/catalogue';

describe('rng', () => {
  it('is reproducible and seed-dependent', () => {
    const a = createRng(42);
    const b = createRng(42);
    const c = createRng(43);
    const seqA = Array.from({ length: 20 }, () => a.next());
    expect(Array.from({ length: 20 }, () => b.next())).toEqual(seqA);
    expect(Array.from({ length: 20 }, () => c.next())).not.toEqual(seqA);
    expect(seqA.every((n) => n >= 0 && n < 1)).toBe(true);
  });
  it('forks without disturbing the parent', () => {
    const a = createRng('hill');
    const b = createRng('hill');
    a.fork('gadgets').next();
    expect(a.next()).toBe(b.next());
    expect(a.fork('x').next()).toBe(b.fork('x').next());
    expect(a.fork('x').next()).not.toBe(a.fork('y').next());
  });
  it('int stays in range and shuffle keeps the items', () => {
    const rng = createRng(7);
    for (let i = 0; i < 200; i++) expect([1, 2, 3]).toContain(rng.int(1, 3));
    expect(rng.shuffle([1, 2, 3, 4, 5]).sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('event bus', () => {
  it('delivers, unsubscribes and survives a throwing listener', () => {
    const bus = createEventBus();
    const seen: number[] = [];
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    bus.on('build:tick', () => {
      throw new Error('boom');
    });
    const off = bus.on('build:tick', ({ remaining }) => seen.push(remaining));
    bus.once('build:tick', ({ remaining }) => seen.push(remaining * 10));
    bus.emit('build:tick', { remaining: 3 });
    bus.emit('build:tick', { remaining: 2 });
    off();
    bus.emit('build:tick', { remaining: 1 });
    expect(seen).toEqual([3, 30, 2]);
    expect(error).toHaveBeenCalledTimes(3);
    error.mockRestore();
  });
});

describe('vehicle build format', () => {
  const build = makeBuild('fridge', 'pizza-pan', 0x9f3a01c2, [
    makeAttachment('anvil', { x: 0.1234, y: 0.5, z: -0.4 }),
    makeAttachment('bowling-ball', { x: 0, y: 0.3, z: 0.2 }, { x: 0, y: 1, z: 0, w: 1 }),
  ]);
  it('round-trips through text and JSON exactly', () => {
    const text = encodeBuild(build);
    expect(text).toMatch(/^[a-z0-9.,:;_-]+$/);
    expect(decodeBuild(text)).toEqual(build);
    expect(JSON.parse(JSON.stringify(build))).toEqual(build);
    const bare = makeBuild('fridge', 'bike-tire', 1);
    expect(encodeBuild(bare)).toBe('1.fridge._.bike-tire._.1._');
    expect(decodeBuild(encodeBuild(bare))).toEqual(bare);
  });
  it('still reads builds saved when vehicles had a seat, and drops the seat', () => {
    // Text codes (share links, leaderboard rows) used to name a seat in the fifth field.
    const old = decodeBuild('1.fridge.broom.pizza-pan.bucket.9f3a01c2.anvil:123,500,-400:0,0,0,1000');
    expect(old).not.toBeNull();
    expect(old).not.toHaveProperty('seat');
    expect(old).toEqual(decodeBuild('1.fridge.broom.pizza-pan._.9f3a01c2.anvil:123,500,-400:0,0,0,1000'));
    expect(encodeBuild(old!)).toBe('1.fridge.broom.pizza-pan._.9f3a01c2.anvil:123,500,-400:0,0,0,1000');
    expect(decodeBuild('1.fridge.broom.a~b~c~d.toilet.7._.pizza-pan:l:-250._')).not.toBeNull();
    // Stored JSON from before the change carries a `seat` key: still a valid build.
    const json = { ...makeBuild('fridge', 'pizza-pan', 5), seat: 'toilet' };
    expect(isVehicleBuild(json)).toBe(true);
    expect(isVehicleBuild({ ...json, seat: null })).toBe(true);
    expect(encodeBuild(json)).toBe('1.fridge._.pizza-pan._.5._');
  });
  it('keeps the picked rider in the seat field, and leaves random builds short', () => {
    const picked = makeBuild('fridge', 'bike-tire', 1, [], undefined, { rider: 'skid-marks' });
    expect(encodeBuild(picked)).toBe('1.fridge._.bike-tire.~skid-marks.1._');
    expect(decodeBuild(encodeBuild(picked))).toEqual(picked);
    expect(makeBuild('fridge', 'bike-tire', 1, [], undefined, { rider: 'Bad Id!' })).not.toHaveProperty('rider');
    expect(decodeBuild('1.fridge._.bike-tire.~.1._')).toBeNull();
    // Fits the leaderboard table's check on build codes (supabase/scores.sql).
    expect(encodeBuild(picked)).toMatch(/^1\.[a-z0-9.,:;_~-]+$/);
  });
  it('rejects malformed input', () => {
    for (const bad of ['', '2.a.c.b._.1._', '1.a.c.b._.zz._', '1.A.c.b._.1._', '1.a.c.b._.1.x:1,2:0,0,0,1000', '1.a.c.b._.1', '1.a.b._.1._']) {
      expect(decodeBuild(bad)).toBeNull();
    }
    expect(isVehicleBuild({ ...build, attachments: new Array(MAX_ATTACHMENTS + 1).fill(build.attachments[0]) })).toBe(false);
    expect(isVehicleBuild({ ...build, seed: -1 })).toBe(false);
  });
  it('is checked against the catalogue', () => {
    expect(catalogue.isValid(build)).toBe(true);
    expect(catalogue.isValid({ ...build, wheels: 'fridge' })).toBe(false);
    expect(catalogue.isValid({ ...build, axle: 'bucket' })).toBe(false);
    expect(catalogue.isValid({ ...build, attachments: [makeAttachment('fridge', { x: 0, y: 0, z: 0 })] })).toBe(false);
  });
});

describe('junk dump', () => {
  it('is reproducible and only offers real parts', () => {
    const dump = catalogue.dump(createRng(5));
    expect(catalogue.dump(createRng(5))).toEqual(dump);
    expect(dump.frames.length).toBeGreaterThan(0);
    expect(dump.wheels.length).toBeGreaterThan(0);
    for (const id of [...dump.frames, ...dump.wheels, ...dump.junk]) expect(catalogue.get(id)).toBeDefined();
  });
  it('never leaks stats through the public catalogue', () => {
    for (const kind of ['frame', 'wheel', 'junk'] as const) {
      for (const part of catalogue.parts(kind)) expect(Object.keys(part).sort()).toEqual(['id', 'kind', 'name']);
    }
  });
});

describe('track profile', () => {
  it('is reproducible, continuous and never goes uphill', () => {
    const a = createProfile(123);
    const b = createProfile(123);
    b.heightAt(5000); // generating far ahead first must not change anything
    let previous = a.heightAt(-8);
    for (let z = -8; z <= 4000; z += 0.5) {
      const y = a.heightAt(z);
      expect(y).toBeLessThanOrEqual(previous + 1e-9);
      expect(previous - y).toBeLessThan(0.5);
      expect(a.slopeAt(z)).toBeGreaterThanOrEqual(0);
      expect(b.heightAt(z)).toBe(y);
      previous = y;
    }
    expect(createProfile(124).heightAt(400)).not.toBe(a.heightAt(400));
  });
});

describe('fixed-step loop', () => {
  it('runs whole steps, carries the remainder and caps catch-up', () => {
    let fixed = 0;
    let frames = 0;
    const advance = createStepper(1 / 60, { fixed: () => fixed++, frame: () => frames++ });
    advance(1 / 120);
    expect(fixed).toBe(0);
    advance(1 / 120 + 1e-6);
    expect(fixed).toBe(1);
    advance(10);
    expect(fixed).toBe(6);
    expect(frames).toBe(3);
  });

  it('tells each frame how far it sits between physics steps', () => {
    const alphas: number[] = [];
    const advance = createStepper(1 / 60, { fixed: () => {}, frame: (_dt, alpha) => alphas.push(alpha) });
    advance(1 / 120);
    advance(1 / 120);
    advance(1 / 240);
    expect(alphas[0]).toBeCloseTo(0.5);
    expect(alphas[1]).toBeCloseTo(0);
    expect(alphas[2]).toBeCloseTo(0.25);
  });
});

describe('settings', () => {
  it('falls back to defaults and clamps', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({ nudgeCount: 99, buildSeconds: 'x', cameraMode: 'nope' })).toMatchObject({
      nudgeCount: 9,
      buildSeconds: DEFAULT_SETTINGS.buildSeconds,
      cameraMode: 'follow',
    });
  });
});
