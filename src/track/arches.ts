/**
 * The arches over the track: the start, and a marker every 250 m. Each
 * theme builds its own: striped toy posts, a motorway gantry, a farm gate, a
 * ranch gate, snowy logs. Looks only: the posts stand outside the walls.
 */
import type * as THREE from 'three';
import { glow, Sculpt } from './sculpt';
import type { TrackThemeId } from '../core/contracts';

/** Half the gap between the posts, the height of the board's middle, and the board itself. */
export const ARCH = { half: 7.1, boardY: 9.6, boardWidth: 9.6, boardHeight: 2.6 };

function bunting(s: Sculpt, y: number, colors: readonly number[]): void {
  const flags = 17;
  for (let i = 0; i < flags; i++) {
    const t = (i + 0.5) / flags;
    s.tube(0, 0.34, 0.75, 3, [(t - 0.5) * ARCH.half * 1.9, y - 0.9 * 4 * t * (1 - t) * 0.6, -0.1], colors[i % colors.length]!, { rot: [Math.PI, 0, 0] });
  }
}

const DRAW: Record<TrackThemeId, (s: Sculpt) => void> = {
  toy(s) {
    const colors = [0xe8493f, 0xffd23f, 0x2f8fd8, 0x57b85a];
    for (const side of [-1, 1]) {
      s.tube(1.05, 1.15, 0.7, 14, [side * ARCH.half, -5, 0], 0xf2cf94);
      for (let i = 0; i < 16; i++) s.tube(0.55, 0.55, 1, 12, [side * ARCH.half, -4.6 + i, 0], i % 2 ? 0xffffff : 0xe8493f);
      s.blob(0.95, [side * ARCH.half, 11.9, 0], 0xffd23f, { lump: 0, detail: 2 });
    }
    s.box([ARCH.half * 2, 0.5, 0.5], [0, 11.1, 0], 0x2f8fd8).box([ARCH.half * 2, 0.5, 0.5], [0, 7.6, 0], 0x2f8fd8);
    bunting(s, 7.6, colors);
  },
  paved(s) {
    const steel = [0x6f7885, 0xb5bcc6] as const;
    for (const side of [-1, 1]) {
      for (const z of [-0.5, 0.5]) s.box([0.3, 13.4, 0.3], [side * ARCH.half, -2, z], steel);
      for (let i = 0; i < 9; i++) s.box([0.12, 1.75, 0.12], [side * ARCH.half, -1.5 + i * 1.3, i % 2 ? 0.5 : -0.5], steel, { rot: [i % 2 ? -0.62 : 0.62, 0, 0] });
      s.box([1.2, 1.6, 1.8], [side * ARCH.half, -1.6, 0], [0x8d8a82, 0xc4c0b6]);
    }
    for (const y of [7.7, 11]) for (const z of [-0.5, 0.5]) s.box([ARCH.half * 2 + 0.3, 0.24, 0.24], [0, y, z], steel);
    for (let i = 0; i < 12; i++) s.box([0.13, 3.5, 0.13], [i * 1.28 - 7 - (i % 2 ? 0 : 0.0) + (i % 2 ? 1.2 : 0), 7.8, 0.5], steel, { rot: [0, 0, i % 2 ? 0.36 : -0.36] });
    for (const x of [-6, 6]) for (const [k, color] of [0xff4d4d, 0xffc23d, 0x53d86a].entries()) s.box([0.62, 0.62, 0.3], [x, 8.35 + k * 0.68, -0.7], 0x24262d).blob(0.22, [x, 8.66 + k * 0.68, -0.88], k === 2 ? glow(color, 2) : color, { lump: 0 });
  },
  dirt(s) {
    const wood = [0x6b4a30, 0xb08a5e] as const;
    for (const side of [-1, 1]) {
      s.tube(0.34, 0.42, 14, 8, [side * ARCH.half, -2, 0], wood, { rot: [0, 0, side * 0.02] });
      s.box([0.24, 3, 0.24], [side * (ARCH.half - 0.1), 5.6, 0], wood, { rot: [0, 0, side * 0.72] });
      for (const [x, y, z] of [[0.9, -0.4, -0.7], [0.8, -0.4, 0.8], [0.8, 0.5, 0]] as const) s.box([1, 0.9, 1.5], [side * (ARCH.half + x), y, z], [0xc99a3c, 0xf6d877]);
    }
    s.tube(0.3, 0.3, ARCH.half * 2 + 2.4, 8, [ARCH.half + 1.2, 11.3, 0], wood, { rot: [0, 0, Math.PI / 2] });
    s.tube(0.22, 0.22, ARCH.half * 2, 8, [ARCH.half, 7.8, 0], wood, { rot: [0, 0, Math.PI / 2] });
    // A rooster on the ridge.
    s.blob([0.7, 0.55, 0.4], [0, 12.3, 0], [0xa5552b, 0xd98a4a]).blob(0.33, [0.6, 12.95, 0], 0xd98a4a).box([0.45, 0.25, 0.08], [0.6, 13.2, 0], 0xe8332b).tube(0, 0.13, 0.4, 4, [0.85, 12.95, 0], 0xffa92b, { rot: [0, 0, -Math.PI / 2] });
    for (let i = 0; i < 3; i++) s.tube(0, 0.2, 1.1, 4, [-0.5, 12.3, 0], [0x2f6b4f, 0x3f9a7a], { rot: [0, 0, 0.5 + i * 0.35] });
    bunting(s, 7.7, [0xe8493f, 0xfff3d6]);
  },
  desert(s) {
    const wood = [0x6b4a30, 0xa87a4c] as const;
    for (const side of [-1, 1]) {
      s.box([0.8, 14, 0.7], [side * ARCH.half, -2, 0], wood, { taper: 0.85 });
      for (let i = 0; i < 6; i++) s.blob([0.7, 0.45, 0.6], [side * ARCH.half + Math.cos(i) * 0.8, -0.1, Math.sin(i) * 0.8], [0x9c4526, 0xe8935a], { lump: 0.3 });
      s.torus(0.42, 0.09, [side * ARCH.half, 6.2, -0.45], 0xe0b27c, { sides: 4 }).torus(0.42, 0.05, [side * ARCH.half, 5.85, -0.45], 0xe0b27c, { sides: 4 });
    }
    s.box([ARCH.half * 2 + 2.6, 0.55, 0.6], [0, 11.1, 0], wood, { rot: [0, 0, 0.02] }).box([ARCH.half * 2, 0.36, 0.45], [0, 7.7, 0], wood);
    // The skull that every gate out here seems to come with.
    const bone = [0xd8cbb0, 0xfff8e6] as const;
    s.box([0.9, 1, 0.5], [0, 11.75, -0.1], bone, { taper: 1.15 }).box([0.5, 0.6, 0.4], [0, 11.35, -0.15], bone);
    for (const side of [-1, 1]) s.tube(0.08, 0.17, 1.2, 6, [side * 0.45, 12.5, -0.1], bone, { rot: [0, 0, side * -1.25] }).tube(0, 0.09, 0.8, 6, [side * 1.55, 12.85, -0.1], bone, { rot: [0, 0, side * -0.25] }).blob(0.14, [side * 0.24, 12.3, -0.38], 0x2a1a12, { lump: 0 });
    for (const x of [-5.6, 5.6]) s.box([0.05, 0.6, 0.05], [x, 7.1, 0], 0x3a3d45).box([0.5, 0.7, 0.5], [x, 6.45, 0], glow(0xffb84d, 1.4)).tube(0, 0.42, 0.3, 4, [x, 7.12, 0], 0x3a3d45);
  },
  snow(s) {
    const log = [0x5f3d2a, 0xa06a48] as const;
    const snow = [0xdfeaf5, 0xffffff] as const;
    for (const side of [-1, 1]) {
      s.tube(0.42, 0.5, 14, 9, [side * ARCH.half, -2, 0], log).blob([0.72, 0.42, 0.72], [side * ARCH.half, 12.05, 0], snow, { lump: 0.08 });
      for (let i = 0; i < 5; i++) s.blob([1, 0.6, 0.8], [side * ARCH.half + Math.cos(i * 1.3) * 0.7, -0.1, Math.sin(i * 1.3) * 0.7], snow, { lump: 0.15 });
      for (let i = 0; i < 2; i++) s.box([0.14, 4.6, 0.32], [side * (ARCH.half - 0.2), 0.4, -0.62], i ? 0xe8493f : 0x2f8fd8, { rot: [0, 0, i ? 0.14 : -0.14] });
    }
    for (const y of [11.2, 7.7]) {
      s.tube(0.32, 0.32, ARCH.half * 2 + 1.4, 8, [ARCH.half + 0.7, y, 0], log, { rot: [0, 0, Math.PI / 2] });
      for (let i = 0; i < 7; i++) s.blob([1.3, 0.24, 0.42], [i * 2.1 - 6.3, y + 0.32, 0], snow, { lump: 0.12 });
    }
    for (let i = 0; i < 16; i++) {
      s.tube(0, 0.11, 0.5 + (i % 3) * 0.35, 5, [i * 0.86 - 6.5, 7.5, 0.15], [0xffffff, 0xaee3fb], { rot: [Math.PI, 0, 0] });
      s.blob(0.16, [i * 0.86 - 6.1, 7.25, -0.3], glow([0xff4d4d, 0xffd23f, 0x4db8ff, 0x6be36b][i % 4]!, 1.8), { detail: 0, lump: 0 });
    }
  },
};

/** The frame of a theme's arch, standing on the road at y = 0, facing up the hill (-z). The writing goes on separately. */
export function archGeometry(id: TrackThemeId): THREE.BufferGeometry {
  const s = new Sculpt(21);
  DRAW[id](s);
  s.box([ARCH.boardWidth + 0.5, ARCH.boardHeight + 0.5, 0.2], [0, ARCH.boardY - ARCH.boardHeight / 2 - 0.25, -0.18], 0x2a2c33);
  return s.done({ ground: 0.1, grain: 0.04 });
}
