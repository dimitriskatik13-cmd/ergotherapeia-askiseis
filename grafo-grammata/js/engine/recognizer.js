// ─────────────────────────────────────────────────────────────────────────────
// Recognizer — διαβάζει ΤΟ ΣΧΗΜΑ που γράφτηκε, όχι μόνο αν καλύφθηκε το γκρι.
//   • align()   : πόσο πρέπει να μετακινηθεί/μεγεθυνθεί η γραφή για να πέσει πάνω
//                 στο γράμμα, μέσα σε όρια («λίγο δίπλα», «λίγο μικρότερο»).
//   • lookalike(): το σύμβολο που μοιάζει ΞΕΚΑΘΑΡΑ περισσότερο με τη γραφή από
//                 αυτό που ζητήθηκε, ή null. Στην αμφιβολία απαντά null: το
//                 τρεμάμενο αλλά σωστό γράμμα δεν χάνεται.
// Όλα γίνονται στη συσκευή, μία φορά σε κάθε σήκωμα του χεριού.
// ─────────────────────────────────────────────────────────────────────────────
import { lettersByCase } from '../letters/index.js';

const STEP = 0.022;                       // απόσταση δειγμάτων σε μονάδες γράμματος
const TURN = 0.09;                        // κόστος κάθετης διεύθυνσης, ως απόσταση
const FAR = 0.25;                         // ένα ακραίο σημείο δεν κρίνει μόνο του
const MAX_SHIFT = 0.12, MIN_SCALE = 0.76, MAX_SCALE = 1.3;
const ROUNDS = 8;
// Η μετακίνηση χαρίζει θέση, όχι κομμάτια: κάθε σημείο του γράμματος έχει γραφή
// κοντά του και κάθε σημείο της γραφής ανήκει στο γράμμα, περίπου μία φορά.
// Μια κίνηση τόσο μικρή (τα πόδια του Ω) την καλύπτει κατά λάθος και η διπλανή της.
const SHORT_LINE = 0.18, LINE_GAP = 0.055, LINE_SHARE = 0.72;
const WHOLE_GAP = 0.08, MIN_INK = 0.84, MAX_INK = 1.45;
const CLEAR_MISFIT = 0.03, CLEAR_MARGIN = 1.5; // «άλλο γράμμα» μόνο με καθαρή διαφορά

/** Ισαπέχοντα δείγματα με διεύθυνση, από πολυγραμμές. */
export function cloud(lines) {
  const out = [];
  for (const line of lines) {
    let carry = STEP / 2;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], length = Math.hypot(b.x - a.x, b.y - a.y);
      if (!length) continue;
      const ux = (b.x - a.x) / length, uy = (b.y - a.y) / length;
      for (; carry <= length; carry += STEP) out.push({ x: a.x + ux * carry, y: a.y + uy * carry, ux, uy });
      carry -= length;
    }
  }
  return out;
}

const models = new WeakMap();
function model(letter) {
  let points = models.get(letter);
  if (!points) models.set(letter, points = cloud(letter.strokes.map((s) => s.points)));
  return points;
}

/** Το κοντινότερο δείγμα: μετρά η απόσταση και αν η γραμμή πάει προς την ίδια διεύθυνση (όποια φορά). */
function nearest(p, others) {
  let best = Infinity, hit = null;
  for (const q of others) {
    const dx = p.x - q.x, dy = p.y - q.y, d = dx * dx + dy * dy;
    if (d >= best) continue;
    const cross = p.ux * q.uy - p.uy * q.ux, cost = d + TURN * TURN * cross * cross;
    if (cost < best) { best = cost; hit = q; }
  }
  return { cost: best, hit };
}

const place = (p, fit) => ({ ...p, x: fit.cx + (p.x - fit.cx) * fit.scale + fit.dx, y: fit.cy + (p.y - fit.cy) * fit.scale + fit.dy });
export const moved = (points, fit) => points.map((p) => place(p, fit));

/** whole: η γραφή είναι ολόκληρο το γράμμα. Αλλιώς ζητάμε μόνο να πέφτει πάνω σε κάποιο μέρος του. */
export function align(ink, letter, whole = true) {
  const target = model(letter);
  const cx = ink.reduce((s, p) => s + p.x, 0) / ink.length, cy = ink.reduce((s, p) => s + p.y, 0) / ink.length;
  const fit = { cx, cy, dx: 0, dy: 0, scale: 1 };
  for (let round = 0; round < ROUNDS; round++) {
    const now = moved(ink, fit), pairs = [];
    now.forEach((p, i) => pairs.push([ink[i], nearest(p, target).hit]));
    if (whole) {
      const index = new Map(now.map((p, i) => [p, ink[i]]));
      for (const q of target) pairs.push([index.get(nearest(q, now).hit), q]);
    }
    let ax = 0, ay = 0, bx = 0, by = 0;
    for (const [a, b] of pairs) { ax += a.x; ay += a.y; bx += b.x; by += b.y; }
    const n = pairs.length; ax /= n; ay /= n; bx /= n; by /= n;
    let dot = 0, size = 0;
    for (const [a, b] of pairs) { dot += (a.x - ax) * (b.x - bx) + (a.y - ay) * (b.y - by); size += (a.x - ax) ** 2 + (a.y - ay) ** 2; }
    fit.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, size ? dot / size : 1));
    fit.dx = bx - (cx + (ax - cx) * fit.scale); fit.dy = by - (cy + (ay - cy) * fit.scale);
    const shift = Math.hypot(fit.dx, fit.dy);
    if (shift > MAX_SHIFT) { fit.dx *= MAX_SHIFT / shift; fit.dy *= MAX_SHIFT / shift; }
  }
  return fit;
}

const rms = (from, to) => Math.sqrt(from.reduce((s, p) => s + Math.min(FAR * FAR, nearest(p, to).cost), 0) / from.length);

/** Πόσο απέχει η γραφή από κάποιο μέρος του γράμματος (0 = πάνω του). */
export function stray(ink, letter, fit) { return rms(moved(ink, fit), model(letter)); }

const gap = (from, to) => Math.sqrt(Math.max(...from.map((p) => Math.min(...to.map((q) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2)))));

const shortLines = (letter) => letter.strokes.map((s) => cloud([s.points])).filter((line) => line.length * STEP < SHORT_LINE);

/** Κάθε μικρή κίνηση έχει δική της γραφή; Μόνο η θέση μετρά: το τρέμουλο χαλάει τη διεύθυνση σε τόσο μικρή γραμμή. */
export function shortLinesWritten(ink, letter, fit = null) {
  const lines = shortLines(letter);
  if (!lines.length) return true;
  const placed = moved(ink, fit || align(ink, letter));
  const written = (p) => placed.some((q) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 <= LINE_GAP * LINE_GAP);
  return lines.every((line) => line.filter(written).length >= LINE_SHARE * line.length);
}

/** Ολόκληρο το γράμμα, γραμμένο σε άλλη θέση ή λίγο άλλο μέγεθος: πού πρέπει να πάει, αλλιώς null. */
export function wholeLetter(ink, letter) {
  const target = model(letter), fit = align(ink, letter), share = ink.length * fit.scale / target.length;
  if (share < MIN_INK || share > MAX_INK) return null;
  const placed = moved(ink, fit);
  if (gap(placed, target) > WHOLE_GAP || gap(target, placed) > WHOLE_GAP) return null;
  return shortLinesWritten(ink, letter, fit) ? fit : null;
}

/** Πόσο απέχουν γραφή και γράμμα μεταξύ τους, στην καλύτερη θέση. */
export function misfit(ink, letter) {
  const placed = moved(ink, align(ink, letter)), target = model(letter);
  return Math.max(rms(placed, target), rms(target, placed));
}

// Η φορά κάθε γραμμής. Δείγμα που ανήκει και σε γειτονική γραμμή δεν ψηφίζει, αν φτάνουν τα υπόλοιπα.
const NEAR = 0.09, SHARED = 0.05, MIN_VOTES = 5, CLEARLY_BACK = 0.7, SAME_END = 0.06;

/** Οι γραμμές του γράμματος (από 0) που γράφτηκαν καθαρά ανάποδα από τα βέλη. */
export function reversedStrokes(touches, letter, fit) {
  const written = touches.flatMap((touch, t) => moved(cloud([touch]), fit).map((p) => ({ ...p, touch: t })));
  const strokes = letter.strokes.map((s) => cloud([s.points]));
  const read = strokes.map((samples, i) => {
    const votes = samples.map((p) => {
      const { hit } = nearest(p, written);
      if (!hit || Math.hypot(p.x - hit.x, p.y - hit.y) > NEAR) return null;
      const dot = p.ux * hit.ux + p.uy * hit.uy;
      if (Math.abs(dot) < 0.5) return null;
      const shared = strokes.some((other, j) => j !== i && other.some((q) =>
        Math.hypot(p.x - q.x, p.y - q.y) < SHARED && Math.abs(p.ux * q.ux + p.uy * q.uy) > 0.8));
      return { back: dot < 0, touch: hit.touch, shared };
    }).filter(Boolean);
    const own = votes.filter((v) => !v.shared), cast = own.length >= MIN_VOTES ? own : votes;
    const back = cast.filter((v) => v.back), count = {};
    for (const v of cast) count[v.touch] = (count[v.touch] || 0) + 1;
    const touch = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
    return { back: cast.length > 0 && back.length / cast.length >= CLEARLY_BACK, touch };
  });
  return read.flatMap(({ back, touch }, i) => {
    if (!back) return [];
    // Συνεχόμενα από την προηγούμενη γραμμή, όταν οι δύο τελειώνουν στο ίδιο σημείο (γ, ν): φυσική γραφή.
    const before = read[i - 1], a = letter.strokes[i - 1]?.points.at(-1), b = letter.strokes[i].points.at(-1);
    return before && !before.back && before.touch === touch && Math.hypot(a.x - b.x, a.y - b.y) < SAME_END ? [] : [i];
  });
}

// Το 5 πριν μπει το καπελάκι και το 7 πριν μπει η παύλα: έτσι φαίνονται τη στιγμή που θα περνούσαν ως 3 ή 1.
const unfinished = new WeakMap();
function withoutLastLine(letter) {
  if (!unfinished.has(letter)) unfinished.set(letter, { ...letter, strokes: letter.strokes.slice(0, -1) });
  return unfinished.get(letter);
}

export function lookalike(ink, letter) {
  if (ink.length < 4) return null;
  const own = misfit(ink, letter);
  if (own <= CLEAR_MISFIT) return null;
  let best = own / CLEAR_MARGIN, found = null;
  for (const other of lettersByCase(letter.case)) {
    if (other.char === letter.char) continue;
    let score = misfit(ink, other);
    if (letter.case === 'numbers' && /[57]$/.test(other.char)) score = Math.min(score, misfit(ink, withoutLastLine(other)));
    if (score < best) { best = score; found = other; }
  }
  return found;
}
