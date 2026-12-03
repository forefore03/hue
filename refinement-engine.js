import {ColoringEngine} from './engine.js?v=1.4.1';
import {TraceEngine} from './trace-engine.js?v=1.4.2';

const pack=(d,i)=>(d[i]|d[i+1]<<8|d[i+2]<<16|d[i+3]<<24)>>>0;
const unpack=(d,i,v)=>{d[i]=v&255;d[i+1]=v>>>8&255;d[i+2]=v>>>16&255;d[i+3]=v>>>24;};
const copyPlane=d=>new Uint8ClampedArray(d);
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function planeCanvas(w,h,data){const c=canvas(w,h),ctx=c.getContext('2d'),im=ctx.createImageData(w,h);im.data.set(data);ctx.putImageData(im,0,0);return c;}

// Only the new pass is editable. Transparent paint carries the colors below it
// for shading, but never paints over them unless the user makes an actual mark.
class PassPainter extends ColoringEngine {
 constructor(w,h){super(canvas(w,h));this.w=w;this.h=h;this.underlayPixels=new Uint8ClampedArray(w*h*4);}
 render(){if(this.layer)this.paint.getContext('2d').putImageData(this.layer,0,0);}
 updateEffects(b){if(b){const [x,y,x1,y1]=b;this.effects.getContext('2d').putImageData(this.effectData,0,0,x,y,x1-x+1,y1-y+1);}}
 captureFill(keys){return new Map([...keys].map(p=>[p,pack(this.layer.data,p*4)]));}
 applyPlanes(fill,effects){
  if(fill)for(const [p,v] of fill)unpack(this.layer.data,p*4,v);
  if(effects)for(const [p,v] of effects)unpack(this.effectData.data,p*4,v);
  this.render();this.effects.getContext('2d').putImageData(this.effectData,0,0);
 }
 setColor(id,color,record=true){
  if(!id||id>this.regionCount)return false;
  const hex=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
  const photo=color==='@photo';if(photo&&!this.referencePixels)return false;
  if(typeof color==='string'&&!photo&&!/^#[0-9a-f]{6}$/i.test(color))return false;
  if(typeof color!=='string'&&(!color||color.kind!=='linear'))return false;
  const a=photo?[0,0,0]:hex(typeof color==='string'?color:color.a),b=typeof color==='string'?a:hex(color.b),beforeFill=new Map(),d=this.layer.data;
  for(const p of this.members(id)){
   const i=p*4,x=p%this.w+.5,y=Math.floor(p/this.w)+.5,n=color.dx*color.dx+color.dy*color.dy;
   const t=typeof color==='string'?0:Math.max(0,Math.min(1,((x-color.x)*color.dx+(y-color.y)*color.dy)/Math.max(1e-9,n)));
   const rgb=photo?[...this.referencePixels.slice(i,i+3)]:a.map((v,k)=>Math.round(v+(b[k]-v)*t));
   if(d[i]===rgb[0]&&d[i+1]===rgb[1]&&d[i+2]===rgb[2]&&d[i+3]===255)continue;
   beforeFill.set(p,pack(d,i));d.set([...rgb,255],i);
  }
  if(!beforeFill.size)return false;
  if(record)this.record({type:'pass-fill',beforeFill});
  this.render();return true;
 }
 resetRegion(id){
  if(!id||this.stroke)return false;
  const beforeFill=new Map(),before=new Map(),d=this.layer.data,e=this.effectData.data,u=this.underlayPixels;
  for(const p of this.members(id)){const i=p*4;
   if(d[i+3])beforeFill.set(p,pack(d,i));
   if(e[i+3])before.set(p,pack(e,i));
   d.set([u[i],u[i+1],u[i+2],0],i);e.fill(0,i,i+4);
  }
  if(!beforeFill.size&&!before.size)return false;
  this.record({type:'pass-fill',beforeFill,before});this.render();this.effects.getContext('2d').putImageData(this.effectData,0,0);return true;
 }
}

export class RefinementSession {
 constructor(baseSnapshot,saved=null){
  const {w,h}=baseSnapshot;
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>1800||h>1800)throw Error('지원하지 않는 그림 크기');
  this.w=w;this.h=h;this.base=baseSnapshot;this.passes=[];this.active=0;this.history=[];this.future=[];this.historyBytes=0;
  const base=new ColoringEngine(canvas(w,h));base.restore(baseSnapshot);
  this.baseColors=canvas(w,h);const ctx=this.baseColors.getContext('2d');ctx.drawImage(base.paint,0,0);ctx.drawImage(base.effects,0,0);
  this.baseDisplay=base.source;this.baseBoundary=canvas(w,h);
  // The base is frozen. Keep its two composites and release unused editor canvases.
  base.canvas.width=base.canvas.height=base.paint.width=base.paint.height=base.effects.width=base.effects.height=1;
  const bc=this.baseBoundary.getContext('2d'),im=bc.createImageData(w,h);
  for(let p=0;p<w*h;p++){const i=p*4;im.data[i]=im.data[i+1]=im.data[i+2]=baseSnapshot.gray[p];im.data[i+3]=255;}bc.putImageData(im,0,0);
  this.scratch=canvas(w,h);
  if(saved){
   if(saved.version!==1||saved.w!==w||saved.h!==h||!Array.isArray(saved.passes)||saved.passes.length<1||saved.passes.length>2)throw Error('덧그림 저장 형식 오류');
   for(const p of saved.passes)this.passes.push(this.makePass(p));
   this.active=Math.min(this.passes.length-1,Math.max(0,Number(saved.active)||0));
  }else this.passes.push(this.makePass());
 }
 makePass(saved=null){
  const n=this.w*this.h*4;
  if(saved&&(!(saved.fill instanceof Uint8ClampedArray)||!(saved.effects instanceof Uint8ClampedArray)||saved.fill.length!==n||saved.effects.length!==n||!Array.isArray(saved.lines)))throw Error('덧그림 데이터 오류');
  const pass={lines:saved?saved.lines.slice():[],painter:new PassPainter(this.w,this.h),boundary:new TraceEngine(canvas(this.w,this.h)),detail:new TraceEngine(canvas(this.w,this.h)),dirty:true,fill:saved?copyPlane(saved.fill):new Uint8ClampedArray(n),effects:saved?copyPlane(saved.effects):new Uint8ClampedArray(n)};
  this.replay(pass);return pass;
 }
 replay(pass){
  for(const [kind,e] of [['boundary',pass.boundary],['detail',pass.detail]]){
   e.history=pass.lines.filter(l=>l.kind===kind||l.kind==='all').map(l=>l.stroke);e.active=null;e.replay();
  }
  pass.dirty=true;
 }
 get current(){return this.passes[this.active];}
 releaseInactive(){
  for(let i=0;i<this.passes.length;i++)if(i!==this.active){const p=this.passes[i],e=p.painter;e.labels=e.pixels=e.offsets=e.gray=e.edgeDistance=null;p.dirty=true;}
 }
 select(index){if(!Number.isInteger(index)||index<0||index>=this.passes.length||this.drawing||this.current.painter.stroke)return false;this.active=index;this.releaseInactive();return true;}
 add(){
  if(this.passes.length>=2||this.drawing||this.current.painter.stroke)return false;
  const pass=this.makePass();this.passes.push(pass);this.active=this.passes.length-1;
  this.releaseInactive();this.record({type:'add',pass,index:this.active});return true;
 }
 composeColors(target,until=this.passes.length){
  const c=target.getContext('2d');c.globalCompositeOperation='source-over';c.globalAlpha=1;c.drawImage(this.baseColors,0,0);
  for(let i=0;i<until;i++){const p=this.passes[i];if(p.painter.layer){c.drawImage(p.painter.paint,0,0);c.drawImage(p.painter.effects,0,0);}else{const fill=planeCanvas(this.w,this.h,p.fill),fx=planeCanvas(this.w,this.h,p.effects);c.drawImage(fill,0,0);c.drawImage(fx,0,0);fill.width=fx.width=1;}}
 }
 painter(){
  const pass=this.current,e=pass.painter;this.composeColors(this.scratch,this.active);
  const under=this.scratch.getContext('2d').getImageData(0,0,this.w,this.h).data;e.underlayPixels=copyPlane(under);
  if(pass.dirty){
   const fill=e.layer?copyPlane(e.layer.data):pass.fill,fx=e.effectData?copyPlane(e.effectData.data):pass.effects;
   const lines=canvas(this.w,this.h),c=lines.getContext('2d');c.drawImage(this.baseBoundary,0,0);
   // A light-colored boundary still defines a fill cell. Analyze an opaque mask,
   // replaying erasures, rather than thresholding the visible pen color.
   const mask=new TraceEngine(canvas(this.w,this.h));
   for(let i=0;i<=this.active;i++){mask.history=this.passes[i].boundary.history.map(s=>({...s,color:'#000000'}));mask.replay();c.drawImage(mask.canvas,0,0);}
   mask.canvas.width=mask.canvas.height=1;
   e.load(lines,null,null,1800);e.analyze(165,0,this.base);e.layer.data.set(fill);e.effectData.data.set(fx);e.effects.getContext('2d').putImageData(e.effectData,0,0);lines.width=lines.height=1;
   e.canvas.width=e.canvas.height=e.source.width=e.source.height=1;pass.fill=pass.effects=null;pass.dirty=false;
  }
  // Transparent RGB values are sampling aids, not visible marks.
  for(let p=0;p<this.w*this.h;p++){const i=p*4;if(!e.layer.data[i+3])for(let k=0;k<3;k++)e.layer.data[i+k]=under[i+k];}
  if(this.referencePixels)e.setReferencePixels(this.referencePixels);
  e.render();return e;
 }
 draw(target){
  this.composeColors(target);const c=target.getContext('2d');c.globalCompositeOperation='multiply';c.drawImage(this.baseDisplay,0,0);c.globalCompositeOperation='source-over';
  for(const p of this.passes){c.drawImage(p.boundary.canvas,0,0);c.drawImage(p.detail.canvas,0,0);}
 }
 beginLine(point,{kind='boundary',erase=false,width=3,color='#292824'}={}){
  if(this.drawing||this.current.painter.stroke)return false;
  const engines=erase?[this.current.boundary,this.current.detail]:[this.current[kind]];
  if(engines.some(e=>!e))return false;
  this.drawing={kind:erase?'all':kind,engines,before:this.current.lines.slice()};
  for(const e of engines)e.begin(point,{mode:erase?'eraser':'pen',width,color,level:1});return true;
 }
 moveLine(point){if(this.drawing)for(const e of this.drawing.engines)e.move(point);}
 endLine(point,cancel=false){
  const d=this.drawing;if(!d)return false;this.drawing=null;
  if(cancel){for(const e of d.engines)e.cancel();return false;}
  for(const e of d.engines)e.end(point);
  const stroke=d.engines[0].history.at(-1);this.current.lines.push({kind:d.kind,stroke});
  this.record({type:'line',index:this.active,before:d.before,after:this.current.lines.slice()});
  for(let i=this.active;i<this.passes.length;i++)this.passes[i].dirty=true;return true;
 }
 commitPaint(){
  const e=this.current.painter,entry=e.history.pop();if(!entry)return false;e.history=[];e.redoHistory=[];
  const before={fill:entry.beforeFill||null,effects:entry.before||null},after={fill:before.fill?e.captureFill(before.fill.keys()):null,effects:before.effects?e.captureEffect(before.effects.keys()):null};
  this.record({type:'paint',index:this.active,before,after});return true;
 }
 fill(point,color){const e=this.painter(),id=e.regionAt(point.x,point.y);return e.setColor(id,color)&&this.commitPaint();}
 record(action){
  action.bytes=action.type==='paint'?32*((action.before.fill?.size||0)+(action.before.effects?.size||0)):1024;
  this.history.push(action);this.historyBytes+=action.bytes;this.future=[];
  while(this.history.length>1&&(this.history.length>40||this.historyBytes>24*1024*1024)){this.historyBytes-=this.history.shift().bytes;}
 }
 apply(action,redo){
  if(action.type==='add'){if(redo)this.passes.push(action.pass);else this.passes.pop();this.active=this.passes.length-1;this.releaseInactive();return;}
  this.active=action.index;this.releaseInactive();const p=this.current;
  if(action.type==='line'){p.lines=(redo?action.after:action.before).slice();this.replay(p);for(let i=this.active;i<this.passes.length;i++)this.passes[i].dirty=true;}
  else{const state=redo?action.after:action.before;p.painter.applyPlanes(state.fill,state.effects);}
 }
 undo(){if(this.drawing||this.current.painter.stroke||!this.history.length)return false;const a=this.history.pop();this.historyBytes-=a.bytes;this.apply(a,false);this.future.push(a);return true;}
 redo(){if(this.drawing||this.current.painter.stroke||!this.future.length)return false;const a=this.future.pop();this.apply(a,true);this.history.push(a);this.historyBytes+=a.bytes;return true;}
 snapshot(){
  if(this.drawing||this.current.painter.stroke)throw Error('그리는 중에는 저장할 수 없습니다.');
  return {version:1,w:this.w,h:this.h,active:this.active,passes:this.passes.map(p=>({lines:p.lines.slice(),fill:copyPlane(p.painter.layer?.data||p.fill),effects:copyPlane(p.painter.effectData?.data||p.effects)}))};
 }
}

