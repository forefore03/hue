// Tracing: deterministic, replayable strokes. Coordinates and widths are image pixels.
export const SMOOTHING=[1,.66,.4,.24];
export function filteredPoint(previous,point,level=1){
 const k=SMOOTHING[level]??SMOOTHING[1];
 return previous?{x:previous.x+(point.x-previous.x)*k,y:previous.y+(point.y-previous.y)*k}:{x:point.x,y:point.y};
}
const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
export class TraceEngine{
 constructor(canvas){this.canvas=canvas;this.ctx=canvas.getContext('2d');this.reset();}
 reset(){this.history=[];this.future=[];this.active=null;this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);}
 style(s){const c=this.ctx;c.globalCompositeOperation=s.mode==='eraser'?'destination-out':'source-over';c.strokeStyle=s.color;c.fillStyle=s.color;c.lineWidth=s.width;c.lineCap='round';c.lineJoin='round';}
 dot(s,p){const c=this.ctx;this.style(s);c.beginPath();c.arc(p.x,p.y,s.width/2,0,Math.PI*2);c.fill();c.globalCompositeOperation='source-over';}
 segment(s,i){const p=s.points,c=this.ctx;const a=i===1?p[0]:mid(p[i-2],p[i-1]),b=mid(p[i-1],p[i]);this.style(s);c.beginPath();c.moveTo(a.x,a.y);c.quadraticCurveTo(p[i-1].x,p[i-1].y,b.x,b.y);c.stroke();c.globalCompositeOperation='source-over';}
 tail(s){const p=s.points;if(p.length<2)return;const a=mid(p[p.length-2],p[p.length-1]),b=p[p.length-1],c=this.ctx;this.style(s);c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();c.globalCompositeOperation='source-over';}
 begin(p,options){if(this.active)return false;this.active={mode:options.mode==='eraser'?'eraser':'pen',color:options.color||'#171717',width:Math.max(1,Number(options.width)||4),level:options.level??1,points:[{...p}]};this.dot(this.active,p);return true;}
 move(p,final=false){const s=this.active;if(!s)return false;const a=s.points[s.points.length-1],b=final?{...p}:filteredPoint(a,p,s.level);if(Math.hypot(b.x-a.x,b.y-a.y)<.04)return false;s.points.push(b);this.segment(s,s.points.length-1);return true;}
 end(p){const s=this.active;if(!s)return false;if(p)this.move(p,true);this.tail(s);this.history.push(s);this.future=[];this.active=null;return true;}
 cancel(){if(!this.active)return;this.active=null;this.replay();}
 replay(){this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);for(const s of this.history){this.dot(s,s.points[0]);for(let i=1;i<s.points.length;i++)this.segment(s,i);this.tail(s);}}
 undo(){if(this.active||!this.history.length)return false;this.future.push(this.history.pop());this.replay();return true;}
 redo(){if(this.active||!this.future.length)return false;this.history.push(this.future.pop());this.replay();return true;}
}
