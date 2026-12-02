// Tracing: deterministic, replayable strokes. Coordinates and widths are image pixels.
export const SMOOTHING=[1,.66,.4,.24];
export function filteredPoint(previous,point,level=1){
 const k=SMOOTHING[level]??SMOOTHING[1];
 return previous?{x:previous.x+(point.x-previous.x)*k,y:previous.y+(point.y-previous.y)*k}:{x:point.x,y:point.y};
}
// Recognize near-straight paths, in display pixels; preserve intentional bends and loops.
export function isStraightPath(points,scale=1){
 if(points.length<2||!(scale>0))return false;
 // Ignore oversampled tiny tremor, but retain substantial bends and backtracking.
 const a=points[0],b=points[points.length-1],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
 if(len*scale<15)return false;
 const tolerance=Math.max(5/scale,len*.11),step=3/scale;
 let previous=a,furthest=0,sum=0,count=0;
 for(let i=1;i<points.length;i++){
  const p=points[i];if(i<points.length-1&&Math.hypot(p.x-previous.x,p.y-previous.y)<step)continue;
  previous=p;
  const along=((p.x-a.x)*dx+(p.y-a.y)*dy)/len;
  const perpendicular=Math.abs((p.x-a.x)*dy-(p.y-a.y)*dx)/len;
  if(perpendicular>tolerance*1.65||along<-tolerance||along>len+tolerance||along<furthest-Math.max(8/scale,len*.14))return false;
  furthest=Math.max(furthest,along);sum+=perpendicular*perpendicular;count++;
 }
 return count>0&&Math.sqrt(sum/count)<=tolerance*.85;
}
// Shape-preserving curve cleanup. Work in display-pixel units so zoom does not change sensitivity.
// Resample evenly, reduce small oscillations and keep pronounced corners and both endpoints.
export function smoothCurvePath(points,scale=1){
 if(!Array.isArray(points)||points.length<3||!(scale>0))return null;
 const first=points[0],last=points[points.length-1],path=[{...first}];
 for(let i=1;i<points.length-1;i++){
  const p=points[i],q=path[path.length-1];if(Math.hypot(p.x-q.x,p.y-q.y)*scale>=1.5)path.push({...p});
 }
 path.push({...last});
 let total=0;const lengths=[0];for(let i=1;i<path.length;i++){total+=Math.hypot(path[i].x-path[i-1].x,path[i].y-path[i-1].y);lengths.push(total);}
 if(total*scale<24)return null;
 const n=Math.max(6,Math.min(600,Math.ceil(total*scale/3))),sample=[{...first}];let k=1;
 for(let i=1;i<n;i++){const d=total*i/n;while(k<path.length-1&&lengths[k]<d)k++;const a=path[k-1],b=path[k],t=(d-lengths[k-1])/Math.max(1e-9,lengths[k]-lengths[k-1]);sample.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});}
 sample.push({...last});
 const cap=4.5/scale,look=Math.max(2,Math.min(5,Math.round(12/(total*scale/n))));
 let result=sample.map(p=>({...p}));
 for(let pass=0;pass<3;pass++){
  result=result.map((p,i,arr)=>{
   if(i===0||i===n)return p;
   const a=sample[Math.max(0,i-look)],b=sample[i],c=sample[Math.min(n,i+look)];
   const ux=b.x-a.x,uy=b.y-a.y,vx=c.x-b.x,vy=c.y-b.y,den=Math.hypot(ux,uy)*Math.hypot(vx,vy);
   const corner=den>1e-9&&(ux*vx+uy*vy)/den<.35;
   if(corner)return {...sample[i]};
   const l=arr[i-1],r=arr[i+1],q={x:(l.x+2*p.x+r.x)/4,y:(l.y+2*p.y+r.y)/4};
   const dx=q.x-sample[i].x,dy=q.y-sample[i].y,d=Math.hypot(dx,dy),m=d>cap?cap/d:1;
   return{x:sample[i].x+dx*m,y:sample[i].y+dy*m};
  });
 }
 return result;
}
const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
export class TraceEngine{
 constructor(canvas){this.canvas=canvas;this.ctx=canvas.getContext('2d');this.reset();}
 reset(){this.history=[];this.future=[];this.active=null;this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);}
 style(s){const c=this.ctx;c.globalCompositeOperation=s.mode==='eraser'?'destination-out':'source-over';c.strokeStyle=s.color;c.fillStyle=s.color;c.lineWidth=s.width;c.lineCap='round';c.lineJoin='round';}
 // Replayable wax grain. Randomness belongs to a saved stroke, never to a repaint.
 grainRandom(){let x=this.grainState.seed|0;x^=x<<13;x^=x>>>17;x^=x<<5;this.grainState.seed=x>>>0;return (x>>>0)/4294967296;}
 grainStamp(s,p){const c=this.ctx,r=s.width/2,n=Math.min(90,Math.max(8,Math.ceil(s.width*s.width*.55)));this.style(s);
  for(let j=0;j<n;j++){const a=this.grainRandom()*Math.PI*2,d=Math.sqrt(this.grainRandom())*r*.94,rad=Math.min(r*.42,Math.max(.18,s.width*(.045+this.grainRandom()*.105)));c.globalAlpha=(.20+this.grainRandom()*.58)*(1-.45*d/Math.max(.01,r));c.beginPath();c.arc(p.x+Math.cos(a)*d,p.y+Math.sin(a)*d,rad,0,Math.PI*2);c.fill();}
  c.globalAlpha=1;c.globalCompositeOperation='source-over';
 }
 grainStart(s,p){this.grainState={seed:(s.seed>>>0)||0x7f4a7c15,carry:0};this.grainStamp(s,p);}
 grainLine(s,a,b){const d=Math.hypot(b.x-a.x,b.y-a.y);if(d<1e-8)return;const spacing=Math.max(.65,s.width*.24),g=this.grainState;let t=spacing-g.carry;while(t<=d+1e-9){const u=Math.min(1,t/d);this.grainStamp(s,{x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u});t+=spacing;}g.carry=Math.max(0,d-(t-spacing));if(g.carry>=spacing)g.carry=0;}
 grainCurve(s,a,m,b){const len=Math.hypot(m.x-a.x,m.y-a.y)+Math.hypot(b.x-m.x,b.y-m.y),n=Math.max(1,Math.min(2000,Math.ceil(len/Math.max(.5,s.width*.15))));let prev=a;for(let i=1;i<=n;i++){const t=i/n,u=1-t,p={x:u*u*a.x+2*u*t*m.x+t*t*b.x,y:u*u*a.y+2*u*t*m.y+t*t*b.y};this.grainLine(s,prev,p);prev=p;}}
 dot(s,p){if(s.mode==='crayon'){this.grainStart(s,p);return;}const c=this.ctx;this.style(s);c.beginPath();c.arc(p.x,p.y,s.width/2,0,Math.PI*2);c.fill();c.globalCompositeOperation='source-over';}
 segment(s,i){const p=s.points,c=this.ctx;const a=i===1?p[0]:mid(p[i-2],p[i-1]),b=mid(p[i-1],p[i]);if(s.mode==='crayon'){this.grainCurve(s,a,p[i-1],b);return;}this.style(s);c.beginPath();c.moveTo(a.x,a.y);c.quadraticCurveTo(p[i-1].x,p[i-1].y,b.x,b.y);c.stroke();c.globalCompositeOperation='source-over';}
 tail(s){const p=s.points;if(p.length<2)return;const a=mid(p[p.length-2],p[p.length-1]),b=p[p.length-1],c=this.ctx;if(s.mode==='crayon'){this.grainLine(s,a,b);return;}this.style(s);c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();c.globalCompositeOperation='source-over';}
 begin(p,options){if(this.active)return false;this.active={mode:options.mode==='eraser'?'eraser':options.mode==='crayon'?'crayon':'pen',...(options.mode==='crayon'?{seed:(Math.random()*4294967296)>>>0||1}:{}),color:options.color||'#171717',width:Math.max(1,Number(options.width)||4),level:options.level??1,points:[{...p}]};this.dot(this.active,p);return true;}
 move(p,final=false){const s=this.active;if(!s)return false;const a=s.points[s.points.length-1],b=final?{...p}:filteredPoint(a,p,s.level);if(Math.hypot(b.x-a.x,b.y-a.y)<.04)return false;s.points.push(b);this.segment(s,s.points.length-1);return true;}
 drawStraight(s){const [a,b]=s.points;const c=this.ctx;this.style(s);c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();c.globalCompositeOperation='source-over';}
 snapStraight(p){const s=this.active;if(!s||s.mode!=='pen')return false;s.straight=true;s.points=[s.points[0],{...p}];this.replay();this.drawStraight(s);return true;}
 adjustStraight(p){const s=this.active;if(!s?.straight)return false;s.points[1]={...p};this.replay();this.drawStraight(s);return true;}
 paintPath(s){this.dot(s,s.points[0]);for(let i=1;i<s.points.length;i++)this.segment(s,i);this.tail(s);}
 snapCurve(points,scale){const s=this.active;if(!s||s.mode!=='pen'||s.straight||s.curve)return false;const curve=smoothCurvePath(points,scale);if(!curve)return false;s.curve=true;s.beforeCurve=s.points;s.points=curve;this.replay();this.paintPath(s);return true;}
 resumeCurve(){const s=this.active;if(!s?.curve)return false;s.points=s.beforeCurve;delete s.beforeCurve;delete s.curve;this.replay();this.dot(s,s.points[0]);for(let i=1;i<s.points.length;i++)this.segment(s,i);return true;}
 end(p){const s=this.active;if(!s)return false;if(s.straight){if(p)this.adjustStraight(p);}else if(s.curve){delete s.beforeCurve;}else{if(p)this.move(p,true);this.tail(s);}this.history.push(s);this.future=[];this.active=null;return true;}
 cancel(){if(!this.active)return;this.active=null;this.replay();}
 replay(){this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);for(const s of this.history){if(s.straight){this.drawStraight(s);continue;}this.dot(s,s.points[0]);for(let i=1;i<s.points.length;i++)this.segment(s,i);this.tail(s);}}
 undo(){if(this.active||!this.history.length)return false;this.future.push(this.history.pop());this.replay();return true;}
 redo(){if(this.active||!this.future.length)return false;this.history.push(this.future.pop());this.replay();return true;}
}

// A tracing document: independent canvases, shared chronological undo/redo.
// History snapshots share immutable completed strokes, not bitmap copies.
export class TraceLayers{
 constructor(container,makeCanvas=()=>document.createElement('canvas')){this.container=container;this.makeCanvas=makeCanvas;this.w=1;this.h=1;this.layers=[];this.engines=new Map();this.history=[];this.future=[];this.activeId=null;this.serial=0;this.pending=null;}
 get selected(){return this.layers.find(l=>l.id===this.activeId);}
 get current(){return this.engines.get(this.activeId);}
 get active(){return this.current?.active||null;}
 snapshot(){return{activeId:this.activeId,layers:this.layers.map(l=>({...l,strokes:l.strokes.slice()}))};}
 record(before){this.history.push({before,after:this.snapshot()});if(this.history.length>60)this.history.shift();this.future=[];}
 makeLayer(){const n=++this.serial;return{id:'layer-'+n,name:'드로잉 '+n,visible:true,role:'boundary',softBoundary:true,strokes:[]};}
 reset(w,h){for(const e of this.engines.values()){e.canvas.remove();e.canvas.width=e.canvas.height=1;}this.engines.clear();this.w=w;this.h=h;this.layers=[];this.history=[];this.future=[];this.pending=null;this.serial=0;const l=this.makeLayer();this.layers=[l];this.activeId=l.id;this.refresh();}
 refresh(){
  const ids=new Set(this.layers.map(l=>l.id));
  for(const [id,e] of this.engines)if(!ids.has(id)){e.canvas.remove();e.canvas.width=e.canvas.height=1;this.engines.delete(id);}
  for(const l of this.layers){
   let e=this.engines.get(l.id);
   if(!e){const c=this.makeCanvas();c.width=this.w;c.height=this.h;e=new TraceEngine(c);this.engines.set(l.id,e);}
   if(e.history.length!==l.strokes.length||e.history.some((s,i)=>s!==l.strokes[i])){e.history=l.strokes.slice();e.future=[];e.active=null;e.replay();}
   e.canvas.hidden=!l.visible;this.container.append(e.canvas);
  }
 }
 restore(s){this.layers=s.layers.map(l=>({...l,role:l.role==='detail'?'detail':'boundary',softBoundary:l.softBoundary??(l.role!=='detail'),strokes:l.strokes.slice()}));this.activeId=s.activeId;this.refresh();}
 select(id){if(this.active||!this.layers.some(l=>l.id===id))return false;this.activeId=id;return true;}
 add(){if(this.active||this.layers.length>=8)return false;const before=this.snapshot(),l=this.makeLayer(),i=this.layers.findIndex(x=>x.id===this.activeId);this.layers.splice(i+1,0,l);this.activeId=l.id;this.refresh();this.record(before);return true;}
 remove(id){if(this.active||this.layers.length<=1)return false;const i=this.layers.findIndex(l=>l.id===id);if(i<0)return false;const before=this.snapshot();this.layers.splice(i,1);if(this.activeId===id)this.activeId=this.layers[Math.max(0,i-1)].id;this.refresh();this.record(before);return true;}
 setRole(id,role){const l=this.layers.find(x=>x.id===id);if(this.active||!l||!['boundary','detail'].includes(role)||l.role===role)return false;const before=this.snapshot();l.role=role;this.record(before);return true;}
 setSoftBoundary(id,on){const l=this.layers.find(x=>x.id===id);if(this.active||!l||l.role!=='detail'||l.softBoundary===!!on)return false;const before=this.snapshot();l.softBoundary=!!on;this.record(before);return true;}
 // Converted basic layers retain visible texture. Pen strokes are hard walls;
 // crayon strokes are continuous, fillable virtual walls.
 hasMixedBoundary(){return this.layers.some(l=>l.visible&&l.role!=='detail'&&l.strokes.some(s=>s.mode==='crayon'));}
 hasSoftBoundary(){return this.layers.some(l=>l.visible&&(l.role==='detail'?l.softBoundary&&l.strokes.length:l.strokes.some(s=>s.mode==='crayon')));}
 drawHardBoundaries(ctx){
  let scratch=null,e=null;
  try{for(const l of this.layers){if(!l.visible||l.role==='detail')continue;
   if(!l.strokes.some(s=>s.mode==='crayon')){ctx.drawImage(this.engines.get(l.id).canvas,0,0);continue;}
   if(!scratch){scratch=this.makeCanvas();scratch.width=this.w;scratch.height=this.h;e=new TraceEngine(scratch);}
   e.history=l.strokes.filter(s=>s.mode!=='crayon');e.replay();ctx.drawImage(scratch,0,0);
  }}finally{if(scratch)scratch.width=scratch.height=1;}
 }
 // Replay continuous paths into an independent transparent mask, respecting each layer's erasures.
 softMaskCanvas(){const canvas=this.makeCanvas();canvas.width=this.w;canvas.height=this.h;const ctx=canvas.getContext('2d');const scratch=this.makeCanvas();scratch.width=this.w;scratch.height=this.h;const e=new TraceEngine(scratch);
  for(const l of this.layers){if(!l.visible)continue;const detail=l.role==='detail';
   if(detail?!l.softBoundary:!l.strokes.some(s=>s.mode==='crayon'))continue;
   e.history=l.strokes.filter(s=>detail||s.mode==='crayon'||s.mode==='eraser').map(s=>s.mode==='eraser'?s:{...s,mode:'pen',color:'#000000',width:Math.max(2,Math.min(4,s.width*.5))});e.replay();ctx.drawImage(scratch,0,0);
  }
  scratch.width=scratch.height=1;return canvas;
 }
 rename(id,name){const l=this.layers.find(x=>x.id===id);name=String(name).trim().slice(0,60);if(this.active||!l||!name||l.name===name)return false;const before=this.snapshot();l.name=name;this.record(before);return true;}
 toggle(id){const l=this.layers.find(x=>x.id===id);if(this.active||!l)return false;const before=this.snapshot();l.visible=!l.visible;this.refresh();this.record(before);return true;}
 reorder(id,dir){if(this.active||![-1,1].includes(dir))return false;const i=this.layers.findIndex(l=>l.id===id),j=i+dir;if(i<0||j<0||j>=this.layers.length)return false;const before=this.snapshot();[this.layers[i],this.layers[j]]=[this.layers[j],this.layers[i]];this.refresh();this.record(before);return true;}
 begin(p,options){if(this.active||!this.selected?.visible||(options.mode==='crayon'&&this.selected.role!=='detail'))return false;this.pending=this.snapshot();if(!this.current.begin(p,options)){this.pending=null;return false;}return true;}
 move(...a){return this.current?.move(...a);}
 snapStraight(...a){return this.current?.snapStraight(...a);}
 adjustStraight(...a){return this.current?.adjustStraight(...a);}
 snapCurve(...a){return this.current?.snapCurve(...a);}
 resumeCurve(...a){return this.current?.resumeCurve(...a);}
 end(p){if(!this.active||!this.pending)return false;const before=this.pending;this.pending=null;if(!this.current.end(p))return false;this.selected.strokes=this.current.history.slice();this.record(before);return true;}
 cancel(){this.current?.cancel();this.pending=null;}
 undo(){if(this.active||!this.history.length)return false;const action=this.history.pop();this.restore(action.before);this.future.push(action);return true;}
 redo(){if(this.active||!this.future.length)return false;const action=this.future.pop();this.restore(action.after);this.history.push(action);return true;}
}
