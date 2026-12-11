import { describe, expect, it } from 'vitest';
import { WEATHER_KINDS, WEATHERS, weatherFor } from '../src/atmosphere/weather';
import { sanitizeSettings } from '../src/core/settings';

describe('weather', () => {
  it('is a pure function of the track seed', () => {
    for (let seed = 1; seed < 50; seed++) expect(weatherFor(seed)).toEqual(weatherFor(seed));
  });

  it('turns up every kind over many seeds, fair weather most often', () => {
    const counts = new Map<string, number>();
    for (let seed = 0; seed < 2000; seed++) {
      const { kind } = weatherFor(seed * 7919 + 13);
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    for (const kind of WEATHER_KINDS) expect(counts.get(kind) ?? 0).toBeGreaterThan(40);
    expect(Math.max(...counts.values())).toBe(counts.get('clear'));
  });

  it('never fogs out less than the track that is built, and stays bright enough to play', () => {
    for (let seed = 0; seed < 300; seed++) {
      const w = weatherFor(seed);
      expect(w.fogFar).toBeLessThanOrEqual(330);
      expect(w.fogNear).toBeLessThan(w.fogFar);
      expect(w.fogFar).toBeGreaterThanOrEqual(120);
      // Direct plus fill light: enough to read the track in any weather.
      expect(w.sunIntensity + w.ambientIntensity).toBeGreaterThan(1.8);
      expect(w.sunElevation).toBeGreaterThan(5);
      expect(w.cloudCover).toBeLessThanOrEqual(1);
    }
  });

  it('follows the track theme when there is one', () => {
    let snowOnSnow = 0;
    for (let seed = 0; seed < 400; seed++) {
      const desert = weatherFor(seed, 'desert');
      expect(desert.snow).toBe(0);
      expect(desert.kind).not.toBe('rain');
      const snowy = weatherFor(seed, 'snow');
      expect(snowy.rain).toBe(0);
      if (snowy.kind === 'snow') snowOnSnow++;
      // A theme nobody has heard of changes nothing.
      expect(weatherFor(seed, 'moon')).toEqual(weatherFor(seed));
    }
    expect(snowOnSnow).toBeGreaterThan(120);
  });

  it('names every preset after its key', () => {
    for (const kind of WEATHER_KINDS) expect(WEATHERS[kind].kind).toBe(kind);
  });
});

describe('quality setting', () => {
  it('defaults to auto and rejects nonsense', () => {
    expect(sanitizeSettings({}).quality).toBe('auto');
    expect(sanitizeSettings({ quality: 'ultra' }).quality).toBe('auto');
    expect(sanitizeSettings({ quality: 'low' }).quality).toBe('low');
  });
});
