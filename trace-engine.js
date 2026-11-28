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
 drawStraight(s){const [a,b]=s.points;const c=this.ctx;this.style(s);c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();c.globalCompositeOperation='source-over';}
 snapStraight(p){const s=this.active;if(!s||s.mode!=='pen')return false;s.straight=true;s.points=[s.points[0],{...p}];this.replay();this.drawStraight(s);return true;}
 adjustStraight(p){const s=this.active;if(!s?.straight)return false;s.points[1]={...p};this.replay();this.drawStraight(s);return true;}
 end(p){const s=this.active;if(!s)return false;if(s.straight){if(p)this.adjustStraight(p);}else{if(p)this.move(p,true);this.tail(s);}this.history.push(s);this.future=[];this.active=null;return true;}
 cancel(){if(!this.active)return;this.active=null;this.replay();}
 replay(){this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);for(const s of this.history){if(s.straight){this.drawStraight(s);continue;}this.dot(s,s.points[0]);for(let i=1;i<s.points.length;i++)this.segment(s,i);this.tail(s);}}
 undo(){if(this.active||!this.history.length)return false;this.future.push(this.history.pop());this.replay();return true;}
 redo(){if(this.active||!this.future.length)return false;this.history.push(this.future.pop());this.replay();return true;}
}
