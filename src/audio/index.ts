/**
 * AUDIO AREA: chiptune music and synthesised sound effects, all WebAudio.
 *
 * PLACEHOLDER implementation: one square-wave blip per event and no music.
 * It shows the pattern: audio imports nothing from other areas and only
 * listens to the event bus. Keep `createAudio` and the `AudioModule` contract.
 */
import type { AudioModule, GameContext } from '../core/contracts';

export function createAudio(ctx: GameContext): AudioModule {
  let audio: AudioContext | null = null;

  function blip(frequency: number, seconds = 0.08, slideTo = frequency): void {
    const volume = ctx.game.settings.sfxVolume;
    if (!audio || volume <= 0) return;
    const now = audio.currentTime;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'square';
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(slideTo, now + seconds);
    gain.gain.setValueAtTime(0.15 * volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(now);
    oscillator.stop(now + seconds);
  }

  const { bus } = ctx;
  bus.on('ui:click', () => blip(660, 0.04));
  bus.on('build:pick', () => blip(440, 0.06, 660));
  bus.on('build:attach', () => blip(300, 0.06, 200));
  bus.on('run:launch', () => blip(220, 0.3, 880));
  bus.on('gadget:trigger', () => blip(330, 0.25, 1320));
  bus.on('nudge:used', () => blip(880, 0.12, 440));
  bus.on('nudge:denied', () => blip(110, 0.1));
  bus.on('vehicle:impact', ({ strength }) => blip(80 + strength * 80, 0.05 + strength * 0.1, 50));
  bus.on('run:end', () => blip(523, 0.4, 262));

  return {
    unlock() {
      if (audio) return;
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      audio = new Ctor();
      void audio.resume();
    },
  };
}
