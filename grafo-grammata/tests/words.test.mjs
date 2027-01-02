// Λέξεις: το κείμενο του θεραπευτή γίνεται γράμματα στη σειρά, με τους τόνους ως δική τους μικρή κίνηση.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readWord, buildWord, wordLines, wordTracer, MarkTracer, MAX_LETTERS } from '../js/word.js';
import { findLetter } from '../js/letters/index.js';
import { Tracer } from '../js/engine/tracer.js';

const word = (text) => { const read = readWord(text); assert.equal(read.error, undefined, text); return buildWord(read); };
const xs = (item) => item.letter.strokes.flatMap((s) => s.points.map((p) => p.x + item.off));
const draw = (tracer, points) => { tracer.beginTouch(points[0]); tracer.feed(points); return tracer.endTouch(); };

test('small and capital letters, final sigma and accents are read as written', () => {
  assert.deepEqual(word('γάτα').steps.map((s) => s.letter.char + (s.marks ? '΄' : '')), ['γ', 'α', 'α΄', 'τ', 'α']);
  assert.equal(word('σασ').text, 'σας');
  assert.equal(word('ςας').text, 'σας');
  assert.equal(word('Μαρία').steps[0].letter.plain, findLetter('Μ', 'upper'));
  assert.equal(word('Μαρία').steps[1].letter.plain, findLetter('α', 'lower'));
  assert.equal(word('  μήλο ').text, 'μήλο');
  assert.equal(word('γα\u0301τα').text, 'γάτα');          // τόνος σε δύο κομμάτια, όπως έρχεται από μερικά πληκτρολόγια
});

test('an all-capital word has no accents, a capital first letter keeps its own', () => {
  assert.equal(word('ΓΆΤΑ').text, 'ΓΑΤΑ');
  assert.ok(word('ΓΆΤΑ').steps.every((s) => !s.marks));
  const anna = word('Άννα');
  assert.equal(anna.text, 'Άννα'); assert.equal(anna.steps[1].marks, true);
  assert.equal(word('ΜΑΪΟΣ').text, 'ΜΑΪΟΣ');
});

test('dialytika are two marks, with the accent as a third', () => {
  const marks = (text) => word(text).steps.find((s) => s.marks).letter.strokes.length;
  assert.equal(marks('ρολόι'), 1); assert.equal(marks('χαϊδεύω'), 2); assert.equal(marks('μαΐου'), 3);
});

test('what cannot be written says why', () => {
  assert.match(readWord('cat').error, /ελληνικά/); assert.match(readWord('α1').error, /ελληνικά/);
  assert.match(readWord('το μήλο').error, /Μία λέξη/); assert.match(readWord('α'.repeat(MAX_LETTERS + 1)).error, /10/);
  assert.equal(readWord('   ').error, '');
});

test('letters stand side by side, in order, without touching', () => {
  for (const text of ['γάτα', 'ξύλο', 'ΌΧΙ', 'Ήλιος', 'θάλασσα', 'ψωμί', 'ΩΜΕΓΑ', 'χαϊδεύω']) {
    const w = word(text);
    let edge = -Infinity;
    for (let i = 0; i < w.chars; i++) {
      const own = w.steps.filter((s) => s.index === i).flatMap(xs);
      assert.ok(Math.min(...own) >= edge + 0.1, `${text} ${i}`);
      edge = Math.max(...own);
    }
    assert.ok(Math.abs(edge - w.width) < 1e-9); assert.ok(Math.abs(Math.min(...w.steps.flatMap(xs))) < 1e-9);
    assert.equal(w.whole.strokes.length, w.steps.reduce((n, s) => n + s.letter.strokes.length, 0));
  }
});

test('every letter of every word is still judged by the normal letter check', () => {
  for (const step of word('ψαράκι').steps.filter((s) => !s.marks)) {
    const tracer = wordTracer(step.letter);
    const last = step.letter.strokes.map((s) => draw(tracer, s.points)).at(-1);
    assert.equal(last.type, 'complete', step.letter.char);
  }
});

const mark = (text) => word(text).steps.find((s) => s.marks).letter;
const near = (points, dx, dy = 0) => points.map((p) => ({ x: p.x + dx, y: p.y + dy }));

test('an accent passes on the guide, a little beside it and in either direction', () => {
  const letter = mark('ή'), line = letter.strokes[0].points;
  for (const points of [line, [...line].reverse(), near(line, 0.08), near(line, -0.05, 0.06)]) assert.equal(draw(new MarkTracer(letter), points).type, 'complete');
});

test('a dot, a scribble or a line somewhere else is not an accent', () => {
  const letter = mark('ή'), line = letter.strokes[0].points, scribble = Array.from({ length: 60 }, (_, i) => ({ x: 0.5 + 0.07 * Math.sin(i), y: 0.28 + 0.05 * Math.cos(i * 1.3) }));
  for (const points of [[line[0]], near(line, 0, 0.35), near(line, 0.4), scribble]) {
    const tracer = new MarkTracer(letter), result = draw(tracer, points);
    assert.equal(tracer.done, false); assert.equal(result.stray, true); assert.ok(result.msg);
  }
});

test('dialytika need both dots, in any order, and undo with a cancelled touch', () => {
  const letter = mark('ΐ'), tracer = new MarkTracer(letter), [left, right, accent] = letter.strokes.map((s) => s.points);
  assert.equal(draw(tracer, right).type, 'partial'); assert.equal(tracer.missing, 0);
  const saved = tracer.snapshot(); draw(tracer, left); tracer.restore(saved); assert.equal(tracer.missing, 0);
  assert.equal(draw(tracer, accent).type, 'partial'); assert.equal(draw(tracer, left).type, 'complete'); assert.equal(tracer.missing, -1);
});

const SMALL = 'αβγδεζηθικλμνξοπρστυφχψω', CAPITALS = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ';
const all = [...SMALL, ...CAPITALS].map((char) => word(char).steps[0].letter).concat(word('ας').steps.at(-1).letter);
const heights = (letter) => { const ys = letter.strokes.flatMap((s) => s.points.map((p) => p.y)); return { top: Math.min(...ys), bottom: Math.max(...ys) }; };
const about = (value, wanted, text, by = 0.012) => assert.ok(Math.abs(value - wanted) <= by, `${text}: ${value.toFixed(3)} αντί για ${wanted}`);

test('no letter is ever stretched: in a word it is the single letter, only larger or moved', () => {
  for (const letter of all) {
    const plain = findLetter(letter.char, letter.case);
    assert.equal(letter.plain, plain);
    const a = plain.strokes.flatMap((s) => s.points), b = letter.strokes.flatMap((s) => s.points);
    assert.equal(a.length, b.length);
    a.forEach((p, i) => {
      about(b[i].x - b[0].x, (p.x - a[0].x) * letter.scale, `${letter.char} πλάτος`, 1e-9);
      about(b[i].y - b[0].y, (p.y - a[0].y) * letter.scale, `${letter.char} ύψος`, 1e-9);
    });
  }
});

test('sizes follow the school model: small letters between the lines, half a capital tall', () => {
  const X = 0.4, LINE = 0.82, CAPITAL = 0.8, of = (char) => heights(all.find((l) => l.char === char));
  for (const char of 'αειικνοπσςτυω') { about(of(char).top, X, char); about(of(char).bottom, LINE, char); }      // ανάμεσα στις γραμμές
  for (const char of 'γημρφχψ') { about(of(char).top, X, char); assert.ok(of(char).bottom > LINE + 0.1, char); }    // κατεβαίνουν
  for (const char of 'βδθλ') { about(of(char).bottom, LINE, char); assert.ok(of(char).top < X - 0.15, char); }      // ανεβαίνουν
  for (const char of 'ζξ') assert.ok(of(char).top < X - 0.15 && of(char).bottom > LINE + 0.1, char);                // και τα δύο
  for (const char of CAPITALS) { about(of(char).top, LINE - CAPITAL, char); about(of(char).bottom, LINE, char); }
  for (const char of 'βδλ') about(LINE - of(char).top, CAPITAL, char, 0.03);
});

test('γ and χ cross on the lower line, as in the school book', () => {
  for (const char of 'γχ') {
    const [a, b] = all.find((l) => l.char === char).strokes.map((s) => s.points);
    const meet = a.flatMap((p) => b.map((q) => ({ y: (p.y + q.y) / 2, d: Math.hypot(p.x - q.x, p.y - q.y) }))).filter((m) => m.y < 1.1).sort((m, n) => m.d - n.d)[0];
    about(meet.y, 0.8, char, 0.06);
  }
});

test('in a word a letter is judged exactly like the single letter', () => {
  for (const letter of all) {
    const complete = (points) => { const t = wordTracer(letter); return points.map((p) => draw(t, p)).at(-1)?.type === 'complete'; };
    const single = (points) => { const t = new Tracer(letter.plain); return points.map((p) => draw(t, p)).at(-1)?.type === 'complete'; };
    const plain = letter.plain.strokes.map((s) => s.points);
    const shake = (points, by) => points.map((line, n) => line.map((p, i) => ({ x: p.x + by * Math.sin(i * 0.7 + n), y: p.y + by * Math.cos(i * 0.5 + n) })));
    const back = (points) => points.map((line) => line.map((p, i) => { const w = letter.scale, o = letter.strokes[0].points[0], q = letter.plain.strokes[0].points[0]; return { x: o.x + (p.x - q.x) * w, y: o.y + (p.y - q.y) * w }; }));
    assert.equal(complete(back(plain)), true, letter.char);
    for (const by of [0.02, 0.05, 0.09, 0.14]) assert.equal(complete(back(shake(plain, by))), single(shake(plain, by)), `${letter.char} ${by}`);
    if (plain.length > 1) assert.equal(complete(back(plain.slice(0, 1))), single(plain.slice(0, 1)), `${letter.char} μισό`);
  }
});

test('a word always has notebook lines', () => {
  assert.equal(wordLines('none'), 'double'); assert.equal(wordLines('single'), 'single'); assert.equal(wordLines('double'), 'double');
});

test('the straight tails of ρ, φ, ψ, μ go as far below the line as in the school book, everywhere', () => {
  const tail = { ρ: 0.785, φ: 0.89, ψ: 0.92, μ: 0.55 };
  for (const [char, share] of Object.entries(tail)) {
    for (const letter of [findLetter(char, 'lower'), all.find((l) => l.char === char)]) {
      const { top, bottom } = heights(letter);
      about((bottom - 0.82) / (0.82 - top), share, char, 0.01);
    }
  }
});
