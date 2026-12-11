/**
 * Audio: the songs are valid and loop cleanly, every gadget and material has
 * a sound, and the whole module survives every game event, both with no
 * WebAudio at all (as in these headless tests) and against a stand-in
 * AudioContext.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAudio } from '../src/audio';
import { gadgetSound, guessMaterial } from '../src/audio/sfx';
import { chordNotes, midiToHz, noteToMidi, SONGS, STEPS_PER_BAR } from '../src/audio/songs';
import { makeBuild } from '../src/core/build';
import type { GameContext, Settings } from '../src/core/contracts';
import { createEventBus, type EventBus } from '../src/core/events';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/core/settings';

describe('songs', () => {
  it('reads note and chord names', () => {
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('C4')).toBe(60);
    expect(noteToMidi('F#5')).toBe(78);
    expect(noteToMidi('Bb5')).toBe(82);
    expect(midiToHz(69)).toBeCloseTo(440);
    expect(chordNotes('Am').triad).toEqual([57, 60, 64]);
    expect(chordNotes('C').triad).toEqual([60, 64, 67]);
    expect(() => noteToMidi('H2')).toThrow();
  });

  it.each(Object.values(SONGS))('$name is well formed and loops on a bar line', (song) => {
    expect(song.steps % (STEPS_PER_BAR * 8)).toBe(0);
    for (const channel of [song.lead, song.arp, song.bass, song.extra]) {
      expect(channel).toHaveLength(song.steps);
      channel.forEach((note, step) => {
        if (!note) return;
        expect(note.len).toBeGreaterThan(0);
        // Nothing rings past the loop point, and everything is in a sane range.
        expect(step + note.len).toBeLessThanOrEqual(song.steps);
        expect(note.midi).toBeGreaterThanOrEqual(24);
        expect(note.midi).toBeLessThanOrEqual(108);
      });
    }
    expect(song.drums).toHaveLength(song.steps);
    expect(song.lead.filter(Boolean).length).toBeGreaterThan(song.steps / 8);
  });

  it('keeps the lead melody inside its bar chord or scale neighbours', () => {
    // A cheap wrong-note detector: the first lead note of each bar is a chord tone.
    // (Checked for the menu tune, whose bars all start on one.)
    const song = SONGS.menu;
    const chords = ['C', 'Am', 'F', 'G', 'C', 'Am', 'F', 'G', 'F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C'];
    chords.forEach((chord, bar) => {
      const first = song.lead[bar * STEPS_PER_BAR];
      const tones = chordNotes(chord).triad.map((n) => n % 12);
      expect(tones, `bar ${bar + 1}`).toContain(first!.midi % 12);
    });
  });
});

describe('sound lookup', () => {
  it('has a distinct sound for every gadget in the design', () => {
    const kinds = ['ramp', 'booster', 'dynamite', 'conveyor', 'trampoline', 'fan', 'cannon', 'geyser', 'bumper', 'slick', 'slingshot', 'propane'];
    expect(kinds.map(gadgetSound)).toEqual(kinds);
    expect(gadgetSound('propane-barrel')).toBe('propane');
    expect(gadgetSound('conveyor_belt')).toBe('conveyor');
    expect(gadgetSound('Dynamite Pile')).toBe('dynamite');
    expect(gadgetSound('something-new')).toBe('generic');
  });

  it('guesses a material from a part id', () => {
    expect(guessMaterial('fridge')).toBe('metal');
    expect(guessMaterial('single-bed')).toBe('soft');
    expect(guessMaterial('cardboard-box')).toBe('cardboard');
    expect(guessMaterial('bathtub')).toBe('ceramic');
    expect(guessMaterial('pallet')).toBe('wood');
    expect(guessMaterial('mystery')).toBe('ground');
  });
});

describe('settings', () => {
  it('stores mute as a strict boolean, off by default', () => {
    expect(DEFAULT_SETTINGS.muted).toBe(false);
    expect(sanitizeSettings({ muted: true }).muted).toBe(true);
    expect(sanitizeSettings({ muted: 'yes' }).muted).toBe(false);
  });
});

// ---------------------------------------------------------------- the module

/** Counts what was created and records gain automation, and otherwise accepts anything. */
function fakeAudioContext() {
  const stats = { oscillators: 0, noises: 0, masterTargets: [] as number[] };
  let gains = 0;
  const param = (onTarget?: (v: number) => void) => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime(v: number) {
      if (!(v > 0)) throw new Error('exponential ramp to a non-positive value');
    },
    setTargetAtTime(v: number) {
      onTarget?.(v);
    },
    cancelScheduledValues() {},
  });
  const node = (extra: object = {}) => ({ connect: (next: unknown) => next, disconnect() {}, start() {}, stop() {}, ...extra });
  class FakeContext {
    state = 'suspended';
    currentTime = 0;
    sampleRate = 8000;
    destination = node();
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
    suspend() {
      this.state = 'suspended';
      return Promise.resolve();
    }
    close() {
      return Promise.resolve();
    }
    createGain() {
      const first = gains++ === 0; // the engine creates the master gain first
      return node({ gain: param(first ? (v) => stats.masterTargets.push(v) : undefined) });
    }
    createDynamicsCompressor() {
      return node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() });
    }
    createBiquadFilter() {
      return node({ type: '', frequency: param(), Q: param() });
    }
    createOscillator() {
      stats.oscillators++;
      return node({ type: '', frequency: param(), setPeriodicWave() {} });
    }
    createBufferSource() {
      stats.noises++;
      return node({ buffer: null, loop: false, playbackRate: param() });
    }
    createBuffer(_channels: number, length: number) {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    }
    createPeriodicWave() {
      return {};
    }
  }
  return { FakeContext, stats };
}

function harness() {
  const bus: EventBus = createEventBus();
  let settings: Settings = { ...DEFAULT_SETTINGS };
  const game = {
    state: 'menu',
    run: null,
    get settings() {
      return settings;
    },
    updateSettings(patch: Partial<Settings>) {
      settings = sanitizeSettings({ ...settings, ...patch });
      bus.emit('settings:change', { settings });
    },
  };
  const audio = createAudio({ bus, game } as unknown as GameContext);
  return { bus, game, audio };
}

function playEverything(bus: EventBus): void {
  const position = { x: 0, y: 0, z: 0 };
  const build = makeBuild('fridge', 'broom', 'toy-wheel', null, 1);
  bus.emit('ui:click', {});
  bus.emit('state:change', { from: 'menu', to: 'build' });
  bus.emit('build:start', { seconds: 20 });
  for (const kind of ['frame', 'axle', 'wheel', 'seat'] as const) bus.emit('build:pick', { kind, partId: 'x' });
  bus.emit('build:attach', { partId: 'x', count: 1 });
  bus.emit('build:detach', { count: 0 });
  for (let remaining = 19; remaining >= 0; remaining--) bus.emit('build:tick', { remaining });
  bus.emit('build:complete', { build, timedOut: true });
  bus.emit('build:complete', { build, timedOut: false });
  bus.emit('state:change', { from: 'build', to: 'run' });
  bus.emit('run:ready', { build, trackSeed: 1, testRun: false });
  bus.emit('run:launch', {});
  bus.emit('run:progress', { distance: 10, speed: 30, airborne: false });
  bus.emit('vehicle:airborne', { position });
  bus.emit('run:progress', { distance: 20, speed: 30, airborne: true });
  bus.emit('vehicle:landed', { position, airTime: 2 });
  for (const material of [undefined, 'metal', 'wood', 'plastic', 'rubber', 'cardboard', 'soft', 'ceramic', 'nonsense']) {
    bus.emit('vehicle:impact', { strength: 0.9, position, material });
  }
  bus.emit('vehicle:break', { kind: 'wing', partId: 'wood-plank', position, mass: 5, material: 'wood' });
  bus.emit('vehicle:break', { kind: 'junk', partId: 'smelly-sock', position, mass: 0.06 });
  for (const kind of ['ramp', 'booster', 'dynamite', 'conveyor', 'trampoline', 'fan', 'cannon', 'geyser', 'bumper', 'slick', 'slingshot', 'propane', 'new']) {
    bus.emit('gadget:trigger', { kind, position });
  }
  bus.emit('nudge:used', { remaining: 2, position });
  bus.emit('nudge:denied', {});
  bus.emit('camera:mode', { mode: 'free' });
  bus.emit('run:end', { build, trackSeed: 1, distance: 400, duration: 30, topSpeed: 30, testRun: false });
  bus.emit('state:change', { from: 'run', to: 'results' });
  bus.emit('leaderboard:submit', { entryId: 'a', distance: 400, rank: 1 });
  bus.emit('state:change', { from: 'results', to: 'menu' });
}

describe('audio module', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('stays silent and harmless where there is no WebAudio', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { bus, audio } = harness();
    audio.unlock();
    playEverything(bus);
    audio.update?.(0.016);
    audio.dispose?.();
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('plays through every event against an AudioContext without a listener throwing', () => {
    vi.useFakeTimers();
    const { FakeContext, stats } = fakeAudioContext();
    vi.stubGlobal('window', { AudioContext: FakeContext });
    vi.stubGlobal('navigator', {});
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { bus, game, audio } = harness();

    // Nothing is created before the first gesture.
    bus.emit('ui:click', {});
    expect(stats.oscillators).toBe(0);

    audio.unlock();
    const afterUnlock = stats.oscillators;
    expect(afterUnlock).toBeGreaterThan(0); // menu music started
    playEverything(bus);
    vi.advanceTimersByTime(5000); // results fanfare, then results music
    audio.update?.(0.016);
    expect(stats.oscillators).toBeGreaterThan(afterUnlock + 100);
    expect(errors).not.toHaveBeenCalled();

    game.updateSettings({ muted: true });
    expect(stats.masterTargets.at(-1)).toBe(0);
    game.updateSettings({ muted: false });
    expect(stats.masterTargets.at(-1)).toBe(1);

    audio.dispose?.();
    errors.mockRestore();
  });
});
