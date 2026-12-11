import { createRng } from '../core/rng';

/**
 * PLACEHOLDER track shape: straight slabs, alternating steep and nearly
 * flat, with the steep parts getting gentler with distance so every run
 * eventually ends. Pure maths (no Three.js, no physics) so it can be tested.
 */
export const SEGMENT_LENGTH = 40;
/** The surface continues this far behind the start line, so the vehicle has something to sit on. */
export const START_RUNUP = 8;

export interface Segment {
  index: number;
  /** z where the segment starts. */
  z0: number;
  /** Surface height at z0. */
  y0: number;
  /** Downhill slope in radians, >= 0. */
  slope: number;
  steep: boolean;
}

export interface Profile {
  segment(index: number): Segment;
  heightAt(z: number): number;
  slopeAt(z: number): number;
}

export function createProfile(seed: number): Profile {
  const root = createRng(seed).fork('profile');
  const segments: Segment[] = [];

  const slopeFor = (index: number): { slope: number; steep: boolean } => {
    const rng = root.fork(`segment-${index}`);
    const steep = index % 2 === 0;
    if (!steep) return { slope: rng.range(0, 0.02), steep };
    // Steep parts fade out: about 26 degrees at the top, half that every ~500 m.
    const fade = Math.pow(0.5, (index * SEGMENT_LENGTH) / 500);
    return { slope: (index === 0 ? 0.45 : rng.range(0.3, 0.5)) * fade, steep };
  };

  const segment = (index: number): Segment => {
    const wanted = Math.max(0, Math.floor(index));
    while (segments.length <= wanted) {
      const i = segments.length;
      const previous = segments[i - 1];
      const y0 = previous ? previous.y0 - Math.tan(previous.slope) * SEGMENT_LENGTH : 0;
      segments.push({ index: i, z0: i * SEGMENT_LENGTH, y0, ...slopeFor(i) });
    }
    return segments[wanted] as Segment;
  };

  const at = (z: number): Segment => segment(Math.floor(Math.max(0, z) / SEGMENT_LENGTH));

  return {
    segment,
    // Behind the start line the first slope simply continues upward.
    heightAt: (z) => {
      const s = at(z);
      return s.y0 - Math.tan(s.slope) * (z - s.z0);
    },
    slopeAt: (z) => at(z).slope,
  };
}
