/**
 * The WebAudio plumbing everything else in src/audio plays through: one
 * context, a music bus and an sfx bus into a master gain and a limiter, plus
 * the two primitive voices every sound is made of (`tone` and `noise`).
 *
 * Nothing here knows about the game.
 */

/** Oscillator shapes. `pulse25` and `pulse12` are the thin NES-style duty cycles. */
export type Wave = 'square' | 'pulse25' | 'pulse12' | 'triangle' | 'sawtooth' | 'sine';
export type BusName = 'sfx' | 'music';

export interface ToneOptions {
  wave?: Wave;
  /** Start frequency in Hz. */
  freq: number;
  /** Glide to this frequency over the note (exponential). */
  to?: number;
  /** Seconds. */
  dur: number;
  /** Peak gain, 0..1. */
  vol?: number;
  /** Seconds from now (or from `when`) until the note starts. */
  at?: number;
  /** Absolute context time to start at; overrides "now". */
  when?: number;
  attack?: number;
  /** Fraction of `dur` held at full level before the decay starts. */
  hold?: number;
  vibrato?: { rate: number; depth: number };
  bus?: BusName | AudioNode;
}

export interface NoiseOptions {
  dur: number;
  vol?: number;
  at?: number;
  when?: number;
  attack?: number;
  hold?: number;
  /** Playback rate of the noise: below 1 is darker and grittier. */
  rate?: number;
  filter?: { type: BiquadFilterType; freq: number; to?: number; q?: number };
  bus?: BusName | AudioNode;
}

export interface Engine {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly musicBus: GainNode;
  readonly sfxBus: GainNode;
  readonly noiseBuffer: AudioBuffer;
  now(): number;
  tone(options: ToneOptions): void;
  noise(options: NoiseOptions): void;
  /** Random 0..1 for sound variation only (not gameplay, not seeded per run). */
  rand(): number;
  /** `base` scaled by a random factor within +-`spread` (0.1 = +-10%). */
  vary(base: number, spread?: number): number;
  wave(name: Wave): { type?: OscillatorType; periodic?: PeriodicWave };
  setLevels(levels: { music: number; sfx: number; muted: boolean }): void;
}

type AudioContextCtor = typeof AudioContext;

/** The browser's AudioContext constructor, or null where there is none (tests, very old browsers). */
export function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

const SILENT = 0.0001;
/** Music sits under the effects even with both sliders at full. */
const MUSIC_TRIM = 0.85;
const SFX_TRIM = 1;

export function createEngine(Ctor: AudioContextCtor): Engine {
  const ctx = new Ctor({ latencyHint: 'interactive' });

  const master = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 8;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.2;
  master.connect(limiter).connect(ctx.destination);

  const musicBus = ctx.createGain();
  const sfxBus = ctx.createGain();
  musicBus.connect(master);
  sfxBus.connect(master);

  // Two seconds of white noise, shared by every noise voice.
  let seed = 0x2f6e2b1;
  const rand = (): number => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 0x100000000;
  };
  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const samples = noiseBuffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = rand() * 2 - 1;

  function pulse(duty: number): PeriodicWave {
    const harmonics = 32;
    const real = new Float32Array(harmonics + 1);
    const imag = new Float32Array(harmonics + 1);
    for (let n = 1; n <= harmonics; n++) {
      real[n] = (2 / (n * Math.PI)) * Math.sin(2 * Math.PI * n * duty);
      imag[n] = (2 / (n * Math.PI)) * (1 - Math.cos(2 * Math.PI * n * duty));
    }
    return ctx.createPeriodicWave(real, imag);
  }
  const pulse25 = pulse(0.25);
  const pulse12 = pulse(0.125);

  function wave(name: Wave): { type?: OscillatorType; periodic?: PeriodicWave } {
    if (name === 'pulse25') return { periodic: pulse25 };
    if (name === 'pulse12') return { periodic: pulse12 };
    return { type: name };
  }

  const resolveBus = (bus: BusName | AudioNode | undefined): AudioNode =>
    bus === undefined || bus === 'sfx' ? sfxBus : bus === 'music' ? musicBus : bus;

  /** Attack, optional hold, then an exponential fall to silence. */
  function envelope(gain: AudioParam, start: number, dur: number, vol: number, attack: number, hold: number): void {
    const peak = Math.max(SILENT, vol);
    const attackEnd = start + Math.min(attack, dur * 0.5);
    const holdEnd = Math.max(attackEnd, start + dur * Math.min(0.98, hold));
    gain.setValueAtTime(SILENT, start);
    gain.linearRampToValueAtTime(peak, attackEnd);
    if (holdEnd > attackEnd) gain.setValueAtTime(peak, holdEnd);
    gain.exponentialRampToValueAtTime(SILENT, start + dur);
  }

  function tone(o: ToneOptions): void {
    const start = Math.max(ctx.currentTime, (o.when ?? ctx.currentTime) + (o.at ?? 0));
    const osc = ctx.createOscillator();
    const shape = wave(o.wave ?? 'square');
    if (shape.periodic) osc.setPeriodicWave(shape.periodic);
    else if (shape.type) osc.type = shape.type;
    const from = Math.max(1, o.freq);
    osc.frequency.setValueAtTime(from, start);
    if (o.to !== undefined && o.to !== o.freq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), start + o.dur);

    let lfo: OscillatorNode | null = null;
    if (o.vibrato) {
      lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = o.vibrato.rate;
      depth.gain.value = o.vibrato.depth;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(start);
      lfo.stop(start + o.dur + 0.02);
    }

    const gain = ctx.createGain();
    envelope(gain.gain, start, o.dur, o.vol ?? 0.2, o.attack ?? 0.003, o.hold ?? 0);
    osc.connect(gain).connect(resolveBus(o.bus));
    osc.start(start);
    osc.stop(start + o.dur + 0.02);
  }

  function noise(o: NoiseOptions): void {
    const start = Math.max(ctx.currentTime, (o.when ?? ctx.currentTime) + (o.at ?? 0));
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    source.playbackRate.value = o.rate ?? 1;
    let tail: AudioNode = source;
    if (o.filter) {
      const filter = ctx.createBiquadFilter();
      filter.type = o.filter.type;
      filter.Q.value = o.filter.q ?? 0.8;
      filter.frequency.setValueAtTime(Math.max(10, o.filter.freq), start);
      if (o.filter.to !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(10, o.filter.to), start + o.dur);
      tail = tail.connect(filter);
    }
    const gain = ctx.createGain();
    envelope(gain.gain, start, o.dur, o.vol ?? 0.2, o.attack ?? 0.002, o.hold ?? 0);
    tail.connect(gain).connect(resolveBus(o.bus));
    source.start(start, rand() * 1.5);
    source.stop(start + o.dur + 0.02);
  }

  return {
    ctx,
    master,
    musicBus,
    sfxBus,
    noiseBuffer,
    now: () => ctx.currentTime,
    tone,
    noise,
    rand,
    vary: (base, spread = 0.08) => base * (1 + (rand() * 2 - 1) * spread),
    wave,
    setLevels({ music, sfx, muted }) {
      const t = ctx.currentTime;
      master.gain.setTargetAtTime(muted ? 0 : 1, t, 0.02);
      // Squared, so the slider feels even to the ear.
      musicBus.gain.setTargetAtTime(music * music * MUSIC_TRIM, t, 0.03);
      sfxBus.gain.setTargetAtTime(sfx * sfx * SFX_TRIM, t, 0.03);
    },
  };
}
