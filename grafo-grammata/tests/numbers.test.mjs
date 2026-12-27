import test from 'node:test';
import assert from 'node:assert/strict';
import {LETTERS_NUMBERS,LETTERS_LOWER} from '../js/letters/index.js';
import {Tracer} from '../js/engine/tracer.js';
const touch=(t,ps)=>{t.beginTouch(ps[0]);t.feed(ps);t.endTouch();};
test('small 8 rejects backwards writing despite the pixel tolerance floor',()=>{
 for(const s of [0,.25,.4,.5,.501,.75,1]){
  const l=LETTERS_NUMBERS[8],bad=new Tracer(l,s),good=new Tracer(l,s);bad.setToleranceFloor(12/56);good.setToleranceFloor(12/56);
  for(const st of l.strokes){touch(bad,[...st.points].reverse());touch(good,st.points);}
  assert.equal(bad.done,false,`reverse 8 @ ${s}`);assert.equal(good.done,true,`forward 8 @ ${s}`);
 }
});
test('7, 17 and 27 require the new crossbar before automatic completion',()=>{
 for(const n of [7,17,27])for(const s of [0,.5,1]){
  const l=LETTERS_NUMBERS[n],tr=new Tracer(l,s);for(const st of l.strokes.slice(0,-1))touch(tr,st.points);
  assert.equal(tr.done,false,`${n} missing bar @ ${s}`);touch(tr,l.strokes.at(-1).points);assert.equal(tr.done,true);
 }
});
test('number notebook guides use digit height without changing the lower-case guides',()=>{
 for(const l of LETTERS_NUMBERS){assert.equal(l.zones.xHeightTop,.205);assert.equal(l.zones.baseline,.82);}
 for(const l of LETTERS_LOWER)assert.equal(l.zones.xHeightTop,.4);
});
// Στο μικρότερο μέγεθος η ανοχή των 12 px κάλυπτε όλο το σχήμα και το 5 περνούσε ως 3.
test('at the smallest size a 5 never counts as a 3, and every number still counts as itself',()=>{
 const write=(target,written,side,s)=>{const t=new Tracer(LETTERS_NUMBERS[target],s);t.setToleranceFloor(12/side);for(const st of LETTERS_NUMBERS[written].strokes)touch(t,st.points);return t.done;};
 for(const side of [56,60,65,75])for(const s of [0,.2,.4,.5,.75,1]){
  for(const [target,written] of [[3,5],[13,15],[23,25]])assert.equal(write(target,written,side,s),false,`${written} as ${target} @ ${side}px ${s}`);
  for(let n=0;n<LETTERS_NUMBERS.length;n++)assert.equal(write(n,n,side,s),true,`${n} @ ${side}px ${s}`);
 }
});
// Το 5 πριν μπει το καπελάκι και το 7 πριν μπει η παύλα, γραμμένα λίγο στραβά, έπαιρναν «Μπράβο» ως 3 και ως 1.
test('a wobbly 5 or 7 still missing its last line is not taken for a 3 or a 1',()=>{
 const wobble=(line,side,k)=>line.map((p,i)=>({x:p.x+Math.sin(i/7+k)*2.2/side+(k%3-1)*3/side,y:p.y+Math.cos(i/6+k*2)*2.2/side+(k%2?2:-2)/side}));
 let passed=0,own=0;
 for(const side of [56,75,300])for(let k=0;k<12;k++)for(const [target,written] of [[3,5],[1,7]]){
  const px=side===300?75:side; // σε μεγάλο χαρτί το χέρι φεύγει ανάλογα περισσότερο
  for(const [n,count] of [[written,()=>passed++],[target,()=>own++]]){
   const t=new Tracer(LETTERS_NUMBERS[target],.4);t.setToleranceFloor(12/side);
   for(const st of LETTERS_NUMBERS[n].strokes){touch(t,wobble(st.points,px,k));if(t.done){count();break;}}
  }
 }
 assert.ok(passed<=2,`${passed} λάθος από 72`);assert.ok(own>=68,`${own} σωστά από 72`);
});
