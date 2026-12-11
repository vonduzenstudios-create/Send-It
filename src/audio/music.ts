/**
 * Plays the compiled songs from songs.ts: four chiptune channels (lead
 * pulse, arpeggio pulse, triangle bass, noise drums) plus a sparkle channel,
 * scheduled a little ahead of the audio clock so timing stays tight even
 * when frames are dropped. Songs loop seamlessly because the step counter
 * simply wraps.
 */
import type { Engine } from './engine';
import { midiToHz, SONGS, type CompiledSong, type Note, type SongName } from './songs';

export interface Music {
  /** Cross-fades to a song (or to silence with null). Restarts only if it is a different song. */
  play(name: SongName | null): void;
  /** 0..1. Low: lead held back (see `leadAt`). 1: the sparkle channel joins in. */
  setIntensity(value: number): void;
  /** Multiplies the song's tempo, e.g. 1.25 for the last seconds of a build. */
  setTempoScale(scale: number): void;
  /** Briefly dips the music under a big sound effect. */
  duck(seconds: number): void;
  /** Call every frame; schedules whatever falls inside the look-ahead window. */
  update(): void;
  readonly current: SongName | null;
}

const LOOKAHEAD = 0.18;
const FADE = 0.25;

export function createMusic(engine: Engine): Music {
  const { ctx } = engine;
  // Ducking sits on its own node so it never fights the volume slider.
  const duckGain = ctx.createGain();
  duckGain.connect(engine.musicBus);

  let song: CompiledSong | null = null;
  let songGain: GainNode | null = null;
  let step = 0;
  let nextTime = 0;
  let intensity = 1;
  let tempoScale = 1;
  // Hidden tabs stop calling update(); a timer keeps the queue topped up when
  // frames are merely slow.
  let timer: ReturnType<typeof setInterval> | null = null;

  function playNote(note: Note, when: number, stepSeconds: number, channel: 'lead' | 'arp' | 'bass' | 'extra'): void {
    if (!song || !songGain) return;
    const dur = note.len * stepSeconds;
    const freq = midiToHz(note.midi);
    if (channel === 'lead') {
      engine.tone({
        wave: song.leadWave, freq, dur: dur * 0.95, vol: 0.16, hold: 0.7, when, bus: songGain,
        vibrato: note.len >= 4 ? { rate: 6, depth: freq * 0.006 } : undefined,
      });
    } else if (channel === 'arp') {
      engine.tone({ wave: 'pulse12', freq, dur: dur * 0.9, vol: 0.07, hold: 0.2, when, bus: songGain });
    } else if (channel === 'extra') {
      engine.tone({ wave: 'pulse25', freq, dur: dur * 0.8, vol: 0.035, when, bus: songGain });
    } else {
      engine.tone({ wave: 'triangle', freq, dur: dur * 0.95, vol: 0.3, hold: 0.8, when, bus: songGain });
    }
  }

  function playDrum(kind: string, when: number): void {
    if (!songGain) return;
    if (kind === 'k') {
      engine.tone({ wave: 'triangle', freq: 150, to: 42, dur: 0.11, vol: 0.4, when, bus: songGain });
      engine.noise({ dur: 0.03, vol: 0.1, rate: 0.4, when, bus: songGain });
    } else if (kind === 's') {
      engine.noise({ dur: 0.12, vol: 0.2, rate: 0.9, filter: { type: 'bandpass', freq: 1800, q: 0.5 }, when, bus: songGain });
      engine.tone({ wave: 'triangle', freq: 220, to: 140, dur: 0.05, vol: 0.12, when, bus: songGain });
    } else if (kind === 'h') {
      engine.noise({ dur: 0.035, vol: 0.07, filter: { type: 'highpass', freq: 7000 }, when, bus: songGain });
    } else if (kind === 'o') {
      engine.noise({ dur: 0.16, vol: 0.07, filter: { type: 'highpass', freq: 6000 }, when, bus: songGain });
    }
  }

  function scheduleStep(index: number, when: number, stepSeconds: number): void {
    if (!song) return;
    const quiet = intensity < song.leadAt;
    const lead = song.lead[index];
    if (lead && !quiet) playNote(lead, when, stepSeconds, 'lead');
    const arp = song.arp[index];
    if (arp && !quiet) playNote(arp, when, stepSeconds, 'arp');
    const bass = song.bass[index];
    if (bass) playNote(bass, when, stepSeconds, 'bass');
    const extra = song.extra[index];
    if (extra && intensity >= 1) playNote(extra, when, stepSeconds, 'extra');
    const drum = song.drums[index]!;
    if (drum !== '.' && !(quiet && drum === 's')) playDrum(drum, when);
    // Full intensity fills the gaps with extra hats.
    else if (drum === '.' && intensity >= 1 && index % 2 === 1) playDrum('h', when);
  }

  function pump(): void {
    if (!song || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // After a suspend (tab hidden, phone call) pick up from now instead of
    // machine-gunning every missed step.
    if (nextTime < now - 0.05) nextTime = now + 0.03;
    while (nextTime < now + LOOKAHEAD) {
      const stepSeconds = 60 / (song.bpm * tempoScale) / 4;
      scheduleStep(step, nextTime, stepSeconds);
      step = (step + 1) % song.steps;
      nextTime += stepSeconds;
    }
  }

  function fadeOut(): void {
    if (!songGain) return;
    const old = songGain;
    const t = ctx.currentTime;
    old.gain.cancelScheduledValues(t);
    old.gain.setValueAtTime(old.gain.value, t);
    old.gain.linearRampToValueAtTime(0, t + FADE);
    setTimeout(() => old.disconnect(), (FADE + LOOKAHEAD + 1.5) * 1000);
    songGain = null;
  }

  return {
    get current() {
      return song?.name ?? null;
    },
    play(name) {
      if ((song?.name ?? null) === name) return;
      fadeOut();
      song = name ? SONGS[name] : null;
      tempoScale = 1;
      if (!song) {
        if (timer !== null) clearInterval(timer);
        timer = null;
        return;
      }
      songGain = ctx.createGain();
      songGain.gain.setValueAtTime(0, ctx.currentTime);
      songGain.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.05);
      songGain.connect(duckGain);
      step = 0;
      nextTime = ctx.currentTime + 0.08;
      timer ??= setInterval(pump, 50);
      pump();
    },
    setIntensity(value) {
      intensity = value;
    },
    setTempoScale(scale) {
      tempoScale = Math.min(2, Math.max(0.5, scale));
    },
    duck(seconds) {
      const t = ctx.currentTime;
      duckGain.gain.cancelScheduledValues(t);
      duckGain.gain.setTargetAtTime(0.35, t, 0.01);
      duckGain.gain.setTargetAtTime(1, t + seconds, 0.15);
    },
    update: pump,
  };
}
