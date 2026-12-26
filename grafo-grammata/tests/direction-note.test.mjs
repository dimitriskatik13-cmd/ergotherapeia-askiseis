import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LETTERS_LOWER, LETTERS_UPPER } from '../js/letters/index.js';
import { cardMap, directionText, dotAt } from '../js/ui/direction-note.js';

test('one line is named by its number, more lines by all the numbers',()=>{
  assert.match(directionText([1]),/από το 2 /);
  assert.match(directionText([0,2]),/τους αριθμούς/);
});

test('the dot travels one line at a time, from its start to its end, and repeats',()=>{
  assert.deepEqual(dotAt([0,2],0),{line:0,fraction:0});
  assert.deepEqual(dotAt([0,2],2000),{line:0,fraction:1});
  assert.equal(dotAt([0,2],2100).line,2);
  assert.deepEqual(dotAt([0,2],4200),{line:0,fraction:0});
});

test('the note is available offline',()=>{
  assert.match(readFileSync(new URL('../sw.js',import.meta.url),'utf8'),/js\/ui\/direction-note\.js/);
});

test('every letter stays inside the card',()=>{
  for(const letter of [...LETTERS_LOWER,...LETTERS_UPPER]){
    const map=cardMap(letter,200);
    for(const p of letter.strokes.flatMap(s=>s.points))for(const v of [map.tx(p.x),map.ty(p.y)])assert.ok(v>8&&v<192,letter.char);
  }
});
