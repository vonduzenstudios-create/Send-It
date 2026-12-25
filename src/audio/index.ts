/**
 * AUDIO AREA: chiptune music and synthesised sound effects, all WebAudio.
 * No audio files: every sound is built from oscillators and noise.
 *
 *   engine.ts    the AudioContext, buses, and the two primitive voices
 *   songs.ts     the tunes, as text, compiled to step data
 *   music.ts     the sequencer that plays them
 *   sfx.ts       every sound effect and the rolling loop
 *   controls.ts  the speaker button (mute and two volume sliders)
 *
 * This file is the only part that knows about the game: it listens to the
 * event bus and decides what to play. Audio imports nothing from other areas.
 */
import type { AudioModule, GameContext, GameState } from '../core/contracts';
import { createAudioControls } from './controls';
import { audioContextCtor, createEngine, type Engine } from './engine';
import { createMusic, type Music } from './music';
import type { SongName } from './songs';
import { createRollLoop, createSfx, gadgetSound, guessMaterial, MATERIALS, type GadgetSound, type Material, type RollLoop, type Sfx } from './sfx';

/** Seconds a gadget sound must wait before it may play again. Looping gadgets get longer. */
const GADGET_COOLDOWN: Partial<Record<GadgetSound, number>> = { conveyor: 0.4, fan: 0.6, slick: 0.45, geyser: 0.6 };
const BIG_BANGS: readonly GadgetSound[] = ['dynamite', 'propane', 'cannon'];
/** Metres: a run past this gets the prouder results fanfare. */
const FAR = 300;

export function createAudio(ctx: GameContext): AudioModule {
  const { bus, game } = ctx;

  let engine: Engine | null = null;
  let music: Music | null = null;
  let sfx: Sfx | null = null;
  let roll: RollLoop | null = null;

  let state: GameState = game.state;
  let launched = false;
  let fast = false;
  let buildSeconds = game.settings.buildSeconds;
  let frameMaterial: Material = 'ground';
  let lastImpact = 0;
  let lastSmash = 0;
  let nextBreak = 0;
  let resultsTimer: ReturnType<typeof setTimeout> | null = null;
  let slowTimer: ReturnType<typeof setTimeout> | null = null;
  const gadgetLast = new Map<GadgetSound, number>();

  const songFor = (s: GameState): SongName => (s === 'results' ? 'results' : s);

  function applyLevels(): void {
    const { musicVolume, sfxVolume, muted } = game.settings;
    engine?.setLevels({ music: musicVolume, sfx: sfxVolume, muted });
  }

  /** Runs `play` only once sound is unlocked and audible. */
  function fx(play: (sfx: Sfx, engine: Engine) => void): void {
    if (!engine || !sfx || engine.ctx.state !== 'running') return;
    play(sfx, engine);
  }

  // ---------------------------------------------------------------- unlocking

  function unlock(): void {
    if (!engine) {
      const Ctor = audioContextCtor();
      if (!Ctor) return;
      try {
        engine = createEngine(Ctor);
      } catch (error) {
        console.warn('[audio] could not start WebAudio', error);
        return;
      }
      music = createMusic(engine);
      sfx = createSfx(engine);
      roll = createRollLoop(engine);
      applyLevels();
      // iOS: play through the ringer switch like a game, where supported.
      const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
      if (session) {
        try {
          session.type = 'playback';
        } catch {
          // Older Safari: the silent switch mutes us. Nothing to do.
        }
      }
      // iOS only starts the clock once a source has played inside the gesture.
      const blank = engine.ctx.createBufferSource();
      blank.buffer = engine.ctx.createBuffer(1, 1, engine.ctx.sampleRate);
      blank.connect(engine.ctx.destination);
      blank.start();
      music.setIntensity(state === 'run' ? 0 : 0.6);
      music.play(songFor(state));
    }
    if (engine.ctx.state !== 'running' && !hidden()) void engine.ctx.resume().catch(() => {});
  }

  const hidden = (): boolean => typeof document !== 'undefined' && document.visibilityState === 'hidden';

  // Core calls unlock() on the first tap. Phones can also re-lock audio later
  // (a call, the app switcher), so every later gesture checks again.
  const gestures = ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const;
  const onGesture = (): void => unlock();
  const onVisibility = (): void => {
    if (!engine) return;
    if (hidden()) void engine.ctx.suspend().catch(() => {});
    else void engine.ctx.resume().catch(() => {});
  };
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    for (const name of gestures) window.addEventListener(name, onGesture, { capture: true, passive: true });
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
  }

  const controls = createAudioControls(ctx);

  // ---------------------------------------------------------------- events

  const offs = [
    bus.on('settings:change', applyLevels),

    bus.on('state:change', ({ to }) => {
      state = to;
      if (resultsTimer !== null) clearTimeout(resultsTimer);
      resultsTimer = null;
      if (to !== 'run') roll?.silence();
      if (to === 'results') {
        // Let the "it stopped" sound finish, then fanfare, then the results tune.
        music?.play(null);
        const far = (game.run?.result?.distance ?? 0) >= FAR;
        resultsTimer = setTimeout(() => {
          fx((s) => s.results(far));
          resultsTimer = setTimeout(() => {
            music?.setIntensity(0.6);
            music?.play('results');
          }, far ? 1100 : 700);
        }, 1500);
        return;
      }
      music?.setIntensity(to === 'run' ? 0 : 0.6);
      music?.play(songFor(to));
    }),

    bus.on('ui:click', () => fx((s) => s.click())),
    bus.on('camera:mode', () => fx((s) => s.cameraMode())),

    // Build phase.
    bus.on('build:start', ({ seconds }) => {
      buildSeconds = Math.max(1, seconds);
      music?.setTempoScale(1);
      music?.setIntensity(0.6);
      fx((s) => s.dump());
      music?.duck(1.4);
    }),
    bus.on('build:tick', ({ remaining }) => {
      // The second half of the timer winds the tempo up; the last quarter adds the sparkle channel.
      const used = 1 - remaining / buildSeconds;
      music?.setTempoScale(1 + Math.max(0, used - 0.5) * 0.5 + (remaining <= 10 ? 0.08 : 0));
      music?.setIntensity(used >= 0.75 || remaining <= 10 ? 1 : 0.6);
      if (remaining > 0 && remaining <= 10) fx((s) => s.tick(remaining));
    }),
    // The second truckload pours a beat after it is called in, once the truck has backed up.
    bus.on('build:refill', () => {
      setTimeout(() => fx((s) => s.dump()), 900);
    }),
    // Each later dump (wheels, planks, junk) pours once its truck has backed up.
    bus.on('ui:dump', () => {
      setTimeout(() => fx((s) => s.dump()), 1000);
    }),
    bus.on('build:pick', ({ kind }) => fx((s) => s.pick(kind))),
    bus.on('build:attach', ({ count }) => fx((s) => s.attach(count))),
    bus.on('build:detach', () => fx((s) => s.detach())),
    bus.on('build:complete', ({ timedOut }) => fx((s) => s.buildComplete(timedOut))),

    // The run.
    bus.on('run:ready', ({ build }) => {
      launched = false;
      fast = false;
      frameMaterial = guessMaterial(build.frame);
      music?.setIntensity(0);
      music?.play('run');
      fx((s) => s.ready());
    }),
    bus.on('run:launch', () => {
      launched = true;
      music?.setIntensity(0.6);
      fx((s) => s.launch());
    }),
    bus.on('run:progress', ({ speed, airborne }) => {
      if (!launched) return;
      roll?.set(speed, airborne);
      // Hysteresis, so the sparkle channel doesn't flicker around one speed.
      if (!fast && speed > 22) fast = true;
      else if (fast && speed < 15) fast = false;
      music?.setIntensity(fast ? 1 : 0.6);
    }),
    bus.on('run:end', () => {
      launched = false;
      roll?.silence();
      fx((s) => s.stop());
    }),
    bus.on('vehicle:impact', ({ strength, material }) => {
      if (strength < 0.08) return;
      fx((s, e) => {
        const now = e.now();
        // Contacts arrive in bursts; let only hard ones through quickly.
        if (now - lastImpact < (strength > 0.6 ? 0.05 : 0.11)) return;
        lastImpact = now;
        const known = MATERIALS.includes(material as Material) ? (material as Material) : frameMaterial;
        s.impact(known, strength);
      });
    }),
    bus.on('smash:score', ({ material, multiplier, shout }) => {
      fx((s, e) => {
        const now = e.now();
        if (!shout && now - lastSmash < 0.045) return;
        lastSmash = now;
        s.smash(material, multiplier, Boolean(shout));
      });
    }),
    bus.on('vehicle:break', ({ material, mass }) => {
      fx((s, e) => {
        // A crash can shed several pieces in one step: fan them out so each is heard.
        const now = e.now();
        nextBreak = Math.max(nextBreak + 0.07, now);
        if (nextBreak - now > 0.5) return;
        const known = MATERIALS.includes(material as Material) ? (material as Material) : frameMaterial;
        s.breakOff(known, mass, nextBreak - now);
      });
    }),
    bus.on('vehicle:airborne', () => {
      if (launched) fx((s) => s.airborne());
    }),
    bus.on('vehicle:landed', ({ airTime }) => {
      if (launched && airTime > 0.15) fx((s) => s.landed(frameMaterial, airTime));
    }),
    bus.on('gadget:trigger', ({ kind }) => {
      fx((s, e) => {
        const sound = gadgetSound(kind);
        const now = e.now();
        if (now - (gadgetLast.get(sound) ?? -10) < (GADGET_COOLDOWN[sound] ?? 0.12)) return;
        gadgetLast.set(sound, now);
        s.gadget(sound);
        if (BIG_BANGS.includes(sound)) music?.duck(0.5);
      });
    }),
    bus.on('gadget:catch', ({ seconds }) => fx((s) => s.stretch(seconds))),
    bus.on('time:slowmo', ({ seconds }) => {
      // The music drags to half tempo and dips while time is slow.
      music?.setTempoScale(0.5);
      music?.duck(seconds);
      fx((s) => s.slowmo(seconds));
      if (slowTimer) clearTimeout(slowTimer);
      slowTimer = setTimeout(() => {
        slowTimer = null;
        music?.setTempoScale(1);
      }, seconds * 1000 + 400);
    }),
    bus.on('nudge:used', ({ remaining }) => fx((s) => s.nudge(remaining))),
    bus.on('nudge:denied', () => fx((s) => s.nudgeDenied())),

    bus.on('leaderboard:submit', ({ rank }) => fx((s) => s.leaderboard(rank))),
  ];

  return {
    unlock,
    update() {
      music?.update();
    },
    dispose() {
      for (const off of offs) off();
      controls.dispose();
      if (resultsTimer !== null) clearTimeout(resultsTimer);
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        for (const name of gestures) window.removeEventListener(name, onGesture, { capture: true });
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      }
      music?.play(null);
      void engine?.ctx.close().catch(() => {});
      engine = null;
    },
  };
}
