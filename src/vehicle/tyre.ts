/**
 * Tyres that know what they are carrying.
 *
 * A wheel's tyre is a spring whose behaviour depends on the load on it, so the same wheel acts
 * differently under different vehicles. An inflatable donut under a cardboard box barely dents
 * and bounces like a space hopper; under a fridge it squashes most of the way to the rim, goes
 * dead, drags, squirms sideways and may burst on a hard landing. Put eight of them under the
 * fridge and each carries half as much, and they work again. None of that is written per pair
 * of parts: it falls out of a few physical numbers on each wheel (see `WheelStats`).
 *
 *  - Air. An inflated ring pressed onto the road makes an oval patch, and the road pushes back
 *    with the air pressure times the patch area. For a torus of radius R and tube radius r the
 *    patch grows in step with how far it is pressed in, so it is a spring of rate
 *    2 pi p sqrt(R r), firming up a little near the bottom as the air inside is squeezed.
 *  - Carcass. Solid rubber (or cheese) is a plain spring, `firmness`.
 *  - Bottoming. Past `squish` the tyre is flat against its rim, which is hard and dead.
 *  - Bursting. A tyre slammed onto its rim with more than `popsAt` joules of its share of the
 *    vehicle still moving (a pinch flat) bursts, and runs on the rim for good. More wheels means
 *    a smaller share each, and a heavy vehicle carries far more energy into the rim.
 *
 * How flat the tyre is (0 round, 1 flat) then scales its grip, bounce, rolling resistance and
 * sideways stiffness. Everything here is a pure function of the stats and the deflection.
 */
import type { WheelStats } from './catalogue';

const GRAVITY = 9.81;
/** How much stiffer an air tyre is at the bottom of its squash than at the top (the air inside is squeezed). */
const AIR_PROGRESSION = 0.5;
/** Bisection steps when splitting a corner's squash between its spring and its tyre. */
const SPLIT_STEPS = 22;

export type TyreStats = Pick<WheelStats, 'radius' | 'width' | 'squish' | 'firmness' | 'pressure' | 'grip' | 'bounce' | 'roll' | 'popsAt'>;

/** Spring rate of the air alone, N/m, at the top of the squash. 0 for anything not inflated. */
export function airRate(tyre: TyreStats): number {
  if (!tyre.pressure) return 0;
  const tube = Math.max(0.005, tyre.width / 2);
  return 2 * Math.PI * tyre.pressure * 1000 * Math.sqrt(tyre.radius * tube);
}

/** True for a wheel with no give at all (a pizza pan): its tyre never squashes. */
export const isRigid = (tyre: TyreStats): boolean => tyre.squish <= 0 || (!tyre.pressure && !tyre.firmness);

/** The tyre's push (N) and its rate (N/m) when squashed `d` metres, before it bottoms out. */
function tyreSpring(tyre: TyreStats, d: number, popped: boolean): { force: number; rate: number } {
  const carcass = tyre.firmness ?? 0;
  const air = popped ? 0 : airRate(tyre);
  const x = Math.min(d, tyre.squish);
  const u = x / tyre.squish;
  // force = air * x * (1 + P u^2) + carcass * x
  const force = air * x * (1 + AIR_PROGRESSION * u * u) + carcass * x;
  const rate = air * (1 + 3 * AIR_PROGRESSION * u * u) + carcass;
  // A burst tube still has a few millimetres of rubber.
  return { force, rate: Math.max(rate, popped ? 2000 : 1) };
}

/**
 * The load (kg) a tyre carries when it is squashed halfway: roughly what it is "rated" for.
 * Infinity for a rigid wheel. Handy for tuning parts and for tests; the game never shows it.
 */
export function ratedLoad(tyre: TyreStats): number {
  if (isRigid(tyre)) return Infinity;
  return tyreSpring(tyre, tyre.squish / 2, false).force / GRAVITY;
}

/** How a tyre behaves, given how flat it is right now. */
export interface TyreFeel {
  /** Multiplies the wheel's grip. */
  grip: number;
  /** Replaces the wheel's bounce (0 to 1). */
  bounce: number;
  /** Replaces the wheel's rolling resistance. */
  roll: number;
  /** Multiplies the tyre's sideways stiffness. */
  cornering: number;
}

/**
 * How flat a tyre is changes how it rolls. `flat` is its squash as a fraction of `squish`
 * (above 1 when bottomed). A round tyre is the catalogue's numbers; a squashed one has a bigger
 * patch (a little more grip, until it folds), loses its bounce, drags (the rubber is kneaded
 * every turn), and squirms sideways. A burst one runs on its rim.
 */
export function tyreFeel(tyre: TyreStats, flat: number, popped: boolean): TyreFeel {
  if (popped) return { grip: 0.65, bounce: 0.03, roll: tyre.roll + 0.07, cornering: 0.5 };
  if (isRigid(tyre)) return { grip: 1, bounce: tyre.bounce, roll: tyre.roll, cornering: 1 };
  const u = Math.max(0, flat);
  const v = Math.min(1, u);
  // Air tyres change most with load; solid rubber barely.
  const air = tyre.pressure ? 1 : 0.3;
  const grip = u >= 1 ? 1 - 0.2 * air : 1 + 0.15 * air * Math.min(v, 0.8);
  return {
    grip,
    bounce: tyre.bounce * (1 - 0.65 * air * v * v),
    roll: tyre.roll * (1 + 2.5 * air * v * v),
    cornering: 1 - 0.45 * air * v,
  };
}

/** A corner's spring and tyre, squashed `compression` metres in total, sharing the load between them. */
export interface CornerSquash {
  /** The push on the vehicle, N. */
  force: number;
  /** Rate of the spring and tyre together at this point, N/m. */
  rate: number;
  /** How far the spring above the wheel is compressed, metres. */
  spring: number;
  /** How far the tyre itself is squashed, metres. */
  tyre: number;
  /** The spring is on its bump stop. */
  springBottomed: boolean;
  /** The tyre is flat against its rim. */
  tyreBottomed: boolean;
}

/**
 * A corner: a spring (`stiffness`, `travel`, from what the wheel is mounted on) in a row with
 * the tyre. Both carry the same push, so the squash is split between them where their pushes
 * match; with a soft tyre on a stiff spring the tyre does most of the squashing, and the other
 * way round. `bump` is the rate of the stops (N/m) once either runs out of room.
 */
export function createCorner(spring: { stiffness: number; travel: number }, tyre: TyreStats, bump: number) {
  const rigid = isRigid(tyre);
  const springForce = (x: number): number => spring.stiffness * x + bump * Math.max(0, x - spring.travel);
  const tyreForce = (y: number, popped: boolean): number => tyreSpring(tyre, y, popped).force + bump * Math.max(0, y - tyre.squish);
  const out: CornerSquash = { force: 0, rate: 0, spring: 0, tyre: 0, springBottomed: false, tyreBottomed: false };

  return {
    /** Total travel before both spring and tyre bottom out. */
    travel: spring.travel + (rigid ? 0 : tyre.squish),
    /** Splits `compression` between spring and tyre. The result is reused between calls. */
    squash(compression: number, popped = false): CornerSquash {
      // Past the end of both, it is one hard stop (see the end of this function).
      const total = spring.travel + (rigid ? 0 : tyre.squish);
      const over = Math.max(0, compression - total);
      const c = Math.max(0, compression - over);
      let y = 0;
      if (!rigid && c > 0) {
        // The tyre's share: where the tyre pushes as hard as the spring does.
        let lo = 0;
        let hi = c;
        for (let i = 0; i < SPLIT_STEPS; i++) {
          const mid = (lo + hi) / 2;
          if (tyreForce(mid, popped) < springForce(c - mid)) lo = mid;
          else hi = mid;
        }
        y = (lo + hi) / 2;
      }
      const x = c - y;
      out.spring = x;
      out.tyre = y;
      out.springBottomed = x > spring.travel;
      out.tyreBottomed = !rigid && y >= tyre.squish * 0.999;
      out.force = springForce(x);
      const springRate = spring.stiffness + (out.springBottomed ? bump : 0);
      if (rigid) {
        out.rate = springRate;
      } else {
        const tyreRate = tyreSpring(tyre, y, popped).rate + (y > tyre.squish ? bump : 0);
        out.rate = 1 / (1 / springRate + 1 / tyreRate);
      }
      if (over > 0) {
        out.force += bump * over;
        out.rate += bump;
        out.springBottomed = true;
        out.tyreBottomed = !rigid;
      }
      return out;
    },
    /** The total squash at which the corner carries `force` newtons standing still. */
    settle(force: number, popped = false): number {
      let lo = 0;
      let hi = spring.travel + (rigid ? 0 : tyre.squish) + 0.05;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (this.squash(mid, popped).force < force) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    },
    /** Bursts when its share of the vehicle hits the rim with more than this, joules. Infinity if it cannot burst. */
    pinchEnergy: tyre.popsAt && tyre.pressure ? tyre.popsAt : Infinity,
  };
}

export type Corner = ReturnType<typeof createCorner>;
