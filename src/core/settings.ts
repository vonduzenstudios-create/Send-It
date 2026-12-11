import type { Settings } from './contracts';

export const DEFAULT_SETTINGS: Settings = {
  playerName: 'Player',
  nudgeCount: 3,
  buildSeconds: 90,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  muted: false,
  cameraMode: 'follow',
  tiltSteer: true,
  tiltSensitivity: 1,
  quality: 'auto',
  rider: 'random',
};

const KEY = 'send-it:settings:v1';

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** Forces any object into a valid Settings, falling back to defaults field by field. */
export function sanitizeSettings(raw: unknown): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof Settings, unknown>>;
  const num = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const d = DEFAULT_SETTINGS;
  return {
    playerName: typeof r.playerName === 'string' && r.playerName.trim() ? r.playerName.trim().slice(0, 16) : d.playerName,
    nudgeCount: Math.round(clamp(num(r.nudgeCount, d.nudgeCount), 0, 9)),
    buildSeconds: Math.round(clamp(num(r.buildSeconds, d.buildSeconds), 10, 300)),
    musicVolume: clamp(num(r.musicVolume, d.musicVolume), 0, 1),
    sfxVolume: clamp(num(r.sfxVolume, d.sfxVolume), 0, 1),
    muted: r.muted === true,
    cameraMode: r.cameraMode === 'directed' ? 'directed' : 'follow',
    tiltSteer: r.tiltSteer !== false,
    tiltSensitivity: clamp(num(r.tiltSensitivity, d.tiltSensitivity), 0.25, 3),
    quality: r.quality === 'low' || r.quality === 'medium' || r.quality === 'high' ? r.quality : 'auto',
    rider: typeof r.rider === 'string' && /^[a-z0-9-]{1,32}$/.test(r.rider) ? r.rider : d.rider,
  };
}

/**
 * Set once a saved camera mode has been put back to Follow. Until 2026-12-11 the
 * HUD camera button saved whatever mode it was cycled to; now it does not, and
 * runs start in the Settings "Starting camera" (Follow unless chosen there).
 */
const CAMERA_MIGRATED = 'send-it:settings:camera-follow';

/** Set once a saved 60 s build timer (the old default) has been moved up to the new one. */
const TIMER_MIGRATED = 'send-it:settings:timer90';

export function loadSettings(): Settings {
  try {
    const settings = sanitizeSettings(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
    // The default went from 60 to 90 s (2026-12-11): a saved 60 was almost surely the old default.
    if (!localStorage.getItem(TIMER_MIGRATED)) {
      localStorage.setItem(TIMER_MIGRATED, '1');
      if (settings.buildSeconds === 60) {
        settings.buildSeconds = DEFAULT_SETTINGS.buildSeconds;
        saveSettings(settings);
      }
    }
    if (!localStorage.getItem(CAMERA_MIGRATED)) {
      localStorage.setItem(CAMERA_MIGRATED, '1');
      if (settings.cameraMode !== 'follow') {
        settings.cameraMode = 'follow';
        saveSettings(settings);
      }
    }
    return settings;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private browsing or a full disk: settings just won't persist.
  }
}
