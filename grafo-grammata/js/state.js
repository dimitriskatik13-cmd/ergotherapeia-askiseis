// ─────────────────────────────────────────────────────────────────────────────
// State — ΜΟΝΟ ρυθμίσεις θεραπευτή (τοπικά, localStorage). ΚΑΝΕΝΑ δεδομένο
// παιδιού. Καμία αποστολή σε cloud/server. Privacy by design.
// ─────────────────────────────────────────────────────────────────────────────
import { lettersByCase } from './letters/index.js';

const KEY = 'synoida-grafo-settings-v1';
// 2: το προεπιλεγμένο μέγεθος έγινε 0.85. Οι παλιές αποθηκεύσεις έγραφαν πάντα και την τότε προεπιλογή (0.6).
const SAVED_VERSION = 2, OLD_DEFAULT_SIZE = 0.6;

export const DEFAULTS = {
  case: 'lower',          // 'lower' | 'upper'
  targetLetters: null,    // null = όλα · αλλιώς πίνακας από chars (ανά case)
  currentChar: 'α',
  mode: 'trace',          // 'demo' | 'trace' | 'free'
  strictness: 0.4,        // 0 χαλαρό .. 1 αυστηρό
  penWidth: 0.018,        // normalized base width (παχύ→λεπτό)
  pressure: false,        // απόκριση πίεσης Pencil
  penOnly: false,         // «Μόνο Pencil»: το δάχτυλο δεν γράφει (απόρριψη παλάμης)
  letterSize: 0.85,       // 0..1 (μικρό→μεγάλο)
  lines: 'double',        // 'none' | 'single' | 'double'
  animSpeed: 0.5,         // ταχύτητα επίδειξης 0..1
  hand: 'right',          // 'right' | 'left'
  reps: 1,                // επαναλήψεις ανά γράμμα πριν το «Επόμενο»: 1 | 3 | 5
};

/** Retain valid preferences, but never trust persisted types or old target sets. */
export function normalizeSettings(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const data = { ...DEFAULTS };
  const enums = { case: ['lower', 'upper', 'numbers'], mode: ['demo', 'trace', 'free'], lines: ['none', 'single', 'double'], hand: ['right', 'left'] };
  for (const [key, allowed] of Object.entries(enums)) {
    const candidate = key === 'mode' && source[key] === 'fading' ? 'trace' : source[key];
    if (allowed.includes(candidate)) data[key] = candidate;
  }
  for (const [key, min, max] of [['strictness', 0, 1], ['penWidth', 0.008, 0.034], ['letterSize', 0, 1], ['animSpeed', 0, 1]]) {
    if (Number.isFinite(source[key])) data[key] = Math.max(min, Math.min(max, source[key]));
  }
  for (const key of ['pressure', 'penOnly']) if (typeof source[key] === 'boolean') data[key] = source[key];
  if ([1, 3, 5].includes(source.reps)) data.reps = source.reps;
  const letters = lettersByCase(data.case);
  const validChars = new Set(letters.map(letter => letter.char));
  if (Array.isArray(source.targetLetters)) {
    const targets = [...new Set(source.targetLetters.filter(char => validChars.has(char)))];
    if (targets.length) data.targetLetters = targets;
  }
  const active = data.targetLetters || letters.map(letter => letter.char);
  data.currentChar = active.includes(source.currentChar) ? source.currentChar : active[0];
  return data;
}

class Store {
  constructor() {
    this.data = { ...DEFAULTS };
    this.subs = new Set();
    this.load();
  }
  load() {
    let saved;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) saved = JSON.parse(raw);
      if (saved?.letterSize === OLD_DEFAULT_SIZE && !(saved.version >= SAVED_VERSION)) delete saved.letterSize;
    } catch (_) { /* αγνόησε */ }
    this.data = normalizeSettings(saved);
  }
  save() {
    try { localStorage.setItem(KEY, JSON.stringify({ ...this.data, version: SAVED_VERSION })); } catch (_) {}
  }
  get(k) { return this.data[k]; }
  all() { return { ...this.data }; }
  set(k, v) { this.update({ [k]: v }); }
  update(patch) {
    this.data = normalizeSettings({ ...this.data, ...patch });
    this.save();
    this.subs.forEach((cb) => cb(this.data, patch));
  }
  /** Προεπιλογές για τον επόμενο θεραπευτή, χωρίς να αλλάξει οθόνη ή γράμμα. */
  resetPreferences() {
    const { case: kind, currentChar, mode } = this.data;
    this.update({ ...DEFAULTS, case: kind, currentChar, mode });
  }
  /** Όλες οι προτιμήσεις στις αρχικές τιμές (η οθόνη και το γράμμα δεν μετρούν). */
  isDefault() {
    return Object.keys(DEFAULTS).every((key) => ['case', 'currentChar', 'mode'].includes(key) || this.data[key] === DEFAULTS[key]);
  }
  subscribe(cb) { this.subs.add(cb); return () => this.subs.delete(cb); }
}

export const store = new Store();
