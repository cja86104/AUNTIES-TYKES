/**
 * Shared by the world tests (not itself a test file). Words that must never
 * appear in Tykes World code or strings: the world is non-denominational and
 * for families in many countries (spec §1.5).
 */
export const BANNED_WORDS: readonly string[] = [
  'christmas',
  'xmas',
  'santa',
  'thanksgiving',
  'halloween',
  'easter',
  'hanukkah',
  'diwali',
  'pumpkin',
  'turkey',
  'ramadan',
  'kwanzaa',
]

/** Case-insensitive, at a word start, so "eastern" is not "easter". */
export const BANNED_PATTERN = new RegExp(`\\b(${BANNED_WORDS.join('|')})\\b`, 'i')
