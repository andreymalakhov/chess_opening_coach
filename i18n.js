// Language of the game. Every text is looked up by its English wording; ru.js holds the Russian.
import RU from './ru.js';

const BOOKS = { en: null, ru: RU };
let now = 'en';
export const lang = () => now;
export const setLang = l => { now = l in BOOKS ? l : 'en'; };

// Russian players write К, С, Л, Ф, Кр for the pieces. Moves are stored with English letters and shown this way.
const LETTERS = { K: 'Кр', Q: 'Ф', R: 'Л', B: 'С', N: 'К' };
const MOVE = /(?<![A-Za-zА-Яа-я])([KQRBN])(?=[a-h]?[1-8]?x?[a-h][1-8])|=([QRBN])/g;
export const sanText = s => now === 'ru' ? s.replace(MOVE, (m, a, b) => a ? LETTERS[a] : '=' + LETTERS[b]).replace(/O-O-O/g, '0-0-0').replace(/O-O/g, '0-0') : s;

export function t(text, values = {}) {
  const s = BOOKS[now]?.[text] ?? text;
  return sanText(s.replace(/\{(\w+)\}/g, (m, k) => values[k] ?? m));
}
