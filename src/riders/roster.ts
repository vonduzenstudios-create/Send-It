/**
 * Who can ride. Each character is one of the models in `characters/`, painted
 * its own colours, with a name and a line for the character select screen.
 *
 * Ids are stored in builds (and so in leaderboard rows): never rename one.
 * Adding a character is one entry here; a new model is a .glb in
 * `characters/` plus an entry that uses it.
 */

export interface Character {
  /** Stable id, `[a-z0-9-]+`. Stored in builds. */
  id: string;
  /** The .glb in `characters/` it is made from, without `.glb`. */
  model: string;
  /** Shown big on the select screen. */
  name: string;
  /** One line under the name. */
  tagline: string;
  /** Standing height in metres. Riders sit about 1.5 m. */
  height: number;
  /** Material name in the model -> colour (sRGB hex). Materials not named keep the model's own colour. */
  paint: Record<string, number>;
}

/** The character select's "surprise me" choice: the vehicle's seed picks a rider. */
export const RANDOM_RIDER = 'random';
export const RANDOM_CARD = { name: 'Pot Luck', tagline: 'Spin the wheel of bad decisions.' } as const;

// Skin tones, light to deep, shared by the painted characters.
const SKIN = [0xf2c9a5, 0xe0a87c, 0xc68a5a, 0x9a643c, 0x6b4428] as const;

export const ROSTER: readonly Character[] = [
  {
    id: 'business-man',
    model: 'business-man',
    name: 'Rich Downhill',
    tagline: 'Heavily invested in gravity.',
    height: 1.5,
    paint: {},
  },
  {
    id: 'punk',
    model: 'punk',
    name: 'Rex Lessly',
    tagline: 'Brakes are for posers.',
    height: 1.5,
    paint: {},
  },
  {
    id: 'justin-case',
    model: 'business-man',
    name: 'Justin Case',
    tagline: 'Packed three helmets. Wearing none.',
    height: 1.42,
    paint: { Suit: 0xc9b48a, Tie: 0x3f7fd0, Hair: 0xe8c46a, Eyebrows: 0xb08a3c, Skin: SKIN[0] },
  },
  {
    id: 'hugo-first',
    model: 'business-man',
    name: 'Hugo First',
    tagline: 'Volunteered. Regrets it already.',
    height: 1.58,
    paint: { Suit: 0x6d7480, Tie: 0xe4572e, Hair: 0x1a1210, Skin: SKIN[4] },
  },
  {
    id: 'robin-banks',
    model: 'business-man',
    name: 'Robin Banks',
    tagline: 'Always makes a fast getaway.',
    height: 1.46,
    paint: { Suit: 0x2f6b3a, Tie: 0xffd23f, Hair: 0x8a3b1c, Eyebrows: 0x6a2c14, Skin: SKIN[1] },
  },
  {
    id: 'skid-marks',
    model: 'punk',
    name: 'Skid Marks',
    tagline: 'Leaves a lasting impression.',
    height: 1.44,
    paint: { Red: 0x39d98a, Red_Dark: 0x1f8f5a, LightBlue: 0x2a2f3a, Skin: SKIN[2] },
  },
  {
    id: 'axel-grease',
    model: 'punk',
    name: 'Axel Grease',
    tagline: 'Born to roll. Forced to steer.',
    height: 1.55,
    paint: { Red: 0xff7a1a, Red_Dark: 0x3a3f4a, LightBlue: 0x3a5a8c, Skin: SKIN[3] },
  },
  {
    id: 'polly-ester',
    model: 'punk',
    name: 'Polly Ester',
    tagline: 'Wrinkle-free. Fear-free.',
    height: 1.4,
    paint: { Red: 0xf25f9c, Red_Dark: 0x8b6cf0, LightBlue: 0xf2e6ff, Skin: SKIN[1] },
  },
  {
    id: 'rusty-bolts',
    model: 'business-man',
    name: 'Rusty Bolts',
    tagline: 'Held together by tape and spite.',
    height: 1.52,
    paint: { Suit: 0x8a4b22, Tie: 0x3a3f4a, White: 0xd8c9a8, Hair: 0xa8a8a8, Eyebrows: 0x8a8a8a, Skin: SKIN[2] },
  },
];

const BY_ID = new Map(ROSTER.map((character) => [character.id, character]));

/** The character with this id, or null if there is none (an old build, a removed character). */
export const characterById = (id: string | undefined | null): Character | null => (id ? BY_ID.get(id) ?? null : null);
