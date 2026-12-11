import type { Settings } from './contracts';

export const DEFAULT_SETTINGS: Settings = {
  playerName: 'Player',
  nudgeCount: 3,
  buildSeconds: 60,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  muted: false,
  cameraMode: 'follow',
  tiltSteer: true,
  tiltSensitivity: 1,
  quality: 'auto',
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
    cameraMode: r.cameraMode === 'directed' || r.cameraMode === 'free' ? r.cameraMode : 'follow',
    tiltSteer: r.tiltSteer !== false,
    tiltSensitivity: clamp(num(r.tiltSensitivity, d.tiltSensitivity), 0.25, 3),
    quality: r.quality === 'low' || r.quality === 'medium' || r.quality === 'high' ? r.quality : 'auto',
  };
}

export function loadSettings(): Settings {
  try {
    return sanitizeSettings(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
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
