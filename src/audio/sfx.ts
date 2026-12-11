/**
 * Every sound effect, synthesised from oscillators and filtered noise.
 * Each function plays one sound now; none of them know about the game.
 */
import type { Engine } from './engine';

/** What the vehicle is (mostly) made of, for impact sounds. */
export type Material = 'metal' | 'wood' | 'plastic' | 'rubber' | 'cardboard' | 'soft' | 'ceramic' | 'ground';

export const MATERIALS: readonly Material[] = ['metal', 'wood', 'plastic', 'rubber', 'cardboard', 'soft', 'ceramic', 'ground'];

/** The gadget sounds that exist. Track gadget kinds are mapped onto these by `gadgetSound`. */
export type GadgetSound =
  | 'ramp' | 'booster' | 'dynamite' | 'conveyor' | 'trampoline' | 'fan' | 'cannon'
  | 'geyser' | 'bumper' | 'slick' | 'slingshot' | 'propane' | 'generic';

const GADGET_PATTERNS: [RegExp, GadgetSound][] = [
  [/propane|barrel|gas|tank/, 'propane'],
  [/dynamite|tnt|bomb|mine|explo/, 'dynamite'],
  [/boost|speed|turbo|nitro/, 'booster'],
  [/tramp|spring|bounce/, 'trampoline'],
  [/sling|catapult|elastic/, 'slingshot'],
  [/cannon|launcher/, 'cannon'],
  [/geyser|fountain|vent|steam/, 'geyser'],
  [/bumper|pinball|kicker/, 'bumper'],
  [/slick|oil|ice|grease|banana|soap/, 'slick'],
  [/conveyor|belt|treadmill/, 'conveyor'],
  [/fan|blower|wind/, 'fan'],
  [/ramp|jump|kicker/, 'ramp'],
];

/** Maps any gadget kind string (the track area may invent new ones) to a sound. */
export function gadgetSound(kind: string): GadgetSound {
  const lower = kind.toLowerCase();
  for (const [pattern, sound] of GADGET_PATTERNS) if (pattern.test(lower)) return sound;
  return 'generic';
}

const MATERIAL_PATTERNS: [RegExp, Material][] = [
  [/bath|tub|toilet|sink|porcelain|ceramic/, 'ceramic'],
  [/cardboard|box|carton/, 'cardboard'],
  [/bed|mattress|sofa|couch|pillow|cushion|beanbag|plush/, 'soft'],
  [/pallet|crate|wood|door|table|plank|dresser|piano|canoe|sled|log/, 'wood'],
  [/tire|tyre|rubber|raft|inflat|noodle/, 'rubber'],
  [/plastic|bin|cooler|kayak|bucket|kiddie|toy/, 'plastic'],
  [/fridge|oven|cart|metal|steel|iron|washer|dryer|locker|trolley|sign|car|drum|pan|grill|ladder/, 'metal'],
];

/** A best guess at a part's material from its id, until impacts say so themselves. */
export function guessMaterial(partId: string): Material {
  const lower = partId.toLowerCase();
  for (const [pattern, material] of MATERIAL_PATTERNS) if (pattern.test(lower)) return material;
  return 'ground';
}

export type Sfx = ReturnType<typeof createSfx>;

export function createSfx(e: Engine) {
  const { tone, noise, vary, rand } = e;

  // ---------------------------------------------------------------- menus and build

  function click(): void {
    tone({ wave: 'pulse25', freq: 880, to: 1320, dur: 0.045, vol: 0.12 });
  }

  /** The dumpster tips over: a rumble, then a cascade of junk clattering out. */
  function dump(): void {
    noise({ dur: 1.3, vol: 0.4, attack: 0.25, hold: 0.4, rate: 0.35, filter: { type: 'lowpass', freq: 500, to: 180 } });
    tone({ wave: 'sawtooth', freq: 70, to: 45, dur: 0.5, vol: 0.12, attack: 0.1 });
    // Hinge creak.
    tone({ wave: 'sawtooth', freq: 240, to: 520, dur: 0.3, vol: 0.05, vibrato: { rate: 30, depth: 40 } });
    const kinds: Material[] = ['metal', 'wood', 'plastic', 'cardboard', 'metal', 'ceramic'];
    for (let i = 0; i < 14; i++) {
      const at = 0.3 + i * 0.075 + rand() * 0.05;
      impact(kinds[Math.floor(rand() * kinds.length)]!, 0.25 + rand() * 0.5, at);
    }
    // One last thing rolls away and settles.
    for (let i = 0; i < 5; i++) tone({ wave: 'triangle', freq: 520 - i * 40, dur: 0.05, vol: 0.1 - i * 0.015, at: 1.5 + i * (0.09 + i * 0.02) });
  }

  function pick(kind: string): void {
    if (kind === 'frame') {
      tone({ wave: 'triangle', freq: 140, to: 70, dur: 0.16, vol: 0.4 });
      noise({ dur: 0.08, vol: 0.2, filter: { type: 'lowpass', freq: 1200 } });
      tone({ wave: 'square', freq: 392, dur: 0.07, vol: 0.1, at: 0.05 });
      tone({ wave: 'square', freq: 523, dur: 0.1, vol: 0.1, at: 0.11 });
    } else if (kind === 'axle') {
      tone({ wave: 'triangle', freq: 300, to: 240, dur: 0.06, vol: 0.3 });
      noise({ dur: 0.04, vol: 0.15, filter: { type: 'bandpass', freq: 900, q: 2 } });
      tone({ wave: 'triangle', freq: 360, to: 300, dur: 0.06, vol: 0.25, at: 0.08 });
    } else if (kind === 'wheel') {
      // Four wheels pop on.
      for (let i = 0; i < 4; i++) tone({ wave: 'sine', freq: 200 + i * 45, to: 320 + i * 45, dur: 0.07, vol: 0.25, at: i * 0.055 });
      noise({ dur: 0.05, vol: 0.08, filter: { type: 'highpass', freq: 3000 }, at: 0.2 });
    } else {
      tone({ wave: 'square', freq: 440, to: 660, dur: 0.07, vol: 0.14 });
    }
  }

  /** Glue squelch and a pop; the pitch climbs as more junk goes on. */
  function attach(count: number): void {
    const lift = 2 ** ((Math.min(count, 24) % 12) / 12);
    noise({ dur: 0.09, vol: 0.2, attack: 0.02, rate: 0.6, filter: { type: 'bandpass', freq: 500, to: 1600, q: 3 } });
    tone({ wave: 'sine', freq: 260 * lift, to: 620 * lift, dur: 0.06, vol: 0.28, at: 0.07 });
    tone({ wave: 'pulse12', freq: 780 * lift, dur: 0.05, vol: 0.08, at: 0.12 });
  }

  function detach(): void {
    tone({ wave: 'sine', freq: 620, to: 220, dur: 0.08, vol: 0.25 });
    noise({ dur: 0.07, vol: 0.14, at: 0.03, rate: 0.6, filter: { type: 'bandpass', freq: 1400, to: 400, q: 3 } });
  }

  /** The countdown beep for the last seconds of the build. */
  function tick(remaining: number): void {
    const urgent = remaining <= 3;
    tone({ wave: 'square', freq: urgent ? 1319 : 988, dur: urgent ? 0.12 : 0.06, vol: urgent ? 0.2 : 0.13 });
    if (urgent) tone({ wave: 'square', freq: 1319, dur: 0.06, vol: 0.14, at: 0.14 });
  }

  function buildComplete(timedOut: boolean): void {
    if (timedOut) {
      // Time's up buzzer.
      tone({ wave: 'sawtooth', freq: 147, dur: 0.5, vol: 0.2, hold: 0.8 });
      tone({ wave: 'sawtooth', freq: 156, dur: 0.5, vol: 0.2, hold: 0.8 });
      return;
    }
    // Ratchet, then a ding.
    for (let i = 0; i < 5; i++) noise({ dur: 0.025, vol: 0.18, at: i * 0.04, filter: { type: 'bandpass', freq: 2200 + i * 250, q: 4 } });
    tone({ wave: 'triangle', freq: 1568, dur: 0.5, vol: 0.2, at: 0.24 });
    tone({ wave: 'sine', freq: 3136, dur: 0.35, vol: 0.06, at: 0.24 });
  }

  // ---------------------------------------------------------------- the run

  /** Rolled up to the gate: brakes squeak and the gate latches. */
  function ready(): void {
    tone({ wave: 'sine', freq: 1500, to: 1150, dur: 0.16, vol: 0.05, vibrato: { rate: 40, depth: 60 } });
    tone({ wave: 'square', freq: 196, dur: 0.05, vol: 0.14, at: 0.2 });
    noise({ dur: 0.04, vol: 0.16, at: 0.2, filter: { type: 'bandpass', freq: 1500, q: 2 } });
  }

  /** The gate drops: clank, then a rising "here we go". */
  function launch(): void {
    impact('metal', 0.9);
    noise({ dur: 0.5, vol: 0.16, attack: 0.1, filter: { type: 'bandpass', freq: 300, to: 2400, q: 1.2 } });
    [262, 330, 392, 523, 659, 784].forEach((freq, i) => tone({ wave: 'pulse25', freq, dur: 0.09, vol: 0.14, at: 0.05 + i * 0.045 }));
  }

  /** `strength` 0..1. `at` delays it, for cascades. */
  /**
   * Something on the track was smashed: the knock of what it is made of, and
   * a little chime that climbs with the combo. `big` is a strike or the like.
   */
  function smash(material: string, multiplier: number, big: boolean): void {
    if (material === 'glass') {
      noise({ dur: 0.35, vol: 0.4, filter: { type: 'highpass', freq: 3500 } });
      for (let i = 0; i < 7; i++) tone({ wave: 'sine', freq: vary(2600 + i * 420, 0.2), dur: 0.12, vol: 0.09, at: 0.03 + i * 0.035 + rand() * 0.02 });
    } else {
      impact(MATERIALS.includes(material as Material) ? (material as Material) : 'plastic', 0.35 + rand() * 0.3);
    }
    const lift = 2 ** ((multiplier - 1) / 4);
    tone({ wave: 'pulse25', freq: 988 * lift, to: 1319 * lift, dur: 0.06, vol: 0.06, at: 0.02 });
    if (big) {
      [523, 659, 784, 1047, 1319].forEach((freq, i) => tone({ wave: 'square', freq, dur: i === 4 ? 0.35 : 0.09, vol: 0.14, at: 0.08 + i * 0.07 }));
      noise({ dur: 0.5, vol: 0.2, at: 0.05, filter: { type: 'bandpass', freq: 1800, q: 1 } });
    }
  }

  function impact(material: Material, strength: number, at = 0): void {
    const s = Math.min(1, Math.max(0.05, strength));
    const vol = 0.12 + s * 0.4;
    switch (material) {
      case 'metal': {
        const f = vary(430 - s * 140, 0.15);
        for (const [ratio, level] of [[1, 1], [1.51, 0.6], [2.76, 0.4], [4.07, 0.2]] as const) {
          tone({ wave: 'square', freq: f * ratio, dur: 0.12 + s * 0.3, vol: vol * 0.3 * level, at });
        }
        noise({ dur: 0.04, vol: vol * 0.7, at, filter: { type: 'highpass', freq: 2500 } });
        break;
      }
      case 'wood':
        tone({ wave: 'triangle', freq: vary(260 - s * 80), to: 150, dur: 0.07 + s * 0.05, vol: vol * 1.1, at });
        noise({ dur: 0.04, vol: vol * 0.5, at, filter: { type: 'bandpass', freq: vary(900), q: 2.5 } });
        break;
      case 'plastic':
        tone({ wave: 'square', freq: vary(420), to: 240, dur: 0.05, vol: vol * 0.45, at });
        noise({ dur: 0.05, vol: vol * 0.5, at, filter: { type: 'bandpass', freq: vary(1600), q: 3 } });
        break;
      case 'rubber':
        tone({ wave: 'sine', freq: vary(130), to: 70, dur: 0.13, vol: vol * 1.2, at });
        tone({ wave: 'sine', freq: 180, to: 330, dur: 0.1, vol: vol * 0.35, at: at + 0.05 });
        break;
      case 'cardboard':
        noise({ dur: 0.1 + s * 0.05, vol: vol * 0.9, at, rate: 0.5, filter: { type: 'lowpass', freq: vary(650) } });
        tone({ wave: 'triangle', freq: 110, to: 80, dur: 0.06, vol: vol * 0.4, at });
        break;
      case 'soft':
        noise({ dur: 0.16, vol: vol * 0.7, at, attack: 0.02, rate: 0.4, filter: { type: 'lowpass', freq: 320 } });
        tone({ wave: 'sine', freq: 95, to: 60, dur: 0.14, vol: vol * 0.8, at });
        break;
      case 'ceramic': {
        const f = vary(640, 0.1);
        tone({ wave: 'sine', freq: f, dur: 0.3 + s * 0.3, vol: vol * 0.6, at });
        tone({ wave: 'sine', freq: f * 2.36, dur: 0.2, vol: vol * 0.3, at });
        tone({ wave: 'triangle', freq: 150, to: 90, dur: 0.07, vol: vol * 0.7, at });
        break;
      }
      default:
        tone({ wave: 'sine', freq: vary(120), to: 48, dur: 0.1 + s * 0.08, vol: vol * 1.2, at });
        noise({ dur: 0.07, vol: vol * 0.6, at, rate: 0.6, filter: { type: 'lowpass', freq: 900 } });
    }
  }

  /** All wheels left the ground: a little upward whoop. */
  function airborne(): void {
    tone({ wave: 'pulse12', freq: 420, to: 1100, dur: 0.2, vol: 0.07 });
  }

  /** Touchdown. Longer flights land harder. */
  function landed(material: Material, airTime: number): void {
    const s = Math.min(1, 0.25 + airTime / 2.5);
    tone({ wave: 'sine', freq: 140, to: 38, dur: 0.18 + s * 0.2, vol: 0.3 + s * 0.3 });
    noise({ dur: 0.12 + s * 0.15, vol: 0.15 + s * 0.25, rate: 0.5, filter: { type: 'lowpass', freq: 1400, to: 200 } });
    impact(material, s * 0.8, 0.01);
    // Suspension (such as it is) rattles after a big one.
    if (airTime > 0.8) impact(material, s * 0.4, 0.14);
    if (airTime > 1.6) impact(material, s * 0.25, 0.24);
  }

  /**
   * A piece snaps off the vehicle: a sharp crack, the piece's own material ringing as it goes,
   * and a little falling whistle as it tumbles away. Heavier pieces crack lower and louder.
   */
  function breakOff(material: Material, mass: number, at = 0): void {
    const heavy = Math.min(1, Math.max(0, Math.log10(Math.max(mass, 0.1) * 10) / 2.7));
    noise({ dur: 0.03, vol: 0.3 + heavy * 0.25, at, filter: { type: 'highpass', freq: 2600 - heavy * 1400 } });
    tone({ wave: 'square', freq: vary(900 - heavy * 500), to: 180 - heavy * 80, dur: 0.05, vol: 0.14 + heavy * 0.1, at });
    impact(material, 0.45 + heavy * 0.5, at + 0.02);
    tone({ wave: 'pulse12', freq: vary(1300 - heavy * 500), to: 420 - heavy * 150, dur: 0.22, vol: 0.06, at: at + 0.06 });
  }

  /** The god finger. Each remaining flick is a step lower, so the last one sounds final. */
  function nudge(remaining: number): void {
    const f = 700 * 2 ** (Math.min(remaining, 8) / 12);
    noise({ dur: 0.12, vol: 0.25, filter: { type: 'bandpass', freq: 900, to: 5000, q: 1.5 } });
    tone({ wave: 'pulse25', freq: f * 0.5, to: f * 2, dur: 0.11, vol: 0.2 });
    tone({ wave: 'sine', freq: 180, to: 60, dur: 0.12, vol: 0.4, at: 0.03 });
    tone({ wave: 'pulse12', freq: f * 2, dur: 0.12, vol: 0.1, at: 0.1 });
  }

  function nudgeDenied(): void {
    tone({ wave: 'square', freq: 110, dur: 0.09, vol: 0.2 });
    tone({ wave: 'square', freq: 98, dur: 0.14, vol: 0.2, at: 0.1 });
  }

  /** The vehicle finally stops: a creak, a settle and a sad little trombone. */
  function stop(): void {
    tone({ wave: 'sawtooth', freq: 320, to: 180, dur: 0.25, vol: 0.06, vibrato: { rate: 35, depth: 50 } });
    impact('ground', 0.3, 0.22);
    [392, 370, 349].forEach((freq, i) => tone({ wave: 'pulse25', freq, dur: 0.2, vol: 0.14, hold: 0.6, at: 0.35 + i * 0.2 }));
    tone({ wave: 'pulse25', freq: 330, to: 300, dur: 0.6, vol: 0.14, hold: 0.5, at: 0.95, vibrato: { rate: 5, depth: 8 } });
  }

  /** Results screen fanfare; `far` picks the prouder version. */
  function results(far: boolean): void {
    const notes = far ? [523, 659, 784, 1047, 784, 1047, 1319] : [523, 659, 784, 1047];
    notes.forEach((freq, i) => {
      const last = i === notes.length - 1;
      tone({ wave: 'square', freq, dur: last ? 0.5 : 0.1, vol: 0.15, hold: last ? 0.5 : 0.3, at: i * 0.1 });
      tone({ wave: 'triangle', freq: freq / 2, dur: last ? 0.5 : 0.1, vol: 0.2, at: i * 0.1 });
    });
  }

  /** A score went on the board. Top three get extra sparkle; first place gets the lot. */
  function leaderboard(rank: number): void {
    const sparkle = rank === 1 ? 8 : rank <= 3 ? 4 : 2;
    for (let i = 0; i < sparkle; i++) {
      tone({ wave: 'pulse12', freq: 1047 * 2 ** ((i * 4) % 12 / 12) * (1 + Math.floor(i / 3) * 0.5), dur: 0.09, vol: 0.1, at: i * 0.06 });
    }
    if (rank === 1) tone({ wave: 'triangle', freq: 2093, dur: 0.7, vol: 0.16, at: sparkle * 0.06 });
  }

  function cameraMode(): void {
    tone({ wave: 'triangle', freq: 660, dur: 0.04, vol: 0.14 });
    tone({ wave: 'triangle', freq: 990, dur: 0.05, vol: 0.14, at: 0.05 });
  }

  /** A rubber band creaking tighter and tighter over `seconds`. */
  function stretch(seconds: number): void {
    const d = Math.max(0.3, seconds);
    tone({ wave: 'sawtooth', freq: 70, to: 260, dur: d, vol: 0.09, attack: 0.05, vibrato: { rate: 18, depth: 14 } });
    tone({ wave: 'pulse25', freq: 140, to: 520, dur: d, vol: 0.05, attack: d * 0.5, vibrato: { rate: 26, depth: 30 } });
    for (let i = 0; i < 5; i++) noise({ dur: 0.05, vol: 0.05 + i * 0.015, at: (d * i) / 5, filter: { type: 'bandpass', freq: 900 + i * 300, q: 4 } });
  }

  /** Time slows down: a long, falling whoosh under everything. */
  function slowmo(seconds: number): void {
    const d = Math.max(0.5, seconds);
    tone({ wave: 'sine', freq: 220, to: 55, dur: d, vol: 0.22, attack: 0.05 });
    noise({ dur: d, vol: 0.1, attack: 0.1, filter: { type: 'lowpass', freq: 2400, to: 200, q: 2 } });
  }

  // ---------------------------------------------------------------- gadgets

  function explosion(size: number, at = 0): void {
    noise({ dur: 0.9 * size, vol: 0.6, at, hold: 0.1, rate: 0.45, filter: { type: 'lowpass', freq: 3500, to: 70 } });
    tone({ wave: 'sine', freq: 130, to: 28, dur: 0.6 * size, vol: 0.6, at });
    tone({ wave: 'square', freq: 90, to: 30, dur: 0.25, vol: 0.2, at });
    // Debris crackle.
    for (let i = 0; i < 6; i++) {
      noise({ dur: 0.05, vol: 0.14, at: at + 0.15 + i * 0.07 + rand() * 0.04, filter: { type: 'bandpass', freq: vary(2200, 0.5), q: 2 } });
    }
  }

  const gadgets: Record<GadgetSound, () => void> = {
    ramp() {
      noise({ dur: 0.28, vol: 0.2, attack: 0.04, filter: { type: 'bandpass', freq: 400, to: 3200, q: 1.5 } });
      tone({ wave: 'pulse25', freq: 220, to: 700, dur: 0.22, vol: 0.12 });
    },
    booster() {
      tone({ wave: 'sawtooth', freq: 180, to: 1500, dur: 0.35, vol: 0.14 });
      noise({ dur: 0.4, vol: 0.18, attack: 0.05, filter: { type: 'highpass', freq: 1200, to: 5000 } });
      [523, 784, 1047, 1568].forEach((freq, i) => tone({ wave: 'pulse12', freq, dur: 0.07, vol: 0.13, at: 0.04 + i * 0.05 }));
    },
    dynamite() {
      explosion(1);
    },
    conveyor() {
      for (let i = 0; i < 4; i++) {
        tone({ wave: 'square', freq: 92, dur: 0.035, vol: 0.16, at: i * 0.07 });
        noise({ dur: 0.02, vol: 0.08, at: i * 0.07 + 0.035, filter: { type: 'bandpass', freq: 2600, q: 5 } });
      }
      tone({ wave: 'sawtooth', freq: 62, dur: 0.3, vol: 0.07, hold: 0.8 });
    },
    trampoline() {
      tone({ wave: 'sine', freq: 150, to: 640, dur: 0.4, vol: 0.35, vibrato: { rate: 19, depth: 45 } });
      tone({ wave: 'triangle', freq: 300, to: 1280, dur: 0.3, vol: 0.1, vibrato: { rate: 19, depth: 90 } });
    },
    fan() {
      noise({ dur: 0.6, vol: 0.25, attack: 0.15, hold: 0.5, filter: { type: 'bandpass', freq: 350, to: 1300, q: 0.9 } });
      tone({ wave: 'sawtooth', freq: 98, to: 130, dur: 0.6, vol: 0.06, attack: 0.1, hold: 0.6, vibrato: { rate: 26, depth: 12 } });
    },
    cannon() {
      tone({ wave: 'square', freq: 900, dur: 0.02, vol: 0.2 });
      noise({ dur: 0.5, vol: 0.55, at: 0.02, rate: 0.5, filter: { type: 'lowpass', freq: 1800, to: 90 } });
      tone({ wave: 'sine', freq: 210, to: 36, dur: 0.4, vol: 0.6, at: 0.02 });
      tone({ wave: 'sine', freq: 1900, to: 700, dur: 0.7, vol: 0.06, at: 0.12 });
    },
    geyser() {
      noise({ dur: 0.8, vol: 0.3, attack: 0.12, hold: 0.4, filter: { type: 'highpass', freq: 700, to: 4200 } });
      noise({ dur: 0.5, vol: 0.2, rate: 0.4, filter: { type: 'lowpass', freq: 500 } });
      for (let i = 0; i < 6; i++) tone({ wave: 'sine', freq: 240 + i * 90, to: 420 + i * 110, dur: 0.05, vol: 0.14, at: i * 0.05 });
    },
    bumper() {
      tone({ wave: 'square', freq: 988, dur: 0.07, vol: 0.14 });
      tone({ wave: 'square', freq: 1319, dur: 0.14, vol: 0.14, at: 0.05 });
      tone({ wave: 'triangle', freq: 1976, dur: 0.35, vol: 0.14 });
      tone({ wave: 'sine', freq: 170, to: 80, dur: 0.08, vol: 0.4 });
    },
    slick() {
      tone({ wave: 'sine', freq: 950, to: 280, dur: 0.4, vol: 0.14, vibrato: { rate: 11, depth: 60 } });
      noise({ dur: 0.4, vol: 0.09, attack: 0.05, filter: { type: 'highpass', freq: 4500 } });
    },
    slingshot() {
      // The release twang, slow and low like it was recorded in slow motion, and the band snapping.
      tone({ wave: 'pulse25', freq: 330, to: 60, dur: 0.9, vol: 0.22, vibrato: { rate: 14, depth: 40 } });
      tone({ wave: 'sawtooth', freq: 110, to: 40, dur: 1.1, vol: 0.12, vibrato: { rate: 9, depth: 10 } });
      noise({ dur: 0.06, vol: 0.32, at: 0.05, filter: { type: 'highpass', freq: 3500 } });
      noise({ dur: 0.5, vol: 0.12, at: 0.08, filter: { type: 'bandpass', freq: 1800, to: 300, q: 1.5 } });
    },
    propane() {
      noise({ dur: 0.14, vol: 0.2, attack: 0.03, hold: 0.7, filter: { type: 'highpass', freq: 5000 } });
      explosion(0.75, 0.13);
      impact('metal', 1, 0.15);
      // The barrel takes off whistling.
      tone({ wave: 'sine', freq: 2400, to: 900, dur: 0.6, vol: 0.05, at: 0.3 });
    },
    generic() {
      tone({ wave: 'pulse25', freq: 330, to: 1320, dur: 0.2, vol: 0.14 });
      noise({ dur: 0.1, vol: 0.1, filter: { type: 'highpass', freq: 3000 } });
    },
  };

  return {
    click, dump, pick, attach, detach, tick, buildComplete, ready, launch, impact, smash, breakOff, airborne, landed,
    nudge, nudgeDenied, stop, results, leaderboard, cameraMode, stretch, slowmo,
    gadget: (sound: GadgetSound): void => gadgets[sound](),
  };
}

// ------------------------------------------------------------------ rolling loop

export interface RollLoop {
  /** Speed in m/s; `airborne` swaps tyre rumble for wind. */
  set(speed: number, airborne: boolean): void;
  silence(): void;
}

/**
 * The continuous sounds of a run: tyre rumble that rises in pitch and
 * loudness with speed, a wheel rattle that ticks faster the faster you go,
 * and wind that takes over in the air.
 */
export function createRollLoop(e: Engine): RollLoop {
  const { ctx } = e;
  const source = ctx.createBufferSource();
  source.buffer = e.noiseBuffer;
  source.loop = true;

  const rumbleFilter = ctx.createBiquadFilter();
  rumbleFilter.type = 'bandpass';
  rumbleFilter.Q.value = 0.7;
  const rumbleGain = ctx.createGain();
  rumbleGain.gain.value = 0;
  source.connect(rumbleFilter).connect(rumbleGain).connect(e.sfxBus);

  const windFilter = ctx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.Q.value = 1.4;
  const windGain = ctx.createGain();
  windGain.gain.value = 0;
  source.connect(windFilter).connect(windGain).connect(e.sfxBus);

  // Rattle: a low pulse whose rate follows the wheels.
  const rattle = ctx.createOscillator();
  rattle.type = 'square';
  rattle.frequency.value = 4;
  const rattleDepth = ctx.createGain();
  rattleDepth.gain.value = 0;
  const rattleTone = ctx.createBiquadFilter();
  rattleTone.type = 'lowpass';
  rattleTone.frequency.value = 220;
  rattle.connect(rattleTone).connect(rattleDepth).connect(e.sfxBus);

  source.start();
  rattle.start();

  const glide = (param: AudioParam, value: number, time = 0.08): void => {
    param.setTargetAtTime(value, ctx.currentTime, time);
  };

  return {
    set(speed, airborne) {
      const s = Math.min(1, Math.max(0, speed) / 40);
      const ground = airborne ? 0 : 1;
      glide(rumbleFilter.frequency, 90 + s * 700);
      glide(rumbleGain.gain, ground * Math.min(0.45, Math.sqrt(s) * 0.5));
      glide(rattle.frequency, 3 + s * 34);
      glide(rattleDepth.gain, ground * Math.min(0.14, s * 0.4));
      glide(windFilter.frequency, 500 + s * 1800);
      glide(windGain.gain, s * s * (airborne ? 0.3 : 0.1), 0.15);
    },
    silence() {
      glide(rumbleGain.gain, 0, 0.1);
      glide(rattleDepth.gain, 0, 0.1);
      glide(windGain.gain, 0, 0.2);
    },
  };
}
