/**
 * The parts catalogue: every frame, wheel and piece of junk, with
 * the hidden stats that decide how a vehicle behaves.
 *
 * Stats are never exported outside src/vehicle. The rest of the game sees
 * only `PartInfo` (id, kind, name), because players are meant to find out
 * what a part does by rolling it down the hill.
 *
 * Part ids are permanent: leaderboards store them. Add parts freely, never
 * rename or remove one.
 */
import type { VisualOptions } from '../core/assets';
import type { JunkDump, PartCatalogue, PartId, PartInfo, PartKind } from '../core/contracts';

/** Optional model for a part's looks. Leave it out and the part is drawn by code (src/vehicle/art, junk-art.ts). Physics ignores it. */
export interface PartModel {
  name: string;
  rotation?: VisualOptions['rotation'];
  /** `stretch` (default) fills the part's box exactly; `contain` keeps the model's proportions. */
  fit?: VisualOptions['fit'];
  /**
   * Old axles only: how far to shift the fitted model so its shaft, not the middle of its
   * bounding box, lies on the axle line. [x, y, z] as fractions of the axle's length.
   */
  shift?: [number, number, number];
}

type Half = [number, number, number];

/** What a part is made of. Only picks the sound it makes when it hits something. */
export type Material = 'metal' | 'wood' | 'plastic' | 'rubber' | 'cardboard' | 'soft' | 'ceramic';

export interface FrameStats {
  material: Material;
  model?: PartModel;
  /** Half extents in metres: x across, y up, z along. */
  half: Half;
  /** kg */
  mass: number;
  /** How it slides when it scrapes the ground, 0 (ice) to 1 (rubber). */
  friction: number;
  /** How much it bounces off things, 0 to 1. */
  restitution: number;
  /** Air drag coefficient, applied to the frontal area. */
  cd: number;
  /**
   * Centre of mass, up (+) or down (-) from the middle, as a fraction of the half height.
   * Default -0.7: these are built bottom-heavy, which is what keeps them on their wheels.
   */
  comY?: number;
  /** Where the front and rear wheels sit, as a fraction of the half length. Default 0.75. */
  axleAt?: number;
  /** The height wings are fixed at, as a fraction of the half height. Default 1: flush with the top edge. */
  wingAt?: number;
}

/**
 * How wheels hang off a vehicle: the springs, stubs and bearings between frame and wheel.
 * New vehicles all use `BOLTED_ON`. Builds saved while there was an axle slot use the
 * axle they were built with (`LEGACY_AXLES`), so their scores replay.
 */
export interface AxleStats {
  material: Material;
  model?: PartModel;
  /** How far each wheel sits out from the side of the frame, in metres. Wide is stable, and catches on things. */
  reach: number;
  /** kg, for one axle. */
  mass: number;
  /** Spring rate at each wheel, N/m. */
  stiffness: number;
  /** Damping ratio, 0 (rings like a bell) to 1 (dead). */
  damping: number;
  /** How far a wheel can move up before the axle meets the frame, in metres. */
  travel: number;
  /** 0 (rigid) to 1 (wet noodle): wobble at speed, sloppy steering, wheels splaying under load. */
  flex: number;
  /** Bearing friction, added to the wheels' rolling resistance. */
  drag: number;
  /** Half thickness in metres, for looks and for what it snags on. */
  radius: number;
}

export interface WheelStats {
  material: Material;
  model?: PartModel;
  /** metres */
  radius: number;
  /** metres */
  width: number;
  /** kg, each. */
  mass: number;
  /** Friction against the ground. Under about 0.5 it slides and spins out; over 1 it bites, and can trip the vehicle over. */
  grip: number;
  /** 0 (lands dead) to 1 (space hopper). */
  bounce: number;
  /** Rolling resistance: the fraction of its load that holds it back. */
  roll: number;
  /**
   * How far the tyre can squash before it is flat on its rim, in metres. 0 for rigid wheels.
   * How far it actually squashes depends on the load it carries (see src/vehicle/tyre.ts).
   */
  squish: number;
  /** Spring rate of solid rubber (or cheese), N/m. Air tyres can have a little too, for the carcass. */
  firmness?: number;
  /**
   * Air pressure in kPa, for inflated tyres and tubes. With the tyre's size this sets how much
   * load it carries: a bike tyre at 300 shrugs off a fridge; a pool ring at 1 is flattened by
   * one, unless it has plenty of friends sharing the weight. A squashed tyre loses its bounce,
   * drags and squirms. (About 7 kPa is 1 psi.)
   */
  pressure?: number;
  /**
   * Inflated tyres only: slammed down onto its rim with more than this much energy (joules: half
   * its share of the vehicle's mass times the speed it hits at, squared), it bursts (a pinch flat)
   * and runs on the rim. Heavy vehicles on soft tyres burst them in big landings; light ones never.
   */
  popsAt?: number;
  /** Not round: [number of flat spots or lobes per turn, depth as a fraction of the radius]. */
  lumps?: [number, number];
  /** Where the mass is: 0.5 for a solid disc, 1 for a hoop. Hoops take longer to spin up. */
  hoop: number;
  /**
   * How hard a knock it takes to break it off during a run, in g (see `breakStrength`), when it is
   * an extra wheel; the four corner wheels never come off. Leave it out for the usual figure.
   */
  breakAt?: number;
}

export interface JunkStats {
  material: Material;
  model?: PartModel;
  /** Half extents in metres. A ball uses the first number as its radius. */
  half: Half;
  shape?: 'box' | 'ball';
  /** A long stick lying along X (one of the old axles): drawn as a rod of this radius rather than a box. */
  rod?: number;
  mass: number;
  friction: number;
  restitution: number;
  /** Extra air drag area in square metres, for things that catch the wind. Default: half its frontal area. */
  dragArea?: number;
  /** Rubbish that is only there to be dug through and laughed at: next to no weight, no use. Only changes how the pile is mixed. */
  silly?: boolean;
  /**
   * How hard a knock it takes to break it off the vehicle during a run, in g (see `breakStrength`).
   * Leave it out for the usual figure for this kind of part.
   */
  breakAt?: number;
}

/**
 * A plank fixed to the side of the frame, sticking out like a wing. It does not fly. It is a
 * balance pole (weight far out to the side makes the vehicle slow to roll), an outrigger (the
 * tip touches down before the vehicle can go over) and a damper (broad boards resist being
 * swung through the air, more so at speed). The price is weight, drag and width.
 */
export interface WingStats {
  material: Material;
  model?: PartModel;
  /** How far it sticks out from the side of the frame, in metres. */
  span: number;
  /** Its size along the vehicle, in metres. */
  chord: number;
  /** metres */
  thickness: number;
  /** kg */
  mass: number;
  friction: number;
  restitution: number;
  /** How much of its area catches the air, 0 (a ladder, mostly holes) to 1 (a solid board). */
  solidity: number;
  /**
   * How hard a knock it takes to break it off the vehicle during a run, in g (see `breakStrength`).
   * Leave it out for the usual figure for this kind of part.
   */
  breakAt?: number;
}

/**
 * Break strength. Wings, extra wheels and glued junk can be knocked off during a run; the
 * frame and the four corner wheels never are. The figure is the knock it takes,
 * measured as the deceleration of the whole vehicle in g: a hit taken on the part itself
 * counts in full, a jolt to the rest of the vehicle reaches it weakened (see vehicle.ts).
 * Knocks are sharp: rolling over rough ground is a few g, an ordinary hard landing 10 to 20,
 * a real crash 30 to 50. No two pieces are stuck on equally well, so each vehicle varies
 * these a little, piece by piece.
 * Every part can set its own `breakAt`; these are the figures for parts that do not.
 */
export const DEFAULT_BREAK_AT = {
  /** Bolted through a stub of axle. */
  wheel: 24,
  /** A long lever nailed on at one end. */
  wing: 26,
  /** Glue. */
  junk: 24,
  /** Light rubbish, barely stuck on. */
  silly: 13,
} as const;

export function breakStrength(kind: 'wheel' | 'wing' | 'junk', stats: { breakAt?: number; silly?: boolean }): number {
  return stats.breakAt ?? (kind === 'junk' && stats.silly ? DEFAULT_BREAK_AT.silly : DEFAULT_BREAK_AT[kind]);
}

type Part<K extends PartKind, S> = PartInfo & { kind: K; stats: S };

const frame = (id: PartId, name: string, stats: FrameStats): Part<'frame', FrameStats> => ({ id, kind: 'frame', name, stats });
const wheel = (id: PartId, name: string, stats: WheelStats): Part<'wheel', WheelStats> => ({ id, kind: 'wheel', name, stats });
const junk = (id: PartId, name: string, stats: JunkStats): Part<'junk', JunkStats> => ({ id, kind: 'junk', name, stats });
const wing = (id: PartId, name: string, stats: WingStats): Part<'wing', WingStats> => ({ id, kind: 'wing', name, stats });

// ---------------------------------------------------------------- frames
// Heavy frames punch through the air and roll for ever, but sag on their
// springs. Light ones are held back by the wind. Long ones are stable, short
// wide ones twitchy. Thin ones barely have any drag at all.

export const FRAMES: ReadonlyArray<Part<'frame', FrameStats>> = [
  frame('cardboard-box', 'Cardboard Box', { material: 'cardboard',
    half: [0.45, 0.28, 0.6], mass: 8, friction: 0.8, restitution: 0.1, cd: 1.05,
  }),
  frame('fridge', 'Refrigerator', { material: 'metal',
    half: [0.42, 0.38, 0.95], mass: 90, friction: 0.35, restitution: 0.15, cd: 0.95,
  }),
  frame('twin-bed-frame', 'Twin Bed Frame', { material: 'wood',
    half: [0.52, 0.17, 1.05], mass: 45, friction: 0.7, restitution: 0.4, cd: 0.7,
  }),
  frame('bathtub', 'Bathtub', { material: 'ceramic',
    half: [0.4, 0.26, 0.85], mass: 120, friction: 0.25, restitution: 0.1, cd: 0.8, comY: -0.9,
  }),
  frame('pallet', 'Shipping Pallet', { material: 'wood',
    half: [0.5, 0.07, 0.6], mass: 28, friction: 0.7, restitution: 0.2, cd: 0.6,
  }),
  frame('shopping-cart', 'Shopping Cart', { material: 'metal',
    half: [0.3, 0.3, 0.48], mass: 30, friction: 0.4, restitution: 0.3, cd: 0.45, comY: -0.8, axleAt: 0.85,
  }),
  frame('old-door', 'Old Door', { material: 'wood',
    half: [0.42, 0.035, 1.0], mass: 32, friction: 0.5, restitution: 0.2, cd: 0.5, axleAt: 0.8,
  }),
  frame('couch', 'Couch', { material: 'soft',
    half: [0.85, 0.35, 0.45], mass: 60, friction: 0.9, restitution: 0.45, cd: 1.1, comY: -0.85, wingAt: 0.5, // on the arms
  }),
  // Wide and open: the wind goes through it, and the benches make a broad, steady stance.
  frame('picnic-table', 'Picnic Table', { material: 'wood',
    half: [0.75, 0.37, 0.9], mass: 70, friction: 0.7, restitution: 0.2, cd: 0.5, comY: -0.45, axleAt: 0.8, wingAt: 0.12, // on the benches
  }),
  // A huge, flat, slippery board: next to no drag, and a lot of room for junk.
  frame('ping-pong-table', 'Ping-Pong Table', { material: 'wood',
    half: [0.7, 0.04, 1.25], mass: 55, friction: 0.4, restitution: 0.3, cd: 0.5, axleAt: 0.8,
  }),
  // On its back. The heaviest thing in the yard by a long way: it flattens soft axles and never slows down.
  frame('vending-machine', 'Vending Machine', { material: 'metal',
    half: [0.45, 0.4, 0.92], mass: 260, friction: 0.35, restitution: 0.1, cd: 0.9, comY: -0.8,
  }),
  // Sideways, like the couch, and nearly as heavy as the vending machine, with the weight carried high.
  frame('upright-piano', 'Upright Piano', { material: 'wood',
    half: [0.75, 0.6, 0.3], mass: 200, friction: 0.6, restitution: 0.15, cd: 1.0, comY: -0.35, axleAt: 0.9,
  }),
  // On its back: a big light plastic box that the wind loves.
  frame('porta-potty', 'Porta-Potty', { material: 'plastic',
    half: [0.55, 0.55, 1.1], mass: 75, friction: 0.45, restitution: 0.3, cd: 1.0, comY: -0.75,
  }),
  // On its back: narrow, dense and slim through the air. Quick, and easy to tip.
  frame('filing-cabinet', 'Filing Cabinet', { material: 'metal',
    half: [0.23, 0.31, 0.67], mass: 48, friction: 0.35, restitution: 0.2, cd: 0.6, comY: -0.6, axleAt: 0.8,
  }),
  // Long, narrow and smooth: a fine racing shape, if a morbid one.
  frame('coffin', 'Coffin', { material: 'wood',
    half: [0.33, 0.2, 1.0], mass: 50, friction: 0.45, restitution: 0.15, cd: 0.5, comY: -0.6, axleAt: 0.8,
  }),
  // The slimmest thing in the yard and very long: almost no drag, light, and tippy until it is loaded.
  frame('canoe', 'Canoe', { material: 'plastic',
    half: [0.42, 0.19, 1.45], mass: 32, friction: 0.3, restitution: 0.25, cd: 0.3, comY: -0.6, axleAt: 0.7,
  }),
  frame('hay-bale', 'Hay Bale', { material: 'soft',
    half: [0.55, 0.25, 0.4], mass: 26, friction: 0.95, restitution: 0.05, cd: 1.0, axleAt: 0.8,
  }),
  // ---- second batch (December 2026)
  // On its back: a big wooden box, heavy and steady, and it catches the wind.
  frame('wardrobe', 'Wardrobe', { material: 'wood',
    half: [0.5, 0.3, 0.95], mass: 70, friction: 0.6, restitution: 0.15, cd: 0.95,
  }),
  // The desktop is the heavy part and it is up high: roomy, but it wants to tip.
  frame('office-desk', 'Office Desk', { material: 'wood',
    half: [0.4, 0.37, 0.75], mass: 42, friction: 0.55, restitution: 0.2, cd: 0.8, comY: -0.25, axleAt: 0.85,
  }),
  // Light, tall and boxy, with a roof the wind gets under.
  frame('dog-kennel', 'Dog Kennel', { material: 'wood',
    half: [0.4, 0.4, 0.55], mass: 26, friction: 0.7, restitution: 0.2, cd: 1.1, comY: -0.5,
  }),
  // On its back. Short and dense: a stubby wheelbase that pitches over bumps.
  frame('washing-machine', 'Washing Machine', { material: 'metal',
    half: [0.32, 0.32, 0.42], mass: 72, friction: 0.35, restitution: 0.1, cd: 1.0, comY: -0.6, axleAt: 0.85,
  }),
  // Long and narrow with a tall back: quick through the air, and it leans.
  frame('church-pew', 'Church Pew', { material: 'wood',
    half: [0.28, 0.42, 1.15], mass: 55, friction: 0.6, restitution: 0.15, cd: 0.6, comY: -0.4, axleAt: 0.85,
  }),
  // On its back: light hollow plastic, the cardboard box's tougher cousin.
  frame('wheelie-bin', 'Wheelie Bin', { material: 'plastic',
    half: [0.3, 0.3, 0.52], mass: 14, friction: 0.5, restitution: 0.3, cd: 0.9, axleAt: 0.8,
  }),
  // On its back: long, slim and heavy for its size, a proper racer.
  frame('grandfather-clock', 'Grandfather Clock', { material: 'wood',
    half: [0.25, 0.15, 1.0], mass: 60, friction: 0.5, restitution: 0.15, cd: 0.45, comY: -0.5, axleAt: 0.8,
  }),
  // Big, light and bouncy, and it lands soft.
  frame('mattress', 'Mattress', { material: 'soft',
    half: [0.5, 0.12, 0.98], mass: 24, friction: 0.9, restitution: 0.5, cd: 0.9,
  }),
];

// ---------------------------------------------------------------- suspension
// There is no axle to choose any more: every wheel is bolted onto the frame
// on its own short stub and coil spring. Middling: steady enough under a
// load, soft enough to soak up a landing.

export const BOLTED_ON: AxleStats = {
  material: 'metal',
  reach: 0.06, mass: 1.5, stiffness: 4000, damping: 0.42, travel: 0.12, flex: 0.08, drag: 0.006, radius: 0.025,
};

// Builds saved while vehicles had an axle slot hang their wheels from the axle they
// were built with, front and back, exactly as they did then. Ids are permanent: the
// same things are now ordinary junk (see STICKS), but old builds still name them here.
// The axle was the suspension: stiff ones are steady but pass every bump straight on;
// soft ones soak up landings, sag under heavy loads, lean in the wind and wobble at speed.

type LegacyAxle = { id: PartId; name: string; stats: AxleStats };
export const LEGACY_AXLES: ReadonlyArray<LegacyAxle> = [
  { id: 'rolling-pin', name: 'Rolling Pin', stats: { material: 'wood',
    model: { name: 'axles/rolling-pin' },
    reach: 0.04, mass: 4, stiffness: 6000, damping: 0.5, travel: 0.08, flex: 0.05, drag: 0.003, radius: 0.04,
  } },
  { id: 'broom', name: 'Broom', stats: { material: 'wood',
    reach: 0.3, mass: 3, stiffness: 2500, damping: 0.35, travel: 0.14, flex: 0.45, drag: 0.012, radius: 0.02,
  } },
  { id: 'hockey-stick', name: 'Hockey Stick', stats: { material: 'plastic',
    model: { name: 'axles/hockey-stick', rotation: [0, Math.PI / 2, 0], fit: 'contain', shift: [0, 0, 0.083] },
    reach: 0.2, mass: 2.5, stiffness: 3200, damping: 0.22, travel: 0.14, flex: 0.3, drag: 0.009, radius: 0.02,
  } },
  { id: 'baseball-bat', name: 'Baseball Bat', stats: { material: 'wood',
    model: { name: 'axles/baseball-bat', fit: 'contain' },
    reach: 0.12, mass: 3.5, stiffness: 4500, damping: 0.45, travel: 0.1, flex: 0.1, drag: 0.008, radius: 0.03,
  } },
  { id: 'pool-noodle', name: 'Pool Noodle', stats: { material: 'soft',
    reach: 0.1, mass: 1, stiffness: 900, damping: 0.6, travel: 0.2, flex: 1, drag: 0.02, radius: 0.045,
  } },
  { id: 'crowbar', name: 'Crowbar', stats: { material: 'metal',
    reach: 0.08, mass: 9, stiffness: 12000, damping: 0.3, travel: 0.05, flex: 0, drag: 0.014, radius: 0.016,
  } },
];

// ---------------------------------------------------------------- wheels

export const WHEELS: ReadonlyArray<Part<'wheel', WheelStats>> = [
  wheel('bike-tire', 'Bike Tire', { material: 'rubber',
    radius: 0.33, width: 0.05, mass: 5, grip: 1.0, bounce: 0.5, roll: 0.012, squish: 0.03, pressure: 300, firmness: 8000, popsAt: 400, hoop: 0.95,
  }),
  wheel('pizza-pan', 'Pizza Pan', { material: 'metal',
    radius: 0.2, width: 0.02, mass: 3, grip: 0.3, bounce: 0.05, roll: 0.02, squish: 0, hoop: 0.5,
  }),
  wheel('toilet-seat', 'Toilet Seat', { material: 'plastic',
    radius: 0.23, width: 0.05, mass: 6, grip: 0.6, bounce: 0.1, roll: 0.035, squish: 0, lumps: [2, 0.12], hoop: 0.9,
  }),
  wheel('toy-wheel-small', 'Toy Wheel (Small)', { material: 'rubber',
    radius: 0.13, width: 0.12, mass: 3, grip: 0.85, bounce: 0.25, roll: 0.03, squish: 0.01, firmness: 60000, hoop: 0.6,
  }),
  wheel('toy-wheel-medium', 'Toy Wheel (Medium)', { material: 'rubber',
    radius: 0.16, width: 0.16, mass: 4.5, grip: 0.9, bounce: 0.25, roll: 0.024, squish: 0.012, firmness: 55000, hoop: 0.6,
  }),
  wheel('toy-wheel-large', 'Toy Wheel (Large)', { material: 'rubber',
    radius: 0.19, width: 0.18, mass: 6, grip: 0.95, bounce: 0.3, roll: 0.02, squish: 0.015, firmness: 50000, hoop: 0.6,
  }),
  wheel('stop-sign', 'Stop Sign', { material: 'metal',
    radius: 0.3, width: 0.02, mass: 5, grip: 0.45, bounce: 0.05, roll: 0.028, squish: 0, lumps: [8, 0.076], hoop: 0.5,
  }),
  wheel('inner-tube', 'Inner Tube', { material: 'rubber',
    radius: 0.28, width: 0.14, mass: 3.5, grip: 1.2, bounce: 0.9, roll: 0.04, squish: 0.08, pressure: 8, popsAt: 700, hoop: 0.9,
  }),
  // A big inflatable pool ring. Light as anything and bouncy under a cardboard box; squashed
  // flat and draggy under a fridge, where a hard landing can burst it. Eight of them cope.
  wheel('pool-donut', 'Inflatable Donut', { material: 'rubber',
    radius: 0.42, width: 0.26, mass: 1.2, grip: 0.9, bounce: 0.95, roll: 0.03, squish: 0.2, pressure: 1.2, popsAt: 600, hoop: 0.95, breakAt: 20,
  }),
  wheel('vinyl-record', 'Vinyl Record', { material: 'plastic', breakAt: 15,
    radius: 0.15, width: 0.012, mass: 1.5, grip: 0.35, bounce: 0.02, roll: 0.016, squish: 0, hoop: 0.5,
  }),
  wheel('cheese-wheel', 'Wheel of Cheese', { material: 'soft', breakAt: 17,
    radius: 0.21, width: 0.12, mass: 14, grip: 0.8, bounce: 0.15, roll: 0.045, squish: 0.01, firmness: 40000, hoop: 0.5,
  }),
  // ---- second batch (December 2026)
  // Knobbly and pumped up hard: grippy, a bit bouncy, a good all-rounder if you find four.
  wheel('wheelbarrow-tyre', 'Wheelbarrow Tyre', { material: 'rubber',
    radius: 0.2, width: 0.09, mass: 3, grip: 1.0, bounce: 0.4, roll: 0.026, squish: 0.03, pressure: 200, firmness: 6000, popsAt: 350, hoop: 0.8,
  }),
  // Enormous, heavy and grabby. Carries anything; takes a while to get rolling.
  wheel('tractor-tyre', 'Tractor Tyre', { material: 'rubber', breakAt: 30,
    radius: 0.45, width: 0.22, mass: 28, grip: 1.15, bounce: 0.35, roll: 0.03, squish: 0.05, pressure: 120, firmness: 15000, popsAt: 3000, hoop: 0.85,
  }),
  // A real car wheel: low rolling resistance, takes a heavy load, weighs a lot.
  wheel('spare-tyre', 'Spare Tyre', { material: 'rubber',
    radius: 0.32, width: 0.16, mass: 15, grip: 1.05, bounce: 0.3, roll: 0.013, squish: 0.03, pressure: 250, firmness: 12000, popsAt: 1500, hoop: 0.7,
  }),
  // Solid cast iron: dead, slippery and very heavy. Momentum for days.
  wheel('manhole-cover', 'Manhole Cover', { material: 'metal', breakAt: 35,
    radius: 0.3, width: 0.05, mass: 40, grip: 0.5, bounce: 0.02, roll: 0.02, squish: 0, hoop: 0.5,
  }),
  // Weighs nothing, grips nothing, flies off at the first bump.
  wheel('frisbee', 'Frisbee', { material: 'plastic', breakAt: 12,
    radius: 0.135, width: 0.03, mass: 0.2, grip: 0.4, bounce: 0.3, roll: 0.03, squish: 0, hoop: 0.8,
  }),
  // A plastic reel with the hose still on: wide, hard and draggy.
  wheel('hose-reel', 'Hose Reel', { material: 'plastic',
    radius: 0.24, width: 0.2, mass: 4, grip: 0.7, bounce: 0.2, roll: 0.03, squish: 0.005, firmness: 70000, hoop: 0.7,
  }),
  // Off a car, horn and all. Thin rim on the road: tippy, but it rolls.
  wheel('steering-wheel', 'Steering Wheel', { material: 'rubber', breakAt: 18,
    radius: 0.19, width: 0.04, mass: 2, grip: 0.75, bounce: 0.15, roll: 0.022, squish: 0, hoop: 0.9,
  }),
  // Small and hard. Low to the ground: some frames will scrape.
  wheel('wheelie-bin-wheel', 'Wheelie Bin Wheel', { material: 'plastic',
    radius: 0.11, width: 0.05, mass: 0.8, grip: 0.6, bounce: 0.15, roll: 0.022, squish: 0, hoop: 0.6,
  }),
  // A wooden cable spool: big, heavy, wide and steady.
  wheel('cable-drum', 'Cable Drum', { material: 'wood', breakAt: 30,
    radius: 0.35, width: 0.25, mass: 18, grip: 0.7, bounce: 0.08, roll: 0.03, squish: 0, hoop: 0.6,
  }),
  // Huge and featherlight. It wobbles, it bends, and it is great fun until it isn't.
  wheel('hula-hoop', 'Hula Hoop', { material: 'plastic', breakAt: 10,
    radius: 0.4, width: 0.025, mass: 0.4, grip: 0.45, bounce: 0.5, roll: 0.03, squish: 0, hoop: 1,
  }),
];

// ---------------------------------------------------------------- junk
// Glue-on ballast. Where it goes matters: weight low and central is steady,
// weight high tips over, weight to one side pulls the vehicle that way.

export const JUNK: ReadonlyArray<Part<'junk', JunkStats>> = [
  junk('anvil', 'Anvil', { material: 'metal', breakAt: 18, half: [0.12, 0.11, 0.24], mass: 45, friction: 0.5, restitution: 0.05 }),
  junk('bowling-ball', 'Bowling Ball', { material: 'plastic', half: [0.11, 0.11, 0.11], shape: 'ball', mass: 7, friction: 0.3, restitution: 0.3 }),
  junk('cinder-block', 'Cinder Block', { material: 'ceramic', half: [0.1, 0.1, 0.2], mass: 14, friction: 0.9, restitution: 0.05 }),
  junk('traffic-cone', 'Traffic Cone', { material: 'plastic', half: [0.14, 0.25, 0.14], mass: 2, friction: 0.7, restitution: 0.5 }),
  junk('microwave', 'Microwave', { material: 'metal', half: [0.24, 0.15, 0.18], mass: 13, friction: 0.5, restitution: 0.15 }),
  junk('watermelon', 'Watermelon', { material: 'soft', breakAt: 16, half: [0.14, 0.14, 0.14], shape: 'ball', mass: 8, friction: 0.5, restitution: 0.2 }),
  junk('garden-gnome', 'Garden Gnome', { material: 'ceramic', half: [0.1, 0.2, 0.1], mass: 4, friction: 0.6, restitution: 0.2 }),
  junk('car-battery', 'Car Battery', { material: 'plastic', half: [0.13, 0.1, 0.09], mass: 18, friction: 0.6, restitution: 0.05 }),
  junk('crt-tv', 'Old TV', { material: 'plastic', breakAt: 19, half: [0.22, 0.2, 0.22], mass: 20, friction: 0.5, restitution: 0.1 }),
  junk('dumbbell', 'Dumbbell', { material: 'metal', half: [0.2, 0.07, 0.07], mass: 10, friction: 0.6, restitution: 0.1 }),
  junk('rubber-duck', 'Rubber Duck', { material: 'rubber', half: [0.1, 0.1, 0.12], mass: 0.3, friction: 0.9, restitution: 0.8 }),
  junk('toaster', 'Toaster', { material: 'metal', half: [0.13, 0.1, 0.08], mass: 1.5, friction: 0.4, restitution: 0.2 }),
  junk('patio-umbrella', 'Patio Umbrella', { material: 'soft', breakAt: 14, half: [0.45, 0.4, 0.45], mass: 4, friction: 0.6, restitution: 0.3, dragArea: 0.75 }),
  // These five were seats once. Nobody sits down any more, so they are ballast like the rest.
  junk('lawn-chair', 'Lawn Chair', { material: 'plastic', half: [0.25, 0.3, 0.25], mass: 2.5, friction: 0.6, restitution: 0.3 }),
  junk('bucket', 'Upturned Bucket', { material: 'plastic', half: [0.16, 0.18, 0.16], mass: 0.8, friction: 0.6, restitution: 0.5 }),
  junk('toilet', 'Toilet', { material: 'ceramic', half: [0.2, 0.35, 0.3], mass: 22, friction: 0.6, restitution: 0.1 }),
  junk('bean-bag', 'Bean Bag', { material: 'soft', half: [0.32, 0.2, 0.32], mass: 5, friction: 0.6, restitution: 0 }),
  junk('bar-stool', 'Bar Stool', { material: 'metal', half: [0.17, 0.4, 0.17], mass: 6, friction: 0.6, restitution: 0.3 }),

  // Rubbish. It weighs next to nothing and does next to nothing; it is in the pile to be dug
  // through. (Glue enough of it on and the wind will notice.)
  junk('smelly-sock', 'Smelly Sock', { material: 'soft', silly: true, half: [0.05, 0.04, 0.13], mass: 0.06, friction: 0.9, restitution: 0 }),
  junk('banana-peel', 'Banana Peel', { material: 'soft', silly: true, half: [0.1, 0.04, 0.1], mass: 0.05, friction: 0.05, restitution: 0 }),
  junk('pizza-box', 'Empty Pizza Box', { material: 'cardboard', silly: true, half: [0.2, 0.025, 0.2], mass: 0.2, friction: 0.7, restitution: 0.1 }),
  junk('rubber-chicken', 'Rubber Chicken', { material: 'rubber', silly: true, half: [0.07, 0.07, 0.22], mass: 0.25, friction: 0.9, restitution: 0.7 }),
  junk('old-boot', 'Old Boot', { material: 'rubber', silly: true, half: [0.06, 0.12, 0.15], mass: 0.7, friction: 0.9, restitution: 0.2 }),
  junk('fish-bones', 'Fish Bones', { material: 'plastic', silly: true, half: [0.03, 0.07, 0.16], mass: 0.03, friction: 0.5, restitution: 0.1 }),
  junk('teddy-bear', 'Soggy Teddy Bear', { material: 'soft', silly: true, half: [0.13, 0.17, 0.1], mass: 0.9, friction: 0.9, restitution: 0 }),
  junk('tin-can', 'Tin Can', { material: 'metal', silly: true, half: [0.04, 0.055, 0.04], mass: 0.05, friction: 0.4, restitution: 0.4 }),
  junk('plunger', 'Plunger', { material: 'rubber', silly: true, half: [0.07, 0.25, 0.07], mass: 0.5, friction: 1, restitution: 0.3 }),
  junk('pool-flamingo', 'Pool Flamingo', { material: 'rubber', breakAt: 9, silly: true, half: [0.3, 0.3, 0.4], mass: 0.6, friction: 0.8, restitution: 0.85, dragArea: 0.3 }),
  junk('toilet-roll', 'Toilet Roll', { material: 'soft', silly: true, half: [0.055, 0.05, 0.055], mass: 0.1, friction: 0.7, restitution: 0.1 }),
  junk('lampshade', 'Lampshade', { material: 'soft', silly: true, half: [0.17, 0.14, 0.17], mass: 0.3, friction: 0.5, restitution: 0.2, dragArea: 0.08 }),
];

// ---------------------------------------------------------------- sticks
// The old axles, now junk like everything else: glue them on anywhere, across
// the frame as outriggers, sticking up as a mast, or as a base to pile more
// junk on. Real sizes and real weights, each its own piece that can snap off.

export const STICKS: ReadonlyArray<Part<'junk', JunkStats>> = [
  junk('rolling-pin', 'Rolling Pin', { material: 'wood', model: { name: 'axles/rolling-pin' },
    half: [0.23, 0.035, 0.035], rod: 0.035, mass: 1.2, friction: 0.5, restitution: 0.2,
  }),
  junk('broom', 'Broom', { material: 'wood',
    half: [0.7, 0.09, 0.15], rod: 0.014, mass: 1.1, friction: 0.5, restitution: 0.15, dragArea: 0.05,
  }),
  junk('hockey-stick', 'Hockey Stick', { material: 'plastic', model: { name: 'axles/hockey-stick', rotation: [0, Math.PI / 2, 0], fit: 'contain' },
    half: [0.75, 0.03, 0.13], rod: 0.018, mass: 0.6, friction: 0.4, restitution: 0.3,
  }),
  junk('baseball-bat', 'Baseball Bat', { material: 'wood', model: { name: 'axles/baseball-bat', fit: 'contain' },
    half: [0.43, 0.035, 0.035], rod: 0.033, mass: 0.95, friction: 0.5, restitution: 0.3,
  }),
  junk('pool-noodle', 'Pool Noodle', { material: 'soft', breakAt: 16,
    half: [0.75, 0.035, 0.035], rod: 0.035, mass: 0.15, friction: 0.7, restitution: 0.4,
  }),
  junk('crowbar', 'Crowbar', { material: 'metal', breakAt: 30,
    half: [0.45, 0.02, 0.05], rod: 0.013, mass: 3.5, friction: 0.35, restitution: 0.1,
  }),
];

// ---------------------------------------------------------------- wings
// Not for flying. Long ones are the best outriggers and balance poles, and
// catch on things; broad solid ones steady the vehicle most at speed, and
// cost the most drag.

export const WINGS: ReadonlyArray<Part<'wing', WingStats>> = [
  wing('wood-plank', 'Plank of Wood', { material: 'wood', span: 0.9, chord: 0.2, thickness: 0.04, mass: 5, friction: 0.5, restitution: 0.2, solidity: 1 }),
  wing('scaffold-board', 'Scaffold Board', { material: 'wood', breakAt: 32, span: 1.5, chord: 0.23, thickness: 0.045, mass: 10, friction: 0.5, restitution: 0.15, solidity: 1 }),
  wing('fence-panel', 'Picket Fence', { material: 'wood', span: 0.95, chord: 0.7, thickness: 0.04, mass: 8, friction: 0.6, restitution: 0.2, solidity: 0.7 }),
  wing('ironing-board', 'Ironing Board', { material: 'metal', span: 1.15, chord: 0.34, thickness: 0.03, mass: 4.5, friction: 0.4, restitution: 0.3, solidity: 1 }),
  wing('surfboard', 'Surfboard', { material: 'plastic', breakAt: 20, span: 1.6, chord: 0.5, thickness: 0.06, mass: 4, friction: 0.3, restitution: 0.4, solidity: 1 }),
  wing('ladder', 'Ladder', { material: 'metal', span: 1.8, chord: 0.38, thickness: 0.05, mass: 9, friction: 0.4, restitution: 0.3, solidity: 0.2 }),
  wing('canoe-paddle', 'Canoe Paddle', { material: 'wood', breakAt: 18, span: 1.3, chord: 0.16, thickness: 0.03, mass: 1.2, friction: 0.4, restitution: 0.3, solidity: 0.5 }),
];

const ALL: ReadonlyArray<PartInfo> = [...FRAMES, ...WHEELS, ...JUNK, ...STICKS, ...WINGS];
const BY_ID = new Map<PartId, PartInfo>(ALL.map((part) => [part.id, part]));
const publicInfo = ({ id, kind, name }: PartInfo): PartInfo => ({ id, kind, name });

const statsOf = <S>(list: ReadonlyArray<PartInfo & { stats: S }>): ((id: PartId) => S | undefined) => {
  const map = new Map(list.map((part) => [part.id, part.stats]));
  return (id) => map.get(id);
};
export const frameStats = statsOf(FRAMES);
/** The axle an old build was made with (see LEGACY_AXLES). */
export const axleStats = (id: PartId): AxleStats | undefined => LEGACY_AXLES.find((axle) => axle.id === id)?.stats;
export const wheelStats = statsOf(WHEELS);
export const junkStats = statsOf([...JUNK, ...STICKS]);
export const wingStats = statsOf(WINGS);
export const kindOf = (id: PartId): PartKind | undefined => BY_ID.get(id)?.kind;

/**
 * How many of each kind land in the pile. Fewer kinds than exist, so every
 * dump forces different choices. Everything is used once, so wheels, junk
 * and planks come as more things than kinds: some turn up two or three times.
 */
const DUMP_SIZE = {
  frames: 7,
  /** The old axles: a couple of sticks in every pile, mixed in with the junk. */
  sticks: { kinds: 3, count: 3 },
  /**
   * Lots of wheels, of lots of kinds, and only one kind with a full matching set of four
   * (`set`), buried somewhere in the heap. Every other kind turns up one to three times.
   */
  wheels: { kinds: 10, count: 24, set: 4, most: 3 },
  junk: { kinds: 7, count: 10 },
  silly: { kinds: 5, count: 7 },
  wings: { kinds: 2, count: 4 },
};

const kindIs = (kind: PartKind) => (id: unknown): boolean => typeof id === 'string' && BY_ID.get(id)?.kind === kind;
const sideMountsAre = (kind: PartKind, list: readonly { part: PartId }[] | undefined): boolean =>
  list === undefined || (Array.isArray(list) && list.every((mount) => kindIs(kind)(mount?.part)));

const isWheelSet = (value: unknown): boolean =>
  Array.isArray(value) && value.length === 4 && value.every((id) => typeof id === 'string' && BY_ID.get(id)?.kind === 'wheel');

export const catalogue: PartCatalogue = {
  parts: (kind) => ALL.filter((part) => part.kind === kind).map(publicInfo),
  get: (id) => {
    const part = BY_ID.get(id);
    return part && publicInfo(part);
  },
  dump(rng): JunkDump {
    const takeFrom = (parts: readonly PartInfo[], count: number, label: string): PartId[] =>
      rng
        .fork(label)
        .shuffle([...parts])
        .slice(0, count)
        .map((part) => part.id);
    const take = (kind: PartKind, count: number, label: string): PartId[] =>
      takeFrom(ALL.filter((part) => part.kind === kind), count, label);
    /** A few kinds, one of each, then extra copies at random until there are `count` things. */
    const copies = (parts: readonly PartInfo[], size: { kinds: number; count: number }, label: string): PartId[] => {
      const kinds = takeFrom(parts, size.kinds, label);
      const more = rng.fork(`${label}-copies`);
      const out = [...kinds];
      while (kinds.length && out.length < size.count) out.push(more.pick(kinds));
      return more.shuffle(out);
    };
    /** Many kinds of wheel; one kind comes as a full set, the rest as odd ones, pairs and threes. */
    const wheelHeap = (): PartId[] => {
      const size = DUMP_SIZE.wheels;
      const [matched, ...odd] = takeFrom(WHEELS, size.kinds, 'wheels');
      if (!matched) return [];
      const more = rng.fork('wheels-copies');
      const out = [...Array<PartId>(size.set).fill(matched), ...odd];
      const counts = new Map(odd.map((id) => [id, 1]));
      while (out.length < size.count) {
        const open = odd.filter((id) => counts.get(id)! < size.most);
        if (!open.length) break;
        const id = more.pick(open);
        counts.set(id, counts.get(id)! + 1);
        out.push(id);
      }
      return more.shuffle(out);
    };
    // Useful ballast and plain rubbish are drawn separately, so every pile has both, then mixed up.
    const ballast = copies(JUNK.filter((part) => !part.stats.silly), DUMP_SIZE.junk, 'junk');
    const rubbish = copies(JUNK.filter((part) => part.stats.silly), DUMP_SIZE.silly, 'silly');
    const sticks = copies(STICKS, DUMP_SIZE.sticks, 'sticks');
    return {
      frames: take('frame', DUMP_SIZE.frames, 'frames'),
      wheels: wheelHeap(),
      junk: rng.fork('junk-mix').shuffle([...ballast, ...rubbish, ...sticks]),
      wings: copies(ALL.filter((part) => part.kind === 'wing'), DUMP_SIZE.wings, 'wings'),
    };
  },
  isValid: (build) =>
    build.v === 1 &&
    BY_ID.get(build.frame)?.kind === 'frame' &&
    // Old builds name the axle they hang their wheels from; new ones have none.
    (build.axle === undefined || axleStats(build.axle) !== undefined) &&
    BY_ID.get(build.wheels)?.kind === 'wheel' &&
    // Mix-and-match wheels: an optional wheel per corner, falling back to `wheels`.
    (build.wheelSet === undefined || isWheelSet(build.wheelSet)) &&
    sideMountsAre('wheel', build.extraWheels) &&
    sideMountsAre('wing', build.wings) &&
    build.attachments.every((a) => BY_ID.get(a.part)?.kind === 'junk'),
};
