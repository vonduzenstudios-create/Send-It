/**
 * The weathers a run can have, as plain numbers and colours. No three.js and
 * no browser in here, so it can be tested headless.
 *
 * Adding a weather: add its id to `WeatherKind`, a preset to `WEATHERS` and a
 * weight to `WEIGHTS`. Everything else follows.
 */
import type { WeatherKind } from '../core/contracts';
import { createRng } from '../core/rng';

export interface Weather {
  kind: WeatherKind;
  /** What the player may be told ("Golden hour"). */
  name: string;
  /** Sky straight up, at the horizon (also the fog colour), and below it. */
  zenith: number;
  horizon: number;
  below: number;
  sunColor: number;
  /** Direct light. About 3 is a bright noon. */
  sunIntensity: number;
  /** Degrees above the horizon, and degrees round from straight down the track. */
  sunElevation: number;
  sunAzimuth: number;
  /** How big and bright the sun's disc and its glow are drawn (0 hides it). */
  sunDisc: number;
  sunGlow: number;
  /** Light from the sky and bounced off the ground; this is what fills shadows. */
  ambientSky: number;
  ambientGround: number;
  ambientIntensity: number;
  /** Fog starts and is complete at these distances (metres). Keep `fogFar` at or under 330: the track is only built 340 m ahead. */
  fogNear: number;
  fogFar: number;
  /** 0 clear sky to 1 fully clouded. */
  cloudCover: number;
  cloudLight: number;
  cloudDark: number;
  /** 0..1 */
  stars: number;
  rain: number;
  snow: number;
  /** Sideways wind in m/s: leans the rain and drifts the snow and clouds. */
  wind: number;
  /** Lightning flashes a minute. */
  lightning: number;
  exposure: number;
  /** Darkening of the screen corners, 0..1. */
  vignette: number;
}

const BASE: Omit<Weather, 'kind' | 'name'> = {
  zenith: 0x1f6fd0,
  horizon: 0xa6d8f5,
  below: 0x8fbfdc,
  sunColor: 0xfff2dc,
  sunIntensity: 2.8,
  sunElevation: 50,
  sunAzimuth: 35,
  sunDisc: 1,
  sunGlow: 1,
  ambientSky: 0xd6ebff,
  ambientGround: 0x8f8468,
  ambientIntensity: 1.45,
  fogNear: 90,
  fogFar: 330,
  cloudCover: 0.35,
  cloudLight: 0xffffff,
  cloudDark: 0xb9c7d6,
  stars: 0,
  rain: 0,
  snow: 0,
  wind: 1,
  lightning: 0,
  exposure: 1,
  vignette: 0.28,
};

export const WEATHERS: Record<WeatherKind, Weather> = {
  clear: { ...BASE, kind: 'clear', name: 'Clear skies' },
  sunset: {
    ...BASE,
    kind: 'sunset',
    name: 'Golden hour',
    zenith: 0x33479e,
    horizon: 0xffb26e,
    below: 0xd98a66,
    sunColor: 0xff9d4d,
    sunIntensity: 2.9,
    sunElevation: 10,
    sunAzimuth: 8,
    sunDisc: 1.6,
    sunGlow: 2.2,
    ambientSky: 0xffc9a8,
    ambientGround: 0x5a4a5c,
    ambientIntensity: 1.25,
    fogNear: 70,
    fogFar: 310,
    cloudCover: 0.45,
    cloudLight: 0xffd2b0,
    cloudDark: 0x8a5a80,
    vignette: 0.36,
  },
  overcast: {
    ...BASE,
    kind: 'overcast',
    name: 'Overcast',
    zenith: 0x8795a5,
    horizon: 0xc6ced6,
    below: 0xaab3bc,
    sunColor: 0xeef2f7,
    sunIntensity: 0.9,
    sunElevation: 58,
    sunDisc: 0,
    sunGlow: 0.25,
    ambientSky: 0xe2e9f1,
    ambientGround: 0x6f6b66,
    ambientIntensity: 1.9,
    fogNear: 60,
    fogFar: 280,
    cloudCover: 1,
    cloudLight: 0xd8dee5,
    cloudDark: 0x8e99a6,
    wind: 2,
  },
  rain: {
    ...BASE,
    kind: 'rain',
    name: 'Rain',
    zenith: 0x5b6978,
    horizon: 0x9ba7b1,
    below: 0x808c96,
    sunColor: 0xdfe6ee,
    sunIntensity: 0.55,
    sunElevation: 55,
    sunDisc: 0,
    sunGlow: 0.1,
    ambientSky: 0xcfd9e3,
    ambientGround: 0x5c5d60,
    ambientIntensity: 1.75,
    fogNear: 35,
    fogFar: 210,
    cloudCover: 1,
    cloudLight: 0xaab4be,
    cloudDark: 0x66717d,
    rain: 0.75,
    wind: 3,
    vignette: 0.38,
  },
  storm: {
    ...BASE,
    kind: 'storm',
    name: 'Thunderstorm',
    zenith: 0x2b333f,
    horizon: 0x5f6a75,
    below: 0x4a545e,
    sunColor: 0xc9d6e6,
    sunIntensity: 0.35,
    sunElevation: 60,
    sunDisc: 0,
    sunGlow: 0,
    ambientSky: 0xa9b8cb,
    ambientGround: 0x45484f,
    ambientIntensity: 1.55,
    fogNear: 30,
    fogFar: 180,
    cloudCover: 1,
    cloudLight: 0x7b8794,
    cloudDark: 0x333b46,
    rain: 1,
    wind: 7,
    lightning: 9,
    exposure: 1.05,
    vignette: 0.46,
  },
  snow: {
    ...BASE,
    kind: 'snow',
    name: 'Snowfall',
    zenith: 0xa7b5c6,
    horizon: 0xe6edf3,
    below: 0xd3dce5,
    sunColor: 0xf4f7ff,
    sunIntensity: 1.1,
    sunElevation: 28,
    sunDisc: 0.6,
    sunGlow: 0.5,
    ambientSky: 0xffffff,
    ambientGround: 0xa9b6c8,
    ambientIntensity: 1.8,
    fogNear: 30,
    fogFar: 200,
    cloudCover: 0.95,
    cloudLight: 0xf2f5f9,
    cloudDark: 0xb4c0cd,
    snow: 1,
    wind: 1.6,
    vignette: 0.22,
  },
  mist: {
    ...BASE,
    kind: 'mist',
    name: 'Misty morning',
    zenith: 0x9cc2d9,
    horizon: 0xece6d6,
    below: 0xd9d3c4,
    sunColor: 0xffe6bd,
    sunIntensity: 1.9,
    sunElevation: 20,
    sunAzimuth: -30,
    sunDisc: 1.3,
    sunGlow: 2.4,
    ambientSky: 0xf1ecdf,
    ambientGround: 0x7d7566,
    ambientIntensity: 1.35,
    fogNear: 12,
    fogFar: 135,
    cloudCover: 0.2,
    cloudLight: 0xfff6e6,
    cloudDark: 0xcfc6b6,
    wind: 0.4,
    vignette: 0.24,
  },
  dusk: {
    ...BASE,
    kind: 'dusk',
    name: 'Moonrise',
    zenith: 0x121838,
    horizon: 0x7b5c90,
    below: 0x4a3c66,
    sunColor: 0xb4c2ff,
    sunIntensity: 1.5,
    sunElevation: 34,
    sunAzimuth: -40,
    sunDisc: 0.8,
    sunGlow: 0.35,
    ambientSky: 0x7f8bd0,
    ambientGround: 0x38324f,
    ambientIntensity: 1.5,
    fogNear: 60,
    fogFar: 300,
    cloudCover: 0.3,
    cloudLight: 0x9a86b8,
    cloudDark: 0x3a3560,
    stars: 1,
    wind: 0.8,
    exposure: 1.1,
    vignette: 0.42,
  },
};

/** How often each weather turns up. */
const WEIGHTS: Record<WeatherKind, number> = {
  clear: 28,
  sunset: 16,
  overcast: 9,
  rain: 12,
  storm: 7,
  snow: 10,
  mist: 8,
  dusk: 10,
};

/** What the track's theme (if the track has one) allows. A weight of 0 rules a weather out. */
const THEME_BIAS: Record<string, Partial<Record<WeatherKind, number>>> = {
  snow: { snow: 6, overcast: 2, rain: 0, storm: 0, mist: 1.5 },
  desert: { snow: 0, rain: 0, storm: 0.3, mist: 0.3, clear: 1.5, sunset: 2 },
};

export const WEATHER_KINDS = Object.keys(WEATHERS) as WeatherKind[];

/**
 * The weather of a run: a pure function of the track seed (and the track's
 * theme, when it has one), so a retry or a leaderboard test drive gets the
 * same sky. The sun is turned a little differently on every track.
 */
export function weatherFor(seed: number, theme?: string): Weather {
  const rng = createRng(seed).fork('weather');
  const bias = (theme && THEME_BIAS[theme]) || {};
  const weights = WEATHER_KINDS.map((kind) => WEIGHTS[kind] * (bias[kind] ?? 1));
  let roll = rng.next() * weights.reduce((a, b) => a + b, 0);
  let kind: WeatherKind = 'clear';
  for (let i = 0; i < WEATHER_KINDS.length; i++) {
    roll -= weights[i]!;
    if (roll < 0) {
      kind = WEATHER_KINDS[i]!;
      break;
    }
  }
  const base = WEATHERS[kind];
  const side = rng.chance() ? 1 : -1;
  return {
    ...base,
    sunAzimuth: side * base.sunAzimuth + rng.range(-18, 18),
    sunElevation: base.sunElevation * rng.range(0.9, 1.12),
    cloudCover: Math.min(1, base.cloudCover * rng.range(0.75, 1.25)),
    wind: base.wind * side * rng.range(0.7, 1.3),
  };
}
