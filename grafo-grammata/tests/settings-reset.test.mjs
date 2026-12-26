// «Επαναφορά»: ενεργή μόνο όταν κάτι διαφέρει, και η οθόνη ή το γράμμα δεν μετρούν ως ρύθμιση.
import test from 'node:test';
import assert from 'node:assert/strict';
const saved = new Map();
globalThis.localStorage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) };
const { store } = await import('../js/state.js');

test('reset is offered only when a preference differs from the defaults', () => {
  assert.equal(store.isDefault(), true);
  store.update({ currentChar: 'β', mode: 'free' });
  assert.equal(store.isDefault(), true);
  for (const change of [{ targetLetters: ['β'] }, { reps: 3 }, { penOnly: true }, { hand: 'left' }, { strictness: 0.7 }]) {
    store.update(change);
    assert.equal(store.isDefault(), false, JSON.stringify(change));
    store.resetPreferences();
    assert.equal(store.isDefault(), true);
  }
  assert.equal(store.get('mode'), 'free');
});
