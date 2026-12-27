// Γρήγορη επιλογή ομάδας αριθμών στις ρυθμίσεις.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NUMBER_RANGES, rangeChars, rangePatch, isRangeSelected } from '../js/ui/settings.js';
import { lettersByCase } from '../js/letters/index.js';

test('the ranges cover every number exactly once, in order', () => {
  assert.deepEqual(NUMBER_RANGES.flatMap(rangeChars), lettersByCase('numbers').map((n) => n.char));
});

test('picking a range keeps the current number when it belongs, otherwise shows the first of the range', () => {
  const teens = NUMBER_RANGES[1];
  assert.deepEqual(rangePatch(teens, '14'), { targetLetters: rangeChars(teens), currentChar: '14' });
  assert.equal(rangePatch(teens, '3').currentChar, '11');
});

test('a range is marked only when exactly its numbers are chosen, in any order', () => {
  const first = NUMBER_RANGES[0];
  assert.equal(isRangeSelected(first, rangeChars(first).reverse()), true);
  assert.equal(isRangeSelected(first, rangeChars(first).slice(1)), false);
  assert.equal(isRangeSelected(first, [...rangeChars(first), '11']), false);
  assert.equal(isRangeSelected(first, null), false);
});
