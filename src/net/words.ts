/**
 * Keeps slurs and links out of chat, names and everything else that other players write. Applied to what we send and again
 * to what arrives, because a modified game would not filter itself. This is a net with holes: mute, hide and report exist
 * for the rest.
 */

/** Written in ROT13 so that nobody has to read them here. `anywhere` also matches inside longer words, `word` only on its own (plus a plural). */
const LIST = {
  anywhere: ['avttre', 'avttn', 'avtabt', 'snttbg', 'genaal', 'genaavr', 'jrgonpx', 'enturnq', 'gbjryurnq', 'furznyr'],
  word: ['snt', 'xvxr', 'fcvp', 'fcvpx', 'puvax', 'tbbx', 'cnxv', 'pbba', 'ornare', 'xnssve', 'ergneq', 'ergneqrq', 'wvtnobb', 'xlf'],
  phrase: ['xvyy lbhefrys', 'urvy uvgyre', 'fvrt urvy'],
};
const FINE = /^(snigger|snicker|niggard)/;
const plain = (s: string) => s.replace(/[a-z]/g, c => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97));
/** Every letter may be repeated, so stretching a word does not help. */
const stretch = (s: string) => [...plain(s)].map(c => c + '+').join('');
const ANYWHERE = new RegExp(LIST.anywhere.map(stretch).join('|')), WORD = new RegExp(`^(?:${LIST.word.map(stretch).join('|')})(?:s|z|es)*$`), GLUED = new RegExp(`^(?:${[...LIST.anywhere, ...LIST.word.filter(w => w.length > 3)].map(stretch).join('|')})(?:s|z)*$`);

const PHRASE = new RegExp(`\\b(?:${LIST.phrase.map(p => p.split(' ').map(stretch).join('[^a-z]*')).join('|')})`, 'gi');

const SWAP: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '@': 'a', '$': 's', '!': 'i', '|': 'i', '€': 'e', '£': 'l', а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ѕ: 's', к: 'k', т: 't', н: 'h', в: 'b', м: 'm', г: 'r', α: 'a', ε: 'e', ι: 'i', ο: 'o', κ: 'k', ρ: 'p', ν: 'v', τ: 't', ı: 'i', ł: 'l', ø: 'o' };
/** Bare letters: no case, no accents, no look-alikes from digits, symbols or other alphabets. */
const bare = (s: string) => [...s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()].map(c => SWAP[c] ?? c).join('').replace(/[^a-z]/g, '');
/** Marks around a word are punctuation there, not letters in disguise. */ const core = (w: string) => w.replace(/^[^\p{L}\p{N}@$]+|[^\p{L}\p{N}@$]+$/gu, '');
const bad = (w: string) => w.length > 1 && !FINE.test(w) && (ANYWHERE.test(w) || WORD.test(w));

const TLD = 'com|net|org|edu|gov|io|gg|xyz|ru|cn|info|biz|co|uk|de|fr|eu|tv|app|dev|link|site|online|shop|store|club|top|live|me|ly|gl|be|to|cc|ws|su|pw|tk|ml|win|vip|porn|sex|xxx';
const LINK = new RegExp(`(?:https?|ftp|javascript|data|file|steam|discord)\\s*:\\s*\\/{0,2}\\S+|www\\s*\\.\\s*\\S+|[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+|\\b(?:[a-z0-9-]+(?:\\.|\\s?(?:\\(\\.\\)|\\[\\.\\]|\\(dot\\)|\\[dot\\]|\\sdot\\s)\\s?))+(?:${TLD})\\b(?:[\\/:?#]\\S*)?|\\b\\d{1,3}(?:\\.\\d{1,3}){3}(?::\\d+)?\\b`, 'gi');

/** The same text without slurs and links. */
export function civil(text: string): string {
  let s = text.replace(LINK, '[link]').replace(PHRASE, '***').replace(/\S+/g, w => (bad(bare(core(w))) || w.split(/[^\p{L}\p{N}@$!|€£]+/u).some(x => bad(bare(core(x)))) ? '***' : w));
  // Letters spread out with spaces or dots, one by one or in small groups.
  s = s.replace(/(?<!\S)(?:[^\s]{1,2}[\s._\-*~,]+){2,}[^\s]{1,2}(?=\s|$)/g, run => (GLUED.test(bare(run)) || ANYWHERE.test(bare(run)) ? '***' : run)); return s;
}
export const isCivil = (text: string) => civil(text) === text;
