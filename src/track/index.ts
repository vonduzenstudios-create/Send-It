/**
 * TRACK AREA: the infinite downhill track, its toys and its scenery.
 *
 *   profile.ts   the shape of the hill (pure maths)
 *   relief.ts    the lumps in the road (pure maths)
 *   layout.ts    which gadget goes where (pure maths)
 *   gadgets.ts   what each gadget looks like and does
 *   obstacles.ts loose things to smash through (pins, cones ...)
 *   props.ts     the loose bodies themselves, and smash points
 *   themes.ts    how the road is dressed: toy track, blacktop, farm lane ...
 *   barriers.ts  hay bales, tyre stacks and barrels along a road theme
 *   scenery.ts   hillside, supports, trees, rocks, clouds
 *   fx.ts        blast and steam puffs
 *
 * This file streams all of that in around the vehicle, chunk by chunk, and
 * drops what is far behind. Everything is a pure function of the track seed.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { disposeObject, fitModel } from '../core/assets';
import type { BodyTag, GameContext, Track, TrackModule } from '../core/contracts';
import { createBarriers } from './barriers';
import { createWallGuide } from './walls';
import { createFx } from './fx';
import { buildGadget } from './gadgets';
import type { Gadget, GadgetEnv } from './gadgets';
import { createLayout } from './layout';
import { createTapeWorld, TAPE_TUNING } from './tape';
import { createProfile, START_RUNUP } from './profile';
import { createPropWorld } from './props';
import { createRelief, RELIEF_MAX } from './relief';
import { createScenery } from './scenery';
import { addSurface, samples } from './solid';
import { themeFor, themeOverride } from './themes';
import type { TrackTheme } from './themes';
import { warmShapes } from './warm';

const HALF_WIDTH = 5;
/** The surface is laid as short straight slabs that follow the curve of the hill. */
const SLAB_LENGTH = 5.5;
const SLABS_PER_CHUNK = 8;
const CHUNK_LENGTH = SLAB_LENGTH * SLABS_PER_CHUNK;
const THICKNESS = 1;
/**
 * Slippery toy plastic. This is the most grip anything gets on the track, so
 * a wreck on its roof still slides down the steep parts and coasts a while
 * on the flats, instead of stopping dead. Wheels roll fine on it.
 */
const SURFACE_FRICTION = 0.3;
/** One pair of side walls covers this much track. */
const WALL_SECTION = 4000;
/** Curves are laid as straight pieces about this long. */
const CURVE_PIECE = 2;
/** Keep this much track built behind and ahead of the vehicle (metres). */
const KEEP_BEHIND = 90;
const KEEP_AHEAD = 340;
/** A numbered arch over the track every this many metres. */
const MARKER_EVERY = 250;

/** The road's skin, which shows the lumps, is a grid this fine (metres along, and strips across). */
const SKIN_STEP = SLAB_LENGTH / 20;
const SKIN_STRIPS = 18;
/** The wheel ruts of a road theme run this far either side of the middle, and are this wide. */
const RUT_AT = 1.75;
const RUT_WIDTH = 0.6;
/** Painted lines down each side of a road sit this far out. */
const EDGE_LINE_AT = 4.5;

const TRACK_TAG: BodyTag = { kind: 'track' };
const X_AXIS = new THREE.Vector3(1, 0, 0);

interface Chunk {
  group: THREE.Group;
  gadgets: Gadget[];
  textures: THREE.Texture[];
}

function disposeMeshes(object: THREE.Object3D): void {
  object.traverse((child) => {
    if (child instanceof THREE.InstancedMesh) child.dispose();
    else if (child instanceof THREE.Mesh && !child.userData.sharedAsset) child.geometry.dispose();
  });
}

function createTrack(ctx: GameContext, seed: number, theme: TrackTheme): Track {
  const { world } = ctx.physics;
  const profile = createProfile(seed);
  const layout = createLayout(seed, profile);
  const relief = createRelief(seed, layout, HALF_WIDTH);
  const dropRelief = ctx.physics.relief.set(relief);
  const chunks = new Map<number, Chunk>();
  const root = new THREE.Group();
  root.name = 'track';
  ctx.scene.add(root);

  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: number, emissive = 0): THREE.MeshStandardMaterial => {
    const key = `${color}/${emissive}`;
    let material = materials.get(key);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color, emissive, flatShading: true, roughness: 0.85 });
      materials.set(key, material);
    }
    return material;
  };

  const skinMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });

  // ---- the road's colours
  const road = theme.road;
  const roadColor = new THREE.Color(road.color);
  const wornColor = new THREE.Color(road.worn);
  const patchColor = new THREE.Color(road.patch);
  const rutColor = new THREE.Color(road.rut);
  const edgeColor = new THREE.Color(road.edge);
  const grainSeed = Math.imul(seed | 1, 0x9e3779b1);
  const patchPhase = (seed % 628) / 100;
  /** A random number from 0 to 1 that belongs to one point of the road, whichever chunk draws it. */
  const grain = (x: number, z: number): number => {
    let h = Math.imul(Math.round(x * 16), 374761393) ^ Math.imul(Math.round(z * 16), 668265263) ^ grainSeed;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  /**
   * The colour of the road at one point: the theme's colour, drifting towards
   * its patch colour in places, worn into two ruts, faded at the edges,
   * grainy, and darker on top of the lumps so they read from a distance.
   */
  function paintRoad(x: number, z: number, lump: number, out: THREE.Color): void {
    out.copy(roadColor);
    if (road.patchAmount > 0) {
      const drift = Math.sin(z * 0.09 + x * 0.35 + patchPhase) * Math.sin(z * 0.031 - x * 0.17 + patchPhase * 2) + 0.35 * Math.sin(z * 0.53 + x * 1.1);
      out.lerp(patchColor, road.patchAmount * Math.min(1, Math.max(0, drift * 1.4)));
    }
    if (road.rutAmount > 0) {
      const wander = 0.25 * Math.sin(z * 0.05 + patchPhase);
      const off = (Math.abs(x - wander) - RUT_AT) / RUT_WIDTH;
      out.lerp(rutColor, road.rutAmount * Math.exp(-off * off));
    }
    if (road.edgeAmount > 0) {
      const ragged = 0.5 * Math.sin(z * 0.37 + x) + 0.3 * Math.sin(z * 1.3);
      const t = Math.min(1, Math.max(0, (Math.abs(x) + ragged - (HALF_WIDTH - 1.5)) / 1.3));
      out.lerp(edgeColor, road.edgeAmount * t * t);
    }
    if (road.speckle > 0) out.multiplyScalar(1 + (grain(x, z) - 0.5) * road.speckle);
    out.lerp(wornColor, Math.min(1, lump / (RELIEF_MAX * 0.45)));
  }

  /**
   * A strip of road between z0 and z1 that follows the hill and its lumps,
   * `lift` above them: the road itself (no `color`, painted by `paintRoad`),
   * or a line of paint on it.
   */
  function reliefStrip(x0: number, x1: number, strips: number, z0: number, z1: number, lift: number, color?: THREE.Color): THREE.BufferGeometry {
    const rows = Math.max(1, Math.round((z1 - z0) / SKIN_STEP));
    const positions = new Float32Array((rows + 1) * (strips + 1) * 3);
    const colors = new Float32Array(positions.length);
    const index: number[] = [];
    const tint = new THREE.Color();
    let at = 0;
    for (let r = 0; r <= rows; r++) {
      const z = z0 + ((z1 - z0) * r) / rows;
      const base = profile.heightAt(z) + lift;
      for (let c = 0; c <= strips; c++) {
        const x = x0 + ((x1 - x0) * c) / strips;
        const h = relief(x, z);
        positions[at] = x;
        positions[at + 1] = base + h;
        positions[at + 2] = z;
        if (color) tint.copy(color);
        else paintRoad(x, z, h, tint);
        colors[at] = tint.r;
        colors[at + 1] = tint.g;
        colors[at + 2] = tint.b;
        at += 3;
        if (r < rows && c < strips) {
          const a = r * (strips + 1) + c;
          const b = a + strips + 1;
          index.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
  }
  const centreLine = road.centreLine === null ? null : new THREE.Color(road.centreLine);
  const edgeLine = road.edgeLine === null ? null : new THREE.Color(road.edgeLine);

  // ---- the kit's track piece, in this theme's colours
  const kerbMaterial = theme.kerb === null ? null : new THREE.MeshStandardMaterial({ color: theme.kerb, flatShading: true, roughness: 0.9 });
  /**
   * Like `ctx.assets.visual`, but a theme with a kerb colour repaints the
   * model: its one material samples the kit's colour chart, so the whole piece
   * takes the one colour (the road's skin covers its top anyway).
   */
  function trackPiece(model: string, fallback: () => THREE.Object3D, size: [number, number, number]): THREE.Group {
    if (!kerbMaterial) return ctx.assets.visual(model, fallback, { size });
    const group = new THREE.Group();
    const placeholder = fallback();
    group.add(placeholder);
    ctx.assets.loadModel(model).then(
      (loaded) => {
        loaded.traverse((child) => {
          if (child instanceof THREE.Mesh) child.material = kerbMaterial;
        });
        group.remove(placeholder);
        disposeObject(placeholder);
        group.add(fitModel(loaded, { size }));
      },
      () => undefined, // the drawn piece stays
    );
    return group;
  }

  const fx = createFx(root, seed);
  const scenery = createScenery({ ctx, profile, seed, halfWidth: HALF_WIDTH, theme, mat });
  const barriers = createBarriers({ profile, layout, seed, halfWidth: HALF_WIDTH, theme });
  const props = createPropWorld(ctx, root);
  const tape = createTapeWorld(root, props, { wind: () => windSpeed, ground: (x, z) => profile.heightAt(z) + ctx.physics.relief.heightAt(x, z) });
  const gadgetEnv: GadgetEnv = { ctx, profile, root, fx, props, tape, raised: theme.raised, halfWidth: HALF_WIDTH, mat };

  /** A sign with the distance on it. Needs a browser; skipped in headless tests. */
  function distanceSign(metres: number, textures: THREE.Texture[]): THREE.Object3D | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const pen = canvas.getContext('2d');
    if (!pen) return null;
    pen.fillStyle = '#1b1b2f';
    pen.fillRect(0, 0, 256, 96);
    pen.fillStyle = '#ffd23f';
    pen.font = 'bold 64px sans-serif';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(`${metres} m`, 128, 52);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.push(texture);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2.4), new THREE.MeshBasicMaterial({ map: texture }));
    sign.rotation.y = Math.PI; // face back up the hill, towards the camera
    return sign;
  }

  // ---- physics
  //
  // The solid track is deliberately not built in chunks: see solid.ts. Every
  // straight stretch is one box, curves are short boxes laid like roof
  // tiles, and each side wall is a single upright slab several kilometres long.
  const wallSections = new Map<number, RAPIER.RigidBody>();
  const wallColliders = function* (): Generator<RAPIER.Collider> {
    for (const body of wallSections.values()) for (let i = 0; i < body.numColliders(); i++) yield body.collider(i);
  };
  const wallGuide = createWallGuide(world, wallColliders);

  function buildWalls(section: number): RAPIER.RigidBody {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    body.userData = TRACK_TAG;
    const z0 = section * WALL_SECTION - 20;
    const z1 = (section + 1) * WALL_SECTION + 1;
    const top = profile.heightAt(z0) + 60;
    const bottom = profile.heightAt(z1) - 10;
    for (const side of [-1, 1]) {
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(1, (top - bottom) / 2, (z1 - z0) / 2)
          .setTranslation(side * (HALF_WIDTH + 1), (top + bottom) / 2, (z0 + z1) / 2)
          .setFriction(0)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setRestitution(0.3),
        body,
      );
    }
    return body;
  }

  const spans = new Map<number, { z1: number; body: RAPIER.RigidBody }>();

  /** Where the surface changes direction within one part of the hill: its ends, and every couple of metres round a curve. */
  function nodesOf(part: ReturnType<typeof profile.partAt>): number[] {
    if (part.kind === 'valley') return samples(part.z0, part.z1, CURVE_PIECE);
    // The first drop also covers the run-up behind the start line.
    if (part.bends.length === 0) return [-START_RUNUP - SLAB_LENGTH, part.z1];
    const [crestStart, crestEnd] = part.bends as [number, number];
    return [part.z0, ...samples(crestStart, crestEnd, CURVE_PIECE), part.z1];
  }

  function buildSpan(part: ReturnType<typeof profile.partAt>): RAPIER.RigidBody {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    body.userData = TRACK_TAG;
    const upstream = part.z0 > 0 ? nodesOf(profile.partAt(part.z0 - 0.01)) : null;
    const downstream = nodesOf(profile.partAt(part.z1 + 0.01));
    addSurface(world, body, nodesOf(part), profile.heightAt, {
      halfWidth: HALF_WIDTH + 1,
      friction: SURFACE_FRICTION,
      thickness: THICKNESS,
      before: upstream ? upstream[upstream.length - 2] : undefined,
      after: downstream[1],
    });
    return body;
  }

  function streamSpans(focusZ: number): void {
    const from = Math.max(0, focusZ - KEEP_BEHIND);
    const to = focusZ + KEEP_AHEAD;
    for (const [z0, span] of spans) {
      if (span.z1 < from || z0 > to) {
        world.removeRigidBody(span.body);
        spans.delete(z0);
      }
    }
    const firstWall = Math.floor(from / WALL_SECTION);
    const lastWall = Math.floor(to / WALL_SECTION);
    for (const [section, body] of wallSections) {
      if (section < firstWall || section > lastWall) {
        world.removeRigidBody(body);
        wallSections.delete(section);
      }
    }
    for (let section = firstWall; section <= lastWall; section++) {
      if (!wallSections.has(section)) wallSections.set(section, buildWalls(section));
    }
    for (let z = from; z < to; ) {
      const part = profile.partAt(z);
      if (!spans.has(part.z0)) spans.set(part.z0, { z1: part.z1, body: buildSpan(part) });
      z = part.z1 + 0.001;
    }
  }

  // ---- looks, gadgets and scenery, in chunks

  /** Paint lies on the road: it takes shadows but must not cast them. */
  function paintLine(geometry: THREE.BufferGeometry): THREE.Mesh {
    const line = new THREE.Mesh(geometry, skinMaterial);
    line.userData.noShadow = true;
    line.receiveShadow = true;
    return line;
  }

  function buildChunk(index: number): Chunk {
    const z0 = index * CHUNK_LENGTH;
    const z1 = z0 + CHUNK_LENGTH;
    const group = new THREE.Group();
    const textures: THREE.Texture[] = [];

    // The first chunk also covers the run-up behind the start line.
    const edges: number[] = [];
    if (index === 0) for (let z = -Math.ceil(START_RUNUP / SLAB_LENGTH) * SLAB_LENGTH; z < 0; z += SLAB_LENGTH) edges.push(z);
    for (let i = 0; i <= SLABS_PER_CHUNK; i++) edges.push(z0 + i * SLAB_LENGTH);

    for (let i = 0; i + 1 < edges.length; i++) {
      const za = edges[i]!;
      const zb = edges[i + 1]!;
      const ya = profile.heightAt(za);
      const yb = profile.heightAt(zb);
      const length = Math.hypot(zb - za, ya - yb);
      const tilt = new THREE.Quaternion().setFromAxisAngle(X_AXIS, Math.atan2(ya - yb, zb - za));
      const mid = new THREE.Vector3(0, (ya + yb) / 2, (za + zb) / 2);
      const normal = new THREE.Vector3(0, 1, 0).applyQuaternion(tilt);

      // The Toy Car Kit's straight piece, stretched over the slab. Its surface
      // sits a third of the way up its box and its rails begin 90% of the way out.
      const visualWidth = (HALF_WIDTH * 2) / 0.9;
      const tall = theme.pieceHeight;
      const visual = trackPiece(
        'kenney-toy-car-kit/track-wide-straight',
        () => {
          const drawn = new THREE.Group();
          drawn.add(new THREE.Mesh(new THREE.BoxGeometry(visualWidth, tall / 3, length), mat(theme.kerb ?? 0xff8a3c)).translateY(-tall / 3));
          for (const side of [-1, 1]) drawn.add(new THREE.Mesh(new THREE.BoxGeometry(visualWidth * 0.05, tall, length), mat(theme.kerb ?? 0xf26a1b)).translateX(side * visualWidth * 0.475));
          return drawn;
        },
        [visualWidth, tall, length + 0.04],
      );
      // The slab is straight and the hill is curved: keep the slab just under the true
      // surface everywhere, so the road's skin (below) is always what you see.
      let proud = 0;
      for (let k = 1; k < 8; k++) {
        const z = za + ((zb - za) * k) / 8;
        proud = Math.max(proud, ya + ((yb - ya) * k) / 8 - profile.heightAt(z));
      }
      visual.position.copy(mid).addScaledVector(normal, tall / 6 - 0.01 - proud);
      visual.quaternion.copy(tilt);
      group.add(visual);

      // A dashed centre line, so speed reads at a glance. It rides over the lumps too.
      const dashFrom = za + (zb - za) * 0.275;
      const dashTo = za + (zb - za) * 0.725;
      if (centreLine) group.add(paintLine(reliefStrip(-0.15, 0.15, 1, dashFrom, dashTo, 0.02, centreLine)));
    }
    if (edgeLine) for (const side of [-1, 1]) group.add(paintLine(reliefStrip(side * EDGE_LINE_AT - 0.09, side * EDGE_LINE_AT + 0.09, 1, edges[0]!, z1, 0.02, edgeLine)));

    // The road's skin: the visible surface, lumps and all.
    const skin = new THREE.Mesh(reliefStrip(-HALF_WIDTH, HALF_WIDTH, SKIN_STRIPS, edges[0]!, z1, 0.004), skinMaterial);
    skin.receiveShadow = true;
    group.add(skin);

    for (let z = Math.ceil(Math.max(z0, 1) / MARKER_EVERY) * MARKER_EVERY; z < z1; z += MARKER_EVERY) {
      const arch = ctx.assets.visual(
        'kenney-toy-car-kit/gate-finish',
        () => new THREE.Mesh(new THREE.BoxGeometry(HALF_WIDTH * 2 + 3, 0.6, 0.6), mat(0xf1f2f6)).translateY(8.2),
        { size: [HALF_WIDTH * 2 + 4, 9, 1.6], anchor: 'bottom' },
      );
      arch.position.set(0, profile.heightAt(z) - 0.6, z);
      group.add(arch);
      const sign = distanceSign(z, textures);
      if (sign) {
        sign.position.set(0, profile.heightAt(z) + 9.8, z);
        group.add(sign);
      }
    }

    group.add(scenery.build(index === 0 ? z0 - CHUNK_LENGTH : z0, z1));
    group.add(barriers.build(z0, z1));
    root.add(group);
    const gadgets = layout.between(z0, z1).map((placement) => buildGadget(gadgetEnv, placement));
    return { group, gadgets, textures };
  }

  function dropChunk(index: number): void {
    const chunk = chunks.get(index);
    if (!chunk) return;
    for (const gadget of chunk.gadgets) gadget.dispose();
    root.remove(chunk.group);
    disposeMeshes(chunk.group);
    chunk.group.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshBasicMaterial) child.material.dispose();
    });
    for (const texture of chunk.textures) texture.dispose();
    chunks.delete(index);
  }

  function stream(focusZ: number): void {
    streamSpans(focusZ);
    const first = Math.max(0, Math.floor((focusZ - KEEP_BEHIND) / CHUNK_LENGTH));
    const last = Math.floor((focusZ + KEEP_AHEAD) / CHUNK_LENGTH);
    for (const index of [...chunks.keys()]) if (index < first || index > last) dropChunk(index);
    for (let index = first; index <= last; index++) {
      if (!chunks.has(index)) chunks.set(index, buildChunk(index));
    }
  }

  stream(0);

  // Start gate: looks only.
  const gate = ctx.assets.visual(
    'kenney-toy-car-kit/gate',
    () => new THREE.Mesh(new THREE.BoxGeometry(HALF_WIDTH * 2, 0.4, 0.4), mat(0xe9d8a6)).translateY(5),
    { size: [HALF_WIDTH * 2 + 3, 7, 1.4], anchor: 'bottom' },
  );
  gate.position.set(0, profile.heightAt(1.5) - 0.5, 1.5);
  gate.quaternion.setFromAxisAngle(X_AXIS, profile.slopeAt(1.5));
  root.add(gate);

  return {
    seed,
    theme: { id: theme.id, name: theme.name },
    start: { position: { x: 0, y: profile.heightAt(0), z: 0 }, pitch: profile.slopeAt(0) },
    halfWidth: HALF_WIDTH,
    heightAt: profile.heightAt,
    slopeAt: profile.slopeAt,
    fixedUpdate(dt, vehicles) {
      wallGuide.fixedUpdate(dt, vehicles);
      for (const chunk of chunks.values()) for (const gadget of chunk.gadgets) gadget.fixedUpdate?.(dt, vehicles);
      props.fixedUpdate(dt, vehicles);
      tape.fixedUpdate(dt, vehicles);
    },
    update(dt, focusZ) {
      stream(focusZ);
      for (const chunk of chunks.values()) for (const gadget of chunk.gadgets) gadget.update?.(dt);
      props.update(dt, focusZ);
      tape.update(dt, focusZ);
      fx.update(dt);
    },
    dispose() {
      for (const index of [...chunks.keys()]) dropChunk(index);
      tape.dispose();
      props.dispose();
      for (const span of spans.values()) world.removeRigidBody(span.body);
      spans.clear();
      for (const body of wallSections.values()) world.removeRigidBody(body);
      wallSections.clear();
      disposeMeshes(gate);
      fx.dispose();
      scenery.dispose();
      barriers.dispose();
      kerbMaterial?.dispose();
      dropRelief();
      skinMaterial.dispose();
      ctx.scene.remove(root);
      for (const material of materials.values()) material.dispose();
    },
  };
}

/** The weather's wind across the road, m/s, for the caution tape. */
let windSpeed = TAPE_TUNING.wind;

export function createTrackModule(ctx: GameContext): TrackModule {
  warmShapes();
  ctx.bus.on('weather:change', ({ wind }) => {
    windSpeed = TAPE_TUNING.wind * Math.sign(wind || 1) + wind;
  });
  return { create: (seed) => createTrack(ctx, seed, themeOverride() ?? themeFor(seed)) };
}
