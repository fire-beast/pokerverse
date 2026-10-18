// Basic profanity filter: masks common swear words (and simple stretched/leet spellings).
const WORDS = [
  'fuck', 'shit', 'bitch', 'cunt', 'dick', 'cock', 'pussy', 'asshole', 'bastard', 'slut', 'whore',
  'fag', 'faggot', 'nigger', 'nigga', 'retard', 'motherfucker', 'wanker', 'twat', 'prick', 'douche',
];

const LEET: Record<string, string> = { a: '[a@4]', e: '[e3]', i: '[i1!]', o: '[o0]', s: '[s$5]', t: '[t7]' };

// Whole words only (plus common suffixes) so "cocktail" or "Scunthorpe" stay untouched.
const pattern = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:` +
    WORDS.map((w) => [...w].map((ch) => `${LEET[ch] ?? ch}+`).join('')).join('|') +
    String.raw`)(?:s|es|ed|ing|er|ers|y)?(?![\p{L}\p{N}])`,
  'giu',
);

export function cleanText(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(pattern, (m) => m[0] + '*'.repeat(Math.max(1, m.length - 1)))
    .slice(0, 200);
}
