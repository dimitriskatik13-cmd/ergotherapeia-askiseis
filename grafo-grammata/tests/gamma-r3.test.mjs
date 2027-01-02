import test from 'node:test';
import { Tracer } from '../js/engine/tracer.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LOWER} from '../js/letters/lower.js';
import {UPPER} from '../js/letters/upper.js';
import {LOWER as previousLower} from '../tools/baseline-r2/letters/lower.js';
import {UPPER as previousUpper} from '../tools/baseline-r2/letters/upper.js';
test('gamma follows measured school dots with an elongated loop; unrelated letters preserve r2',()=>{
 const ref=JSON.parse(readFileSync(new URL('../tools/reference/gamma-reference.json',import.meta.url)));
 const points=LOWER.find(l=>l.char==='γ').strokes.flatMap(s=>s.points);
 for(const [x,y] of ref.observed_dot_centers_pixels){
  const q={x:.5+(x-360.3)*.01,y:.82+(y-90)*.01};
  assert.ok(Math.min(...points.map(p=>Math.hypot(p.x-q.x,p.y-q.y)))<.012,`dot ${x},${y}`);
 }
 const loop=points.filter(p=>p.y>=.769);
 const width=Math.max(...loop.map(p=>p.x))-Math.min(...loop.map(p=>p.x));
 const height=Math.max(...loop.map(p=>p.y))-Math.min(...loop.map(p=>p.y));
 assert.ok(height/width>1.8);
 for(const l of [...LOWER,...UPPER].filter(l=>!['γ','ς','Μ','δ','λ','μ','π','ω','κ','β','ζ','Ω','ρ','φ','ψ'].includes(l.char))){
  const prior=[...previousLower,...previousUpper].find(p=>p.char===l.char);
  assert.deepEqual(l.strokes,prior.strokes,l.char);
 }
 // 31/12/2026: στα ρ, ψ μάκρυνε μόνο η κάτω άκρη της ίσιας γραμμής.
 for(const char of ['ρ','ψ']){
  const now=LOWER.find(l=>l.char===char).strokes,prior=previousLower.find(l=>l.char===char).strokes;
  assert.equal(now.length,2);assert.deepEqual(now[0],prior[0],char);
  assert.deepEqual(now[1].points[0],prior[1].points[0],char);assert.ok(now[1].points.every(p=>p.x===prior[1].points[0].x),char);
  assert.ok(now[1].points.at(-1).y>prior[1].points.at(-1).y,char);
  const {points:_,...marks}=now[1],{points:__,...before}=prior[1];assert.deepEqual(marks,before,char);
 }
 // Χωρίστηκαν σε αριθμημένες κινήσεις χωρίς να αλλάξει το σχήμα.
 for(const char of ['β','ζ','Ω']){
  const now=[...LOWER,...UPPER].find(l=>l.char===char),prior=[...previousLower,...previousUpper].find(l=>l.char===char);
  const same=(a,b)=>a.every(p=>b.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<1e-9));
  const a=now.strokes.flatMap(s=>s.points),b=prior.strokes.flatMap(s=>s.points);
  assert.ok(same(a,b)&&same(b,a),char);
 }
});

test('φ follows the dots of the school book: open at the top, curling into its straight line',()=>{
 const ref=JSON.parse(readFileSync(new URL('../tools/reference/phi-reference.json',import.meta.url)));
 const [curve,stem]=LOWER.find(l=>l.char==='φ').strokes.map(s=>s.points);
 for(const [x,y] of ref.observed_dot_centers_pixels){
  const q={x:.5+x*ref.scale,y:.82+(y-ref.bottom)*ref.scale};
  assert.ok(Math.min(...curve.map(p=>Math.hypot(p.x-q.x,p.y-q.y)))<.013,`dot ${x},${y}`);
 }
 assert.ok(Math.hypot(curve[0].x-curve.at(-1).x,curve[0].y-curve.at(-1).y)>.2,'μένει ανοιχτό');
 assert.deepEqual([curve.at(-1).x,curve.at(-1).y],[stem[0].x,stem[0].y]);
});

test('φ also passes in one go, and an η, ρ or a plain circle does not pass for it',()=>{
 const phi=LOWER.find(l=>l.char==='φ'),write=(lines)=>{const t=new Tracer(phi);let r;for(const l of lines){t.beginTouch(l[0]);t.feed(l);r=t.endTouch();}return r?.type;};
 const lines=phi.strokes.map(s=>s.points);
 assert.equal(write(lines),'complete');assert.equal(write([lines.flat()]),'complete');
 assert.notEqual(write([lines[0]]),'complete');assert.notEqual(write([lines[1]]),'complete');
 for(const other of ['η','ρ','ο','ψ'])assert.notEqual(write(LOWER.find(l=>l.char===other).strokes.map(s=>s.points)),'complete',other);
});
