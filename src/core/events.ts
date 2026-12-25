import type { CameraMode, GadgetKind, GameState, JunkDump, PartId, PartKind, RunResult, Settings, SmashKind, Vec3, VehicleBuild, WeatherKind } from './contracts';

/**
 * Every event that crosses a module boundary. Modules react to each other
 * only through these, never by importing each other.
 *
 * Adding an event is an additive, low-risk change: append it here with a
 * comment saying who emits it. Changing or removing one affects every
 * listener, so flag it in the pull request.
 */
export interface GameEvents {
  /** core: the flow moved between menu, build, run and results. */
  'state:change': { from: GameState; to: GameState };

  /** core: a build phase began; `seconds` is the full timer. */
  'build:start': { seconds: number };
  /** core: once per whole second of the build timer. */
  'build:tick': { remaining: number };
  /** core: the player put a part into a slot. */
  'build:pick': { kind: PartKind; partId: PartId };
  /** core: a piece of junk was glued on (`count` is the new total) or pulled off. */
  'build:attach': { partId: PartId; count: number };
  'build:detach': { count: number };
  /** core: the player called in another truckload; these parts joined the dump. */
  'build:refill': { added: JunkDump };
  /** core: the build is locked in (by the player or by the timer). */
  'build:complete': { build: VehicleBuild; timedOut: boolean };

  /** core: vehicle is on the start line, held by the gate. */
  'run:ready': { build: VehicleBuild; trackSeed: number; testRun: boolean };
  /** core: the gate dropped. */
  'run:launch': Record<string, never>;
  /** core: every rendered frame of a run. Distance in metres, speed in m/s. */
  'run:progress': { distance: number; speed: number; airborne: boolean };
  /** core: the vehicle came to rest. */
  'run:end': RunResult;

  /**
   * vehicle: a hard contact. `strength` is 0..1, already normalised.
   * `material` is optional and only picks the sound: what the part that got
   * hit is made of ('metal', 'wood', 'plastic', 'rubber', 'cardboard',
   * 'soft', 'ceramic'). Without it audio guesses from the frame's part id.
   */
  'vehicle:impact': { strength: number; position: Vec3; material?: string };
  /** vehicle: all wheels left the ground / touched down again. */
  'vehicle:airborne': { position: Vec3 };
  'vehicle:landed': { position: Vec3; airTime: number };
  /**
   * vehicle: a piece was knocked off and is now loose debris. Only wings
   * (`kind: 'wing'`), extra wheels (`'wheel'`) and glued junk (`'junk'`)
   * break off; the frame and four corner wheels never do. `mass` is
   * in kg; `material` picks the sound, as for `vehicle:impact`.
   */
  'vehicle:break': { kind: PartKind; partId: PartId; position: Vec3; mass: number; material?: string };

  /** track: a gadget acted on the vehicle. */
  'gadget:trigger': { kind: GadgetKind; position: Vec3 };
  /**
   * track: a gadget grabbed the vehicle and is winding up (the slingshot band
   * caught it and is stretching). `gadget:trigger` follows when it lets go,
   * about `seconds` of game time later. Camera and audio build up on it.
   */
  'gadget:catch': { kind: GadgetKind; position: Vec3; seconds: number };

  /**
   * anyone (track, for the slingshot): slow the game down to `scale` (0..1) of real
   * speed for `seconds` of real time, then ease back. Physics and every
   * `update(dt)` see the slowed time; core resets it when a run ends or the
   * screen changes. A newer request replaces an older one.
   */
  'time:slowmo': { scale: number; seconds: number };

  /**
   * track: something loose was smashed (a pin went down, a gnome shattered).
   * `points` already includes the combo `multiplier`; core adds them up into
   * `run.smash`. `material` picks the sound. `shout` is set for a special
   * moment worth a banner ("STRIKE!").
   */
  'smash:score': { kind: SmashKind; points: number; multiplier: number; position: Vec3; material: string; shout?: string };

  /** nudge: a god-finger flick was spent. */
  'nudge:used': { remaining: number; position: Vec3 };
  /** nudge: the player tried to flick with none left. */
  'nudge:denied': Record<string, never>;

  /**
   * riders: the walk-around intro started. The rider admires the vehicle on
   * the start line for about `seconds` before climbing on; the gate should
   * wait until `intro:end`. Not sent when no rider could be loaded.
   */
  'intro:start': { seconds: number };
  /** riders: the intro cut to a new shot. `caption` is a short line to show over it ('' for none). */
  'intro:shot': { caption: string };
  /** riders: the rider is on and holding on (`skipped` if the player tapped through). */
  'intro:end': { skipped: boolean };
  /** ui (or anyone): cut the intro short. */
  'intro:skip': Record<string, never>;
  /**
   * tilt: the rider's weight shift changed (tilting the phone, or arrow keys / WASD).
   * `lean` -1 full left .. +1 full right, as the player sees the screen; `forward` -1 full back
   * (phone lifted upright) .. +1 full forward (phone laid flatter). Smoothed; 0 outside a run.
   */
  'steer:lean': { lean: number; forward: number };

  /** camera: mode switched. */
  'camera:mode': { mode: CameraMode };

  /** ui: any button press, for click sounds. */
  'ui:click': Record<string, never>;
  /** ui: the dump truck is bringing the next kind of part into the build yard (after the first load). */
  'ui:dump': { kind: PartKind };

  /** core: settings were changed and saved. */
  'settings:change': { settings: Settings };
  /** ui: the player pressed PLAY on the menu. riders shows the character select, then starts the build. */
  'rider:select': Record<string, never>;

  /** atmosphere: the sky changed (a run got its weather, or the menu's fair weather came back). `rain` and `snow` are 0..1. */
  'weather:change': { kind: WeatherKind; name: string; rain: number; snow: number; wind: number };
  /** atmosphere: a lightning flash, for thunder. */
  'weather:lightning': Record<string, never>;

  /** leaderboard: a score was stored. */
  'leaderboard:submit': { entryId: string; distance: number; rank: number };
  /** ui (or anyone): show the leaderboard screen, optionally opened on one entry. */
  'leaderboard:open': { entryId?: string };
  /** leaderboard: the leaderboard screen was closed. */
  'leaderboard:close': Record<string, never>;
}

export type EventName = keyof GameEvents;
export type Listener<K extends EventName> = (payload: GameEvents[K]) => void;
/** Call it to stop listening. */
export type Unsubscribe = () => void;

export interface EventBus {
  on<K extends EventName>(name: K, listener: Listener<K>): Unsubscribe;
  once<K extends EventName>(name: K, listener: Listener<K>): Unsubscribe;
  emit<K extends EventName>(name: K, payload: GameEvents[K]): void;
}

export function createEventBus(): EventBus {
  const listeners = new Map<EventName, Set<Listener<EventName>>>();
  const bus: EventBus = {
    on(name, listener) {
      let set = listeners.get(name);
      if (!set) listeners.set(name, (set = new Set()));
      set.add(listener as Listener<EventName>);
      return () => set.delete(listener as Listener<EventName>);
    },
    once(name, listener) {
      const off = bus.on(name, (payload) => {
        off();
        listener(payload);
      });
      return off;
    },
    emit(name, payload) {
      const set = listeners.get(name);
      if (!set) return;
      // Copy, so a listener may unsubscribe (or subscribe) while we iterate.
      for (const listener of [...set]) {
        try {
          listener(payload);
        } catch (error) {
          // One broken listener must not take the frame down with it.
          console.error(`[events] listener for "${name}" threw`, error);
        }
      }
    },
  };
  return bus;
}
