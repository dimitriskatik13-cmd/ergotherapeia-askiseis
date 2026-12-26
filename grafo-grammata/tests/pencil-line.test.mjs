import test from 'node:test';
import assert from 'node:assert/strict';
import {Pencil} from '../js/engine/pencil.js';
import {InputController} from '../js/engine/input.js';
const map={tx:x=>x*500,ty:y=>y*500,s:v=>v*500};
function context(){const c={widths:[],curves:[],lines:[],cleared:[],save(){},restore(){},beginPath(){},arc(){},fill(){},moveTo(x,y){c.at=[x,y]},quadraticCurveTo(...a){c.curves.push([...c.at,...a])},lineTo(x,y){c.lines.push([x,y])},stroke(){c.widths.push(c.lineWidth)},clearRect(...a){c.cleared.push(a)}};return c;}
const path=Array.from({length:20},(_,i)=>({x:.2+i*.012,y:.3+.05*Math.sin(i/3),p:i<10?.2:.9}));

test('with pressure the width glides, without steps',()=>{
  const c=context(),pen=new Pencil(c,map,{pressure:true});pen.begin(path[0]);pen.extend(path.slice(1));pen.end();
  const jumps=c.widths.slice(1).map((w,i)=>Math.abs(w-c.widths[i]));
  assert.ok(Math.max(...jumps)<=.36,`${Math.max(...jumps)}`);
  assert.ok(Math.max(...c.widths)>Math.min(...c.widths)*1.8,'pressure must still be visible');
});
test('the line reaches the pen on every move and the preview leaves no ink',()=>{
  const ink=context(),tip=context(),pen=new Pencil(ink,map,{},tip);pen.begin(path[0]);
  for(const p of path.slice(1)){pen.extend([p]);assert.deepEqual(tip.lines.at(-1),[map.tx(p.x),map.ty(p.y)]);}
  assert.equal(ink.lines.length,0);pen.end();
  assert.equal(tip.cleared.length,path.length-1);assert.equal(pen.tipBox,null);
});
test('prediction is short, only on the preview layer, and the final ink is the same without it',()=>{
  const draw=ahead=>{const ink=context(),tip=context(),pen=new Pencil(ink,map,{},tip);pen.begin(path[0]);for(const p of path.slice(1))pen.extend([p],ahead?[{x:p.x+.3,y:p.y,p:.5}]:[]);const last=tip.lines.at(-1);pen.end();return {ink,last};};
  const a=draw(false),b=draw(true);assert.deepEqual(a.ink.curves,b.ink.curves);assert.deepEqual(a.ink.lines,b.ink.lines);
  const reach=b.last[0]-a.last[0];assert.ok(reach>0&&reach<=500*.018*1.5+1e-6,`${reach}`);
});
test('one batch or many moves draw the same ink',()=>{
  const one=context(),many=context(),a=new Pencil(one,map,{pressure:true}),b=new Pencil(many,map,{pressure:true});
  a.begin(path[0]);a.extend(path.slice(1));a.end();b.begin(path[0]);for(const p of path.slice(1))b.extend([p]);b.end();
  assert.deepEqual(one.curves,many.curves);assert.deepEqual(one.widths,many.widths);
});
test('pen landing and lifting report zero pressure without leaving a knot',()=>{
  const listeners={},got=[],el={addEventListener:(n,f)=>listeners[n]=f,setPointerCapture(){},releasePointerCapture(){}};
  const input=new InputController({el,toNorm:(x,y)=>({x,y})},{onDown:p=>got.push(p.p),onMove:(ps,ahead)=>got.push(...ps.map(p=>p.p),ahead.length),onUp:p=>got.push(p.p)});input.enable();
  const fire=(n,e)=>listeners[n]({pointerId:1,pointerType:'pen',clientX:0,clientY:0,preventDefault(){},...e});
  fire('pointerdown',{pressure:0});fire('pointermove',{pressure:.8,getPredictedEvents:()=>[{clientX:1,clientY:1,pressure:0,pointerType:'pen'}]});fire('pointerup',{pressure:0});
  assert.deepEqual(got,[.25,.8,1,.8]);
});
