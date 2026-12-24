/**
 * Writing: the hoardings' slogans, and the boards over the track. Drawn on
 * canvases, so all of it is skipped where there is no browser (tests).
 */
import * as THREE from 'three';
import type { TrackTheme } from './themes';

const FONT = '"Arial Black", "Archivo Black", Impact, sans-serif';

/** Writes one line as big as fits the box. */
function fitted(pen: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, size: number): void {
  let px = size;
  do pen.font = `900 ${px}px ${FONT}`;
  while (pen.measureText(text).width > width && (px -= 2) > 10);
  pen.fillText(text, x, y);
}

function sheet(width: number, height: number): { canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  return { canvas, pen };
}

function texture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const made = new THREE.CanvasTexture(canvas);
  made.colorSpace = THREE.SRGBColorSpace;
  made.anisotropy = 4;
  return made;
}

/** Splits a headline over two lines at the space nearest its middle. */
function halves(text: string): string[] {
  if (text.length < 12) return [text];
  let best = -1;
  for (let i = 0; i < text.length; i++) if (text[i] === ' ' && (best < 0 || Math.abs(i - text.length / 2) < Math.abs(best - text.length / 2))) best = i;
  return best < 0 ? [text] : [text.slice(0, best), text.slice(best + 1)];
}

const CELL_W = 512;
const CELL_H = 256;

export interface Hoardings {
  /** The face of a board, 7 m by 3.5 m, centred on the origin and looking towards +x. Null without a browser. */
  face(index: number): THREE.Mesh | null;
  dispose(): void;
}

/** All of a theme's slogans live on one texture, drawn the first time one is needed. */
export function createHoardings(slogans: readonly (readonly [string, string, string, string])[]): Hoardings {
  let material: THREE.MeshStandardMaterial | null | undefined;
  const faces: THREE.BufferGeometry[] = [];
  const rows = Math.ceil(slogans.length / 2);

  function paint(): THREE.MeshStandardMaterial | null {
    const made = sheet(CELL_W * 2, CELL_H * rows);
    if (!made) return null;
    const { canvas, pen } = made;
    slogans.forEach(([headline, small, back, ink], i) => {
      const x = (i % 2) * CELL_W;
      const y = Math.floor(i / 2) * CELL_H;
      pen.fillStyle = back;
      pen.fillRect(x, y, CELL_W, CELL_H);
      // Sunbeams, faint, behind the words.
      pen.save();
      pen.beginPath();
      pen.rect(x, y, CELL_W, CELL_H);
      pen.clip();
      pen.fillStyle = 'rgba(255,255,255,0.13)';
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2 + i;
        pen.beginPath();
        pen.moveTo(x + CELL_W / 2, y + CELL_H / 2);
        pen.lineTo(x + CELL_W / 2 + Math.cos(a) * 400, y + CELL_H / 2 + Math.sin(a) * 400);
        pen.lineTo(x + CELL_W / 2 + Math.cos(a + 0.26) * 400, y + CELL_H / 2 + Math.sin(a + 0.26) * 400);
        pen.fill();
      }
      pen.restore();
      pen.strokeStyle = ink;
      pen.lineWidth = 7;
      pen.strokeRect(x + 14, y + 14, CELL_W - 28, CELL_H - 28);
      pen.fillStyle = ink;
      const lines = halves(headline);
      if (lines.length === 1) fitted(pen, lines[0]!, x + CELL_W / 2, y + 108, CELL_W - 70, 104);
      else lines.forEach((line, k) => fitted(pen, line, x + CELL_W / 2, y + 70 + k * 74, CELL_W - 70, 70));
      pen.font = `italic 700 30px "Trebuchet MS", sans-serif`;
      pen.fillText(small, x + CELL_W / 2, y + 212);
    });
    return new THREE.MeshStandardMaterial({ map: texture(canvas), roughness: 0.9 });
  }

  return {
    face(index) {
      if (material === undefined) material = paint();
      if (!material) return null;
      const which = index % slogans.length;
      if (!faces[which]) {
        const geometry = new THREE.PlaneGeometry(7, 3.5).rotateY(Math.PI / 2);
        const uv = geometry.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) uv.setXY(i, ((which % 2) + uv.getX(i)) / 2, 1 - (Math.floor(which / 2) + 1 - uv.getY(i)) / rows);
        faces[which] = geometry;
      }
      const mesh = new THREE.Mesh(faces[which], material);
      mesh.userData.sharedAsset = true;
      mesh.userData.noShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    },
    dispose() {
      for (const face of faces) face?.dispose();
      material?.map?.dispose();
      material?.dispose();
    },
  };
}

/** What the marker boards say under the distance. Runs out in the end, like everybody. */
const CHEERS = ['still in one piece?', 'mum would be proud', 'physics is worried', 'nobody expected this', 'wheels optional', 'the crowd has gone home', 'please send snacks', 'this is not a drill', 'are you OK?', 'we ran out of signs'];

/** The board across an arch, `width` by `height` metres, looking back up the hill. */
export function archBoard(theme: TrackTheme, width: number, height: number, headline: string, metres: number | null): { mesh: THREE.Mesh; texture: THREE.Texture } | null {
  const made = sheet(768, Math.round((768 * height) / width));
  if (!made) return null;
  const { canvas, pen } = made;
  const { back, ink, accent } = theme.board;
  const w = canvas.width;
  const h = canvas.height;
  pen.fillStyle = back;
  pen.fillRect(0, 0, w, h);
  if (metres === null) {
    // The start: chequers top and bottom.
    const square = h / 9;
    for (let i = 0; i * square < w; i++) for (const row of [0, 1, 7, 8]) {
      pen.fillStyle = (i + row) % 2 ? '#15161c' : '#ffffff';
      pen.fillRect(i * square, row * square, square + 1, square + 1);
    }
  } else {
    pen.strokeStyle = accent;
    pen.lineWidth = 8;
    pen.strokeRect(12, 12, w - 24, h - 24);
  }
  pen.fillStyle = ink;
  fitted(pen, headline, w / 2, metres === null ? h * 0.52 : h * 0.4, w * 0.86, h * (metres === null ? 0.52 : 0.56));
  if (metres !== null) {
    pen.fillStyle = accent;
    pen.font = `italic 700 ${Math.round(h * 0.18)}px "Trebuchet MS", sans-serif`;
    pen.fillText(CHEERS[Math.min(CHEERS.length - 1, Math.round(metres / 250) - 1)] ?? '', w / 2, h * 0.79);
  }
  const map = texture(canvas);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map }));
  return { mesh, texture: map };
}
