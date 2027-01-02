// ─────────────────────────────────────────────────────────────────────────────
// Κάρτα φοράς: το γράμμα έγινε, αλλά μια γραμμή του γράφτηκε ανάποδα.
// Δείχνει ΜΟΝΟ αυτή τη γραμμή χρωματιστή, με αριθμό, βέλη και μια τελεία που
// ταξιδεύει προς τη σωστή φορά. Δεν ακυρώνει ποτέ το γράμμα.
// ─────────────────────────────────────────────────────────────────────────────
import { el } from './dom.js';
import { STROKE_COLORS, PALETTE } from '../palette.js';
import { pointAtFraction } from '../letters/_dsl.js';
import { drawGuideLetter, drawStrokeHelp, drawArrows } from '../engine/guide.js';

const TRAVEL_MS = 1500, REST_MS = 600;

export function directionText(lines) {
  return lines.length === 1
    ? `Ξεκίνα από το ${lines[0] + 1} και πήγαινε προς το βελάκι 🙂`
    : 'Ξεκίνα από τους αριθμούς και πήγαινε προς τα βελάκια 🙂';
}

/** Πού είναι η τελεία τη στιγμή ms: μία γραμμή κάθε φορά, με μικρή στάση στο τέλος της. */
export function dotAt(lines, ms) {
  const turn = TRAVEL_MS + REST_MS, at = ms % (turn * lines.length);
  return { line: lines[Math.floor(at / turn)], fraction: Math.min(1, (at % turn) / TRAVEL_MS) };
}

/** Το γράμμα γεμίζει την κάρτα· ο περισσότερος χώρος μένει πάνω, όπου μπαίνουν οι αριθμοί. */
export function cardMap(letter, side, margin = 0.14, badges = side < 130 ? 26 : 0) {
  const points = letter.strokes.flatMap((s) => s.points), xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const left = Math.min(...xs) - margin, right = Math.max(...xs) + margin, top = Math.min(...ys) - margin * 1.55, bottom = Math.max(...ys) + margin / 2;
  // Στη μικρή κάρτα του κινητού ο αριθμός έχει σταθερό μέγεθος: θέλει τόσα px πάνω από το γράμμα.
  const tall = Math.max(...ys) + margin / 2 - Math.min(...ys);
  const scale = Math.min(side / Math.max(right - left, bottom - top), (side - badges) / tall);
  const low = badges ? side - (Math.max(...ys) + margin / 2) * scale : side / 2 - (top + bottom) / 2 * scale;
  return {
    side: scale,
    tx: (x) => side / 2 + (x - (left + right) / 2) * scale,
    ty: (y) => y * scale + low,
    s: (v) => v * scale,
  };
}

export function buildDirectionNote() {
  const canvas = el('canvas', { 'aria-hidden': 'true' });
  const text = el('p', { role: 'status' });
  const root = el('div', { class: 'direction-note', id: 'direction-note' }, [canvas, text]);
  root.hidden = true;
  let frame = 0;

  function hide() { cancelAnimationFrame(frame); frame = 0; root.hidden = true; }

  function show(letter, lines) {
    hide();
    if (!lines.length) return;
    root.hidden = false;
    text.textContent = directionText(lines);
    const side = canvas.clientWidth;
    if (!side) return;   // κρυφή οθόνη (Αρχική): ζωγραφίζεται στην επιστροφή
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(side * ratio);
    const map = cardMap(letter, side);
    const still = document.createElement('canvas');
    still.width = still.height = canvas.width;
    const base = still.getContext('2d'), ctx = canvas.getContext('2d');
    base.scale(ratio, ratio);
    drawGuideLetter(base, letter, map, { color: PALETTE.grey, alpha: 0.2, width: 0.05 });
    for (const i of lines) drawStrokeHelp(base, letter, map, i);
    drawArrows(base, letter, map, { size: 0.04, spacing: 0.4, only: lines });
    const paint = (dot) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(still, 0, 0);
      if (!dot) return;
      const p = pointAtFraction(letter.strokes[dot.line].points, dot.fraction);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.beginPath(); ctx.arc(map.tx(p.x), map.ty(p.y), map.s(0.045), 0, Math.PI * 2);
      ctx.fillStyle = STROKE_COLORS[dot.line % STROKE_COLORS.length]; ctx.fill();
      ctx.lineWidth = map.s(0.014); ctx.strokeStyle = '#fff'; ctx.stroke();
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { paint(null); return; }
    let start = 0;
    const tick = (now) => { start ||= now; paint(dotAt(lines, now - start)); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
  }
  return { root, show, hide };
}
