/**
 * The chiptune songs, written as text and compiled to step data.
 *
 * A song is a list of bars in 4/4, sixteen steps (sixteenth notes) to a bar.
 * Each bar names its chord and spells out the lead melody; the bass line,
 * the arpeggio and the drums are generated from the chord and the song's
 * style. This file is pure data and maths, with no WebAudio, so it is tested
 * directly.
 *
 * Lead notation, 16 tokens per bar separated by spaces:
 *   `E5`  start a note (sharps `F#5`, flats `Bb4`)
 *   `-`   hold the previous note one more step
 *   `.`   rest
 *
 * Drum notation, 16 characters per bar: `k` kick, `s` snare, `h` closed hat,
 * `o` open hat, `.` nothing.
 */

export type SongName = 'menu' | 'build' | 'run' | 'results';

export interface Note {
  /** MIDI note number (69 = A4 = 440 Hz). */
  midi: number;
  /** Length in steps. */
  len: number;
}

export interface CompiledSong {
  name: SongName;
  bpm: number;
  /** Total steps; every channel array has this length. */
  steps: number;
  lead: (Note | null)[];
  arp: (Note | null)[];
  bass: (Note | null)[];
  /** High sparkle arpeggio, only heard at full intensity. */
  extra: (Note | null)[];
  /** One drum character per step. */
  drums: string;
  /** The lead (and snare) stay silent below this intensity. */
  leadAt: number;
  leadWave: 'square' | 'pulse25' | 'pulse12';
}

type BassStyle = 'bounce' | 'gallop' | 'walk' | 'slow';
type ArpStyle = 'up8' | 'up16' | 'updown16' | 'broken8';

interface SongSource {
  bpm: number;
  bass: BassStyle;
  arp: ArpStyle;
  drums: string;
  /** Drum bar used on the last bar of every eight. */
  fill: string;
  leadAt?: number;
  leadWave?: CompiledSong['leadWave'];
  /** [chord, lead melody] per bar. */
  bars: [chord: string, lead: string][];
}

export const STEPS_PER_BAR = 16;

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "F#5" -> 78. Throws on anything that is not a note name. */
export function noteToMidi(name: string): number {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!match) throw new Error(`[audio] bad note "${name}"`);
  const [, letter, accidental, octave] = match as unknown as [string, string, string, string];
  return 12 * (Number(octave) + 1) + SEMITONES[letter]! + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
}

export const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** "Am" -> bass root (low) and a close triad around middle C. */
export function chordNotes(chord: string): { root: number; triad: [number, number, number] } {
  const match = /^([A-G])([#b]?)(m?)$/.exec(chord);
  if (!match) throw new Error(`[audio] bad chord "${chord}"`);
  const [, letter, accidental, minor] = match as unknown as [string, string, string, string];
  const pc = (SEMITONES[letter]! + (accidental === '#' ? 1 : accidental === 'b' ? 11 : 0)) % 12;
  const root = (pc > 7 ? 24 : 36) + pc;
  const base = (pc >= 7 ? 48 : 60) + pc;
  return { root, triad: [base, base + (minor ? 3 : 4), base + 7] };
}

function parseLead(text: string, where: string): (Note | null)[] {
  const tokens = text.trim().split(/\s+/);
  if (tokens.length !== STEPS_PER_BAR) throw new Error(`[audio] ${where}: lead has ${tokens.length} steps, expected ${STEPS_PER_BAR}`);
  const out: (Note | null)[] = new Array<Note | null>(STEPS_PER_BAR).fill(null);
  let current: Note | null = null;
  tokens.forEach((token, i) => {
    if (token === '-') {
      if (current) current.len++;
    } else if (token === '.') {
      current = null;
    } else {
      current = { midi: noteToMidi(token), len: 1 };
      out[i] = current;
    }
  });
  return out;
}

/** [step, semitones above the root, length in steps] */
const BASS_STYLES: Record<BassStyle, [number, number, number][]> = {
  bounce: [[0, 0, 2], [2, 12, 1], [4, 0, 2], [6, 12, 1], [8, 0, 2], [10, 12, 1], [12, 0, 2], [14, 7, 2]],
  gallop: [[0, 0, 2], [2, 0, 1], [3, 0, 1], [4, 12, 2], [6, 0, 1], [7, 0, 1], [8, 0, 2], [10, 0, 1], [11, 0, 1], [12, 12, 2], [14, 7, 1], [15, 12, 1]],
  walk: [[0, 0, 2], [3, 0, 1], [4, 7, 2], [6, 12, 2], [8, 0, 2], [11, 0, 1], [12, 7, 2], [14, 5, 2]],
  slow: [[0, 0, 6], [8, 7, 4], [12, 12, 3]],
};

function bassBar(root: number, style: BassStyle): (Note | null)[] {
  const out: (Note | null)[] = new Array<Note | null>(STEPS_PER_BAR).fill(null);
  for (const [step, offset, len] of BASS_STYLES[style]) out[step] = { midi: root + offset, len };
  return out;
}

function arpBar(triad: [number, number, number], style: ArpStyle, lift = 0): (Note | null)[] {
  const [a, b, c] = triad;
  const out: (Note | null)[] = new Array<Note | null>(STEPS_PER_BAR).fill(null);
  const order =
    style === 'updown16' ? [a, b, c, a + 12, c, b] : style === 'broken8' ? [a, c, b, c] : [a, b, c, a + 12];
  const stride = style === 'up8' || style === 'broken8' ? 2 : 1;
  for (let step = 0, i = 0; step < STEPS_PER_BAR; step += stride, i++) {
    out[step] = { midi: order[i % order.length]! + lift, len: 1 };
  }
  return out;
}

function compile(name: SongName, source: SongSource): CompiledSong {
  const song: CompiledSong = {
    name,
    bpm: source.bpm,
    steps: source.bars.length * STEPS_PER_BAR,
    lead: [],
    arp: [],
    bass: [],
    extra: [],
    drums: '',
    leadAt: source.leadAt ?? 0,
    leadWave: source.leadWave ?? 'square',
  };
  for (const drums of [source.drums, source.fill]) {
    if (drums.length !== STEPS_PER_BAR || /[^ksho.]/.test(drums)) throw new Error(`[audio] ${name}: bad drum bar "${drums}"`);
  }
  source.bars.forEach(([chord, lead], index) => {
    const { root, triad } = chordNotes(chord);
    song.lead.push(...parseLead(lead, `${name} bar ${index + 1}`));
    song.bass.push(...bassBar(root, source.bass));
    song.arp.push(...arpBar(triad, source.arp));
    song.extra.push(...arpBar(triad, 'updown16', 24));
    song.drums += index % 8 === 7 ? source.fill : source.drums;
  });
  return song;
}

// ------------------------------------------------------------------ the tunes

/** Menu: sunny and unhurried, C major. */
const MENU: SongSource = {
  bpm: 112,
  bass: 'bounce',
  arp: 'up8',
  drums: 'k.h.s.h.k.h.s.hh',
  fill: 'k.h.s.h.k.s.ssss',
  leadWave: 'pulse25',
  bars: [
    ['C', 'E5 - G5 - C6 - - - B5 - G5 - E5 - G5 -'],
    ['Am', 'A5 - - - E5 - - - C5 - E5 - A5 - - -'],
    ['F', 'A5 - C6 - F5 - - - A5 - G5 - F5 - A5 -'],
    ['G', 'G5 - - - D5 - G5 - B5 - - - . . . .'],
    ['C', 'E5 - G5 - C6 - - - D6 - C6 - G5 - E5 -'],
    ['Am', 'A5 - - - C6 - - - E6 - D6 - C6 - - -'],
    ['F', 'F5 - A5 - C6 - A5 - D6 - C6 - A5 - F5 -'],
    ['G', 'G5 - B5 - D6 - - - G5 - - - . . . .'],
    ['F', 'C6 - - A5 - - F5 - A5 - - - C6 - - -'],
    ['G', 'B5 - - G5 - - D5 - G5 - - - B5 - - -'],
    ['Em', 'G5 - - E5 - - B4 - E5 - - - G5 - B5 -'],
    ['Am', 'A5 - - - - - E5 - A5 - C6 - E6 - - -'],
    ['F', 'F6 - E6 - C6 - A5 - C6 - - - A5 - - -'],
    ['G', 'D6 - C6 - B5 - G5 - B5 - - - D6 - - -'],
    ['C', 'C6 - - - G5 - E5 - C5 - E5 - G5 - C6 -'],
    ['C', 'C6 - - - - - - - . . . . G5 - . .'],
  ],
};

/** Build phase: a busy workshop hustle in A minor. Speeds up as the timer runs down. */
const BUILD: SongSource = {
  bpm: 132,
  bass: 'walk',
  arp: 'broken8',
  drums: 'k.hhs.hkk.hhs.hh',
  fill: 'k.hhs.hkksk.ssss',
  leadWave: 'square',
  bars: [
    ['Am', 'A4 . C5 . E5 . A4 C5 . E5 . A5 - . G5 .'],
    ['Am', 'E5 . C5 . A4 . C5 E5 . C5 . D5 - . E5 .'],
    ['F', 'F5 . A5 . C6 . F5 A5 . C6 . A5 - . F5 .'],
    ['G', 'G5 . B5 . D6 . B5 G5 . D5 . G5 - . . .'],
    ['Am', 'A5 . C6 . E6 . A5 C6 . E6 . A6 - . G6 .'],
    ['Am', 'E6 . C6 . A5 . C6 E6 . C6 . D6 - . E6 .'],
    ['F', 'A5 . F5 . C5 . F5 A5 . C6 . D6 - . C6 .'],
    ['E', 'B5 . G#5 . E5 . G#5 B5 . E6 . . E6 . E6 .'],
    ['Dm', 'D5 - F5 - A5 - - - F5 - A5 - D6 - - -'],
    ['Dm', 'C6 - A5 - F5 - - - A5 - F5 - D5 - - -'],
    ['Am', 'C5 - E5 - A5 - - - E5 - A5 - C6 - - -'],
    ['Am', 'B5 - A5 - E5 - - - C5 - E5 - A5 - - -'],
    ['Dm', 'D5 - F5 - A5 - - - F5 - A5 - D6 - - -'],
    ['Dm', 'F6 - D6 - A5 - - - D6 - A5 - F5 - - -'],
    ['E', 'E5 - G#5 - B5 - - - G#5 - B5 - E6 - - -'],
    ['E', 'E6 . E6 . D6 . D6 . B5 . B5 . G#5 . G#5 .'],
  ],
};

/**
 * The run: fast and heroic, E minor. On the start line only the bass and
 * hats play; the lead comes in when the gate drops.
 */
const RUN: SongSource = {
  bpm: 160,
  bass: 'gallop',
  arp: 'up16',
  drums: 'k.h.s.hkk.h.s.h.',
  fill: 'k.h.s.hkk.s.ssss',
  leadAt: 0.5,
  leadWave: 'square',
  bars: [
    ['Em', 'E5 - - G5 - - B5 - E6 - - - D6 - B5 -'],
    ['C', 'C6 - - G5 - - E5 - G5 - - - C6 - E6 -'],
    ['G', 'D6 - - B5 - - G5 - B5 - - - D6 - G6 -'],
    ['D', 'F#6 - - D6 - - A5 - D6 - - - F#5 - A5 -'],
    ['Em', 'E5 - G5 - B5 - E6 - G6 - - - E6 - B5 -'],
    ['C', 'C6 - E6 - G6 - - - E6 - C6 - G5 - - -'],
    ['G', 'B5 - D6 - G6 - - - D6 - B5 - G5 - B5 -'],
    ['D', 'A5 - D6 - F#6 - - - A6 - - - . . . .'],
    ['C', 'G5 - - - E5 - G5 - C6 - - - G5 - - -'],
    ['D', 'A5 - - - F#5 - A5 - D6 - - - A5 - - -'],
    ['Em', 'B5 - - - G5 - B5 - E6 - - - G6 - F#6 -'],
    ['Em', 'E6 - - - - - - - B5 - G5 - E5 - - -'],
    ['C', 'C6 - - - G5 - C6 - E6 - - - C6 - - -'],
    ['D', 'D6 - - - A5 - D6 - F#6 - - - D6 - - -'],
    ['B', 'D#6 - - - B5 - D#6 - F#6 - - - B6 - - -'],
    ['B', 'B6 - A6 - F#6 - D#6 - B5 . B5 . B5 B5 B5 B5'],
  ],
};

/** Results: a mellow cool-down in F. */
const RESULTS: SongSource = {
  bpm: 96,
  bass: 'slow',
  arp: 'up8',
  drums: 'k...h...k.k.h...',
  fill: 'k...h...k.k.h.hh',
  leadWave: 'pulse25',
  bars: [
    ['F', 'A5 - - - C6 - - - F5 - - - A5 - - -'],
    ['Dm', 'F5 - - - A5 - - - D5 - - - F5 - - -'],
    ['Bb', 'D5 - - - F5 - - - Bb5 - - - D6 - - -'],
    ['C', 'C6 - - - G5 - - - E5 - - - . . . .'],
    ['F', 'C6 - A5 - F5 - - - A5 - C6 - F6 - - -'],
    ['Dm', 'D6 - A5 - F5 - - - A5 - D6 - F6 - - -'],
    ['Bb', 'D6 - Bb5 - F5 - - - Bb5 - D6 - F6 - E6 -'],
    ['C', 'E6 - - - C6 - - - G5 - - - . . . .'],
  ],
};

export const SONGS: Record<SongName, CompiledSong> = {
  menu: compile('menu', MENU),
  build: compile('build', BUILD),
  run: compile('run', RUN),
  results: compile('results', RESULTS),
};
