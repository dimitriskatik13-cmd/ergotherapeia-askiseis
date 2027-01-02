// Λέξη από την αρχή ως το τέλος, με το πραγματικό Session και το πραγματικό Surface σε ψεύτικο χαρτί.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readWord, buildWord, wordTracer, MarkTracer } from '../js/word.js';
import { findLetter } from '../js/letters/index.js';
import { Tracer } from '../js/engine/tracer.js';
import { cardMap } from '../js/ui/direction-note.js';

const ctx = new Proxy({}, { get: (_, name) => (name === 'measureText' ? () => ({ width: 1 }) : () => {}), set: () => true });
const node = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, append() {}, addEventListener() {}, setAttribute() {}, getContext: () => ctx, width: 0, height: 0 });
globalThis.window ??= { devicePixelRatio: 1, addEventListener() {} };
globalThis.document ??= { createElement: node, addEventListener() {} };
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} };
const { Session } = await import('../js/session.js');

const SETTINGS = { letterSize: 0.85, strictness: 0.4, lines: 'double', penWidth: 0.02, pressure: false, penOnly: false, animSpeed: 0.5 };
function open(text, { w = 860, h = 640, settings = {} } = {}) {
  const hints = [], done = [];
  const paper = { ...node(), getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }) };
  const feedback = { hint: (t) => hints.push(t), clearHint() {}, stop() {}, showCompleted() {}, celebrate: (...a) => done.push(a) };
  const session = new Session(paper, { stop() {} }, null, feedback);
  const word = buildWord(readWord(text));
  session.applySettings({ ...SETTINGS, ...settings });
  session.configure({ letter: findLetter('α', 'lower'), mode: 'trace', word });
  return { session, word, hints, done, w, h };
}
const px = (s, p) => ({ x: s.surface.map.tx(p.x), y: s.surface.map.ty(p.y) });
/** Γράφει με σημεία οθόνης, όπως το δάχτυλο. */
function pen(s, points, type = 'touch') {
  const at = (p) => ({ ...s.surface.toNorm(p.x, p.y), p: 0.5, type });
  s._down(at(points[0])); s._move(points.slice(1).map(at)); s._up(at(points.at(-1)));
}
const model = (s) => s.letter.strokes.map((line) => line.points.map((p) => px(s, p)));
const writeStep = (s, turn = (l) => l) => model(s).forEach((line) => pen(s, turn(line)));

test('a word is written letter by letter, and is complete only after its last letter', () => {
  const { session: s, word, done } = open('γάτα');
  for (let i = 0; i < word.steps.length; i++) {
    assert.equal(s.step, i); assert.equal(s.letter, word.steps[i].letter); assert.equal(s.completed, false);
    writeStep(s);
  }
  assert.equal(s.completed, true); assert.equal(done.length, 1);
  assert.deepEqual(s._wordParts().map((p) => p.ink.length), word.steps.map((x) => x.letter.strokes.length));   // η γραφή κάθε γράμματος έμεινε
  assert.deepEqual(s._wordParts().map((p) => p.off), word.steps.map((x) => x.off));
});

test('every letter has its own place, and the whole word fits on every paper', () => {
  for (const [w, h] of [[860, 640], [700, 900], [360, 330], [300, 220]]) for (const text of ['ποδήλατο', 'ψ', 'Άνθρωπος', 'χαϊδεύω']) {
    const { session: s, word } = open(text, { w, h });
    let edge = 0;
    for (const step of word.steps) {
      const xs = model(s).flat().map((p) => p.x), ys = model(s).flat().map((p) => p.y);
      assert.ok(Math.min(...xs) > 0 && Math.max(...xs) < w && Math.min(...ys) > 0 && Math.max(...ys) < h, `${text} ${w}x${h}`);
      if (!step.marks) { assert.ok(Math.min(...xs) > edge, text); edge = Math.max(...xs); }
      writeStep(s);
    }
    assert.equal(s.completed, true, `${text} ${w}x${h}`);
  }
});

test('writing on another letter is refused with a reason and spoils nothing', () => {
  const { session: s, word, hints } = open('γάτα');
  writeStep(s); assert.equal(s.step, 1);
  const map = s.surface.wordMap, tau = word.steps.find((x) => x.letter.char === 'τ');
  pen(s, tau.letter.strokes[0].points.map((p) => ({ x: map.tx(p.x + tau.off), y: map.ty(p.y) })));
  assert.match(hints.at(-1), /Πρώτα τελείωσε το α/); assert.equal(s.inkHistory.length, 0);
  writeStep(s); assert.equal(s.step, 2);
});

test('starting on the ① beside a small letter always writes', () => {
  for (const opts of [{ w: 360, h: 330 }, { settings: { letterSize: 0 } }]) for (const text of ['ποδήλατο', 'τηλέφωνο']) {
    const { session: s, word } = open(text, opts);
    while (!s.completed) {
      const lines = model(s), first = lines[0][0], before = s.step, side = s.surface.map.side;
      const r = Math.max(side * 0.045, Math.min(8, side * 0.095)), [dx, dy] = s.letter.strokes[0].badgeAt || [-1.6, -1.7];   // όπως στο guide.js
      if (!word.steps[before].marks) lines[0] = [{ x: first.x + dx * r, y: first.y + dy * r }, ...lines[0]];
      lines.forEach((line) => pen(s, line));
      assert.ok(s.completed || s.step > before, `${text} ${s.letter.char}`);
    }
  }
  const { session: s } = open('πεταλούδα'), [bar, ...rest] = model(s);   // αριστερά από το πρώτο γράμμα δεν υπάρχει άλλο
  pen(s, [{ x: bar[0].x - 22, y: bar[0].y }, ...bar]); rest.forEach((line) => pen(s, line));
  assert.equal(s.step, 1);
});

test('«Καθαρισμός» starts the word again and a line against its arrows is remembered', () => {
  const { session: s, word } = open('τα');
  writeStep(s, (line) => [...line].reverse()); assert.equal(s.step, 1);
  assert.equal(s.wordReversed.letter, findLetter('τ', 'lower'));
  s.clearInk();
  assert.equal(s.step, 0); assert.equal(s.letter, word.steps[0].letter); assert.equal(s.wordReversed, null);
  while (!s.completed) writeStep(s);
  assert.deepEqual(s.directionNote.lines, []);
});

test('an accent cut off by leaving the app is taken back, so a second one never appears', () => {
  const { session: s } = open('ή');
  writeStep(s); assert.equal(s.letter.marks, true);
  const line = model(s)[0], at = (p) => ({ ...s.surface.toNorm(p.x, p.y), p: 0.5, type: 'pen' });
  s._down(at(line[0])); s._move(line.slice(1).map(at)); s._interruptStroke();
  assert.equal(s.inkHistory.length, 0); assert.equal(s.completed, false);
  writeStep(s); assert.equal(s.completed, true); assert.equal(s._wordParts()[1].ink.length, 1);
});

test('after the two dots, only the accent is asked for', () => {
  const { session: s, hints } = open('ΐα');
  writeStep(s);
  const other = { x: 840, y: 400 };
  pen(s, [other, other]); assert.match(hints.at(-1), /Πρώτα οι τελείες/);
  model(s).slice(0, 2).forEach((line) => pen(s, line));
  pen(s, [other, other]); assert.match(hints.at(-1), /Πρώτα ο τόνος/);
});

test('the same dot twice is one dot; two dots a little to the side are two', () => {
  const letter = buildWord(readWord('ϊ')).steps[1].letter, [a, b] = letter.strokes.map((s) => s.points);
  const tap = (t, points, dx = 0) => { const p = points.map((q) => ({ x: q.x + dx, y: q.y })); t.beginTouch(p[0]); t.feed(p); return t.endTouch(); };
  const same = new MarkTracer(letter); tap(same, a); assert.equal(tap(same, a, 0.02).stray, true); assert.equal(same.done, false);
  assert.equal(tap(same, b).type, 'complete');
  for (const dx of [-0.08, 0.08]) for (const order of [[a, b], [b, a]]) { const t = new MarkTracer(letter); tap(t, order[0], dx); tap(t, order[1], dx); assert.equal(t.done, true, String(dx)); }
});

test('capitals without their accent keep the sound: ΡΟΛΟΪ, ΤΣΑΪ', () => {
  const text = (w) => readWord(w).text;
  assert.equal(text('ΡΟΛΌΙ'), 'ΡΟΛΟΪ'); assert.equal(text('ΤΣΆΙ'), 'ΤΣΑΪ'); assert.equal(text('ΓΆΤΑ'), 'ΓΑΤΑ');
  assert.equal(text('ΠΑΙΔΊ'), 'ΠΑΙΔΙ'); assert.equal(text('ΚΑΊΩ'), 'ΚΑΙΩ'); assert.equal(text('ρολόι'), 'ρολόι');
});

test('ρ, φ, ψ, μ that lean a little pass, as they did before their tails grew', () => {
  for (const char of 'ρφψμ') for (const lean of [-0.17, 0.17]) {
    const letter = findLetter(char, 'lower'), t = new Tracer(letter); let r;
    for (const { points } of letter.strokes) { const p = points.map((q) => ({ x: q.x - lean * (q.y - 0.8), y: q.y })); t.beginTouch(p[0]); t.feed(p); r = t.endTouch(); }
    assert.equal(r.type, 'complete', `${char} ${lean}`); assert.deepEqual(t.reversed, []);
  }
});

test('the numbers fit on the small direction card', () => {
  for (const char of 'φψγπρ') { const letter = findLetter(char, 'lower'), map = cardMap(letter, 104); for (const s of letter.strokes) assert.ok(map.ty(s.points[0].y) >= 25, char); }
});

test('the word is never stored and is gone for the next child', () => {
  const read = (f) => readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
  for (const f of ['word.js', 'ui/word-dialog.js', 'session.js']) assert.doesNotMatch(read(f), /localStorage|sessionStorage|indexedDB|store\.(set|update)|fetch\(/, f);
  assert.match(read('main.js'), /wordDialog\.open\(\{ empty: true \}\)/);
});

test('an accent sits above its small letter and never on its body', () => {
  for (const char of 'άέήίόύώΐΰϊϋ') {
    const [body, marks] = buildWord(readWord(char)).steps.map((x) => x.letter.strokes.flatMap((l) => l.points.map((p) => p.y)));
    assert.ok(Math.max(...marks) < Math.min(...body) - 0.05, char);
  }
});

test('an enlarged letter keeps the same finger tolerance on the paper', () => {
  for (const char of 'γλα') { const letter = buildWord(readWord(char)).steps[0].letter, t = wordTracer(letter); t.setToleranceFloor(0.06); assert.ok(Math.abs(t.tolFloor * letter.scale - 0.06) < 1e-9, char); }
});
