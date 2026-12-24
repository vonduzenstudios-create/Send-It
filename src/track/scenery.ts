/**
 * Scenery: the hillside, its colours and everything standing on it. Looks
 * only, no physics. Built chunk by chunk and seeded, so the same track
 * always has the same view.
 *
 *   recipes.ts    what stands beside each road, and how it is arranged
 *   catalogue.ts  the props themselves, drawn in flora.ts and landmarks.ts
 *   signs.ts      the hoardings' slogans
 */
import * as THREE from 'three';
import type { GameContext } from '../core/contracts';
import { createRng } from '../core/rng';
import type { PropArt } from './catalogue';
import { variantsOf } from './catalogue';
import type { Profile } from './profile';
import { RECIPES, SCENES } from './recipes';
import type { Plot, PutOptions, Scene } from './recipes';
import { hash3 } from './sculpt';
import { createHoardings } from './signs';
import type { TrackTheme } from './themes';

export interface SceneryEnv {
  ctx: GameContext;
  profile: Profile;
  seed: number;
  halfWidth: number;
  theme: TrackTheme;
  art: PropArt;
  mat(color: number, emissive?: number): THREE.MeshStandardMaterial;
}

export interface SceneryPiece {
  group: THREE.Group;
  /** Moves whatever moves. `time` is seconds since the track was made. */
  animate(time: number): void;
}

/** How far below the raised toy track the hillside lies, at its nearest. */
const CLEARANCE = 2.6;
/**
 * Road themes lie on the ground instead of standing on supports. The
 * hillside comes up to the road: a flat verge each side (where the barriers
 * stand), then a short bank down to the rolling ground, which starts at
 * ROAD_EDGE and is left open under the road itself.
 */
const ROAD_EDGE = 7.6;
const OUTWARD = [10.5, 14, 18, 23, 28.5, 35, 43, 53, 66, 82, 102, 126, 155];
const ROAD_COLUMNS = [...OUTWARD.map((x) => -x).reverse(), -ROAD_EDGE, ROAD_EDGE, ...OUTWARD];
const RAISED_COLUMNS = [...OUTWARD.map((x) => -x).reverse(), -6, 0, 6, ...OUTWARD];
/** Length of a facet of hillside along the track. Eight to a chunk. */
const ROW = 5.5;
const VERGE_WIDTH = 1.4;
const VERGE_STEP = 1.375;
/** Scenes and scatter are dealt out for this much track at a time. */
const CELL = 44;
/** Telegraph poles: how far out, and one every this many metres. */
const POLE_AT = 11;
const LAMP_AT = 8.1;

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createScenery(env: SceneryEnv) {
  const { profile, halfWidth, theme, art } = env;
  const recipe = RECIPES[theme.id];
  const columns = theme.raised ? RAISED_COLUMNS : ROAD_COLUMNS;
  const phase = createRng(env.seed).fork('hills');
  const p1 = phase.range(0, 6);
  const p2 = phase.range(0, 6);
  const grass = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 });
  const wire = new THREE.MeshStandardMaterial({ color: 0x2f3138, roughness: 1 });
  const hoardings = createHoardings(recipe.slogans);
  const moverMaterial = art.material;

  /** Height of the hillside. Rolls gently beside the road, rises into banks, and heaps up into real hills further off. */
  const groundAt = (x: number, z: number): number => {
    const far = Math.abs(x);
    const roll = Math.sin(x * 0.11 + p1) * Math.cos(z * 0.043 + p2) + Math.sin(z * 0.021 + x * 0.05 + p2);
    const bank = Math.max(0, far - 20) * 0.16 * (1 + 0.5 * Math.sin(z * 0.03 + p1));
    const hills = smoothstep(45, 130, far) * (7 + 7 * Math.sin(z * 0.017 + (x > 0 ? p1 : p2) * 2) + 4 * Math.sin(z * 0.047 + x * 0.06 + p1));
    if (!theme.raised) return profile.heightAt(z) - (0.85 + (0.55 + roll * 1.2) * smoothstep(ROAD_EDGE, 30, far)) + bank + hills;
    return profile.heightAt(z) - CLEARANCE - 1.4 - roll * 1.2 + bank + hills;
  };

  // ---------------------------------------------------------------- the hillside's colours
  const shades = theme.ground.map((color) => new THREE.Color(color));
  const fields = theme.fields.map((color) => new THREE.Color(color));
  const swell = (x: number, z: number): number => 0.5 + 0.25 * Math.sin(x * 0.07 + z * 0.031 + p1) + 0.25 * Math.sin(z * 0.053 - x * 0.041 + p2);

  /** The colour of one facet, by where its middle is. */
  function paintGround(x: number, y: number, z: number, out: THREE.Color): void {
    const roll = hash3(x, 0, z, env.seed);
    const far = Math.abs(x);
    const blend = swell(x, z) * (shades.length - 1);
    const lower = Math.min(shades.length - 2, Math.floor(blend));
    out.copy(shades[lower]!).lerp(shades[lower + 1]!, blend - lower);
    switch (theme.groundStyle) {
      case 'mown':
        // Mown in a giant's chequers.
        out.multiplyScalar((Math.floor(z / 11) + Math.floor((x + 200) / 11)) % 2 ? 1.07 : 0.93);
        break;
      case 'fields': {
        // A quilt of fields, ploughed in rows, beyond a strip of meadow.
        const band = far < 23 ? 0 : far < 43 ? 1 : far < 82 ? 2 : 3;
        if (band > 0) {
          const patch = hash3(band * Math.sign(x), 1, Math.floor(z / 33), env.seed);
          if (patch > 0.22) out.lerp(fields[Math.floor(patch * 97) % fields.length]!, 0.85);
          out.multiplyScalar(Math.floor(z / ROW) % 2 ? 1.06 : 0.94);
        }
        break;
      }
      case 'dunes': {
        // Bands of darker rock where the hills climb, like a layer cake.
        const climb = y - profile.heightAt(z);
        const layer = Math.floor((climb + roll * 0.8) / 2.6);
        if (climb > 2) out.lerp(fields[((layer % fields.length) + fields.length) % fields.length]!, Math.min(0.8, climb * 0.09));
        break;
      }
      case 'drifts':
        out.lerp(fields[0]!, 0.35 * smoothstep(0.55, 0.9, swell(z, x)));
        break;
      case 'lawn':
        if (far > 43) out.lerp(fields[Math.floor(hash3(Math.floor(far / 40), 2, Math.floor(z / 44), env.seed) * fields.length)]!, 0.5);
        break;
    }
    out.multiplyScalar(0.96 + roll * 0.08);
  }

  function ground(z0: number, z1: number): THREE.Mesh {
    const rows = Math.round((z1 - z0) / ROW);
    const positions: number[] = [];
    const colors: number[] = [];
    const tint = new THREE.Color();
    const corner = (c: number, r: number): [number, number, number] => {
      const x = columns[c]!;
      const z = z0 + r * ROW;
      return [x, groundAt(x, z), z];
    };
    for (let r = 0; r < rows; r++) {
      const row = Math.round(z0 / ROW) + r;
      for (let c = 0; c < columns.length - 1; c++) {
        if (!theme.raised && columns[c]! < 0 && columns[c + 1]! > 0) continue; // the road covers this
        const quad = [corner(c, r), corner(c, r + 1), corner(c + 1, r + 1), corner(c + 1, r)];
        // Two triangles per square, cut one way and then the other so the facets do not line up in stripes.
        const cut = (((row + c) % 2) + 2) % 2 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]];
        for (const tri of cut) {
          const [a, b, d] = tri.map((i) => quad[i]!) as [[number, number, number], [number, number, number], [number, number, number]];
          paintGround((a[0] + b[0] + d[0]) / 3, (a[1] + b[1] + d[1]) / 3, (a[2] + b[2] + d[2]) / 3, tint);
          for (const point of [a, b, d]) {
            positions.push(...point);
            colors.push(tint.r, tint.g, tint.b);
          }
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, grass);
  }

  /** The flat strip along each side of a road, and the short bank from it down to the hillside. */
  function verge(z0: number, z1: number): THREE.Mesh {
    const inner = halfWidth / 0.9 - 0.06;
    const rows = Math.round((z1 - z0) / VERGE_STEP);
    const positions: number[] = [];
    const colors: number[] = [];
    const index: number[] = [];
    const base = new THREE.Color(theme.verge);
    const far = shades[0]!;
    const tint = new THREE.Color();
    for (const side of [-1, 1]) {
      const first = positions.length / 3;
      for (let r = 0; r <= rows; r++) {
        const z = z0 + ((z1 - z0) * r) / rows;
        const h = profile.heightAt(z);
        // The verge's edge wanders, so the road does not look ruled onto the hill.
        const ragged = 0.28 * Math.sin(z * 0.61 + side * p1) + 0.2 * Math.sin(z * 1.37 + p2);
        const across: [number, number][] = [[inner, -0.03], [inner + 0.7, -0.03], [inner + VERGE_WIDTH + ragged, -0.05], [inner + VERGE_WIDTH + 1.7, -1.6]];
        across.forEach(([x, y], c) => {
          positions.push(side * x, h + y, z);
          tint.copy(base).lerp(far, c === 3 ? 1 : c === 2 ? 0.55 : 0).multiplyScalar(0.94 + 0.12 * hash3(c, side, z, env.seed));
          colors.push(tint.r, tint.g, tint.b);
        });
        if (r === rows) continue;
        for (let c = 0; c < 3; c++) {
          const i = first + r * 4 + c;
          if (side > 0) index.push(i, i + 4, i + 1, i + 1, i + 4, i + 5);
          else index.push(i, i + 1, i + 4, i + 1, i + 5, i + 4);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, grass);
    mesh.receiveShadow = true;
    return mesh;
  }

  /** The highest and the plain ground under a footprint turned any way round. */
  const highest = (x: number, z: number, [w, d]: readonly [number, number]): number => {
    const r = Math.hypot(w, d) * 0.36;
    return Math.max(groundAt(x, z), groundAt(x - r, z - r), groundAt(x + r, z - r), groundAt(x - r, z + r), groundAt(x + r, z + r));
  };

  /** Three wires sagging from pole to pole. */
  function wires(z0: number, z1: number, side: number): THREE.Mesh {
    const positions: number[] = [];
    const index: number[] = [];
    const steps = 9;
    const top = (z: number): number => groundAt(side * POLE_AT, z) + 8.3;
    for (const x of [-1.15, 0, 1.15]) {
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const y = top(z0) + (top(z1) - top(z0)) * t - 1.3 * 4 * t * (1 - t);
        const first = positions.length / 3;
        positions.push(side * POLE_AT + x, y + 0.035, z0 + (z1 - z0) * t, side * POLE_AT + x - 0.03, y - 0.02, z0 + (z1 - z0) * t, side * POLE_AT + x + 0.03, y - 0.02, z0 + (z1 - z0) * t);
        if (k < steps) for (let e = 0; e < 3; e++) index.push(first + e, first + ((e + 1) % 3), first + 3 + e, first + 3 + e, first + ((e + 1) % 3), first + 3 + ((e + 1) % 3));
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, wire);
    mesh.userData.noShadow = true;
    return mesh;
  }

  const totalWeight = recipe.scenes.reduce((sum, [, weight]) => sum + weight, 0);

  return {
    groundAt,
    /** Everything between z0 and z1. The caller adds it to the scene and disposes it. */
    build(z0: number, z1: number): SceneryPiece {
      const group = new THREE.Group();
      const moves: ((time: number) => void)[] = [];
      group.add(ground(z0, z1));
      if (!theme.raised) group.add(verge(z0, z1));

      // Supports holding the toy track up. A road lies on the ground.
      for (let z = Math.ceil(z0 / 22) * 22; theme.raised && z < z1; z += 22) {
        const top = profile.heightAt(z) - 0.2;
        const height = top - groundAt(0, z) + 1.5;
        const support = env.ctx.assets.visual(
          'kenney-toy-car-kit/supports-wide',
          () => {
            const posts = new THREE.Group();
            for (const side of [-1, 1]) posts.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, height, 0.6), env.mat(0x5a6bd8)).translateX(side * (halfWidth - 0.8)));
            posts.add(new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2, 0.4, 0.5), env.mat(0x5a6bd8)));
            return posts;
          },
          { size: [halfWidth * 2 + 0.6, height, 2.4] },
        );
        support.position.set(0, top - height / 2, z);
        group.add(support);
      }

      const planter = art.planter();
      /** Ground already spoken for. */
      const taken: { x: number; z: number; r: number }[] = [];
      const free = (x: number, z: number, r: number): boolean => taken.every((t) => (t.x - x) ** 2 + (t.z - z) ** 2 > (t.r + r) ** 2);

      /** World turn for something on this side of the road facing it, `turn` radians round towards uphill. */
      const facing = (side: number, turn: number): number => (side > 0 ? Math.PI - turn : turn);

      function plot(rng: Plot['rng'], side: number, x: number, z: number): Plot {
        const spot = (out: number, along: number, o: PutOptions = {}): { x: number; y: number; z: number; yaw: number } => {
          const at = { x: side * (x + out), z: z + along };
          const y = (o.level ? highest(at.x, at.z, o.level) - 0.1 : groundAt(at.x, at.z) - 0.12) + (o.lift ?? 0);
          return { ...at, y, yaw: facing(side, o.turn ?? 0) };
        };
        const mover = (id: 'sails' | 'pumpHead' | 'tumbleweed', at: { x: number; y: number; z: number; yaw: number }, scale: number, up: number, fore: number): { holder: THREE.Group; mesh: THREE.Mesh } => {
          const holder = new THREE.Group();
          holder.position.set(at.x, at.y, at.z);
          holder.rotation.y = at.yaw;
          holder.scale.setScalar(scale);
          const mesh = new THREE.Mesh(art.geometry(id, 0), moverMaterial);
          mesh.userData.sharedAsset = true;
          mesh.position.set(fore, up, 0);
          holder.add(mesh);
          group.add(holder);
          return { holder, mesh };
        };
        return {
          rng,
          put(id, out, along, o = {}) {
            const at = spot(out, along, o);
            planter.put(id, { ...at, scale: o.scale, variant: o.variant, lean: o.lean });
          },
          billboard(out, along) {
            const which = rng.int(0, recipe.slogans.length - 1);
            const at = spot(out, along, { turn: 1.12 });
            planter.put('billboard', at);
            const face = hoardings.face(which);
            if (!face) return;
            const holder = new THREE.Group();
            holder.position.set(at.x, at.y, at.z);
            holder.rotation.y = at.yaw;
            face.position.set(0.1, 3.95, 0);
            holder.add(face);
            group.add(holder);
          },
          moving(what, out, along, o = {}) {
            const at = spot(out, along, o);
            const scale = o.scale ?? 1;
            const start = rng.range(0, 6);
            if (what === 'sails') {
              const { mesh } = mover('sails', at, scale, 8.9, 2.5);
              moves.push((t) => void (mesh.rotation.x = start + t * 0.7));
            } else if (what === 'pump') {
              const { mesh } = mover('pumpHead', at, scale, 3.65, 0);
              moves.push((t) => void (mesh.rotation.z = Math.sin(start + t * 1.5) * 0.26));
            } else {
              const { holder, mesh } = mover('tumbleweed', at, scale, -0.6, 0);
              const middle = new THREE.Group();
              middle.position.y = 0.6;
              middle.add(mesh);
              holder.add(middle);
              // Bowls along the hillside, over and over, hopping as it goes.
              moves.push((t) => {
                const run = ((t * 0.09 + start) % 1) * 36 - 12;
                const px = side * (x + out + run);
                holder.position.set(px, groundAt(px, at.z) - 0.1 + Math.abs(Math.sin(t * 2.6 + start)) * 0.7, at.z);
                holder.rotation.y = 0;
                middle.rotation.z = -side * (run / 0.6);
              });
            }
          },
        };
      }

      for (let cell = Math.round(z0 / CELL); cell * CELL < z1 - 1; cell++) {
        const c0 = cell * CELL;
        const root = createRng(env.seed).fork(`scenery-${cell}`);

        // First the scenes, one side and then the other.
        if (cell === 0) {
          // A crowd at the start, naturally.
          for (const side of [-1, 1]) {
            const rng = root.fork(`stand${side}`);
            const p = plot(rng, side, 15.5, 11);
            p.put('grandstand', 0, 0, { level: [5, 11] });
            taken.push({ x: side * 17, z: 11, r: 8 });
            for (let row = 0; row < 4; row++) for (let i = 0; i < 11; i++) if (rng.chance(0.86)) p.put('peg', row * 1.3 + 0.1, i * 1.05 - 5.2, { level: [5, 11], lift: 0.7 * (row + 1), variant: rng.int(0, 8), turn: 0.3 });
          }
        }
        for (const side of [-1, 1]) {
          const rng = root.fork(`scene${side}`);
          let roll = rng.next() * totalWeight;
          let scene: Scene = SCENES[recipe.scenes[0]![0]];
          for (const [id, weight] of recipe.scenes) {
            roll -= weight;
            if (roll < 0) {
              scene = SCENES[id];
              break;
            }
          }
          const x = rng.range(scene.reach[0], scene.reach[1]);
          const room = Math.max(0, CELL / 2 - scene.radius);
          const z = c0 + CELL / 2 + rng.range(-room, room);
          const wanted = rng.chance(recipe.busy);
          if (!wanted || cell < 0 || !free(side * x, z, scene.radius * 0.8)) continue;
          taken.push({ x: side * x, z, r: scene.radius });
          scene.arrange(plot(rng, side, x, z));
        }

        if (recipe.wires) {
          const side = recipe.wires;
          planter.put('powerPole', { x: side * POLE_AT, y: groundAt(side * POLE_AT, c0), z: c0, lean: [0, side * -0.02] });
          group.add(wires(c0, c0 + CELL, side));
        }
        if (recipe.lamps) for (const [i, z] of [c0 + 9, c0 + 31].entries()) {
          const side = i ? 1 : -1;
          planter.put('lamp', { x: side * LAMP_AT, y: profile.heightAt(z) - 1.1, z, yaw: facing(side, 0) });
        }

        // Then the odds and ends, wherever there is room.
        for (const s of recipe.scatter) {
          const rng = root.fork(`scatter-${s.prop}`);
          const clump = s.clump ?? 1;
          const clumps = Math.floor(s.count / clump) + (rng.chance((s.count / clump) % 1) ? 1 : 0);
          for (let i = 0; i < clumps; i++) {
            const side = rng.chance() ? 1 : -1;
            const cx = s.reach[0] + rng.next() ** (s.lean ?? 1.2) * (s.reach[1] - s.reach[0]);
            const cz = c0 + rng.next() * CELL;
            const variant = rng.int(0, 99);
            for (let k = 0; k < clump; k++) {
              const spread = clump > 1 ? 1 + (s.radius ?? 0.4) * 1.7 : 0;
              const x = side * Math.max(s.reach[0], cx + rng.range(-spread, spread));
              const z = cz + rng.range(-spread, spread);
              const scale = rng.range(...(s.scale ?? [1, 1]));
              const yaw = rng.range(0, 6.28);
              const shade = rng.range(0.9, 1.08);
              const r = (s.radius ?? 0) * scale;
              // Tufts may grow among the scenes; anything with girth keeps clear.
              if (s.radius && !free(x, z, r)) continue;
              if (s.radius) taken.push({ x, z, r: r * 0.6 });
              const y = Math.abs(x) < 9.2 && !theme.raised ? vergeHeight(Math.abs(x), z) : groundAt(x, z);
              planter.put(s.prop, { x, y: y - 0.08 * scale, z, yaw, scale, shade, variant: variantsOf(s.prop) > 3 ? variant : variant + k });
            }
          }
        }
      }

      planter.build(group);
      // Spectators bounce, each sort in its own time.
      group.children.forEach((child, i) => {
        if (!HOPPERS[child.name]) return;
        const { height, rate } = HOPPERS[child.name]!;
        moves.push((t) => void (child.position.y = Math.abs(Math.sin(t * rate + i * 1.3)) * height));
      });
      return {
        group,
        animate(time) {
          for (const move of moves) move(time);
        },
      };
    },
    dispose(): void {
      grass.dispose();
      wire.dispose();
      hoardings.dispose();
    },
  };

  /** Height of the bank between the verge and the hillside, for tufts growing on it. */
  function vergeHeight(far: number, z: number): number {
    const edge = halfWidth / 0.9 - 0.06 + VERGE_WIDTH;
    const bank = profile.heightAt(z) - 0.05 - 1.55 * Math.min(1, Math.max(0, (far - edge) / 1.7));
    return far >= ROAD_EDGE ? Math.max(bank, groundAt(far, z) - 0.1) : bank;
  }
}

const HOPPERS: Record<string, { height: number; rate: number }> = {
  peg: { height: 0.22, rate: 4.4 },
  penguin: { height: 0.12, rate: 5.2 },
  alien: { height: 0.16, rate: 2.6 },
  chicken: { height: 0.12, rate: 7 },
};
