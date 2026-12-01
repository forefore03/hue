import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const require=createRequire(import.meta.url);
const native=require('@napi-rs/canvas');
globalThis.document={createElement(name){if(name!=='canvas')throw Error(name);const c=native.createCanvas(1,1);c.remove=()=>{};return c;}};
const {ColoringEngine}=await import('../engine.js?v=1.4.0');
const {RefinementSession}=await import('../refinement-engine.js');
const make=(w,h)=>native.createCanvas(w,h);
function base(w=160,h=120){
 const line=make(w,h),c=line.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,w,h);c.strokeStyle='#222';c.lineWidth=3;c.strokeRect(10,10,w-20,h-20);
 const e=new ColoringEngine(make(w,h));e.load(line);e.analyze();e.setColor(e.regionAt(w/2,h/2),'#e9ba78');return e.snapshot();
}
const original=base(),initial=structuredClone(original),s=new RefinementSession(original),screen=make(s.w,s.h);
s.draw(screen);const before=screen.getContext('2d').getImageData(0,0,s.w,s.h).data.slice();
s.painter();s.draw(screen);assert.deepEqual(screen.getContext('2d').getImageData(0,0,s.w,s.h).data,before,'empty pass must not cover base');
function line(session,points,kind='boundary',erase=false,width=3){session.beginLine(points[0],{kind,erase,width});for(const p of points.slice(1))session.moveLine(p);session.endLine(points.at(-1));}
line(s,[{x:80,y:10},{x:80,y:110}]);
let p=s.painter(),left=p.regionAt(40,60),right=p.regionAt(120,60);assert(left&&right&&left!==right,'closed split');
s.fill({x:40,y:60},'#b76737');s.fill({x:120,y:60},'#6088aa');const paintBefore=copy(s.current.painter.layer.data),fxBefore=copy(s.current.painter.effectData.data);
line(s,[{x:80,y:5},{x:80,y:115}],'boundary',true,16);p=s.painter();assert.equal(p.regionAt(40,60),p.regionAt(120,60),'erased line joins region');assert.deepEqual(p.layer.data,paintBefore,'joining keeps both colors');assert.deepEqual(p.effectData.data,fxBefore);
assert(s.undo());s.painter();assert.notEqual(s.current.painter.regionAt(40,60),s.current.painter.regionAt(120,60));assert(s.redo());s.painter();assert.deepEqual(s.current.painter.layer.data,paintBefore);
const bottom=copy(s.current.painter.layer.data);assert(s.add());assert(!s.add(),'two extra passes only');s.painter();
line(s,[{x:30,y:45},{x:125,y:45}],'detail');p=s.painter();assert.equal(p.regionAt(40,60),p.regionAt(120,60),'detail line does not split color region');
p.startStroke(p.regionAt(40,60),'#f6ddab','fur',15,.9);p.dab(35,55);p.dab(55,55);p.endStroke();assert(s.commitPaint());assert.deepEqual(s.passes[0].painter.layer.data,bottom);
const upper=copy(p.effectData.data);assert(upper.some(v=>v));assert(s.undo());assert(s.current.painter.effectData.data.every(v=>v===0));assert(s.redo());assert.deepEqual(s.current.painter.effectData.data,upper);
const snapshot=s.snapshot(),restored=new RefinementSession(original,structuredClone(snapshot)),target=make(s.w,s.h);
s.draw(screen);restored.draw(target);assert.deepEqual(screen.getContext('2d').getImageData(0,0,s.w,s.h).data,target.getContext('2d').getImageData(0,0,s.w,s.h).data,'save reload composite identical');
assert.deepEqual(original,initial,'base snapshot unchanged');
const light=new RefinementSession(original);light.beginLine({x:80,y:10},{color:'#fff4d1',kind:'boundary',width:3});light.moveLine({x:80,y:110});light.endLine({x:80,y:110});const lp=light.painter();assert.notEqual(lp.regionAt(40,60),lp.regionAt(120,60),'light pen color still defines a fill cell');
restored.select(1);const lowerBefore=copy(restored.passes[0].fill);const rp=restored.painter(),rid=rp.regionAt(45,55);rp.resetRegion(rid);restored.commitPaint();assert.deepEqual(restored.passes[0].fill,lowerBefore,'reset cannot touch lower pass');
assert.throws(()=>new RefinementSession(original,{...snapshot,passes:[...snapshot.passes,snapshot.passes[0]]}));
console.log('PASS: transparent pass, split, remove line without color loss, undo/redo across line and paint, lower isolation, max passes, detail line, save/reload pixel equivalence, unchanged base, reset isolation, malformed save rejected.');
function copy(a){return new Uint8ClampedArray(a);}
