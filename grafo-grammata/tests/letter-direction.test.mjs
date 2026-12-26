import test from 'node:test';
import assert from 'node:assert/strict';
import {LETTERS_LOWER,LETTERS_UPPER} from '../js/letters/index.js';
import {Tracer} from '../js/engine/tracer.js';
const letters=[...LETTERS_LOWER,...LETTERS_UPPER],get=c=>letters.find(l=>l.char===c);
const back=p=>[...p].reverse();
function write(letter,touches,change={}){
  const {dx=0,dy=0}=change,tracer=new Tracer(letter,.4);tracer.setToleranceFloor(12/495);
  for(const touch of touches){const points=touch.map(p=>({x:p.x+dx,y:p.y+dy}));tracer.beginTouch(points[0]);tracer.feed(points);tracer.endTouch();if(tracer.done)break;}
  return tracer;
}
test('β δ γ ζ ς have two numbered movements and Ω three',()=>{
  for(const [char,count] of [['β',2],['δ',2],['γ',2],['ζ',2],['ς',2],['Ω',3]])assert.equal(get(char).strokes.length,count,char);
});
test('every letter written as its arrows show has nothing to point out',()=>{
  for(const letter of letters)for(const change of [{},{dx:.05,dy:.04}]){
    const tracer=write(letter,letter.strokes.map(s=>s.points),change);
    assert.equal(tracer.done,true,letter.char);assert.deepEqual(tracer.reversed,[],letter.char);
  }
});
test('a line written backwards passes and is pointed out by its number',()=>{
  for(const letter of letters)for(const wrong of letter.strokes.keys()){
    const tracer=write(letter,letter.strokes.map((s,i)=>i===wrong?back(s.points):s.points));
    assert.equal(tracer.done,true,`${letter.char} ${wrong+1}`);assert.deepEqual(tracer.reversed,[wrong],`${letter.char} ${wrong+1}`);
  }
});
test('the split letters still pass in one continuous movement, without a remark',()=>{
  for(const char of ['β','δ','ζ','ς','Ω']){
    const tracer=write(get(char),[get(char).strokes.flatMap(s=>s.points)]);
    assert.equal(tracer.done,true,char);assert.deepEqual(tracer.reversed,[],char);
  }
  // γ, ν: η δεύτερη γραμμή τελειώνει εκεί που τελείωσε η πρώτη, άρα συνεχόμενα γράφεται προς τα πάνω.
  for(const char of ['γ','ν']){
    const [one,two]=get(char).strokes,tracer=write(get(char),[[...one.points,...back(two.points)]]);
    assert.equal(tracer.done,true,char);assert.deepEqual(tracer.reversed,[],char);
  }
});
test('direction survives a palm rollback and a new attempt',()=>{
  const letter=get('ι'),tracer=write(letter,[back(letter.strokes[0].points)]);
  assert.deepEqual(tracer.reversed,[0]);tracer.reset();assert.deepEqual(tracer.reversed,[]);
});
