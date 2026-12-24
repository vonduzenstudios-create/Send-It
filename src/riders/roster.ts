/**
 * Who can ride: a name and a line for the character select screen, and how
 * tall they stand. What they look like is in people.ts, under the same id.
 *
 * Ids are stored in builds (and so in leaderboard rows): never rename one.
 */

export interface Character {
  /** Stable id, `[a-z0-9-]+`. Stored in builds. */
  id: string;
  /** Shown big on the select screen. */
  name: string;
  /** One line under the name. */
  tagline: string;
  /** Standing height in metres, hats not counted. Riders sit about 1.5 m. */
  height: number;
  /** The colour behind them on the select screen (sRGB hex). */
  theme: number;
  /** What the caption says as they show off the finished vehicle in the intro. */
  boast: string;
}

/** The character select's "surprise me" choice: the vehicle's seed picks a rider. */
export const RANDOM_RIDER = 'random';
export const RANDOM_CARD = { name: 'Pot Luck', tagline: 'Spin the wheel of bad decisions.', theme: 0x8b6cf0 } as const;

export const ROSTER: readonly Character[] = [
  { id: 'business-man', name: 'Rich Downhill', tagline: 'Heavily invested in gravity.', height: 1.46, theme: 0x3fa7d6, boast: 'A sound investment.' },
  { id: 'punk', name: 'Rex Lessly', tagline: 'Brakes are for posers.', height: 1.5, theme: 0xf2913d, boast: 'No brakes. No masters.' },
  { id: 'justin-case', name: 'Justin Case', tagline: 'Packed three helmets. Wearing none.', height: 1.42, theme: 0x57b8a5, boast: 'I brought spares. Of me.' },
  { id: 'hugo-first', name: 'Hugo First', tagline: 'Volunteered. Regrets it already.', height: 1.56, theme: 0x6f86e8, boast: 'Is it too late to un-sign?' },
  { id: 'robin-banks', name: 'Robin Banks', tagline: 'Always makes a fast getaway.', height: 1.46, theme: 0xe0705c, boast: 'It fell off a lorry.' },
  { id: 'skid-marks', name: 'Skid Marks', tagline: 'Leaves a lasting impression.', height: 1.46, theme: 0xf2b632, boast: 'These trousers were white.' },
  { id: 'axel-grease', name: 'Axel Grease', tagline: 'Born to roll. Forced to steer.', height: 1.52, theme: 0x4fb3bf, boast: 'She only needs one more bolt.' },
  { id: 'polly-ester', name: 'Polly Ester', tagline: 'Wrinkle-free. Fear-free.', height: 1.44, theme: 0x35b8c9, boast: 'It’s giving landslide.' },
  { id: 'rusty-bolts', name: 'Rusty Bolts', tagline: 'Held together by tape and spite.', height: 1.5, theme: 0x7b8fd6, boast: 'Mother?' },
  { id: 'gran-prix', name: 'Gran Prix', tagline: 'Knits one. Hurls two.', height: 1.38, theme: 0x7cc46a, boast: 'Tea’s at four. I’ll be early.' },
  { id: 'al-dente', name: 'Al Dente', tagline: 'Firm on the outside. Screaming on the inside.', height: 1.46, theme: 0x5fb67a, boast: 'Chef’s kiss.' },
  { id: 'rhoda-cross', name: 'Rhoda Cross', tagline: 'Nobody asked her why.', height: 1.46, theme: 0x4d9de0, boast: 'To get to the other slide.' },
];

const BY_ID = new Map(ROSTER.map((character) => [character.id, character]));

/** The character with this id, or null if there is none (an old build, a removed character). */
export const characterById = (id: string | undefined | null): Character | null => (id ? BY_ID.get(id) ?? null : null);
