// ─────────────────────────────────────────────────────────────────────────────
// Λέξεις — το κείμενο του θεραπευτή γίνεται γράμματα στη σειρά.
// Κάθε γράμμα είναι το γράμμα της σκέτης άσκησης: ίδιο σχήμα, ίδια βέλη, ίδιος
// έλεγχος. Αλλάζουν μόνο το μέγεθος και η θέση του στις γραμμές. Οι τόνοι και τα διαλυτικά είναι χωριστό
// βήμα, αμέσως μετά το γράμμα τους, με δικό τους απλό έλεγχο.
// Η λέξη ζει μόνο στη μνήμη: δεν αποθηκεύεται και δεν στέλνεται πουθενά.
// ─────────────────────────────────────────────────────────────────────────────
import { findLetter } from './letters/index.js';
import { line, stroke } from './letters/_dsl.js';
import { drawGuideLetter, drawNotebookLines, GUIDE_WIDTH } from './engine/guide.js';
import { Pencil } from './engine/pencil.js';
import { Tracer } from './engine/tracer.js';

export const MAX_LETTERS = 10;
const GAP = 0.13;                      // απόσταση ανάμεσα σε δύο γράμματα, σε μονάδες γράμματος
const TONOS = '\u0301', DIALYTIKA = '\u0308';

/** Κείμενο → γράμματα, ή ο λόγος που δεν γράφεται. Κενό κείμενο: error ''. */
export function readWord(text) {
  const clean = String(text ?? '').normalize('NFC').trim();
  if (!clean) return { error: '' };
  if (/\s/.test(clean)) return { error: 'Μία λέξη κάθε φορά.' };
  const chars = [];
  for (const symbol of clean) {
    const [base, ...extra] = symbol.normalize('NFD');
    const upper = findLetter(base, 'upper'), lower = findLetter(base, 'lower');
    if (!(upper || lower) || extra.some((mark) => mark !== TONOS && mark !== DIALYTIKA)) return { error: 'Γράψε μόνο ελληνικά γράμματα.' };
    chars.push({ char: base, case: upper ? 'upper' : 'lower', tonos: extra.includes(TONOS), dialytika: extra.includes(DIALYTIKA) });
  }
  if (chars.length > MAX_LETTERS) return { error: `Έως ${MAX_LETTERS} γράμματα.` };
  const capitals = chars.length > 1 && chars.every((c) => c.case === 'upper');
  chars.forEach((c, i) => {
    // Χωρίς τον τόνο, το ΌΙ θα διαβαζόταν ΟΙ: ΡΟΛΟΪ, ΤΣΑΪ.
    const next = chars[i + 1];
    if (capitals && c.tonos && 'ΑΕΟ'.includes(c.char) && next && 'ΙΥ'.includes(next.char) && !next.tonos) next.dialytika = true;
    if (capitals) c.tonos = false;     // ΓΑΤΑ, αλλά Άννα
    if (c.char === 'σ' || c.char === 'ς') c.char = i === chars.length - 1 && i > 0 ? 'ς' : 'σ';
  });
  return { chars, text: chars.map((c) => (c.char + (c.dialytika ? DIALYTIKA : '') + (c.tonos ? TONOS : '')).normalize('NFC')).join('') };
}

// ── Το μέγεθος κάθε γράμματος μέσα στη λέξη ─────────────────────────────────
// Το σκέτο γράμμα γεμίζει το χαρτί, άρα τα μεγέθη δεν ταιριάζουν μεταξύ τους. Στη λέξη
// ακολουθούν το σχολικό υπόδειγμα (Γλώσσα Α΄ Δημοτικού, Τετράδιο Εργασιών α΄ τεύχος,
// σ. 16-66): τα μικρά έχουν περίπου το μισό ύψος του κεφαλαίου, τα β δ λ φτάνουν σχεδόν
// ως το ύψος του, τα γ και χ διασταυρώνονται στην κάτω γραμμή.
// ΤΟ ΣΧΗΜΑ ΔΕΝ ΑΛΛΑΖΕΙ ΠΟΤΕ: ίδια μεγέθυνση σε πλάτος και ύψος, και μετακίνηση.
const CAPITAL = 0.8;                   // ύψος κεφαλαίου. Το μικρό είναι 0.42
// [μεγέθυνση, ποιο ύψος του σκέτου γράμματος πατά στην κάτω γραμμή]
const SIZES = {
  β: [1.27, 0.82], γ: [1.51, 0.82], δ: [1.36, 0.82], ζ: [1, 0.82], η: [1, 0.82], θ: [1, 0.805],
  λ: [1.2, 0.82], μ: [1, 0.82], ξ: [1.11, 0.82], ρ: [1.176, 0.82], φ: [1, 0.82], χ: [1.4, 0.7], ψ: [1, 0.82],
};

const sized = new WeakMap();
/** Το γράμμα στο μέγεθος της λέξης. plain: το σκέτο γράμμα· toPlain: σημείο της λέξης → σημείο του σκέτου. */
function inWord(letter) {
  if (sized.has(letter)) return sized.get(letter);
  const { baseline, xHeightTop } = letter.zones;
  const ys = letter.strokes.flatMap((s) => s.points.map((p) => p.y)), top = Math.min(...ys), bottom = Math.max(...ys);
  const height = letter.case === 'upper' ? CAPITAL : baseline - xHeightTop;
  const [scale, sits] = (letter.case === 'lower' && SIZES[letter.char]) || [height / (bottom - top), bottom];
  const strokes = letter.strokes.map((s) => ({ ...s, points: s.points.map((p) => ({ x: 0.5 + (p.x - 0.5) * scale, y: baseline + (p.y - sits) * scale })) }));
  const own = { ...letter, strokes, plain: letter, scale, toPlain: (p) => ({ ...p, x: 0.5 + (p.x - 0.5) / scale, y: sits + (p.y - baseline) / scale }) };
  sized.set(letter, own);
  return own;
}

/** Ο έλεγχος του σκέτου γράμματος: η γραφή έρχεται πρώτα στο δικό του μέγεθος, άρα κρίνεται με τα ίδια μέτρα. */
export function wordTracer(letter, strictness) {
  if (letter.marks) return new MarkTracer(letter);
  const tracer = new Tracer(letter.plain, strictness), { beginTouch, feed, setToleranceFloor } = tracer;
  tracer.beginTouch = (p) => beginTouch.call(tracer, letter.toPlain(p));
  tracer.feed = (points) => feed.call(tracer, points.map(letter.toPlain));
  tracer.setToleranceFloor = (floor) => setToleranceFloor.call(tracer, floor / letter.scale);
  return tracer;
}

/** Η λέξη γράφεται πάντα σε γραμμές, ακόμη κι αν τα σκέτα γράμματα τις έχουν κλειστές. */
export const wordLines = (setting) => (setting === 'none' ? 'double' : setting);

const extent = (letters) => {
  const xs = letters.flatMap((l) => l.strokes.flatMap((s) => s.points.map((p) => p.x)));
  return { left: Math.min(...xs), right: Math.max(...xs) };
};

/** Τόνος και διαλυτικά: πάνω από το πεζό, αριστερά από το κεφαλαίο. */
function marksOf(char, letter) {
  const lines = [], dot = (x, y) => lines.push({ dot: true, points: line(x - 0.006, y, x + 0.006, y, 2) });
  const { left, right } = extent([letter]), above = 0.82 - CAPITAL, middle = char.case === 'upper' ? (left + right) / 2 : 0.5;
  if (char.dialytika) {
    const apart = char.tonos ? 0.095 : 0.07, y = char.case === 'upper' ? above - 0.09 : 0.3;
    dot(middle - apart, y); dot(middle + apart, y);
  }
  if (char.tonos) {
    lines.push({ points: char.case === 'upper' ? line(left - 0.055, above, left - 0.12, above + 0.13, 8)
      : char.dialytika ? line(0.53, 0.175, 0.48, 0.295, 8) : line(0.545, 0.215, 0.48, 0.325, 8) });
  }
  if (!lines.length) return null;
  const first = letter.strokes.length + 1;
  return {
    ...letter, marks: true,
    strokes: lines.map(({ points, dot: isDot }, i) => ({
      ...stroke(i + 1, points, { arrow: !isDot, startLabel: String(first + i), arrowFractions: [0.62], badgeAt: isDot && points[0].x < middle ? [-2, -0.9] : [2, -0.9] }), dot: !!isDot,
    })),
  };
}

const shifted = (letter, off) => letter.strokes.map((s) => ({ ...s, points: s.points.map((p) => ({ x: p.x + off, y: p.y })) }));

/**
 * steps: ό,τι γράφει το παιδί με τη σειρά. off: πού αρχίζει το πεδίο του γράμματος μέσα στη λέξη.
 * whole: όλη η λέξη σαν ένα γράμμα, για την επίδειξη και την ελεύθερη γραφή.
 */
export function buildWord({ chars, text }) {
  const steps = [];
  let edge = 0;
  chars.forEach((char, index) => {
    const letter = inWord(findLetter(char.char, char.case)), marks = marksOf(char, letter);
    const { left, right } = extent(marks ? [letter, marks] : [letter]), off = edge - left;
    const shared = { index, off, left, right };
    steps.push({ letter, marks: false, ...shared });
    if (marks) steps.push({ letter: marks, marks: true, ...shared });
    edge += right - left + GAP;
  });
  const strokes = steps.flatMap((s) => shifted(s.letter, s.off)).map((s, i) => ({ ...s, order: i + 1 }));
  const whole = { char: text, case: chars.every((c) => c.case === 'lower') ? 'lower' : 'upper', zones: steps[0].letter.zones, strokes };
  // Ως πού φτάνει η λέξη πάνω και κάτω, με χώρο για τους αριθμούς. Ίδιο σε όλα τα βήματα: οι γραμμές δεν κουνιούνται.
  const ys = strokes.flatMap((s) => s.points.map((p) => p.y));
  return { text, chars: chars.length, steps, whole, width: edge - GAP, top: Math.min(0.3, ...ys) - 0.1, bottom: Math.max(0.82, ...ys) + 0.06 };
}

/** Ο χάρτης ενός γράμματος μέσα στον χάρτη της λέξης. */
export const placed = (map, off) => ({ side: map.side, tx: (x) => map.tx(x + off), ty: map.ty, s: map.s });

/** Γραφή που έχει ήδη γίνει, από τα αποθηκευμένα σημεία της. */
export function drawInk(ctx, map, strokes, staleColor) {
  for (const { points, opts, stale } of strokes) {
    const pen = new Pencil(ctx, map, stale ? { ...opts, color: staleColor } : opts);
    pen.begin(points[0]); pen.extend(points.slice(1)); pen.end();
  }
}

/** Οι υπόλοιπες θέσεις της λέξης: όσα έγιναν με τη γραφή του παιδιού, όσα μένουν αχνά, και φως στο τωρινό. */
export function drawWordAround(ctx, map, word, at, ink) {
  const now = word.steps[at];
  if (now) {
    const x = map.tx(now.off + now.left - 0.06), top = map.ty(word.top), bottom = map.ty(word.bottom);
    ctx.save(); ctx.fillStyle = 'rgba(0, 174, 239, .09)'; ctx.beginPath();
    const box = [x, top, map.s(now.right - now.left + 0.12), bottom - top];
    if (ctx.roundRect) ctx.roundRect(...box, map.s(0.07)); else ctx.rect(...box);   // Safari πριν από το 16
    ctx.fill(); ctx.restore();
  }
  word.steps.forEach((step, i) => {
    if (i === at) return;
    drawGuideLetter(ctx, step.letter, placed(map, step.off), { alpha: i < at ? 0.18 : 0.12 });
    if (ink[i]) drawInk(ctx, placed(map, step.off), ink[i]);
  });
}

/** Η τελειωμένη λέξη μόνη της, για το «Μπράβο»: μέγεθος για side pixel ανά μονάδα, και ο τρόπος να ζωγραφιστεί. */
export function wordPicture(word, parts, side, lines = 'double') {
  const ys = [...word.whole.strokes.flatMap((s) => s.points), ...parts.flatMap((p) => p.ink.flatMap((s) => s.points))].map((p) => p.y);
  const xs = parts.flatMap((p) => p.ink.flatMap((s) => s.points.map((q) => q.x + p.off)));
  const pad = GUIDE_WIDTH, aside = 0.16, left = Math.min(0, ...xs) - aside, right = Math.max(word.width, ...xs) + aside;
  const top = Math.min(...ys) - pad, bottom = Math.max(...ys) + pad;
  const map = { side, tx: (x) => (x - left) * side, ty: (y) => (y - top) * side, s: (v) => v * side };
  return {
    text: word.whole.char, width: Math.ceil((right - left) * side), height: Math.ceil((bottom - top) * side),
    draw(ctx, guide) {
      drawNotebookLines(ctx, (right - left) * side, 0, map, word.whole.zones, wordLines(lines), 0);
      drawGuideLetter(ctx, word.whole, map, guide);
      for (const { off, ink } of parts) drawInk(ctx, placed(map, off), ink.filter((s) => !s.stale));
    },
  };
}

// ── Έλεγχος τόνου και διαλυτικών ─────────────────────────────────────────────
// Τόσο μικρές κινήσεις δεν έχουν «σχήμα» να κριθεί. Μετρά πού έγιναν, και ότι ο
// τόνος είναι γραμμούλα και όχι τελεία ή μουντζούρα. Η φορά δεν μετρά.
// Οι δύο τελείες απέχουν λιγότερο από την ανοχή: η δεύτερη πρέπει να πέσει και δίπλα στην πρώτη.
const DOTS_APART = 0.05;
const REACH = 0.15, LINE_MIN = 0.045, LINE_MAX = 0.32, DOT_MAX = 0.13, MAX_WANDER = 2.2;

export class MarkTracer {
  constructor(letter) { this.letter = letter; this.floor = 0; this.reset(); }
  setStrictness() {}
  setToleranceFloor(value) { this.floor = value || 0; }
  reset() { this.written = this.letter.strokes.map(() => false); this.dot = null; this.done = false; this.touch = null; this.touchAllowed = false; this.reversed = []; }
  snapshot() { return { written: this.written.slice(), dot: this.dot, done: this.done }; }
  restore(saved) { if (saved) { this.written = saved.written.slice(); this.dot = saved.dot; this.done = saved.done; this.touch = null; this.touchAllowed = false; } }
  get active() { return this.written.indexOf(false); }
  get missing() { return this.done ? -1 : this.active; }
  beginTouch(point) { if (!this.done) { this.touch = [point]; this.touchAllowed = true; } return null; }
  feed(points) { if (this.touchAllowed) this.touch.push(...points); return null; }
  endTouch() {
    if (this.done || !this.touchAllowed) return null;
    this.touchAllowed = false;
    const xs = this.touch.map((p) => p.x), ys = this.touch.map((p) => p.y);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
    const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const travel = this.touch.reduce((sum, p, i) => sum + (i ? Math.hypot(p.x - this.touch[i - 1].x, p.y - this.touch[i - 1].y) : 0), 0);
    const reach = Math.max(REACH, this.floor * 1.25);
    const fits = (s) => (s.dot ? size <= DOT_MAX : size >= LINE_MIN && size <= LINE_MAX && travel <= size * MAX_WANDER + 0.03);
    const all = this.letter.strokes
      .map((s, i) => ({ s, i, far: Math.hypot(x - (s.points[0].x + s.points.at(-1).x) / 2, y - (s.points[0].y + s.points.at(-1).y) / 2) }));
    // Ζευγάρι τελείες λίγο δίπλα: μετρά ότι είναι δύο και στη θέση τους, όχι ποια είναι ποια.
    const nearDots = Math.min(...all.filter(({ s }) => s.dot).map(({ far }) => far));
    const hit = all
      .filter(({ s, i, far }) => !this.written[i] && (s.dot ? nearDots : far) <= reach && fits(s))
      .sort((a, b) => a.far - b.far)[0];
    if (hit?.s.dot && this.dot && Math.hypot(x - this.dot.x, y - this.dot.y) < DOTS_APART) {
      return { type: 'partial', stray: true, msg: 'Βάλε και την άλλη τελεία, λίγο πιο δίπλα 🙂' };
    }
    if (!hit) {
      const dot = this.letter.strokes[this.active].dot;
      return { type: 'partial', stray: true, msg: dot ? 'Βάλε τις δύο τελείες πάνω από το γράμμα 🙂' : 'Βάλε τον τόνο, μια μικρή γραμμούλα 🙂' };
    }
    if (hit.s.dot) this.dot = { x, y };
    this.written[hit.i] = true;
    this.done = this.written.every(Boolean);
    return { type: this.done ? 'complete' : 'partial' };
  }
}
