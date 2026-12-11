/**
 * The physics vehicle.
 *
 * One heavy rigid body carries the frame, the wheels
 * and every piece of glued-on junk, each as its own collider with its own
 * real-world mass. Rapier works out the total mass, the centre of mass and
 * the rotational inertia from those, so where junk is stuck changes how the
 * vehicle balances, pitches and rolls.
 *
 * The wheels are not separate bodies on joints (light wheels jointed to a
 * heavy fridge make a solver jitter and bounce like a toy). Instead each
 * wheel is simulated directly, every physics step:
 *
 *   1. Suspension. A wheel-shaped probe is swept down from the wheel stub to find
 *      the ground. How far the wheel is pushed up gives a spring force (the
 *      axle bending, in series with the tyre squashing) and a damper force,
 *      with a dead, non-bouncy bump stop once the axle can bend no further.
 *      Lumps in the road (`ctx.physics.relief`) are added to the ground the
 *      probe finds: a rigid wheel rides the highest point under its rim, a
 *      squishy tyre flattens over it.
 *   2. Tyre. At the contact patch the wheel resists sliding sideways and
 *      rolls freely forwards, limited by grip times the load it carries, so
 *      a lightly loaded or slippery wheel lets go first. Rolling resistance
 *      and bearing drag hold it back, and bring it to a true standstill.
 *      Each wheel has its own spin, so heavy wheels take effort to spin up.
 *      A vehicle may have any number of wheels: four at the corners, and
 *      extra ones on stubs along the sides, each with its own spring.
 *   3. Air. Drag grows with the square of speed and with frontal area, so
 *      heavy, slim vehicles keep their speed and light, boxy ones do not.
 *
 * Side planks ("wings") do not fly. They are weight far out to the side, a
 * solid outrigger, and a damper: a broad board resists being swung through
 * the air, so they slow rolling and pitching, more so at speed.
 *
 * When the vehicle is on its side or roof the wheels and junk
 * are still solid: it tumbles on their colliders.
 *
 * Everything is a pure function of the build and the physics state: no
 * randomness beyond `build.seed`, so a run replays exactly.
 *
 * Breaking. Side planks, extra wheels and glued junk can be knocked off during a run. Each is a
 * `Piece` with its own break strength from the catalogue (`breakAt`, in g). A hit taken on the
 * piece itself counts in full; a jolt to the whole vehicle (a crash, a hard landing, a blast)
 * reaches it at `JOLT_SHARE`. A piece that lets go is taken off the body, so the vehicle's
 * mass, balance and drag change at once, and carries on as loose debris with the speed and
 * spin it had. Debris never touches the vehicle again, so it cannot trip it or hold up the end
 * of a run. The frame and the four corner wheels are not pieces and never
 * break. For the later durability minigame, make those pieces too and scale the strengths.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { disposeObject } from '../core/assets';
import type { BodyTag, GameContext, PartId, SpawnPoint, Vec3, Vehicle, VehicleBuild } from '../core/contracts';
import type { Unsubscribe } from '../core/events';
import { createRng } from '../core/rng';
import { SOLID_ONLY } from '../core/physics';
import { breakStrength, junkStats } from './catalogue';
import type { JunkStats, Material, WingStats } from './catalogue';
import { layoutFor } from './layout';
import type { WheelMount } from './layout';
import { createCorner, tyreFeel } from './tyre';
import type { Corner, TyreFeel } from './tyre';
import { addRunningGear, bodyVisual, poseRunningGear } from './visuals';

const GRAVITY = 9.81;
const AIR_DENSITY = 1.2;
/** Farther than the chassis can move in one physics step (200 m/s): a bigger jump is a teleport, not motion. */
const MAX_STEP_JUMP = 200 / 60;
/** Drag area of the bare running gear (axles, wheels) in square metres. */
const BASE_DRAG_AREA = 0.12;
/** Rapier cylinders and capsules stand along Y; wheels and axles lie along X. */
const ALONG_X = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
/** The wheel colliders used for tumbling are a little smaller than the wheel, so a rolling wheel never scrapes on its own collider. */
const HUB_SCALE = 0.86;
/** Friction of the surface the grip numbers were tuned on. */
const REFERENCE_SURFACE_FRICTION = 0.9;
/** A contact this many times the vehicle's weight is a full-strength impact. */
const IMPACT_FULL = 6;
const IMPACT_GAP = 0.12;
/**
 * Keeping it on its wheels. In the air the vehicle levels itself with the ground below and
 * points the way it is flying, so it lands on its wheels (the rider throwing their weight
 * about). With two or more wheels down it is left entirely to the suspension.
 */
const AIR_RIGHTING = 22;
const AIR_STEADYING = 7;
/**
 * On the ground with fewer than two wheels down (teetering, or lying on its side) the rider
 * leans to rock it back: a twist of ROCK_ASSIST times the vehicle's weight times half its
 * track width, no more. Gravity does the rest, so it is real physics with a push. Almost
 * every build, even off its roof, gets rolled back onto its wheels; one whose weight hangs
 * way out past its wheels or high above them pulls harder the other way and stays down.
 */
const ROCK_ASSIST = 1.2;
/** Seconds off the ground before it starts levelling itself for the landing. */
const AIR_LEVEL_AFTER = 0.12;
/** Extra pull towards the ground while airborne, as a fraction of gravity: it comes down like something heavy. */
const AIR_WEIGHT = 0.5;
/** Passes over the wheels when solving their forces together. */
const SOLVER_PASSES = 8;
/**
 * How far ahead the spring force looks within a step: 0 is explicit (lively, unstable when stiff),
 * 1 fully implicit (always stable, but soaks up bounce the tyres are meant to have).
 */
const SPRING_IMPLICITNESS = 0.6;
/**
 * Damping ratio of a corner: a floor every axle has, plus the axle's own damping scaled by the
 * tyre (bouncy tyres give more back). Around 0.3 to 0.5 in the end, like a real car: the body
 * visibly works over lumps and settles in a bounce or so, without pogoing.
 */
const DAMPING_FLOOR = 0.1;
const DAMPING_SPAN = 0.8;
/** Rebound is damped this much harder than compression. */
const REBOUND_DAMPING = 1.4;
/** The steepest side of a lump in the road a wheel will feel (rise over run). */
const MAX_LUMP_SLOPE = 0.3;
/** A tyre that squashes this far (metres) takes half the sting out of a lump. */
const HALF_SOFT_SQUISH = 0.03;
/** Wings damp as if the air were always moving at least this fast (m/s), so they steady a slow vehicle a little too. */
const WING_MIN_AIRSPEED = 4;
/** How strongly a board resists being swung through the air, per square metre, per m/s of airspeed. */
const WING_DAMPING = AIR_DENSITY * Math.PI;

/** A jolt to the whole vehicle reaches each glued or bolted-on piece at this fraction of a direct hit. */
const JOLT_SHARE = 0.4;
/** Nothing breaks in the first moments after the gate drops, while the vehicle settles. */
const BREAK_GRACE = 0.5;
/** Loose pieces are cleared away once they are this far behind (or below) the vehicle, and the oldest go when there are too many. */
const DEBRIS_BEHIND = 160;
const DEBRIS_BELOW = 120;
const MAX_DEBRIS = 32;
/**
 * Collision groups. Debris is on a bit of its own that nothing of the vehicle looks at (its
 * colliders, its wheel sweeps, its rays), so a loose piece passes straight through it.
 */
const DEBRIS_BIT = 0x0002;
const VEHICLE_GROUPS = ((0xffff << 16) | (0xffff & ~DEBRIS_BIT)) >>> 0;
const DEBRIS_GROUPS = ((DEBRIS_BIT << 16) | 0xffff) >>> 0;
/** What a wheel may stand on: not debris, and not the track's loose props either (a wheel on a bowling pin launches the vehicle). */
const WHEEL_QUERY = (VEHICLE_GROUPS & SOLID_ONLY) >>> 0;

const junkDragArea = (junk: JunkStats): number => junk.dragArea ?? 0.5 * (junk.half[0] * 2) * (junk.half[1] * 2);
/** Edge on to the wind, plus whatever its tilt shows. */
const wingDragArea = (wing: WingStats): number => wing.span * (wing.thickness + wing.chord * wing.solidity * 0.06);

/** Something that can be knocked off the vehicle. */
interface Piece {
  kind: 'junk' | 'wing' | 'wheel';
  partId: PartId;
  material: Material;
  /** kg */
  mass: number;
  dragArea: number;
  /** The knock that breaks it off, in g. */
  breakAt: number;
  collider: RAPIER.Collider;
  /** A fresh, unplaced copy of its collider, for when it becomes a body of its own. */
  shape: () => RAPIER.ColliderDesc;
  visual: THREE.Object3D | null;
  /** The hardest hit taken on the piece itself since the last step, in g. */
  knock: number;
  /** Junk only: its index in `build.attachments`, and the index of the attachment it is glued onto, if any. */
  attachment?: number;
  on?: number;
}

interface Debris {
  body: RAPIER.RigidBody;
  visual: THREE.Object3D | null;
  /** Pose before the latest physics step, for drawing between steps. */
  prevAt: THREE.Vector3;
  prevTurn: THREE.Quaternion;
}

/** One direction a wheel can push the vehicle in: along the ground normal, forwards, or sideways. */
interface ContactAxis {
  dir: THREE.Vector3;
  /** Lever arm: (patch - centre of mass) x dir. */
  arm: THREE.Vector3;
  /** Change in spin of the body per unit of impulse. */
  turn: THREE.Vector3;
  /** 1 / (how heavy the vehicle feels to a push here). */
  invMass: number;
  groundSpeed: number;
  /** Impulse applied so far this step, N s. */
  impulse: number;
}

/** A wheel's contact with the ground for the current step. */
interface WheelContact {
  n: THREE.Vector3;
  f: THREE.Vector3;
  s: THREE.Vector3;
  patch: THREE.Vector3;
  groundVelocity: THREE.Vector3;
  /** Set when the wheel stands on something that can be pushed. */
  ground: RAPIER.RigidBody | null;
  /** Grip multiplier of the surface. */
  surface: number;
  /** False when the wheel has no forward direction on this surface (it is pointing straight into it). */
  rolls: boolean;
  bias: number;
  softness: number;
  spin: number;
  drive: number;
  resist: number;
  rollSpeed: number;
  axes: [ContactAxis, ContactAxis, ContactAxis];
}

function createContact(): WheelContact {
  const axis = (dir: THREE.Vector3): ContactAxis => ({ dir, arm: new THREE.Vector3(), turn: new THREE.Vector3(), invMass: 0, groundSpeed: 0, impulse: 0 });
  const n = new THREE.Vector3();
  const f = new THREE.Vector3();
  const s = new THREE.Vector3();
  return {
    n, f, s,
    patch: new THREE.Vector3(),
    groundVelocity: new THREE.Vector3(),
    ground: null,
    surface: 1,
    rolls: true,
    bias: 0,
    softness: 0,
    spin: 0,
    drive: 0,
    resist: 0,
    rollSpeed: 2,
    axes: [axis(n), axis(f), axis(s)],
  };
}

interface WheelState {
  contact: WheelContact;
  /** Sideways stiffness of the tyre and axle together, per radian of slip angle, as a multiple of load. */
  cornering: number;
  mount: WheelMount;
  shape: RAPIER.Cylinder;
  hub: RAPIER.Collider;
  /** Set for an extra wheel, which can break off. */
  piece: Piece | null;
  /** The spring above the wheel and its tyre, sharing the load (src/vehicle/tyre.ts). */
  corner: Corner;
  /** Total travel (m) at this wheel: spring plus tyre squash. */
  travel: number;
  /** How flat the tyre is right now decides its grip, bounce, drag and sideways stiffness. */
  feel: TyreFeel;
  /** Burst: it runs on the rim for the rest of the run. */
  popped: boolean;
  /** How far the spring is compressed and the tyre squashed, metres, for the looks. */
  springSquash: number;
  tyreSquash: number;
  /** On its bump stop this step. */
  bottomed: boolean;
  /** How fast the wheel was being pressed into the road at the start of this step, m/s. */
  closing: number;
  /** Moment of inertia around the spin axis. */
  inertia: number;
  /** Bearing drag plus the knock of a lumpy wheel, as a fraction of load (the tyre's own rolling resistance is in `feel`). */
  drag: number;
  /** Built-in misalignment, radians. */
  toe: number;
  /** How far ahead of and behind its middle the wheel feels the road, metres. */
  footprint: number;
  /** How far the rim has curved up off the road at that distance. */
  rimDrop: number;
  /** 0 for a rigid wheel, towards 1 for a tyre that flattens over lumps instead of climbing them. */
  squashy: number;
  wobblePhase: number;
  /** rad/s, positive rolling forwards. */
  spin: number;
  angle: number;
  /** How far the wheel is pushed up from full extension, metres. */
  compression: number;
  grounded: boolean;
  load: number;
  hubY: number;
}

const _q = new THREE.Quaternion();
const _up = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _top = new THREE.Vector3();
const _r = new THREE.Vector3();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _impulse = new THREE.Vector3();
const _linear = new THREE.Vector3();
const _angular = new THREE.Vector3();
const _com = new THREE.Vector3();
const _patch = new THREE.Vector3();
const _v0 = new THREE.Vector3();
const _shapeRot = new THREE.Quaternion();
const _ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
const invInertia = new Float64Array(6);

/** out = (inverse inertia) * c, with the symmetric matrix given as m11 m12 m13 m22 m23 m33. */
function applyInverseInertia(e: ArrayLike<number>, c: THREE.Vector3, out: THREE.Vector3): void {
  out.set(e[0]! * c.x + e[1]! * c.y + e[2]! * c.z, e[1]! * c.x + e[3]! * c.y + e[4]! * c.z, e[2]! * c.x + e[4]! * c.y + e[5]! * c.z);
}

/** Speed of the contact patch along one of its directions, relative to the ground, with every push so far included. */
const speedAlong = (axis: ContactAxis): number => _v.dot(axis.dir) + _w.dot(axis.arm) - axis.groundSpeed;

/** Adds an impulse along a contact direction and updates the working velocities. */
function push(axis: ContactAxis, impulse: number, invMass: number): void {
  axis.impulse += impulse;
  _v.addScaledVector(axis.dir, impulse * invMass);
  _w.addScaledVector(axis.turn, impulse);
}

/** How a wheel meets lumps in the road, from its own size and how far its tyre squashes. */
function roadFeel(wheel: { radius: number; squish: number }): { footprint: number; rimDrop: number; squashy: number } {
  const { radius, squish } = wheel;
  // A rigid wheel touches along a short arc; a squashed tyre along its flattened patch.
  const footprint = Math.max(0.3 * radius, Math.sqrt(2 * radius * squish));
  const rimDrop = radius - Math.sqrt(Math.max(0, radius * radius - footprint * footprint));
  return { footprint, rimDrop, squashy: squish / (squish + HALF_SOFT_SQUISH) };
}

export function spawnVehicle(ctx: GameContext, build: VehicleBuild, at: SpawnPoint): Vehicle {
  const layout = layoutFor(build);
  // A vehicle may be missing wheels (a corner left empty), but not all of them.
  if (!layout || layout.wheels.length === 0) {
    throw new Error(`Unknown parts in build: ${build.frame}, ${build.axle ?? '-'}, ${build.wheels}`);
  }
  const { world } = ctx.physics;
  const { frame, axle } = layout;
  const [hx, hy, hz] = frame.half;
  const rng = createRng(build.seed).fork('vehicle');

  // ------------------------------------------------------------ mass budget
  let totalMass = frame.mass + axle.mass * 2;
  let dragArea = BASE_DRAG_AREA + frame.cd * (hx * 2) * (hy * 2);
  for (const mount of layout.wheels) totalMass += mount.wheel.mass;
  for (const attachment of build.attachments) {
    const junk = junkStats(attachment.part);
    if (!junk) continue;
    totalMass += junk.mass;
    dragArea += junkDragArea(junk);
  }
  for (const mount of layout.wings) {
    totalMass += mount.wing.mass;
    dragArea += wingDragArea(mount.wing);
  }
  /** The share of the vehicle one wheel carries. */
  let cornerMass = totalMass / Math.max(4, layout.wheels.length);
  /** The bump stop, once an axle can bend no further: stiff, and damped so it gives nothing back. */
  const bumpStiffness = totalMass * 1500;
  const bumpDamping = 2 * Math.sqrt(bumpStiffness * cornerMass);

  // ------------------------------------------------------------ suspension set-up
  // The spring and the tyre are two springs in a row; how the squash splits between them,
  // and so how the tyre behaves, depends on the load (src/vehicle/tyre.ts).
  const wheelSetups = layout.wheels.map((mount) => ({ corner: createCorner(axle, mount.wheel, bumpStiffness), travel: mount.travel }));

  // ------------------------------------------------------------ pose on the start line
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), at.pitch);
  const normal = new THREE.Vector3(0, 1, 0).applyQuaternion(tilt);
  // Sit at the height where the springs already carry the weight, so it does not drop or hop when released.
  let rideHeight = 0;
  layout.wheels.forEach((mount, i) => {
    const setup = wheelSetups[i]!;
    const sag = Math.min(setup.travel, setup.corner.settle(cornerMass * GRAVITY * Math.cos(at.pitch)));
    rideHeight = Math.max(rideHeight, mount.wheel.radius - mount.y - sag);
  });
  const centre = new THREE.Vector3(at.position.x, at.position.y, at.position.z).addScaledVector(normal, rideHeight + 0.005);

  // ------------------------------------------------------------ body and colliders
  const chassis = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(centre.x, centre.y, centre.z)
      .setRotation(tilt)
      .setAngularDamping(0.05)
      .setCcdEnabled(true)
      .setCanSleep(false),
  );
  const colliders: RAPIER.Collider[] = [];
  const forceThreshold = totalMass * GRAVITY * 1.5;
  /** What each collider is made of, so an impact can say what got hit. */
  const materials = new Map<number, Material>();
  const add = (desc: RAPIER.ColliderDesc, material: Material): RAPIER.Collider => {
    const collider = world.createCollider(desc.setContactForceEventThreshold(forceThreshold).setCollisionGroups(VEHICLE_GROUPS), chassis);
    colliders.push(collider);
    materials.set(collider.handle, material);
    return collider;
  };
  /** Everything that can break off, in a fixed order: junk, wings, extra wheels. */
  const pieces: Piece[] = [];
  const glue = rng.fork('glue');
  /** A part's break strength on this vehicle: nothing home-made is stuck on equally well. */
  const holds = (kind: Piece['kind'], stats: { breakAt?: number; silly?: boolean }): number => breakStrength(kind, stats) * glue.range(0.75, 1.35);

  // Frame: a box, with its mass centre moved if the part says so (a bathtub is bottom-heavy).
  add(
    RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setMassProperties(
        frame.mass,
        { x: 0, y: (frame.comY ?? -0.7) * hy, z: 0 },
        { x: (frame.mass / 3) * (hy * hy + hz * hz), y: (frame.mass / 3) * (hx * hx + hz * hz), z: (frame.mass / 3) * (hx * hx + hy * hy) },
        { x: 0, y: 0, z: 0, w: 1 },
      )
      .setFriction(frame.friction)
      .setRestitution(frame.restitution),
    frame.material,
  );
  // An old build's two solid axles. New vehicles have none: each wheel is on its own stub.
  for (const z of layout.axleId ? layout.axleZ : []) {
    add(
      RAPIER.ColliderDesc.capsule(Math.max(0.01, layout.axleLength / 2 - axle.radius), axle.radius)
        .setTranslation(0, layout.axleY + axle.travel / 2, z)
        .setRotation(ALONG_X)
        .setMass(axle.mass)
        .setFriction(0.5)
        .setRestitution(0.1),
      axle.material,
    );
  }
  // Glued junk: extra colliders on the same body, so their weight shifts the balance.
  // Junk stacked on junk is the same: one body, every piece's weight where it sits.
  for (const [index, attachment] of build.attachments.entries()) {
    const junk = junkStats(attachment.part);
    if (!junk) continue;
    const [px, py, pz] = attachment.position;
    const rotation = new THREE.Quaternion().fromArray(attachment.rotation).normalize();
    const shape = (): RAPIER.ColliderDesc =>
      (junk.shape === 'ball' ? RAPIER.ColliderDesc.ball(junk.half[0]) : RAPIER.ColliderDesc.cuboid(junk.half[0], junk.half[1], junk.half[2]))
        .setMass(junk.mass)
        .setFriction(junk.friction)
        .setRestitution(junk.restitution);
    const collider = add(shape().setTranslation(px, py, pz).setRotation(rotation), junk.material);
    pieces.push({ kind: 'junk', partId: attachment.part, material: junk.material, mass: junk.mass, dragArea: junkDragArea(junk), breakAt: holds('junk', junk), collider, shape, visual: null, knock: 0, attachment: index, on: attachment.on });
  }

  // Wings: solid boards out to the side. Their weight out there is what makes them a balance pole.
  const wings = layout.wings.map((mount) => {
    const { wing } = mount;
    const shape = (): RAPIER.ColliderDesc => RAPIER.ColliderDesc.cuboid(...mount.half).setMass(wing.mass).setFriction(wing.friction).setRestitution(wing.restitution);
    const collider = add(shape().setTranslation(...mount.position).setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), mount.roll)), wing.material);
    const piece: Piece = { kind: 'wing', partId: mount.wingId, material: wing.material, mass: wing.mass, dragArea: wingDragArea(wing), breakAt: holds('wing', wing), collider, shape, visual: null, knock: 0 };
    pieces.push(piece);
    return {
      piece,
      position: new THREE.Vector3(...mount.position),
      normal: new THREE.Vector3(-Math.sin(mount.roll), Math.cos(mount.roll), 0),
      /** Area that catches the air, times the damping constant. */
      damping: WING_DAMPING * wing.span * wing.chord * wing.solidity,
    };
  });

  const wheels: WheelState[] = layout.wheels.map((mount, i) => {
    const { wheel } = mount;
    const setup = wheelSetups[i]!;
    const tolerance = rng.fork(`wheel-${mount.index}`);
    const hubShape = (scale: number): RAPIER.ColliderDesc =>
      RAPIER.ColliderDesc.cylinder(Math.max(wheel.width / 2, 0.01), wheel.radius * scale)
        .setMass(wheel.mass)
        .setFriction(wheel.grip)
        // A wheel is only as grippy as what it touches: it slides along a smooth wall.
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(wheel.bounce * 0.5);
    const hub = add(hubShape(HUB_SCALE).setTranslation(mount.x, mount.y, mount.z).setRotation(ALONG_X), wheel.material);
    // Only the wheels beyond the four corners can come off. Loose, a wheel is its full size.
    const piece: Piece | null =
      mount.axleIndex < 0
        ? { kind: 'wheel', partId: mount.wheelId, material: wheel.material, mass: wheel.mass, dragArea: 0, breakAt: holds('wheel', wheel), collider: hub, shape: () => hubShape(1), visual: null, knock: 0 }
        : null;
    if (piece) pieces.push(piece);
    return {
      piece,
      mount,
      shape: new RAPIER.Cylinder(Math.max(wheel.width / 2, 0.02), wheel.radius),
      hub,
      contact: createContact(),
      cornering: 10 * (1 - 0.65 * axle.flex),
      ...setup,
      feel: tyreFeel(wheel, 0, false),
      popped: false,
      springSquash: 0,
      tyreSquash: 0,
      bottomed: false,
      closing: 0,
      inertia: Math.max(1e-4, wheel.hoop * wheel.mass * wheel.radius * wheel.radius),
      drag: axle.drag + (wheel.lumps ? wheel.lumps[1] * 0.08 : 0),
      // Nothing home-made is perfectly straight, and bendy axles hold alignment worse.
      toe: tolerance.range(-1, 1) * 0.0004 * (1 + 3 * axle.flex),
      ...roadFeel(wheel),
      wobblePhase: tolerance.range(0, Math.PI * 2),
      spin: 0,
      angle: 0,
      compression: 0,
      grounded: false,
      load: 0,
      hubY: mount.y,
    };
  });

  // ------------------------------------------------------------ visuals
  const root = new THREE.Group();
  root.name = 'vehicle';
  const body = bodyVisual(ctx.assets, layout, build.attachments);
  const gear = addRunningGear(ctx.assets, body, layout);
  root.add(body);
  ctx.scene.add(root);
  // Each piece's own visual, so it can leave with the piece. `bodyVisual` adds them in the same order as the pieces.
  for (const kind of ['junk', 'wing'] as const) {
    const visuals = body.children.filter((child) => child.name === kind);
    pieces.filter((piece) => piece.kind === kind).forEach((piece, i) => (piece.visual = visuals[i] ?? null));
  }
  wheels.forEach((wheel, i) => {
    if (wheel.piece) wheel.piece.visual = gear.wheels[i] ?? null;
  });

  // ------------------------------------------------------------ state
  const own = new Set(colliders.map((c) => c.handle));
  /** How far each corner's wheel is pushed up, by mount index, for the visuals. */
  const lifts: number[] = new Array(4 + (build.extraWheels?.length ?? 0)).fill(0);
  /** Contact listeners, by collider handle. */
  const unsubscribes = new Map<number, Unsubscribe>();
  const pieceOf = new Map<number, Piece>(pieces.map((piece) => [piece.collider.handle, piece]));
  const debris: Debris[] = [];
  /** The layout's own list, which the running gear is posed from: kept in step with `wheels`. */
  const wheelMounts = layout.wheels;
  const breakRng = rng.fork('breaks');
  /** The hardest knock the vehicle took anywhere since the last step, in g. */
  let jolt = 0;
  let sinceRelease = 0;
  let held = false;
  let airborne = false;
  let airTime = 0;
  /** Seconds with nothing touching, before we call it airborne (lumpy wheels skip for a frame or two). */
  let looseFor = 0;
  let sinceImpact = 1;

  let pendingImpact = 0;
  let pendingMaterial: Material = frame.material;

  const bodyTouchingSomething = (): boolean => {
    let touching = false;
    for (const collider of colliders) {
      world.contactPairsWith(collider, (other) => {
        if (touching || own.has(other.handle)) return;
        world.contactPair(collider, other, (manifold) => {
          if (manifold.numContacts() > 0) touching = true;
        });
      });
      if (touching) break;
    }
    return touching;
  };

  const reportImpact = (force: number, material: Material): void => {
    jolt = Math.max(jolt, force / (totalMass * GRAVITY));
    const strength = Math.min(1, force / (totalMass * GRAVITY * IMPACT_FULL));
    if (strength <= pendingImpact) return;
    pendingImpact = strength;
    pendingMaterial = material;
  };

  /**
   * Suspension and tyre forces for every wheel. Returns how many wheels are on the ground.
   *
   * All the wheels push on the same body, so their forces are solved together,
   * a few passes over the wheels each step, the way a physics engine solves
   * contacts. Springs and dampers are solved implicitly (as "soft" contacts),
   * which keeps a stiff axle under a heavy load rock steady instead of buzzing.
   */
  function stepWheels(dt: number): number {
    const rotation = chassis.rotation();
    _q.set(rotation.x, rotation.y, rotation.z, rotation.w);
    _up.set(0, 1, 0).applyQuaternion(_q);
    _fwd.set(0, 0, 1).applyQuaternion(_q);
    _right.set(1, 0, 0).applyQuaternion(_q);
    _shapeRot.copy(_q).multiply(ALONG_X);
    const position = chassis.translation();
    const linvel = chassis.linvel();
    const angvel = chassis.angvel();
    _v.set(linvel.x, linvel.y, linvel.z);
    _v0.copy(_v);
    _w.set(angvel.x, angvel.y, angvel.z);
    const com = chassis.worldCom();
    _com.set(com.x, com.y, com.z);
    const mass = chassis.mass();
    const invMass = 1 / mass;
    // Copied at once: Rapier hands back a view of its own memory, which the sweeps below overwrite.
    const inertiaView = chassis.effectiveWorldInvInertia().elements;
    for (let k = 0; k < 6; k++) invInertia[k] = inertiaView[k]!;
    const speed = _v.length();
    const castDirection = { x: -_up.x, y: -_up.y, z: -_up.z };
    const shimmy = axle.flex * 0.05 * Math.min(1, (speed / (8 + 22 * (1 - axle.flex))) ** 2);

    // ---- find the ground under each wheel and set up its contact
    let grounded = 0;
    const relief = ctx.physics.relief as GameContext['physics']['relief'] | undefined;
    for (const wheel of wheels) {
      const { mount, contact } = wheel;
      const radius = mount.wheel.radius;
      // Start above the highest the wheel can go, so a bottomed-out wheel is still found.
      const margin = Math.min(radius * 0.5, 0.15);
      _top.set(mount.x, mount.y + wheel.travel + margin, mount.z).applyQuaternion(_q);
      _top.x += position.x;
      _top.y += position.y;
      _top.z += position.z;
      const reach = wheel.travel + margin;
      const hit = world.castShape(_top, _shapeRot, castDirection, wheel.shape, 0, reach, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, WHEEL_QUERY, undefined, chassis);
      // A ray straight down through the wheel's centre as well. It gives a dependable ground
      // normal (the sweep's own is not, when a flat tread lands square on a flat surface), and
      // it catches the ground on the rare step where the sweep misses it altogether.
      _ray.origin.x = _top.x;
      _ray.origin.y = _top.y;
      _ray.origin.z = _top.z;
      _ray.dir = castDirection;
      const below = world.castRayAndGetNormal(_ray, reach + radius * 1.5, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, WHEEL_QUERY, undefined, chassis);
      wheel.grounded = false;
      wheel.compression = 0;
      wheel.bottomed = false;
      wheel.load = 0;
      contact.ground = null;
      const n = contact.n;
      let fall = Infinity; // how far the wheel can drop from the top of its travel before it touches
      let under: RAPIER.Collider | null = null;
      if (below && below.timeOfImpact > 0) {
        n.set(below.normal.x, below.normal.y, below.normal.z);
        const facing = n.dot(_up);
        if (facing > 0.35) {
          fall = below.timeOfImpact - radius / facing;
          under = below.collider;
        }
      }
      if (hit && hit.time_of_impact <= fall) {
        fall = hit.time_of_impact;
        under = hit.collider;
        // Nothing flat under the centre (the wheel is on an edge or a bump): take the sweep's normal.
        if (!below || below.timeOfImpact <= 0 || below.timeOfImpact - radius > fall + radius * 0.5) n.set(hit.normal1.x, hit.normal1.y, hit.normal1.z);
      }
      if (!under) continue;
      // Lumps in the road. The solid track is smooth; its lumps are a height the wheel rides over.
      if (relief && Number.isFinite(fall) && (under.parent()?.userData as BodyTag | undefined)?.kind === 'track') {
        const wx = _top.x - _up.x * fall;
        const wz = _top.z - _up.z * fall;
        const a = wheel.footprint;
        const here = relief.heightAt(wx, wz);
        const ahead = relief.heightAt(wx, wz + a);
        const behind = relief.heightAt(wx, wz - a);
        if (here > 0 || ahead > 0 || behind > 0) {
          const b = Math.max(mount.wheel.width / 2, 0.06);
          // A hard wheel stands on the highest thing under its rim, and feels every lump.
          // A squishy tyre flattens where it meets the road and takes the average instead.
          const rigid = Math.max(here, ahead - wheel.rimDrop, behind - wheel.rimDrop);
          const soft = wheel.squashy;
          fall -= rigid + ((here + ahead + behind) / 3 - rigid) * soft;
          // The lump's slope tips the push from the road: a jolt back going up it, a shove going down.
          let gz = ((ahead - behind) / (2 * a)) * (1 - 0.5 * soft);
          let gx = (relief.heightAt(wx + b, wz) - relief.heightAt(wx - b, wz)) / (2 * b);
          const steep = Math.hypot(gx, gz);
          if (steep > MAX_LUMP_SLOPE) {
            gx *= MAX_LUMP_SLOPE / steep;
            gz *= MAX_LUMP_SLOPE / steep;
          }
          if (n.y > 0.35) {
            n.multiplyScalar(1 / n.y);
            n.x -= gx;
            n.z -= gz;
            n.normalize();
          }
        }
      }
      if (fall >= reach) continue;
      // Walls, and anything the wheel only brushes sideways, are left to the solid colliders.
      if (n.dot(_up) < 0.35) continue;
      const drop = reach - Math.max(fall, 0);
      // A wheel that is not round sits lower when a flat spot is underneath.
      const lumps = mount.wheel.lumps;
      const dip = lumps ? (lumps[1] * radius * (1 - Math.cos(lumps[0] * wheel.angle))) / 2 : 0;
      const compression = drop - dip;
      if (compression <= 0) continue;
      wheel.grounded = true;
      wheel.compression = compression;
      grounded++;

      // The contact patch: straight below the middle of the wheel, along the ground normal.
      // (The sweep's own contact point wanders across the width of the tread, which would rock the vehicle.)
      _patch.set(mount.x, mount.y + drop, mount.z).applyQuaternion(_q);
      _patch.x += position.x;
      _patch.y += position.y;
      _patch.z += position.z;
      _patch.addScaledVector(n, -radius);
      contact.patch.copy(_patch);
      const r = _r.copy(_patch).sub(_com);

      // Forward and sideways along the ground, with this wheel's misalignment and wobble.
      const steer = wheel.toe + shimmy * Math.sin(wheel.wobblePhase);
      const f = contact.f.copy(_fwd).addScaledVector(_right, Math.tan(steer));
      f.addScaledVector(n, -f.dot(n));
      contact.rolls = f.lengthSq() > 1e-6;
      if (contact.rolls) f.normalize();
      else f.copy(_fwd);
      contact.s.crossVectors(n, f);

      // What the ground itself is doing there (a conveyor, a moving platform, a loose crate).
      const ground = under.parent();
      contact.groundVelocity.set(0, 0, 0);
      if (ground && !ground.isFixed()) {
        const gv = ground.linvel();
        const gw = ground.angvel();
        const gp = ground.translation();
        _tmp.set(_patch.x - gp.x, _patch.y - gp.y, _patch.z - gp.z);
        contact.groundVelocity.set(gw.x, gw.y, gw.z).cross(_tmp);
        contact.groundVelocity.x += gv.x;
        contact.groundVelocity.y += gv.y;
        contact.groundVelocity.z += gv.z;
        if (ground.isDynamic()) contact.ground = ground;
      }
      contact.surface = Math.min(1.3, Math.max(0.15, under.friction() / REFERENCE_SURFACE_FRICTION));

      // For each direction: how a push there turns the body, and how heavy the body feels to it.
      for (const axis of contact.axes) {
        axis.arm.crossVectors(r, axis.dir);
        applyInverseInertia(invInertia, axis.arm, axis.turn);
        axis.invMass = invMass + axis.arm.dot(axis.turn);
        axis.groundSpeed = contact.groundVelocity.dot(axis.dir);
        axis.impulse = 0;
      }

      // Spring and damper for this step, folded into one soft contact. The spring and the tyre
      // share the squash; past the end of both, the stop is stiff and dead.
      const closing = -(_v.dot(n) + _w.dot(contact.axes[0].arm) - contact.axes[0].groundSpeed);
      const lumpRate = lumps ? (-lumps[1] * radius * lumps[0] * Math.sin(lumps[0] * wheel.angle) * wheel.spin) / 2 : 0;
      const squash = wheel.corner.squash(Math.min(compression, wheel.travel + 0.03), wheel.popped);
      wheel.springSquash = squash.spring;
      wheel.tyreSquash = squash.tyre;
      wheel.bottomed = squash.springBottomed;
      wheel.closing = closing;
      const flat = mount.wheel.squish > 0 ? squash.tyre / mount.wheel.squish : 0;
      wheel.feel = tyreFeel(mount.wheel, flat, wheel.popped);
      const stiffness = squash.rate;
      // Bouncy tyres give energy back; a squashed one is dead, like everything else heavy here.
      const ratio = DAMPING_FLOOR + axle.damping * (DAMPING_SPAN - 0.5 * wheel.feel.bounce);
      let damping = 2 * ratio * Math.sqrt((squash.springBottomed ? Math.min(stiffness, axle.stiffness) : stiffness) * cornerMass);
      // Rebound is damped harder than compression, as on any real suspension: it settles instead of pogoing.
      if (closing + lumpRate <= 0) damping *= REBOUND_DAMPING;
      const preload = squash.force;
      if (squash.springBottomed) damping += bumpDamping;
      contact.bias = dt * (preload + damping * lumpRate);
      contact.softness = dt * (SPRING_IMPLICITNESS * stiffness * dt + damping);
      contact.spin = wheel.spin;
      contact.drive = 0;
      contact.resist = 0;
      contact.rollSpeed = Math.max(Math.abs(_v.dot(f) + _w.dot(contact.axes[1].arm) - contact.axes[1].groundSpeed), 2);
    }

    // ---- solve
    for (let pass = 0; pass < SOLVER_PASSES; pass++) {
      for (const wheel of wheels) {
        if (!wheel.grounded) continue;
        const { contact, mount } = wheel;
        const [normal, along, across] = contact.axes;
        const radius = mount.wheel.radius;

        // Suspension: load = spring + damper, using the speed the wheel will have after the push.
        const closing = -speedAlong(normal);
        const load = Math.max(0, normal.impulse + (contact.bias + contact.softness * closing - normal.impulse) / (1 + contact.softness * normal.invMass));
        push(normal, load - normal.impulse, invMass);
        if (!contact.rolls) continue;

        // Tyre, part 1: spin the wheel up (or down) to match the ground. This costs the vehicle real momentum.
        const spinNow = contact.spin - (contact.drive * radius) / wheel.inertia;
        const slip = speedAlong(along) - spinNow * radius;
        const driveChange = -slip / (along.invMass + (radius * radius) / wheel.inertia);
        contact.drive += driveChange;
        push(along, driveChange, invMass);

        // Part 2: rolling resistance and bearing drag. Never more than it takes to stop,
        // which is what lets a vehicle truly come to rest.
        const resistLimit = (wheel.feel.roll + wheel.drag) * load;
        const resist = Math.max(-resistLimit, Math.min(resistLimit, contact.resist - speedAlong(along) / along.invMass));
        push(along, resist - contact.resist, invMass);
        contact.resist = resist;

        // Part 3: sideways. A tyre pushes back in proportion to how far it is being dragged off its
        // line (its slip angle), so the faster it rolls, the less it resists a given sideways speed.
        const cornering = (wheel.cornering * wheel.feel.cornering * load) / contact.rollSpeed;
        const side = across.impulse + (-cornering * speedAlong(across) - across.impulse) / (1 + cornering * across.invMass);
        push(across, side - across.impulse, invMass);

        // All of it has to come out of the grip the load allows.
        const limit = mount.wheel.grip * wheel.feel.grip * contact.surface * load;
        const wanted = Math.hypot(along.impulse, across.impulse);
        if (wanted > limit) {
          const scale = limit / wanted;
          contact.drive *= scale;
          contact.resist *= scale;
          push(along, along.impulse * (scale - 1), invMass);
          push(across, across.impulse * (scale - 1), invMass);
        }
      }
    }

    // ---- hand the result to the physics engine
    _linear.set(0, 0, 0);
    _angular.set(0, 0, 0);
    for (const wheel of wheels) {
      if (!wheel.grounded) {
        // Spinning freely in the air: only the bearings slow it.
        wheel.spin *= Math.exp(-(0.2 + axle.drag * 25) * dt);
        continue;
      }
      const { contact } = wheel;
      wheel.load = contact.axes[0].impulse / dt;
      // Slammed onto its rim: an air tyre pinches and bursts, and runs on the rim from then on.
      if (!wheel.popped && wheel.tyreSquash >= wheel.mount.wheel.squish * 0.98 && 0.5 * cornerMass * wheel.closing * wheel.closing > wheel.corner.pinchEnergy && sinceRelease > BREAK_GRACE) {
        wheel.popped = true;
        ctx.bus.emit('vehicle:impact', { strength: 0.9, position: { x: contact.patch.x, y: contact.patch.y, z: contact.patch.z }, material: 'rubber' });
      }
      // Slamming onto the stops is an impact, even though no solid part touched the ground.
      if (wheel.bottomed && wheel.load > cornerMass * GRAVITY * 4) {
        reportImpact(wheel.load, wheel.mount.wheel.material);
        if (wheel.piece) wheel.piece.knock = Math.max(wheel.piece.knock, wheel.load / (totalMass * GRAVITY));
      }
      wheel.spin = contact.spin - (contact.drive * wheel.mount.wheel.radius) / wheel.inertia;
      _impulse.set(0, 0, 0);
      for (const axis of contact.axes) {
        _impulse.addScaledVector(axis.dir, axis.impulse);
        _angular.addScaledVector(axis.arm, axis.impulse);
      }
      _linear.add(_impulse);
      // Whatever the wheel stands on gets pushed back just as hard.
      if (contact.ground) contact.ground.applyImpulseAtPoint({ x: -_impulse.x, y: -_impulse.y, z: -_impulse.z }, contact.patch, true);
    }

    // Air drag, through the centre of mass.
    if (speed > 0.01) {
      const k = -0.5 * AIR_DENSITY * dragArea * speed * dt;
      _linear.addScaledVector(_v0, Math.max(k, -mass)); // never enough to reverse it
    }
    chassis.applyImpulse(_linear, true);
    chassis.applyTorqueImpulse(_angular, true);

    // Bookkeeping for looks, and keep each solid wheel where its wheel really is.
    for (const wheel of wheels) {
      wheel.angle += wheel.spin * dt;
      wheel.wobblePhase += wheel.spin * 0.3 * dt;
      const y = wheel.mount.y + Math.min(wheel.compression, wheel.travel);
      if (Math.abs(y - wheel.hubY) > 0.002) {
        wheel.hubY = y;
        wheel.hub.setTranslationWrtParent({ x: wheel.mount.x, y, z: wheel.mount.z });
      }
    }
    return grounded;
  }

  /**
   * The air on the wings. Each board resists moving flat-on through the air, but only as far
   * as the vehicle's turning goes: it is a twist that slows rolling and pitching, never a lift.
   * Solved implicitly, so even a vehicle covered in fence panels cannot be made to shake.
   */
  function stepWings(dt: number): void {
    const rotation = chassis.rotation();
    _q.set(rotation.x, rotation.y, rotation.z, rotation.w);
    const angvel = chassis.angvel();
    _w.set(angvel.x, angvel.y, angvel.z);
    const linvel = chassis.linvel();
    const airspeed = Math.max(WING_MIN_AIRSPEED, Math.hypot(linvel.x, linvel.y, linvel.z));
    const com = chassis.localCom();
    const inertiaView = chassis.effectiveWorldInvInertia().elements;
    for (let k = 0; k < 6; k++) invInertia[k] = inertiaView[k]!;
    _angular.set(0, 0, 0);
    for (const wing of wings) {
      _r.set(wing.position.x - com.x, wing.position.y - com.y, wing.position.z - com.z).applyQuaternion(_q);
      _tmp.copy(wing.normal).applyQuaternion(_q);
      const arm = _patch.crossVectors(_r, _tmp);
      applyInverseInertia(invInertia, arm, _top);
      const c = wing.damping * airspeed * dt;
      const impulse = (-c * _w.dot(arm)) / (1 + c * arm.dot(_top));
      _w.addScaledVector(_top, impulse);
      _angular.addScaledVector(arm, impulse);
    }
    chassis.applyTorqueImpulse(_angular, true);
  }

  /** Takes a piece off the vehicle and sets it loose as a body of its own, moving as it was. */
  function breakOff(piece: Piece): void {
    const { collider } = piece;
    const rotation = chassis.rotation();
    _q.set(rotation.x, rotation.y, rotation.z, rotation.w);
    const at = collider.translation();
    const position = { x: at.x, y: at.y, z: at.z };
    const turned = collider.rotation();
    const colliderRotation = new THREE.Quaternion(turned.x, turned.y, turned.z, turned.w);
    // The loose body takes the visual's orientation, so the visual can simply follow it.
    const bodyRotation = piece.visual ? _q.clone().multiply(piece.visual.quaternion) : colliderRotation.clone();
    // It leaves with the speed that point of the vehicle had, plus a small shove outwards and upwards.
    const linvel = chassis.linvel();
    const angvel = chassis.angvel();
    const com = chassis.worldCom();
    _w.set(angvel.x, angvel.y, angvel.z);
    _r.set(position.x - com.x, position.y - com.y, position.z - com.z);
    const velocity = new THREE.Vector3().crossVectors(_w, _r);
    velocity.x += linvel.x;
    velocity.y += linvel.y;
    velocity.z += linvel.z;
    _r.y = 0;
    if (_r.lengthSq() > 1e-6) velocity.addScaledVector(_r.normalize(), breakRng.range(0.6, 1.8));
    velocity.y += breakRng.range(0.5, 1.5);
    const spin = new THREE.Vector3(breakRng.range(-1, 1), breakRng.range(-1, 1), breakRng.range(-1, 1)).multiplyScalar(3).add(_w);
    const wheelIndex = wheels.findIndex((wheel) => wheel.piece === piece);
    // A wheel keeps turning: it bounces off and rolls on down the hill by itself.
    if (wheelIndex >= 0) spin.addScaledVector(_right.set(1, 0, 0).applyQuaternion(_q), wheels[wheelIndex]!.spin);

    // Off the vehicle. Rapier works the mass, centre of mass and inertia out again from what is left.
    unsubscribes.get(collider.handle)?.();
    unsubscribes.delete(collider.handle);
    pieceOf.delete(collider.handle);
    materials.delete(collider.handle);
    own.delete(collider.handle);
    colliders.splice(colliders.indexOf(collider), 1);
    pieces.splice(pieces.indexOf(piece), 1);
    world.removeCollider(collider, true);
    chassis.recomputeMassPropertiesFromColliders();
    totalMass -= piece.mass;
    dragArea -= piece.dragArea;
    if (wheelIndex >= 0) {
      // The wheel's spring and stub of axle stay behind with nothing on them; they are simply taken away.
      wheels.splice(wheelIndex, 1);
      wheelMounts.splice(wheelIndex, 1);
      gear.wheels.splice(wheelIndex, 1);
      for (const leftover of [gear.springs.splice(wheelIndex, 1)[0], gear.stubs.splice(wheelIndex, 1)[0]]) {
        if (!leftover) continue;
        leftover.removeFromParent();
        disposeObject(leftover);
      }
    }
    const wingIndex = wings.findIndex((wing) => wing.piece === piece);
    if (wingIndex >= 0) wings.splice(wingIndex, 1);
    cornerMass = totalMass / Math.max(4, wheels.length);

    const loose = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(position.x, position.y, position.z)
        .setRotation(bodyRotation)
        .setLinvel(velocity.x, velocity.y, velocity.z)
        .setAngvel(spin)
        .setLinearDamping(0.05)
        .setAngularDamping(0.4),
    );
    loose.userData = { kind: 'debris', partId: piece.partId } satisfies BodyTag;
    world.createCollider(piece.shape().setRotation(bodyRotation.clone().invert().multiply(colliderRotation)).setCollisionGroups(DEBRIS_GROUPS), loose);
    if (piece.visual) {
      root.add(piece.visual); // out of the body group, into the world
      piece.visual.position.set(position.x, position.y, position.z);
      piece.visual.quaternion.copy(bodyRotation);
    }
    debris.push({ body: loose, visual: piece.visual, prevAt: new THREE.Vector3().copy(position), prevTurn: bodyRotation.clone() });
    ctx.bus.emit('vehicle:break', { kind: piece.kind, partId: piece.partId, position, mass: piece.mass, material: piece.material });
  }

  function removeDebris(index: number): void {
    const [gone] = debris.splice(index, 1);
    if (!gone) return;
    world.removeRigidBody(gone.body);
    if (gone.visual) {
      gone.visual.removeFromParent();
      disposeObject(gone.visual);
    }
  }

  /** Breaks off whatever was knocked hard enough since the last step, and clears away debris left far behind. */
  function stepBreaks(dt: number): void {
    sinceRelease += dt;
    if (sinceRelease > BREAK_GRACE) {
      for (const piece of [...pieces]) {
        if (!pieces.includes(piece)) continue; // already gone with the piece it was stuck to
        if (Math.max(piece.knock, jolt * JOLT_SHARE) >= piece.breakAt) breakWithStack(piece);
      }
    }
    for (const piece of pieces) piece.knock = 0;
    jolt = 0;
    if (debris.length === 0) return;
    const here = chassis.translation();
    for (let i = debris.length - 1; i >= 0; i--) {
      const there = debris[i]!.body.translation();
      if (there.z < here.z - DEBRIS_BEHIND || there.y < here.y - DEBRIS_BELOW) removeDebris(i);
    }
    while (debris.length > MAX_DEBRIS) removeDebris(0);
  }

  /** Breaks a piece off, and with it everything glued on top of it (and on those). */
  function breakWithStack(piece: Piece): void {
    breakOff(piece);
    if (piece.attachment === undefined) return;
    for (const other of pieces.filter((p) => p.on === piece.attachment)) {
      if (pieces.includes(other)) breakWithStack(other);
    }
  }

  /** The up direction to aim for: the ground's below the vehicle, or straight up without any in reach. */
  function groundUp(): THREE.Vector3 {
    const position = chassis.translation();
    _ray.origin.x = position.x;
    _ray.origin.y = position.y;
    _ray.origin.z = position.z;
    _ray.dir = { x: 0, y: -1, z: 0 };
    const below = world.castRayAndGetNormal(_ray, 30, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, WHEEL_QUERY, undefined, chassis);
    const target = _tmp.set(0, 1, 0);
    if (below && below.normal.y > 0.5) target.set(below.normal.x, below.normal.y, below.normal.z);
    return target;
  }

  /** The rider leaning to rock it back onto its wheels: a small, fixed twist (see ROCK_ASSIST). */
  function rockBack(dt: number): void {
    const rotation = chassis.rotation();
    _q.set(rotation.x, rotation.y, rotation.z, rotation.w);
    _up.set(0, 1, 0).applyQuaternion(_q);
    const target = groundUp();
    const turn = _r.crossVectors(_up, target);
    // Flat on its roof the way back is over a side: pick the one it is already leaning to.
    if (turn.lengthSq() < 1e-4) {
      if (_up.dot(target) > 0) return;
      turn.set(0, 0, 1).applyQuaternion(_q);
    }
    let halfTrack = 0.2;
    for (const mount of wheelMounts) halfTrack = Math.max(halfTrack, Math.abs(mount.x));
    const twist = ROCK_ASSIST * chassis.mass() * GRAVITY * halfTrack * dt;
    turn.normalize().multiplyScalar(twist);
    chassis.applyTorqueImpulse({ x: turn.x, y: turn.y, z: turn.z }, true);
  }

  /** Turns the vehicle back towards wheels-down, levelling it in flight. */
  function steady(dt: number): void {
    const rotation = chassis.rotation();
    _q.set(rotation.x, rotation.y, rotation.z, rotation.w);
    _up.set(0, 1, 0).applyQuaternion(_q);
    _fwd.set(0, 0, 1).applyQuaternion(_q);
    const linvel = chassis.linvel();
    const angvel = chassis.angvel();
    _w.set(angvel.x, angvel.y, angvel.z);
    // Level with the ground underneath, if there is any within reach; otherwise with the horizon.
    const target = groundUp();
    // The turn needed to bring "up" onto the target, as an axis scaled by the size of the turn.
    const turn = _r.crossVectors(_up, target);
    const facing = _up.dot(target);
    if (facing < 0) {
      // More than a quarter turn out: full effort, rolling over sideways if it is flat on its roof.
      if (turn.lengthSq() < 1e-4) turn.copy(_fwd);
      turn.normalize();
    }
    {
      // Point the nose along the flight path too, so it does not land sideways and trip.
      _v.set(linvel.x, linvel.y, linvel.z);
      _v.addScaledVector(_up, -_v.dot(_up));
      if (_v.lengthSq() > 9 && facing > 0) {
        _v.normalize();
        if (_v.dot(_fwd) < 0) _v.negate(); // rolling backwards is fine: keep whichever end leads
        turn.add(_patch.crossVectors(_fwd, _v));
      }
    }
    _w.addScaledVector(turn, AIR_RIGHTING * dt).multiplyScalar(Math.max(0, 1 - AIR_STEADYING * dt));
    chassis.setAngvel(_w, true);
  }

  // The chassis pose before the latest physics step, so frames drawn between
  // steps can place the vehicle smoothly (see Physics.alpha).
  const prevAt = new THREE.Vector3();
  const prevTurn = new THREE.Quaternion();
  const drawnAt = new THREE.Vector3();
  const drawnTurn = new THREE.Quaternion();
  let stepped = false;
  function rememberPose(): void {
    const t = chassis.translation();
    const r = chassis.rotation();
    prevAt.set(t.x, t.y, t.z);
    prevTurn.set(r.x, r.y, r.z, r.w);
    stepped = true;
    for (const loose of debris) {
      const lt = loose.body.translation();
      const lr = loose.body.rotation();
      loose.prevAt.set(lt.x, lt.y, lt.z);
      loose.prevTurn.set(lr.x, lr.y, lr.z, lr.w);
    }
  }
  /** Fills drawnAt/drawnTurn with the pose to draw this frame. */
  function drawnPose(): void {
    const t = chassis.translation();
    const r = chassis.rotation();
    drawnAt.set(t.x, t.y, t.z);
    drawnTurn.set(r.x, r.y, r.z, r.w);
    // Nothing to blend from yet, or the chassis jumped (more than any step could move it): draw it where it is.
    if (!stepped || prevAt.distanceToSquared(drawnAt) > MAX_STEP_JUMP * MAX_STEP_JUMP) return;
    const alpha = ctx.physics.alpha;
    drawnAt.lerpVectors(prevAt, drawnAt, alpha);
    drawnTurn.slerpQuaternions(prevTurn, drawnTurn, alpha);
  }

  const vehicle: Vehicle = {
    build,
    object: root,
    chassis,
    bodies: [chassis],
    position: () => {
      const t = chassis.translation();
      return { x: t.x, y: t.y, z: t.z };
    },
    renderPosition: () => {
      drawnPose();
      return { x: drawnAt.x, y: drawnAt.y, z: drawnAt.z };
    },
    renderRotation: () => {
      drawnPose();
      return { x: drawnTurn.x, y: drawnTurn.y, z: drawnTurn.z, w: drawnTurn.w };
    },
    velocity: () => {
      const v = chassis.linvel();
      return { x: v.x, y: v.y, z: v.z };
    },
    speed: () => {
      const v = chassis.linvel();
      return Math.hypot(v.x, v.y, v.z);
    },
    isAirborne: () => airborne,
    setHeld(value) {
      if (held === value) return;
      held = value;
      sinceRelease = 0;
      chassis.setBodyType(value ? RAPIER.RigidBodyType.Fixed : RAPIER.RigidBodyType.Dynamic, true);
    },
    applyImpulse(impulse: Vec3) {
      if (!held) chassis.applyImpulse(impulse, true);
    },
    applyTorqueImpulse(impulse: Vec3) {
      if (!held) chassis.applyTorqueImpulse(impulse, true);
    },
    fixedUpdate(dt) {
      rememberPose(); // core steps the world right after this
      if (held) return;
      stepBreaks(dt);
      const grounded = stepWheels(dt);
      if (wings.length) stepWings(dt);
      sinceImpact += dt;
      if (pendingImpact > 0.05 && sinceImpact >= IMPACT_GAP) {
        ctx.bus.emit('vehicle:impact', { strength: pendingImpact, position: vehicle.position(), material: pendingMaterial });
        sinceImpact = 0;
      }
      pendingImpact = 0;

      const touching = bodyTouchingSomething();
      const loose = grounded === 0 && !touching;
      if (loose) {
        // It comes down like something heavy, whichever way up it is.
        chassis.applyImpulse({ x: 0, y: -AIR_WEIGHT * GRAVITY * chassis.mass() * dt, z: 0 }, true);
        // Only a real jump: a vehicle tripping over leaves the ground for a moment too, and that is its own doing.
        if (looseFor >= AIR_LEVEL_AFTER) steady(dt);
      } else if (grounded < 2) rockBack(dt);
      looseFor = loose ? looseFor + dt : 0;
      if (loose) airTime += dt;
      const nowAirborne = looseFor > 0.06;
      if (nowAirborne !== airborne) {
        airborne = nowAirborne;
        if (airborne) ctx.bus.emit('vehicle:airborne', { position: vehicle.position() });
        else ctx.bus.emit('vehicle:landed', { position: vehicle.position(), airTime });
      }
      if (!loose) airTime = 0;
    },
    update() {
      drawnPose();
      body.position.copy(drawnAt);
      body.quaternion.copy(drawnTurn);
      wheels.forEach((wheel, i) => {
        const visual = gear.wheels[i];
        if (!visual) return;
        const { mount } = wheel;
        const lift = Math.min(wheel.compression, wheel.travel);
        // The hub rides up as far as the spring gives; the rest is the tyre flattening on the road.
        // Squashed from the bottom: the top stays put, the sides bulge.
        const squash = wheel.grounded ? Math.min(wheel.tyreSquash, mount.wheel.squish) : 0;
        const hub = Math.max(0, lift - squash);
        lifts[mount.index] = hub;
        const r = mount.wheel.radius;
        visual.position.set(mount.x, mount.y + hub + squash / 2, mount.z);
        visual.scale.set(1 + (0.6 * squash) / r, 1 - squash / (2 * r), 1 + (0.15 * squash) / r);
        // A bendy axle lets a loaded wheel splay: bottom out, top in.
        // (Twin wheels sit close together, so they stay straight.)
        const lean = wheel.travel > 0 && mount.axleIndex >= 0 ? axle.flex * 0.3 * (lift / wheel.travel) : 0;
        visual.rotation.set(0, wheel.toe, mount.side * lean);
        visual.children[0]!.rotation.x = wheel.angle;
      });
      poseRunningGear(gear, layout, lifts);
      for (const loose of debris) {
        if (!loose.visual) continue;
        const dt = loose.body.translation();
        const dr = loose.body.rotation();
        const alpha = ctx.physics.alpha;
        loose.visual.position.set(dt.x, dt.y, dt.z).lerp(loose.prevAt, 1 - alpha);
        loose.visual.quaternion.set(dr.x, dr.y, dr.z, dr.w);
        loose.visual.quaternion.slerpQuaternions(loose.prevTurn, loose.visual.quaternion, alpha);
      }
    },
    dispose() {
      for (const off of unsubscribes.values()) off();
      for (const loose of debris) world.removeRigidBody(loose.body);
      debris.length = 0;
      world.removeRigidBody(chassis); // also removes its colliders
      ctx.scene.remove(root);
      disposeObject(root);
    },
  };

  chassis.userData = { kind: 'vehicle', vehicle } satisfies BodyTag;
  for (const collider of colliders) {
    const piece = pieceOf.get(collider.handle);
    const material = materials.get(collider.handle) ?? frame.material;
    unsubscribes.set(
      collider.handle,
      ctx.physics.onContactForce(collider, (_other, force) => {
        reportImpact(force, material);
        if (piece) piece.knock = Math.max(piece.knock, force / (totalMass * GRAVITY));
      }),
    );
  }

  vehicle.update(0);
  return vehicle;
}
