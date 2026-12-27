// Μεγαλύτερο γράμμα, βοήθεια που φαίνεται και μελάνη που δεν μετρά.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_LETTERS, LETTERS_LOWER, LETTERS_UPPER, LETTERS_NUMBERS } from '../js/letters/index.js';
import { letterContentBottom, letterContentCenter } from '../js/engine/guide.js';
import { Surface } from '../js/engine/surface.js';
import { Tracer } from '../js/engine/tracer.js';
import { Session } from '../js/session.js';
import { DEFAULTS } from '../js/state.js';

const get = char => ALL_LETTERS.find(letter => letter.char === char);
const draw = (tracer, points) => { tracer.beginTouch(points[0]); tracer.feed(points); return tracer.endTouch(); };
const place = (w, h, letter, size) => {
  const surface = { w, h, padRatio: 0.02 + 0.45 * (1 - size), contentBottom: letterContentBottom(letter), contentCenter: letterContentCenter(letter) };
  Surface.prototype._recomputeMap.call(surface);
  return surface;
};

test('at the default size α is about a third of the paper and every character stays inside it', () => {
  for (const [w, h] of [[716, 614], [872, 662], [712, 730], [366, 420]]) {
    for (const letter of ALL_LETTERS) {
      const { map, lineMap } = place(w, h, letter, DEFAULTS.letterSize);
      for (const p of letter.strokes.flatMap(s => s.points)) {
        assert.ok(map.ty(p.y - .0225) >= 0 && map.ty(p.y + .0225) <= h, `${letter.char} vertical ${w}x${h}`);
        assert.ok(map.tx(p.x - .0225) >= 0 && map.tx(p.x + .0225) <= w, `${letter.char} horizontal ${w}x${h}`);
      }
      assert.ok(Math.abs(map.ty(.82) - lineMap.ty(.82)) < .01, `${letter.char} sits on the line`);
    }
  }
  const share = (0.82 - 0.40) * place(716, 614, get('α'), DEFAULTS.letterSize).map.side / 614;
  assert.ok(share > .32 && share < .37, `α ${share}`);
});

test('γ is written at the same size as the other letters', () => {
  assert.equal(place(716, 614, get('γ'), DEFAULTS.letterSize).map.side, place(716, 614, get('α'), DEFAULTS.letterSize).map.side);
});

test('the missing stroke is the one help points at', () => {
  for (const letter of [...LETTERS_LOWER, ...LETTERS_UPPER, ...LETTERS_NUMBERS]) {
    const tracer = new Tracer(letter);
    for (let i = 0; i < letter.strokes.length; i++) {
      assert.equal(tracer.missing, i, `${letter.char} before stroke ${i + 1}`);
      draw(tracer, letter.strokes[i].points);
    }
    assert.equal(tracer.missing, -1, letter.char);
  }
});

function sheet(char) {
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const classes = new Set(), help = { classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) } };
  const letter = get(char);
  const session = Object.assign(Object.create(Session.prototype), {
    surface: { el: { classList: { toggle() {} } }, layers: { help }, map: { side: 200, tx: x => x * 200, ty: y => y * 200, s: v => v * 200 }, clear() {}, ctx: () => ctx },
    settings: { penWidth: 0.02, pressure: false }, feedback: { clearHint() {}, hint() {}, celebrate() {} }, input: { disable() {} },
    letter, tracer: new Tracer(letter), inkHistory: [], completed: false, _inkStale: false, _inkSnap: null, _armsSeen: null, _helpStroke: null, _quietUntil: 0,
  });
  const write = points => { const typed = points.map(p => ({ ...p, p: .5, type: 'pen' })); session._down(typed[0]); session._move(typed.slice(1)); session._up(typed.at(-1)); };
  return { session, classes, write };
}

test('28 with a backwards 2: that ink fades, the 2 lights up, and a new attempt starts clean', () => {
  const letter = get('28'), { session, classes, write } = sheet('28');
  const [two, ...eight] = letter.strokes.map(s => s.points);
  write([...two].reverse());
  assert.equal(session.inkHistory[0].stale, true);
  assert.equal(session._helpStroke, 0);
  assert.ok(classes.has('is-on'));
  write(eight[0]);
  assert.ok(session.inkHistory.every(stroke => stroke.stale), 'the 8 before the 2 looks accepted');
  write(two);
  assert.equal(session.inkHistory.length, 1);
  assert.ok(!session.inkHistory[0].stale);
  for (const points of eight) write(points);
  assert.equal(session.completed, true);
  assert.ok(session.inkHistory.every(stroke => !stroke.stale));
  assert.equal(session._helpStroke, null);
});

test('every number stroke written backwards fades and leaves no hidden progress', () => {
  for (const letter of LETTERS_NUMBERS) for (let i = 0; i < letter.strokes.length; i++) {
    const { session, write } = sheet(letter.char), points = letter.strokes[i].points;
    for (const stroke of letter.strokes.slice(0, i)) write(stroke.points);
    write([...points].reverse());
    if (session.tracer.active !== i || session.completed) continue;   // a bar short enough to pass either way
    assert.equal(session.inkHistory.at(-1).stale, true, `${letter.char} stroke ${i + 1}`);
    assert.equal(session.tracer.coverage(i), 0, letter.char);
    assert.ok(session.inkHistory.slice(0, i).every(stroke => !stroke.stale), letter.char);
  }
});

test('correct number strokes never fade, also when written in two parts', () => {
  for (const letter of LETTERS_NUMBERS) {
    const { session, write } = sheet(letter.char);
    for (const { points } of letter.strokes) {
      const middle = Math.floor(points.length / 2);
      write(points.slice(0, middle + 1)); write(points.slice(middle));
    }
    assert.ok(session.inkHistory.every(stroke => !stroke.stale), letter.char);
  }
});

test('help appears after a pause, goes away with the next stroke, and only in «Ακολούθησε»', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { session, classes, write } = sheet('α');
  session._armHelp();
  t.mock.timers.tick(4000); assert.equal(session._helpStroke, null);
  t.mock.timers.tick(1500); assert.equal(session._helpStroke, 0);
  write(get('α').strokes[0].points);
  assert.equal(session._helpStroke, null); assert.equal(classes.has('is-on'), false);
  t.mock.timers.tick(5500); assert.equal(session._helpStroke, 1);
  session._hideHelp(); session.tracer = null; session._armHelp();
  t.mock.timers.tick(9000); assert.equal(session._helpStroke, null);
});

test('the second tap of a double tap on «Επόμενο» leaves no dot', () => {
  const { session, write } = sheet('α');
  session.surface.toNorm = (x, y) => ({ x: x / 200, y: y / 200 });
  session.ignoreStrayTap({ clientX: 100, clientY: 100 });
  write([{ x: .5, y: .5 }, { x: .5, y: .5 }]);
  assert.equal(session.inkHistory.length, 0);
  session._quietUntil = 0;
  write([{ x: .5, y: .5 }, { x: .5, y: .5 }]);
  assert.equal(session.inkHistory.length, 1);
});

test('devices that only stored the old default size get the new one, a chosen size stays', async () => {
  const open = async (name, saved) => {
    globalThis.localStorage = { getItem: () => JSON.stringify(saved), setItem() {} };
    try { return (await import(`../js/state.js?${name}`)).store.get('letterSize'); } finally { delete globalThis.localStorage; }
  };
  assert.equal(await open('old-default', { letterSize: .6 }), .85);
  assert.equal(await open('old-choice', { letterSize: .4 }), .4);
  assert.equal(await open('new-choice', { letterSize: .6, version: 2 }), .6);
});
