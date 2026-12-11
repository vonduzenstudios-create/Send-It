/**
 * Keeps obvious bad words off the public board.
 *
 * Not a perfect filter (none is): it catches the common words, with
 * l33t-speak, accents, repeated letters and spaces or dots in between. The
 * same rules run in the database (`is_clean_name` in supabase/scores.sql,
 * generated from the lists below by `cleanNameSql()`: a test fails if the two drift apart),
 * so a score with a bad name cannot be posted by going round the game either.
 *
 * Two lists, so innocent words survive (the "Scunthorpe problem"):
 * - CONTAINS: blocked anywhere in the name, even inside another word.
 * - WHOLE: blocked only as a word on its own ("ass" yes, "Bass" or "class" no).
 */

/** Blocked anywhere, letters only, lower case. */
export const CONTAINS = [
  'fuck', 'fck', 'shit', 'cunt', 'bitch', 'biatch', 'nigger', 'nigga', 'faggot', 'fagot', 'whore', 'slut',
  'pussy', 'porn', 'twat', 'wanker', 'retard', 'asshole', 'bastard', 'dildo', 'jizz', 'blowjob', 'handjob',
  'motherf', 'cocksuck', 'dickhead', 'penis', 'vagina', 'hitler', 'nazi', 'molest', 'tranny',
] as const;

/** Blocked only as a whole word. */
export const WHOLE = [
  'ass', 'arse', 'cock', 'dick', 'cum', 'tit', 'tits', 'fag', 'fags', 'rape', 'raped', 'rapist', 'sex', 'anal',
  'kike', 'spic', 'chink', 'coon', 'kys', 'piss', 'prick', 'hoe', 'hoes', 'boob', 'boobs', 'nig',
  'negro', 'pedo', 'fuk', 'wank',
] as const;

/** l33t-speak and look-alike symbols, mapped to the letter they stand for. */
export const LEET_FROM = '013457@$!|+';
export const LEET_TO = 'oieastasiit';

/**
 * A word as a pattern where each letter may be typed more times than in the
 * word ("fuuuck"), but never fewer: "boob" catches "booob", not "bob".
 */
const stretch = (word: string): string => word.replace(/(.)\1*/g, (run, ch: string) => (run.length > 1 ? `${ch}{${run.length},}` : `${ch}+`));

const CONTAINS_PATTERN = `(${CONTAINS.map(stretch).join('|')})`;
const WHOLE_PATTERN = `(${WHOLE.map(stretch).join('|')})`;
const containsRe = new RegExp(CONTAINS_PATTERN);
const wholeRe = new RegExp(`(^| )${WHOLE_PATTERN}( |$)`);
const spelledRe = /^([a-z] )+[a-z]$/;
const spelledWholeRe = new RegExp(`^${WHOLE_PATTERN}$`);

/** Lower case, accents off, l33t mapped; anything else that is not a-z becomes a space. */
function normalise(raw: string): string {
  const text = [...raw.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()]
    .map((ch) => {
      const i = LEET_FROM.indexOf(ch);
      return i >= 0 ? LEET_TO[i]! : ch;
    })
    .join('');
  return text.replace(/[^a-z]+/g, ' ').trim();
}

/** True unless the name holds an obvious bad word. */
export function isCleanName(raw: string): boolean {
  const spaced = normalise(raw);
  const joined = spaced.replace(/ /g, '');
  if (containsRe.test(joined) || wholeRe.test(spaced)) return false;
  // "a s s" or "f.a.g": a word spelled out one letter at a time.
  return !(spelledRe.test(spaced) && spelledWholeRe.test(joined));
}

/** The same check as a database function. Pasted into supabase/scores.sql; a test keeps them equal. */
export function cleanNameSql(): string {
  return `create or replace function public.is_clean_name(raw text) returns boolean
language sql immutable strict parallel safe as $fn$
  select not (
    replace(spaced, ' ', '') ~ '${CONTAINS_PATTERN}'
    or spaced ~ '(^| )${WHOLE_PATTERN}( |$)'
    or (spaced ~ '^([a-z] )+[a-z]$' and replace(spaced, ' ', '') ~ '^${WHOLE_PATTERN}$')
  )
  from (select btrim(regexp_replace(translate(lower(raw), '${LEET_FROM}', '${LEET_TO}'), '[^a-z]+', ' ', 'g')) as spaced) as n
$fn$;`;
}
