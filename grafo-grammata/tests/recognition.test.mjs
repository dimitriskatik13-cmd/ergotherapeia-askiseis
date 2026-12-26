import test from 'node:test';
import assert from 'node:assert/strict';
import {LETTERS_LOWER,LETTERS_UPPER,LETTERS_NUMBERS} from '../js/letters/index.js';
import {Tracer} from '../js/engine/tracer.js';

const SETS={lower:LETTERS_LOWER,upper:LETTERS_UPPER,numbers:LETTERS_NUMBERS};
const get=(set,char)=>SETS[set].find(l=>l.char===char);
const move=(points,{dx=0,dy=0,scale=1}={})=>points.map(p=>({x:.5+(p.x-.5)*scale+dx,y:.6+(p.y-.6)*scale+dy}));
function write(letter,strokes,{strictness=.4,side=495}={}){
  const tracer=new Tracer(letter,strictness);tracer.setToleranceFloor(12/side);
  let last=null;
  for(const points of strokes){tracer.beginTouch(points[0]);tracer.feed(points);last=tracer.endTouch();if(tracer.done)break;}
  return {tracer,last};
}

test('another letter written over the guide is not accepted',()=>{
  for(const [set,wanted,written] of [
    ['lower','η','ο'],['lower','η','φ'],['lower','β','θ'],['lower','π','ο'],['lower','π','σ'],['lower','ω','ψ'],
    ['upper','Ω','Ο'],['upper','Ω','Θ'],['upper','Π','Ο'],
    ['numbers','3','7'],['numbers','3','9'],['numbers','10','20'],['numbers','21','23'],
  ]){
    const {tracer}=write(get(set,wanted),get(set,written).strokes.map(s=>s.points));
    assert.equal(tracer.done,false,`${written} for ${wanted}`);
  }
});

test('the stem of Ε is rejected when Ξ is asked, so only the three bars stay on paper',()=>{
  const {tracer,last}=write(get('upper','Ξ'),[get('upper','Ε').strokes[0].points]);
  assert.equal(tracer.done,false);assert.equal(last.restart,true);
});

test('after a wrong letter the right one is accepted from a clean start',()=>{
  for(const [set,wanted,written] of [['lower','η','ο'],['numbers','3','9'],['lower','π','ο']]){
    const letter=get(set,wanted),{tracer,last}=write(letter,get(set,written).strokes.map(s=>s.points));
    assert.equal(last.restart,true);assert.ok(last.msg);
    for(const stroke of letter.strokes){tracer.beginTouch(stroke.points[0]);tracer.feed(stroke.points);tracer.endTouch();if(tracer.done)break;}
    assert.equal(tracer.done,true,`${wanted} after ${written}`);
  }
});

test('the right letter a little beside the guide, or smaller, is accepted',()=>{
  for(const letter of [...LETTERS_LOWER,...LETTERS_UPPER])for(const change of [{dx:.057,dy:.057},{dx:-.06,dy:.03},{dy:-.07},{scale:.82},{scale:.85,dx:.04}]){
    const {tracer}=write(letter,letter.strokes.map(s=>move(s.points,change)));
    assert.equal(tracer.done,true,`${letter.char} ${JSON.stringify(change)}`);
  }
});

test('smaller or shifted numbers are accepted too',()=>{
  for(const letter of LETTERS_NUMBERS)for(const change of [{dx:.04,dy:.04},{scale:.85}]){
    const {tracer}=write(letter,letter.strokes.map(s=>move(s.points,change)));
    assert.equal(tracer.done,true,`${letter.char} ${JSON.stringify(change)}`);
  }
});

test('a letter far from the guide or half its size is still not accepted',()=>{
  for(const letter of [...LETTERS_LOWER,...LETTERS_UPPER])for(const change of [{dx:.25},{scale:.5}]){
    const {tracer}=write(letter,letter.strokes.map(s=>move(s.points,change)));
    assert.equal(tracer.done,false,`${letter.char} ${JSON.stringify(change)}`);
  }
});

test('moving the letter never hides a missing stroke',()=>{
  for(const letter of [...LETTERS_LOWER,...LETTERS_UPPER].filter(l=>l.strokes.length>1))for(const missing of letter.strokes.keys())for(const strictness of [0,.4,1])for(const change of [{},{dx:.05,dy:.05},{scale:.85}]){
    const {tracer}=write(letter,letter.strokes.filter((_,i)=>i!==missing).map(s=>move(s.points,change)),{strictness});
    assert.equal(tracer.done,false,`${letter.char} without ${missing+1} @${strictness} ${JSON.stringify(change)}`);
  }
});

test('a cancelled palm touch leaves no trace in recognition',()=>{
  const letter=get('lower','α'),tracer=new Tracer(letter,.4);
  tracer.beginTouch(letter.strokes[0].points[0]);tracer.feed(letter.strokes[0].points);tracer.endTouch();
  const saved=tracer.snapshot();
  tracer.beginTouch({x:.1,y:.9});tracer.feed([{x:.3,y:.95},{x:.6,y:.9}]);
  tracer.restore(saved);assert.deepEqual(tracer.snapshot(),saved);
  tracer.beginTouch(letter.strokes[1].points[0]);tracer.feed(letter.strokes[1].points);tracer.endTouch();
  assert.equal(tracer.done,true);
});
