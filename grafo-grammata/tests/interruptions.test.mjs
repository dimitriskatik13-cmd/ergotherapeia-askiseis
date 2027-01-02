// Διακοπές στη μέση: έξοδος από την εφαρμογή, χαμένο σήκωμα, διπλά πατήματα, ήχος που δεν ξυπνά.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { InputController } from '../js/engine/input.js';
import { Session } from '../js/session.js';
import { Phonemes } from '../js/audio.js';
import { buildDirectionNote } from '../js/ui/direction-note.js';
import { ignoreSecondTap } from '../js/ui/dom.js';
import { LETTERS_LOWER } from '../js/letters/index.js';

function harness() {
  const listeners = {}, calls = [];
  const el = { addEventListener: (name, cb) => { listeners[name] = cb; }, setPointerCapture() {}, releasePointerCapture() {} };
  const input = new InputController({ el, toNorm: (x, y) => ({ x, y }) }, {
    onDown: (p) => calls.push('down ' + p.type), onUp: () => calls.push('up'), onCancel: () => calls.push('cancel'),
  });
  input.enable();
  const fire = (name, props = {}) => listeners[name]({
    pointerId: 1, pointerType: 'touch', clientX: 0, clientY: 0, pressure: 0.5, width: 40, height: 40, preventDefault() {}, ...props,
  });
  return { input, fire, calls };
}

test('leaving the app mid-stroke frees the paper even when the lift never arrives', () => {
  const h = harness();
  h.fire('pointerdown');
  h.input.interrupt();
  assert.deepEqual(h.calls, ['down touch', 'cancel']);
  assert.equal(h.input.enabled, true);
  h.fire('pointerdown', { pointerId: 2 }); h.fire('pointerup', { pointerId: 2 });
  assert.deepEqual(h.calls, ['down touch', 'cancel', 'down touch', 'up']);
  h.input.interrupt();                      // τίποτα ενεργό: δεν ακυρώνει τίποτα
  assert.equal(h.calls.length, 4);
});

test('a Pencil that touches again proves its previous lift was lost', () => {
  const h = harness();
  h.fire('pointerdown', { pointerType: 'pen' });
  h.fire('pointerdown', { pointerType: 'pen', pointerId: 2 });
  h.fire('pointerup', { pointerType: 'pen', pointerId: 2 });
  assert.deepEqual(h.calls, ['down pen', 'cancel', 'down pen', 'up']);
});

test('a second finger still never takes over from the one that writes', () => {
  const h = harness();
  h.fire('pointerdown'); h.fire('pointerdown', { pointerId: 2 }); h.fire('pointerup', { pointerId: 2 }); h.fire('pointerup');
  assert.deepEqual(h.calls, ['down touch', 'up']);
});

test('«Ολοκλήρωση» with the finger still down keeps the unfinished line in the completed drawing', () => {
  const steps = [], active = { points: [{ x: .2, y: .2, type: 'touch' }], opts: {} };
  const session = Object.assign(Object.create(Session.prototype), {
    completed: false, mode: 'free', tracer: null, inkHistory: [], activeStroke: active, pencil: { end: () => steps.push('end') },
    input: { disable: () => steps.push('disable') }, surface: { el: { classList: { toggle() {} } } }, letter: LETTERS_LOWER[0],
    feedback: { clearHint() {}, celebrate: (_, strokes) => steps.push(strokes.slice()) },
  });
  session.completeByTherapist();
  assert.deepEqual(steps, ['end', 'disable', [active]]);
  assert.equal(session.pencil, null);
});

// ── Διπλά πατήματα: δεν αφήνουν τελεία και δεν κόβουν ποτέ γραφή ──────────────
function paper() {
  const begun = [];
  const session = Object.assign(Object.create(Session.prototype), {
    completed: false, pencil: null, activeStroke: null, inkHistory: [], tracer: null, _held: null, _quietUntil: 0,
    surface: { toNorm: (x, y) => ({ x: x / 500, y: y / 500 }), map: { side: 500 } }, feedback: { clearHint() {} }, _armHelp() {},
  });
  session._beginStroke = (p) => { begun.push(p); session.pencil = { extend() {}, end() {} }; session.activeStroke = { points: [{ ...p }] }; };
  const at = (x, y) => ({ x: x / 500, y: y / 500, p: .5, type: 'touch' });
  const write = (...points) => { session._down(at(...points[0])); for (const p of points.slice(1)) session._move([at(...p)]); session._up(at(...points.at(-1))); };
  return { session, write, at, begun };
}

test('every button that uncovers the paper guards it at the point of the tap', () => {
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /for \(const layer of \[startBtn, settings\.backdrop, settings\.panel, approval\.overlay, picker\.overlay, wordDialog\.overlay\]\)/);
  assert.doesNotMatch(main, /ignoreStrayTap\(\)/);
});

test('the second tap of a double tap leaves no dot, a dot elsewhere is written at once', () => {
  const { session, write } = paper();
  session.ignoreStrayTap({ clientX: 250, clientY: 250 });
  write([255, 252], [257, 253]);
  assert.equal(session.inkHistory.length, 0);
  write([330, 250]);
  assert.equal(session.inkHistory.length, 1);
});

test('writing right after a button keeps its first point, even where the button was', () => {
  for (const start of [[250, 250], [40, 40]]) {
    const { session, write, at } = paper();
    session.ignoreStrayTap({ clientX: 250, clientY: 250 });
    const line = Array.from({ length: 12 }, (_, i) => [start[0] + i * 3, start[1]]);
    write(...line);
    assert.equal(session.inkHistory.length, 1);
    const points = session.inkHistory[0].points;
    assert.deepEqual(points[0], at(...start));
    for (const p of line) assert.ok(points.some((q) => q.x === p[0] / 500), `χάθηκε το ${p}`);
  }
});

test('a fast flick with no move event between touch and lift is writing too', () => {
  const { session, at } = paper();
  session.ignoreStrayTap({ clientX: 250, clientY: 250 });
  session._down(at(250, 250)); session._up(at(300, 250));
  assert.equal(session.inkHistory.length, 1);
});

test('a waiting touch that proves to be a palm or is interrupted never writes later', () => {
  const { session, at, begun } = paper();
  session.ignoreStrayTap({ clientX: 250, clientY: 250 });
  session._down(at(250, 250)); session._interruptStroke();
  session._move([at(400, 250)]); session._up(at(400, 250));
  assert.equal(begun.length, 0);
});

function taps(t) {
  let handler, now = 0;
  t.mock.method(performance, 'now', () => now);
  ignoreSecondTap({ addEventListener: (_, cb, capture) => { handler = cb; assert.equal(capture, true); } });
  return (ms, screen, x = 100, detail = 1) => {
    now = ms; let passed = true;
    handler({ detail, clientX: x, clientY: 100, target: { closest: () => screen }, preventDefault() {}, stopPropagation() { passed = false; } });
    return passed;
  };
}

test('a double tap that opens a screen does not also press what appeared under the finger', (t) => {
  const tap = taps(t);
  assert.equal(tap(1000, 'activity'), true);
  assert.equal(tap(1200, 'backdrop'), false);
  assert.equal(tap(1380, 'backdrop'), false);
  assert.equal(tap(1410, 'backdrop'), true, 'τα αγνοημένα πατήματα δεν παρατείνουν την αναμονή');
});

test('fast deliberate taps all count: same button, another place, keyboard', (t) => {
  const tap = taps(t);
  for (const ms of [1000, 1090, 1180, 1270]) assert.equal(tap(ms, 'activity'), true);
  assert.equal(tap(1300, 'panel', 300), true);
  assert.equal(tap(1310, 'activity', 300, 0), true);
});

test('the direction card waits when its canvas has no size, instead of failing on Home', () => {
  const saved = { document: globalThis.document, raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame, window: globalThis.window, mm: globalThis.matchMedia };
  let frames = 0;
  const node = () => ({ setAttribute() {}, appendChild() {}, clientWidth: 0, getContext: () => { throw new Error('drawn without a size'); } });
  globalThis.document = { createElement: node, createTextNode: node };
  globalThis.window = {}; globalThis.requestAnimationFrame = () => ++frames; globalThis.cancelAnimationFrame = () => {}; globalThis.matchMedia = () => ({ matches: false });
  try {
    const note = buildDirectionNote();
    note.show(LETTERS_LOWER[0], [0]);
    assert.equal(frames, 0);
    assert.equal(note.root.hidden, false);      // στην επιστροφή ξαναζωγραφίζεται
  } finally {
    globalThis.document = saved.document; globalThis.window = saved.window; globalThis.matchMedia = saved.mm;
    globalThis.requestAnimationFrame = saved.raf; globalThis.cancelAnimationFrame = saved.caf;
  }
});

// ── Ήχος μετά από έξοδο από την εφαρμογή ─────────────────────────────────────
function web(resume) {
  const made = [], sources = [];
  class Context {
    constructor() { made.push(this); this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    resume() { return resume(this); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    async decodeAudioData() { return { duration: 0.3 }; }
    createBufferSource() { const s = { connect: () => ({ connect() {} }), start() {}, stop() {} }; sources.push(s); return s; }
    createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} } }; }
  }
  globalThis.window = { AudioContext: Context };
  globalThis.fetch = async () => ({ status: 200, headers: { get: () => 'audio/wav' }, arrayBuffer: async () => new Uint8Array([82]).buffer });
  return { audio: new Phonemes(), made, sources };
}

test('sound interrupted by iPadOS wakes up on the next press', async () => {
  let resumed = 0;
  const { audio, sources } = web(async (ctx) => { resumed++; ctx.state = 'running'; });
  assert.equal(await audio.play('a'), true);
  audio.ctx.state = 'interrupted';
  assert.equal(await audio.play('a'), true);
  assert.equal(resumed, 1); assert.equal(sources.length, 2);
});

test('a sound system that never wakes reports failure and the next press starts a new one', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { audio, made } = web(() => new Promise(() => {}));
  audio.unlock(); audio.ctx.state = 'suspended';
  let result; audio.play('a').then((value) => { result = value; });
  for (let i = 0; i < 30; i++) await Promise.resolve();
  t.mock.timers.tick(5000);
  for (let i = 0; i < 30; i++) await Promise.resolve();
  assert.equal(result, false);
  assert.equal(await audio.play('a'), true);
  assert.equal(made.length, 2);
});

test('the button stops waving when the end of a sound is never announced', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { audio, sources } = web(async () => {});
  const states = []; audio.onPlaying = (on) => states.push(on);
  await audio.play('a');
  assert.equal(states.at(-1), true);
  t.mock.timers.tick(5000);
  assert.equal(states.at(-1), false);
  const count = states.length; sources[0].onended();
  assert.equal(states.length, count);
});

test('two fingers and a long press never zoom the page or lift the logo', () => {
  const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const base = read('css/base.css'), app = read('css/app.css'), components = read('css/components.css'), main = read('js/main.js');
  const rule = base.match(/([^}]*)\{ touch-action: pan-x pan-y; \}/)[1];
  // Το Safari ξεκινά από την αρχή σε κάθε περιοχή που κυλά: όλες πρέπει να είναι στον κανόνα.
  const scrolling = [...(app + components).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^{}]*overflow(?:-y)?:\s*auto/g)].map((m) => m[1].trim());
  assert.ok(scrolling.length >= 5);
  for (const selector of scrolling) assert.ok(rule.includes(selector), selector);
  assert.match(app, /\.paper \{[^}]*touch-action: none/);
  assert.match(base, /-webkit-touch-callout: none/); assert.match(base, /-webkit-user-drag: none/);
  for (const name of ['gesturestart', 'dragstart']) assert.match(main, new RegExp(`addEventListener\\('${name}', \\(event\\) => event\\.preventDefault\\(\\)\\)`));
});
