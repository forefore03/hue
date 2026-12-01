// Canvas-only shortcut; movement and drawing remain owned by each workspace.
export class TwoFingerTap {
 constructor(){this.reset();}
 reset(clearOther=true){if(clearOther)this.other=new Set();this.points=new Map();this.started=0;this.firstRelease=null;this.paired=false;this.pair=null;this.invalid=this.other.size>0;}
 down(e){
  if(e.pointerType!=='touch'){this.other.add(e.pointerId);if(this.points.size)this.invalid=true;return;}
  if(!this.points.size){this.reset(false);this.started=e.timeStamp;}
  if(this.paired)this.invalid=true;
  this.points.set(e.pointerId,{x:e.clientX,y:e.clientY,cx:e.clientX,cy:e.clientY});
  if(this.points.size===2){this.paired=true;this.pair=this.geometry();if(e.timeStamp-this.started>120)this.invalid=true;}
  if(this.points.size>2)this.invalid=true;
 }
 geometry(){const [a,b]=[...this.points.values()];return {distance:Math.hypot(a.cx-b.cx,a.cy-b.cy),angle:Math.atan2(b.cy-a.cy,b.cx-a.cx)};}
 move(e){
  const p=this.points.get(e.pointerId);if(!p)return;
  if(Math.hypot(e.clientX-p.x,e.clientY-p.y)>8)this.invalid=true;
  p.cx=e.clientX;p.cy=e.clientY;
  if(this.points.size===2&&this.pair){const g=this.geometry(),a=g.angle-this.pair.angle;if(Math.abs(g.distance-this.pair.distance)>6||Math.abs(Math.atan2(Math.sin(a),Math.cos(a)))>.06)this.invalid=true;}
 }
 up(e,cancel=false){
  if(this.other.delete(e.pointerId))return false;
  if(!this.points.has(e.pointerId))return false;
  this.move(e);if(cancel)this.invalid=true;
  if(this.firstRelease===null)this.firstRelease=e.timeStamp;
  this.points.delete(e.pointerId);
  if(this.points.size)return false;
  const undo=this.paired&&!this.invalid&&e.timeStamp-this.started<=300&&e.timeStamp-this.firstRelease<=120;
  this.reset(false);return undo;
 }
}
export function installTwoFingerUndo(stage,undo,enabled){
 const tap=new TwoFingerTap();
 stage.addEventListener('pointerdown',e=>{
  if(e.target.closest('button,input,select,a,#ref-window'))return;
  if(!enabled()){tap.reset();return;}tap.down(e);
 });
 stage.addEventListener('pointermove',e=>tap.move(e));
 stage.addEventListener('pointerup',e=>{if(tap.up(e)&&enabled())undo();});
 for(const name of ['pointercancel','lostpointercapture'])stage.addEventListener(name,e=>tap.up(e,true));
 window.addEventListener('blur',()=>tap.reset());
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')tap.reset();});
 return tap;
}
