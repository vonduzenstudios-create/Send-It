/**
 * A small speaker button with a pop-over: mute, music volume, effects volume.
 *
 * It lives in the audio area so sound can be adjusted on every screen, even
 * mid-run. It only reads and writes `settings.musicVolume`, `sfxVolume` and
 * `muted`, so any other settings screen showing the same values stays in
 * step. To take it over, hide `#audio-controls` and drive those settings
 * from your own controls.
 */
import type { GameContext } from '../core/contracts';

const CSS = `
#audio-controls { position: absolute; top: calc(8px + env(safe-area-inset-top, 0px)); right: 8px; z-index: 50;
  font: 13px ui-monospace, 'SF Mono', Menlo, Consolas, monospace; color: #fff; }
#audio-controls * { pointer-events: auto; touch-action: manipulation; }
#audio-controls .ac-toggle { display: block; margin-left: auto; width: 40px; height: 40px; border: 0; border-radius: 50%;
  background: rgba(29, 31, 41, 0.72); color: #fff; font-size: 18px; line-height: 40px; padding: 0; cursor: pointer; }
#audio-controls .ac-panel { margin-top: 6px; padding: 10px 12px; border-radius: 12px; background: #1d1f29; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
  display: grid; gap: 8px; min-width: 190px; }
#audio-controls .ac-panel[hidden] { display: none; }
#audio-controls label { display: grid; grid-template-columns: 64px 1fr; align-items: center; gap: 8px; }
#audio-controls input[type=range] { width: 100%; height: 28px; margin: 0; accent-color: #ffd23f; touch-action: none; }
#audio-controls .ac-mute { min-height: 36px; border: 0; border-radius: 8px; background: #2d3142; color: #fff; font: inherit; cursor: pointer; }
#audio-controls .ac-mute.on { background: #ef8354; }
`;

export function createAudioControls(ctx: GameContext): { dispose(): void } {
  if (typeof document === 'undefined' || !ctx.uiRoot) return { dispose() {} };
  const { game, bus } = ctx;

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);

  const root = document.createElement('div');
  root.id = 'audio-controls';
  root.innerHTML = `
    <button class="ac-toggle" type="button" aria-label="Sound settings" aria-expanded="false"></button>
    <div class="ac-panel" hidden>
      <label>Music <input type="range" min="0" max="100" step="5" data-key="musicVolume" aria-label="Music volume"></label>
      <label>Effects <input type="range" min="0" max="100" step="5" data-key="sfxVolume" aria-label="Effects volume"></label>
      <button class="ac-mute" type="button"></button>
    </div>`;
  ctx.uiRoot.append(root);

  const toggle = root.querySelector<HTMLButtonElement>('.ac-toggle')!;
  const panel = root.querySelector<HTMLDivElement>('.ac-panel')!;
  const mute = root.querySelector<HTMLButtonElement>('.ac-mute')!;
  const sliders = [...root.querySelectorAll<HTMLInputElement>('input[type=range]')];

  function render(): void {
    const { settings } = game;
    const silent = settings.muted || (settings.musicVolume === 0 && settings.sfxVolume === 0);
    toggle.textContent = silent ? '🔇' : '🔊';
    mute.textContent = settings.muted ? 'Muted: tap to unmute' : 'Mute all';
    mute.classList.toggle('on', settings.muted);
    for (const slider of sliders) {
      const value = String(Math.round(settings[slider.dataset.key as 'musicVolume' | 'sfxVolume'] * 100));
      // Don't fight the thumb while it is being dragged.
      if (document.activeElement !== slider) slider.value = value;
    }
  }

  function setOpen(open: boolean): void {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  }

  toggle.addEventListener('click', () => {
    setOpen(panel.hasAttribute('hidden'));
    bus.emit('ui:click', {});
  });
  mute.addEventListener('click', () => {
    game.updateSettings({ muted: !game.settings.muted });
    bus.emit('ui:click', {});
  });
  for (const slider of sliders) {
    slider.addEventListener('input', () => {
      game.updateSettings({ [slider.dataset.key as 'musicVolume' | 'sfxVolume']: Number(slider.value) / 100 });
    });
    // A blip on release, so the effects slider can be judged by ear.
    slider.addEventListener('change', () => {
      slider.blur();
      bus.emit('ui:click', {});
    });
  }
  // Tapping anywhere else closes the pop-over.
  const outside = (event: Event): void => {
    if (!panel.hasAttribute('hidden') && !root.contains(event.target as Node)) setOpen(false);
  };
  document.addEventListener('pointerdown', outside, true);
  const off = bus.on('settings:change', render);
  render();

  return {
    dispose() {
      off();
      document.removeEventListener('pointerdown', outside, true);
      root.remove();
      style.remove();
    },
  };
}
