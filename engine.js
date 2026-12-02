// hue. v0.1 — image-region engine, independent of UI.
export class ColoringEngine {
  constructor(canvas) {
    this.canvas=canvas; this.ctx=canvas.getContext('2d');
    this.source=document.createElement('canvas');
    this.paint=document.createElement('canvas');
    this.effects=document.createElement('canvas');
    this.colors=new Map(); this.history=[];this.redoHistory=[];this.referencePixels=null;this.pendingCuts=new Set();
  }
  load(image,displayImage=null,softImage=null,maxSide=1600) {
    this.referencePixels=null;this.displayGray=null;this.softBoundaryMask=null;
    const scale=Math.min(1,Math.max(1,Math.min(1800,maxSide))/Math.max(image.naturalWidth||image.width,image.naturalHeight||image.height));
    const w=Math.max(1,Math.round((image.naturalWidth||image.width)*scale));
    const h=Math.max(1,Math.round((image.naturalHeight||image.height)*scale));
    for(const c of [this.canvas,this.source,this.paint,this.effects]) {c.width=w;c.height=h;}
    this.w=w;this.h=h;
    const ctx=this.source.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(image,0,0,w,h);
    const img=ctx.getImageData(0,0,w,h), d=img.data;
    this.gray=new Uint8Array(w*h);
    for(let i=0,j=0;i<d.length;i+=4,j++){
      const g=Math.round(.299*d[i]+.587*d[i+1]+.114*d[i+2]);
      this.gray[j]=g;d[i]=d[i+1]=d[i+2]=g;d[i+3]=255;
    }
    ctx.putImageData(img,0,0);
    if(softImage){const tmp=document.createElement('canvas');tmp.width=w;tmp.height=h;const m=tmp.getContext('2d',{willReadFrequently:true});m.drawImage(softImage,0,0,w,h);const a=m.getImageData(0,0,w,h).data;this.softBoundaryMask=new Uint8Array(w*h);for(let p=0;p<this.softBoundaryMask.length;p++)this.softBoundaryMask[p]=a[p*4+3]>=96?1:0;tmp.width=tmp.height=1;}
    // Optional display composite never participates in region analysis.
    if(displayImage){ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(displayImage,0,0,w,h);const visual=ctx.getImageData(0,0,w,h),v=visual.data;this.displayGray=new Uint8Array(w*h);for(let p=0,i=0;p<this.displayGray.length;p++,i+=4){const g=Math.round(.299*v[i]+.587*v[i+1]+.114*v[i+2]);this.displayGray[p]=g;v[i]=v[i+1]=v[i+2]=g;v[i+3]=255;}ctx.putImageData(visual,0,0);}
  }
  analyze(threshold=165,gap=0,previous=null){
    this.edgeDistance=null;
    const {w,h,gray}=this,n=w*h;
    let walls=new Uint8Array(n);
    for(let i=0;i<n;i++) walls[i]=gray[i]<threshold?1:0;
    // Dilation closes very small gaps, but may consume tiny regions.
    for(let k=0;k<gap;k++){
      const b=walls.slice();
      for(let i=0;i<n;i++) if(walls[i]){
        if(i%w) b[i-1]=1;
        if(i%w!==w-1) b[i+1]=1;
        if(i>=w) b[i-w]=1;
        if(i<n-w) b[i+w]=1;
      }
      walls=b;
    }
    const virtual=new Set();if(this.softBoundaryMask)for(let p=0;p<n;p++)if(this.softBoundaryMask[p]&&!walls[p]){walls[p]=1;virtual.add(p);}
    const old=previous?.w===w&&previous?.h===h&&previous.labels?.length===n?previous.labels:null;
    const pending=old?new Set((previous.pendingCuts||[]).filter(p=>Number.isInteger(p)&&p>=0&&p<n&&!walls[p])):new Set();
    for(const p of pending){walls[p]=1;virtual.add(p);}
    const canCross=(p,q)=>!old||!old[p]||!old[q]||old[p]===old[q];
    const labels=new Int32Array(n), pixels=new Int32Array(n), offsets=[0,0];
    let tail=0,id=0;
    for(let i=0;i<n;i++){
      if(walls[i]||labels[i])continue;
      id++; offsets[id]=tail;
      let head=tail; pixels[tail++]=i;labels[i]=id;
      while(head<tail){
        const p=pixels[head++],x=p%w;
        let q=p-1;
        if(x&&!walls[q]&&!labels[q]&&canCross(p,q)){labels[q]=id;pixels[tail++]=q;}
        q=p+1;if(x<w-1&&!walls[q]&&!labels[q]&&canCross(p,q)){labels[q]=id;pixels[tail++]=q;}
        q=p-w;if(q>=0&&!walls[q]&&!labels[q]&&canCross(p,q)){labels[q]=id;pixels[tail++]=q;}
        q=p+w;if(q<n&&!walls[q]&&!labels[q]&&canCross(p,q)){labels[q]=id;pixels[tail++]=q;}
      }
    }
    offsets[id+1]=tail;
    if(virtual.size){
      const frontier=[];
      const near=(p,fn)=>{const x=p%w;if(x)fn(p-1);if(x<w-1)fn(p+1);if(p>=w)fn(p-w);if(p<n-w)fn(p+w);};
      for(const p of virtual)near(p,q=>{if(!labels[p]&&labels[q]&&canCross(p,q)){labels[p]=labels[q];frontier.push(p);}});
      for(let i=0;i<frontier.length;i++)near(frontier[i],q=>{if(virtual.has(q)&&!labels[q]&&canCross(frontier[i],q)){labels[q]=labels[frontier[i]];frontier.push(q);}});
      const counts=new Int32Array(id+1);for(const k of labels)if(k)counts[k]++;
      offsets[1]=0;for(let k=1;k<=id;k++)offsets[k+1]=offsets[k]+counts[k];
      const cursor=offsets.slice();for(let p=0;p<n;p++)if(labels[p])pixels[cursor[labels[p]]++]=p;
    }
    this.labels=labels;this.pixels=pixels;this.offsets=offsets;
    this.pendingCuts=new Set([...pending].filter(p=>labels[p]));this.regionCount=id;this.colors.clear();this.history=[];this.redoHistory=[];this.overrides=new Map();
    this.layer=this.paint.getContext('2d').createImageData(w,h);
    this.layer.data.fill(255);
    this.effectData=this.effects.getContext('2d').createImageData(w,h);this.stroke=null;
    this.effects.getContext('2d').clearRect(0,0,w,h);
    this.render();
    return id;
  }
  // Best-effort migration into an independent revised coloring document.
  inheritColoring(s){
    if(!s||s.w!==this.w||s.h!==this.h||s.labels?.length!==this.labels.length||s.effects?.length!==this.labels.length*4)return false;
    const oldColors=new Map(s.colors),counts=new Map(),winner=new Int32Array(this.regionCount+1);
    for(let id=1;id<=this.regionCount;id++){
      counts.clear();let best=0,count=0;
      for(const p of this.members(id)){const old=s.labels[p];if(!old)continue;const k=(counts.get(old)||0)+1;counts.set(old,k);if(k>count){best=old;count=k;}}
      winner[id]=best;const color=oldColors.get(best);
      if(color!==undefined)this.setColor(id,color,false,true);
    }
    for(let p=0;p<this.labels.length;p++){const id=this.labels[p];if(id&&winner[id]&&winner[id]===s.labels[p]){const i=p*4;for(let k=0;k<4;k++)this.effectData.data[i+k]=s.effects[i+k];}}
    this.effects.getContext('2d').putImageData(this.effectData,0,0);this.render();return true;
  }
  snapshot(){
    return {version:1,w:this.w,h:this.h,gray:this.gray.slice(),...(this.displayGray?{displayGray:this.displayGray.slice()}:{}),...(this.softBoundaryMask?{softBoundaryMask:this.softBoundaryMask.slice()}:{}),labels:this.labels.slice(),
      fill:this.layer.data.slice(),effects:this.effectData.data.slice(),colors:Array.from(this.colors.entries()),regionCount:this.regionCount,pendingCuts:Array.from(this.pendingCuts)};
  }
  restore(s){
    this.edgeDistance=null;
    this.referencePixels=null;
    const {w,h}=s,n=w*h;
    if(s.version!==1||!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>1800||h>1800||s.gray.length!==n||s.labels.length!==n||s.fill.length!==n*4||s.effects.length!==n*4||!Number.isInteger(s.regionCount)||s.regionCount<0||s.regionCount>n)throw Error('Invalid project');
    this.w=w;this.h=h;this.gray=new Uint8Array(s.gray);if(s.displayGray&&s.displayGray.length!==n)throw Error('Invalid display line art');this.displayGray=s.displayGray?new Uint8Array(s.displayGray):null;if(s.softBoundaryMask&&s.softBoundaryMask.length!==n)throw Error('Invalid soft boundary mask');this.softBoundaryMask=s.softBoundaryMask?new Uint8Array(s.softBoundaryMask):null;this.labels=new Int32Array(s.labels);
    this.pendingCuts=new Set((s.pendingCuts||[]).filter(p=>Number.isInteger(p)&&p>=0&&p<n&&this.labels[p]));this.regionCount=s.regionCount;this.colors=new Map(s.colors);this.history=[];this.redoHistory=[];this.overrides=new Map();this.stroke=null;
    for(const c of [this.canvas,this.source,this.paint,this.effects]){c.width=w;c.height=h;}
    const ctx=this.source.getContext('2d'),img=ctx.createImageData(w,h);
    for(let i=0;i<n;i++){const p=i*4;img.data[p]=img.data[p+1]=img.data[p+2]=(this.displayGray||this.gray)[i];img.data[p+3]=255;}
    ctx.putImageData(img,0,0);
    const counts=new Int32Array(this.regionCount+1);
    for(const id of this.labels){if(id<0||id>this.regionCount)throw Error('Invalid region');if(id)counts[id]++;}
    const offsets=new Int32Array(this.regionCount+2);
    for(let i=1;i<=this.regionCount;i++)offsets[i+1]=offsets[i]+counts[i];
    this.offsets=offsets;this.pixels=new Int32Array(offsets[this.regionCount+1]);
    const cursors=offsets.slice();
    for(let i=0;i<n;i++){const id=this.labels[i];if(id)this.pixels[cursors[id]++]=i;}
    this.layer=this.paint.getContext('2d').createImageData(w,h);this.layer.data.set(s.fill);
    this.effectData=this.effects.getContext('2d').createImageData(w,h);this.effectData.data.set(s.effects);
    this.effects.getContext('2d').putImageData(this.effectData,0,0);this.render();
  }
  regionAt(x,y){
    x=Math.floor(x);y=Math.floor(y);
    if(x<0||y<0||x>=this.w||y>=this.h)return 0;
    return this.labels[y*this.w+x];
  }
  setReferencePixels(data){if(!data||data.length!==this.w*this.h*4)throw Error('Reference photo size mismatch');this.referencePixels=data;}
  setColor(id,color,record=true,deferRender=false){
    if(!id||id>this.regionCount||(color==='@photo'&&!this.referencePixels))return false;
    const prev=this.colors.get(id)||'#ffffff';
    if(prev===color)return false;
    if(record)this.record({id,color:prev,nextColor:color});
    if(color==='#ffffff')this.colors.delete(id);else this.colors.set(id,color);
    const d=this.layer.data,hex=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
    if(color==='@photo'){
      const src=this.referencePixels;for(const pixel of this.members(id)){const p=pixel*4;d[p]=src[p];d[p+1]=src[p+1];d[p+2]=src[p+2];}
    }else if(typeof color==='string'){
      const rgb=hex(color);
      for(const pixel of this.members(id)){const p=pixel*4;d[p]=rgb[0];d[p+1]=rgb[1];d[p+2]=rgb[2];}
    }else{
      const a=hex(color.a),b=hex(color.b),n=color.dx*color.dx+color.dy*color.dy;
      for(const pixel of this.members(id)){
        const x=pixel%this.w+.5,y=Math.floor(pixel/this.w)+.5,t=Math.max(0,Math.min(1,((x-color.x)*color.dx+(y-color.y)*color.dy)/n)),p=pixel*4;
        for(let k=0;k<3;k++)d[p+k]=Math.round(a[k]+(b[k]-a[k])*t);
      }
    }
    if(!deferRender)this.render();return true;
  }
  setGradient(id,a,b,start,end){
    if(!id||id>this.regionCount||this.stroke||!/^#[0-9a-f]{6}$/i.test(a)||!/^#[0-9a-f]{6}$/i.test(b))return false;
    const dx=end.x-start.x,dy=end.y-start.y;
    if(!Number.isFinite(dx)||!Number.isFinite(dy)||Math.hypot(dx,dy)<.5)return false;
    if(a===b)return this.setColor(id,a);
    return this.setColor(id,{kind:'linear',a,b,x:start.x,y:start.y,dx,dy});
  }
  members(id){
    return this.overrides.get(id)||this.pixels.subarray(this.offsets[id],this.offsets[id+1]);
  }
  // Find narrow connections between substantial interiors of the same current region.
  // Advisory only: narrow intentional passages can also be candidates.
  findGapCandidates(radius=8,limit=40){
    const {w,h}=this,n=w*h;if(!this.labels||!n)return [];const labels=this.pendingCuts.size?this.labels.slice():this.labels;for(const p of this.pendingCuts)labels[p]=0;
    radius=Math.max(2,Math.min(16,Math.round(radius)));
    const dist=new Uint8Array(n),cap=radius+1;
    // Capped Manhattan distance; treat already repaired region boundaries as walls too.
    for(let p=0;p<n;p++){const id=labels[p];if(!id)continue;let v=cap;
      if(p%w){v=Math.min(v,labels[p-1]===id?dist[p-1]+1:1);}
      if(p>=w){v=Math.min(v,labels[p-w]===id?dist[p-w]+1:1);}
      dist[p]=v;
    }
    for(let p=n-1;p>=0;p--){const id=labels[p];if(!id)continue;let v=dist[p];
      if(p%w<w-1)v=Math.min(v,labels[p+1]===id?dist[p+1]+1:1);
      if(p<n-w)v=Math.min(v,labels[p+w]===id?dist[p+w]+1:1);
      dist[p]=v;
    }
    const owner=new Int32Array(n),queue=new Int32Array(n);
    let core=0;const minCore=Math.max(16,radius*radius),regionCores=new Map();
    // Flood the thick interior. Tiny residual islands do not count.
    for(let p=0;p<n;p++){
      if(!labels[p]||dist[p]<=radius||owner[p])continue;
      const id=labels[p],key=++core;let head=0,tail=1;queue[0]=p;owner[p]=key;
      while(head<tail){const q=queue[head++],x=q%w;let t=q-1;
        if(x&&labels[t]===id&&dist[t]>radius&&!owner[t]){owner[t]=key;queue[tail++]=t;}
        t=q+1;if(x<w-1&&labels[t]===id&&dist[t]>radius&&!owner[t]){owner[t]=key;queue[tail++]=t;}
        t=q-w;if(t>=0&&labels[t]===id&&dist[t]>radius&&!owner[t]){owner[t]=key;queue[tail++]=t;}
        t=q+w;if(t<n&&labels[t]===id&&dist[t]>radius&&!owner[t]){owner[t]=key;queue[tail++]=t;}
      }
      if(tail<minCore){for(let i=0;i<tail;i++)owner[queue[i]]=-1;}
      else regionCores.set(id,(regionCores.get(id)||0)+1);
    }
    // Propagate core ownership into narrow connections, within each current region only.
    let head=0,tail=0;
    for(let p=0;p<n;p++){if(owner[p]>0&&regionCores.get(labels[p])>1)queue[tail++]=p;else owner[p]=0;}
    if(!tail)return [];
    const buckets=new Map(),cell=Math.max(20,radius*3);
    const meet=(a,b)=>{
      const oa=owner[a],ob=owner[b];if(!oa||!ob||oa===ob||labels[a]!==labels[b]||dist[a]>radius||dist[b]>radius)return;
      const x=(a%w+b%w)/2+.5,y=(Math.floor(a/w)+Math.floor(b/w))/2+.5;
      const key=Math.min(oa,ob)+':'+Math.max(oa,ob)+':'+Math.floor(x/cell)+':'+Math.floor(y/cell);
      const score=Math.min(dist[a],dist[b]),old=buckets.get(key);
      if(!old||score>old.score)buckets.set(key,{x,y,score,r:Math.max(6,Math.min(radius*1.5,score+4)),axis:a%w!==b%w?Math.PI/2:0});
    };
    while(head<tail){const p=queue[head++],id=labels[p],x=p%w;
      const visit=q=>{if(labels[q]!==id)return;if(!owner[q]){owner[q]=owner[p];queue[tail++]=q;}else meet(p,q);};
      if(x)visit(p-1);if(x<w-1)visit(p+1);if(p>=w)visit(p-w);if(p<n-w)visit(p+w);
    }
    const result=[];
    for(const c of [...buckets.values()].sort((a,b)=>b.score-a.score)){
      if(result.some(p=>Math.hypot(p.x-c.x,p.y-c.y)<cell*.85))continue;
      result.push(c);if(result.length>=limit)break;
    }
    return result;
  }
  // Find a short bridge between opposite walls near the detected bottleneck.
  autoRepairGap(candidate){
    if(this.stroke||!candidate)return false;
    const {x,y}=candidate,limit=26,step=.5;
    const at=(x,y)=>{const xx=Math.floor(x),yy=Math.floor(y);if(xx<0||yy<0||xx>=this.w||yy>=this.h)return 0;const p=yy*this.w+xx;return this.pendingCuts.has(p)?0:this.labels[p];};
    let best=null;
    for(const oy of [0,-1,1,-2,2])for(const ox of [0,-1,1,-2,2]){
      const cx=x+ox,cy=y+oy,id=at(cx,cy);if(!id)continue;
      for(let k=0;k<24;k++){
        const t=k*Math.PI/24,ux=Math.cos(t),uy=Math.sin(t);
        const ray=dir=>{for(let d=step;d<=limit;d+=step){const q={x:cx+ux*d*dir,y:cy+uy*d*dir};if(at(q.x,q.y)!==id)return{...q,d};}return null;};
        const a=ray(-1),b=ray(1);if(!a||!b||a.d+b.d<2||a.d+b.d>32||Math.min(a.d,b.d)<1)continue;
        const cost=a.d+b.d+Math.abs(a.d-b.d)*.45+Math.hypot(ox,oy)*2+(Number.isFinite(candidate.axis)?Math.abs(Math.sin(t-candidate.axis))*1.5:0);
        if(!best||cost<best.cost)best={a,b,cost};
      }
    }
    return best?this.split(best.a,best.b,true):false;
  }
  // Local gap repair: extend only a short distance toward existing boundaries.
  // It changes region membership, not visible line art or existing paint.
  repairGap(a,b){
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
    if(!Number.isFinite(len)||len<2||len>Math.hypot(this.w,this.h))return false;
    const ux=dx/len,uy=dy/len;
    const snap=(p,dir)=>{
      const id=this.regionAt(p.x,p.y);
      if(!id)return p;
      for(let t=1;t<=12;t++){
        const q={x:p.x+ux*t*dir,y:p.y+uy*t*dir};
        if(this.regionAt(q.x,q.y)!==id)return q;
      }
      return null;
    };
    const start=snap(a,-1),end=snap(b,1);
    if(!start||!end)return false;
    return this.split(start,end,true);
  }
  // Split a connected region using an invisible straight cut. Original pixels
  // and existing paint are preserved; only the region index is changed.
  split(a,b,allowPending=false){
    this.edgeDistance=null;
    const {w,h,labels}=this,n=w*h;
    const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
    if(length<2||length>Math.hypot(w,h)*2)return false;
    const steps=Math.ceil(length*2),crossed=new Set(),counts=new Map();
    for(let i=0;i<=steps;i++){
      const x=Math.floor(a.x+dx*i/steps),y=Math.floor(a.y+dy*i/steps);
      for(let oy=-1;oy<=1;oy++)for(let ox=-1;ox<=1;ox++){
        const xx=x+ox,yy=y+oy;if(xx<0||xx>=w||yy<0||yy>=h)continue;
        const p=yy*w+xx,id=labels[p];if(!id||crossed.has(p))continue;
        crossed.add(p);counts.set(id,(counts.get(id)||0)+1);
      }
    }
    let target=0,max=0;for(const [id,num] of counts)if(num>max){target=id;max=num;}
    if(!target)return false;
    const old=this.members(target),oldOverride=this.overrides.get(target),marks=new Int32Array(n),queue=new Int32Array(old.length);
    const added=[];for(const p of crossed)if(labels[p]===target){marks[p]=-1;if(!this.pendingCuts.has(p))added.push(p);}
    if(!added.length&&allowPending)return false;
    const previousPending=[];for(const p of this.pendingCuts)if(labels[p]===target){marks[p]=-1;previousPending.push(p);}
    const near=(p,fn)=>{const x=p%w;if(x)fn(p-1);if(x<w-1)fn(p+1);if(p>=w)fn(p-w);if(p<n-w)fn(p+w);};
    let count=0;
    const groups=[null];
    for(const p of old){
      if(marks[p]!==0)continue;
      count++;let head=0,tail=0;marks[p]=count;queue[tail++]=p;
      while(head<tail){
        near(queue[head++],q=>{if(labels[q]===target&&marks[q]===0){marks[q]=count;queue[tail++]=q;}});
      }
      groups.push([]);
    }
    if(count<2){if(!allowPending||!added.length||count===0)return false;for(const p of added)this.pendingCuts.add(p);this.record({type:'pending-cut',added});return true;}
    // Assign cut pixels back to the nearest component to avoid white stripes.
    let head=0,tail=0;
    for(const p of old)if(marks[p]>0)near(p,q=>{if(labels[q]===target&&marks[q]===-1){marks[q]=marks[p];queue[tail++]=q;}});
    while(head<tail){const p=queue[head++];near(p,q=>{if(labels[q]===target&&marks[q]===-1){marks[q]=marks[p];queue[tail++]=q;}});}
    for(const p of old)groups[Math.max(1,marks[p])].push(p);
    const oldCount=this.regionCount,color=this.colors.get(target)||'#ffffff';
    const ids=[target];
    for(let i=2;i<=count;i++)ids.push(++this.regionCount);
    for(let i=1;i<=count;i++){
      const id=ids[i-1],members=Int32Array.from(groups[i]);this.overrides.set(id,members);
      for(const p of members)labels[p]=id;
      if(color!=='#ffffff')this.colors.set(id,color);
    }
    for(const p of previousPending)this.pendingCuts.delete(p);
    this.record({type:'split',id:target,old,oldOverride,oldCount,ids,color,previousPending});
    return true;
  }
  // An independent transparent effect layer keeps fill and texture editable.
  // Lazily cache chamfer distances to the current physical and virtual region boundaries.
  getEdgeDistance(){
    if(this.edgeDistance)return this.edgeDistance;
    const {w,h,labels}=this,n=w*h,d=new Uint16Array(n),cap=1024;d.fill(cap);
    for(let p=0;p<n;p++){const id=labels[p],x=p%w;if(!id){d[p]=0;continue;}
      if((x&&labels[p-1]!==id)||(x<w-1&&labels[p+1]!==id)||(p>=w&&labels[p-w]!==id)||(p<n-w&&labels[p+w]!==id))d[p]=0;
    }
    for(let p=0;p<n;p++){const id=labels[p],x=p%w;if(!id||!d[p])continue;let v=d[p];
      if(x&&labels[p-1]===id)v=Math.min(v,d[p-1]+3);
      if(p>=w){if(labels[p-w]===id)v=Math.min(v,d[p-w]+3);if(x&&labels[p-w-1]===id)v=Math.min(v,d[p-w-1]+4);if(x<w-1&&labels[p-w+1]===id)v=Math.min(v,d[p-w+1]+4);}
      d[p]=v;
    }
    for(let p=n-1;p>=0;p--){const id=labels[p],x=p%w;if(!id||!d[p])continue;let v=d[p];
      if(x<w-1&&labels[p+1]===id)v=Math.min(v,d[p+1]+3);
      if(p<n-w){if(labels[p+w]===id)v=Math.min(v,d[p+w]+3);if(x&&labels[p+w-1]===id)v=Math.min(v,d[p+w-1]+4);if(x<w-1&&labels[p+w+1]===id)v=Math.min(v,d[p+w+1]+4);}
      d[p]=v;
    }
    this.edgeDistance=d;return d;
  }
  edgeShadeDab(s,x,y,amount){
    const {w,h,labels}=this,r=s.r,dist=this.getEdgeDistance(),base=this.layer.data,light=s.kind==='air-edge-light',width=Math.max(1,r*1.05);
    const x0=Math.max(0,Math.floor(x-r)),x1=Math.min(w-1,Math.ceil(x+r)),y0=Math.max(0,Math.floor(y-r)),y1=Math.min(h-1,Math.ceil(y+r));
    const shade=(xx,yy,q)=>{const p=yy*w+xx;if(labels[p]!==s.id)return;
      const t=Math.max(0,1-dist[p]/(3*width));if(t<=0)return;
      const a=amount*.45*t*t*(1-q);if(a<.001)return;const i=p*4;
      for(let k=0;k<3;k++)s.rgb[k]=Math.round(light?base[i+k]+(255-base[i+k])*.48:base[i+k]*.60);
      this.blendPixel(s,xx,yy,a);
    };
    if(r<1.5){const xx=Math.floor(x),yy=Math.floor(y);if(xx>=0&&yy>=0&&xx<w&&yy<h)shade(xx,yy,0);return;}
    for(let yy=y0;yy<=y1;yy++)for(let xx=x0;xx<=x1;xx++){const q=((xx+.5-x)**2+(yy+.5-y)**2)/(r*r);if(q<1)shade(xx,yy,q);}
  }
  startStroke(id,color,kind,radius,strength){
    if(!id||this.stroke)return false;
    this.stroke={id,rgb:[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)),kind,r:Math.max(.5,Math.min(180,radius)),strength:Math.max(.01,Math.min(1,strength)),before:new Map(),dirty:null,last:null};
    return true;
  }
  markDirty(s,x,y){
    const b=s.dirty;
    if(!b)s.dirty=[x,y,x,y];else{b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y);}
  }
  blendPixel(s,x,y,a){
    if(x<0||y<0||x>=this.w||y>=this.h||a<.001)return;
    const p=y*this.w+x;if(this.labels[p]!==s.id)return;
    const d=this.effectData.data,i=p*4,oldA=d[i+3]/255,alpha=a+oldA*(1-a);
    const na=Math.round(alpha*255);if(!na)return;
    const r=Math.round((s.rgb[0]*a+d[i]*oldA*(1-a))/alpha),g=Math.round((s.rgb[1]*a+d[i+1]*oldA*(1-a))/alpha),b=Math.round((s.rgb[2]*a+d[i+2]*oldA*(1-a))/alpha);
    if(r===d[i]&&g===d[i+1]&&b===d[i+2]&&na===d[i+3])return;
    if(!s.before.has(p))s.before.set(p,(d[i]|d[i+1]<<8|d[i+2]<<16|d[i+3]<<24)>>>0);
    d[i]=r;d[i+1]=g;d[i+2]=b;d[i+3]=na;this.markDirty(s,x,y);
  }
  erasePixel(s,x,y,a){
    if(x<0||y<0||x>=this.w||y>=this.h||a<.001)return;
    const p=y*this.w+x;if(this.labels[p]!==s.id)return;
    const d=this.effectData.data,i=p*4,old=d[i+3],next=Math.max(0,old-Math.max(1,Math.round(old*Math.max(0,Math.min(1,a)))));
    if(old===next)return;
    if(!s.before.has(p))s.before.set(p,(d[i]|d[i+1]<<8|d[i+2]<<16|d[i+3]<<24)>>>0);
    d[i+3]=next;if(!next)d[i]=d[i+1]=d[i+2]=0;this.markDirty(s,x,y);
  }
  resetRegion(id){return this.replaceRegion(id,'#ffffff');}
  photoRegion(id){return this.replaceRegion(id,'@photo');}
  replaceRegion(id,nextColor){
    if(!id||id>this.regionCount||this.stroke||(nextColor==='@photo'&&!this.referencePixels))return false;
    const color=this.colors.get(id)||'#ffffff',before=new Map(),d=this.effectData.data;
    for(const p of this.members(id)){
      const i=p*4;if(!d[i+3])continue;
      before.set(p,(d[i]|d[i+1]<<8|d[i+2]<<16|d[i+3]<<24)>>>0);
      d[i]=d[i+1]=d[i+2]=d[i+3]=0;
    }
    if(color===nextColor&&!before.size)return false;
    this.effects.getContext('2d').putImageData(this.effectData,0,0);
    this.setColor(id,nextColor,false);this.render();
    this.record({type:'reset',id,color,nextColor,before});return true;
  }
  // Deterministic paper tooth: stable across strokes, zoom and canvas rotation.
  paperGrain(x,y){
    const hash=(a,b)=>{let v=Math.imul(a,374761393)^Math.imul(b,668265263);v=Math.imul(v^(v>>>13),1274126177);return ((v^(v>>>16))>>>0)/4294967295;};
    const fine=hash(x,y),coarse=hash(x>>1,y>>1),tooth=hash(Math.floor(x/3),Math.floor(y/3)),fiber=hash(Math.floor((x+y)/4),Math.floor((x-y)/11));
    return fine*.30+coarse*.30+tooth*.25+fiber*.15;
  }
  pencilDab(s,x,y,amount){
    const r=s.r,x0=Math.max(0,Math.floor(x-r)),x1=Math.min(this.w-1,Math.ceil(x+r)),y0=Math.max(0,Math.floor(y-r)),y1=Math.min(this.h-1,Math.ceil(y+r));
    for(let yy=y0;yy<=y1;yy++)for(let xx=x0;xx<=x1;xx++){
      const q=((xx+.5-x)**2+(yy+.5-y)**2)/(r*r);
      if(q>=1||this.labels[yy*this.w+xx]!==s.id)continue;
      const grain=this.paperGrain(xx,yy),edge=Math.min(1,(1-Math.sqrt(q))*5);
      // Broad waxy deposit with persistent rough paper valleys.
      if(grain<.29)continue;
      const pigment=Math.pow((grain-.29)/.71,.68);
      const a=Math.min(1,amount*edge*(.19+pigment*1.05));
      this.blendPixel(s,xx,yy,a);
    }
  }
  // Broad directional dry pigment: stable paper grain, visible in one pass.
  furDab(s,x,y,amount,dx,dy){
    const r=s.r;if(r<1.5){this.blendPixel(s,Math.floor(x),Math.floor(y),amount*.9);return;}
    const d=Math.hypot(dx,dy),ux=d>.01?dx/d:1,uy=d>.01?dy/d:0;
    const x0=Math.max(0,Math.floor(x-r)),x1=Math.min(this.w-1,Math.ceil(x+r)),y0=Math.max(0,Math.floor(y-r)),y1=Math.min(this.h-1,Math.ceil(y+r));
    for(let yy=y0;yy<=y1;yy++)for(let xx=x0;xx<=x1;xx++){
      const px=xx+.5-x,py=yy+.5-y,q=(px*px+py*py)/(r*r);
      if(q>=1||this.labels[yy*this.w+xx]!==s.id)continue;
      const grain=this.paperGrain(xx,yy);if(grain<.24)continue;
      // A broad deposit with short, irregular directional clumps, not hairline scratches.
      const across=(-uy*px+ux*py)/Math.max(1.2,r*.10);
      const along=(ux*px+uy*py)/Math.max(2,r*.32);
      const clump=.68+.32*Math.sin(across*2.4+Math.sin(along*1.7));
      const edge=Math.min(1,(1-Math.sqrt(q))*4);
      this.blendPixel(s,xx,yy,Math.min(1,amount*edge*clump*(.40+grain*.85)));
    }
  }
  // Sample the visible paint (fill plus effects), never the line art.
  // Write only effects, so erasing, cancellation and old project files remain compatible.
  smudgeDab(s,x,y,amount,dx,dy){
    const r=s.r,d=Math.hypot(dx,dy);if(d<.01||r<1)return;
    const {w,h,labels}=this,data=this.effectData.data,base=this.layer.data,ux=dx/d,uy=dy/d;
    const reach=Math.max(1,Math.min(12,r*.48,d*2)),sx=ux*reach,sy=uy*reach;
    const x0=Math.max(0,Math.floor(x-r)),x1=Math.min(w-1,Math.ceil(x+r)),y0=Math.max(0,Math.floor(y-r)),y1=Math.min(h-1,Math.ceil(y+r));
    const margin=Math.ceil(reach)+2,ax=Math.max(0,x0-margin),ay=Math.max(0,y0-margin),bx=Math.min(w-1,x1+margin),by=Math.min(h-1,y1+margin),sw=bx-ax+1,sh=by-ay+1;
    // Reuse bounded scratch storage, avoiding an allocation for every dab.
    const needed=sw*sh*3;
    if(!this.smudgeScratch||this.smudgeScratch.length<needed)this.smudgeScratch=new Uint8ClampedArray(needed);
    const copy=this.smudgeScratch,dist=this.getEdgeDistance();
    for(let yy=ay;yy<=by;yy++)for(let xx=ax;xx<=bx;xx++){
      const i=(yy*w+xx)*4,j=((yy-ay)*sw+xx-ax)*3,a=data[i+3]/255;
      for(let k=0;k<3;k++)copy[j+k]=Math.round(base[i+k]*(1-a)+data[i+k]*a);
    }
    for(let yy=y0;yy<=y1;yy++)for(let xx=x0;xx<=x1;xx++){
      const p=yy*w+xx,q=((xx+.5-x)**2+(yy+.5-y)**2)/(r*r);
      if(q>=1||labels[p]!==s.id)continue;
      const rgb=[0,0,0];let n=0;
      for(let k=-1;k<=1;k++){
        const tx=Math.round(xx-sx-uy*k),ty=Math.round(yy-sy+ux*k);
        if(tx<ax||tx>bx||ty<ay||ty>by||labels[ty*w+tx]!==s.id)continue;
        // Check the complete sampling path: do not jump across a narrow line or another region.
        let safe=true;const steps=Math.max(1,Math.ceil(Math.hypot(tx-xx,ty-yy)));
        for(let j=1;dist[p]<3*(reach+2)&&j<=steps;j++)if(labels[Math.round(yy+(ty-yy)*j/steps)*w+Math.round(xx+(tx-xx)*j/steps)]!==s.id){safe=false;break;}
        if(!safe)continue;
        const i=((ty-ay)*sw+tx-ax)*3;for(let c=0;c<3;c++)rgb[c]+=copy[i+c];n++;
      }
      if(!n)continue;
      const i=((yy-ay)*sw+xx-ax)*3,target=rgb.map(v=>Math.round(v/n));
      if(target.every((v,k)=>Math.abs(v-copy[i+k])<=1))continue;
      const old=s.rgb;s.rgb=target;
      this.blendPixel(s,xx,yy,Math.min(.9,amount*.9*(1-q)**1.2));s.rgb=old;
    }
  }
  shadeDab(s,x,y,amount){
    const {w,h}=this,r=s.r,base=this.layer.data,effects=this.effectData.data,light=s.kind==='shade-light';
    const x0=Math.max(0,Math.floor(x-r)),x1=Math.min(w-1,Math.ceil(x+r)),y0=Math.max(0,Math.floor(y-r)),y1=Math.min(h-1,Math.ceil(y+r)),old=s.rgb;
    for(let yy=y0;yy<=y1;yy++)for(let xx=x0;xx<=x1;xx++){
      const p=yy*w+xx,q=((xx+.5-x)**2+(yy+.5-y)**2)/(r*r);if(q>=1||this.labels[p]!==s.id)continue;
      // Target the color at stroke start, avoiding runaway buildup within one stroke.
      const packed=s.before.get(p),i=p*4,a=(packed===undefined?effects[i+3]:packed>>>24)/255;
      s.rgb=[0,1,2].map(k=>{const pigment=packed===undefined?effects[i+k]:(packed>>>(8*k))&255;const c=base[i+k]*(1-a)+pigment*a;return Math.round(light?c+(255-c)*.55:c*.52);});
      this.blendPixel(s,xx,yy,amount*.58*(1-q)**2);
    }
    s.rgb=old;
  }
  dab(x,y,weight=1){
    const s=this.stroke;if(!s)return;
    const r=s.r,amount=Math.min(1,s.strength*weight),last=s.last;s.last={x,y};
    if(s.kind==='shade-dark'||s.kind==='shade-light'){this.shadeDab(s,x,y,amount);return;}
    if(s.kind==='air-edge-dark'||s.kind==='air-edge-light'){this.edgeShadeDab(s,x,y,amount);return;}
    if(s.kind==='fur'){this.furDab(s,x,y,amount,last?x-last.x:1,last?y-last.y:0);return;}
    if(s.kind==='smudge'){if(last)this.smudgeDab(s,x,y,amount,x-last.x,y-last.y);return;}
    // A sub-two-pixel brush still reaches the touched pixel; no random spill at fine scales.
    if(r<1.5){const xx=Math.floor(x),yy=Math.floor(y);if(s.kind==='eraser')this.erasePixel(s,xx,yy,amount);else this.blendPixel(s,xx,yy,amount*(s.kind==='air'?.28:s.kind==='spray'?.40:.85));return;}
    if(s.kind==='pencil'){this.pencilDab(s,x,y,amount);return;}
    if(s.kind==='spray'){
      const n=Math.max(8,Math.round(r*r*.018*weight));
      for(let i=0;i<n;i++){
        const a=Math.random()*Math.PI*2,d=r*Math.pow(Math.random(),.75),cx=Math.round(x+Math.cos(a)*d),cy=Math.round(y+Math.sin(a)*d);
        const dot=r<4?0:Math.max(1,Math.round(r*.035*(.4+Math.random())));
        const opacity=amount*(.16+Math.random()*.58)*(1-.5*d/r);
        for(let yy=-dot;yy<=dot;yy++)for(let xx=-dot;xx<=dot;xx++)if(xx*xx+yy*yy<=dot*dot&&((cx+xx+.5-x)**2+(cy+yy+.5-y)**2)<=r*r)this.blendPixel(s,cx+xx,cy+yy,opacity);
      }
    }else{
      const x0=Math.max(0,Math.floor(x-r)),x1=Math.min(this.w-1,Math.ceil(x+r)),y0=Math.max(0,Math.floor(y-r)),y1=Math.min(this.h-1,Math.ceil(y+r));
      for(let yy=y0;yy<=y1;yy++)for(let xx=x0;xx<=x1;xx++){
        const q=((xx+.5-x)**2+(yy+.5-y)**2)/(r*r);
        if(q<1){if(s.kind==='eraser')this.erasePixel(s,xx,yy,s.strength>=1?1:amount*(1-q)**1.5);else this.blendPixel(s,xx,yy,amount*(s.kind==='solid'?.92:.38)*(s.kind==='solid'?Math.min(1,(1-Math.sqrt(q))*7):(1-q)**2));}
      }
    }
  }
  flushStroke(){
    const s=this.stroke;if(!s||!s.dirty)return;
    this.updateEffects(s.dirty);s.dirty=null;
  }
  updateEffects(b){
    if(!b)return;const [x,y,x1,y1]=b,w=x1-x+1,h=y1-y+1;
    this.effects.getContext('2d').putImageData(this.effectData,0,0,x,y,w,h);
    const c=this.ctx;c.globalCompositeOperation='source-over';
    c.drawImage(this.paint,x,y,w,h,x,y,w,h);c.drawImage(this.effects,x,y,w,h,x,y,w,h);
    c.globalCompositeOperation='multiply';c.drawImage(this.source,x,y,w,h,x,y,w,h);c.globalCompositeOperation='source-over';
  }
  restoreEffect(before){
    const d=this.effectData.data,s={dirty:null};
    for(const [p,v] of before){const i=p*4;d[i]=v&255;d[i+1]=(v>>>8)&255;d[i+2]=(v>>>16)&255;d[i+3]=v>>>24;this.markDirty(s,p%this.w,Math.floor(p/this.w));}
    this.updateEffects(s.dirty);
  }
  endStroke(cancel=false){
    const s=this.stroke;if(!s)return;
    if(cancel)this.restoreEffect(s.before);
    else{this.flushStroke();if(s.before.size)this.record({type:'brush',before:s.before});}
    this.stroke=null;
  }
  record(entry){this.history.push(entry);this.redoHistory.length=0;this.trimHistory();}
  trimHistory(){
    // Keep recent undo without retaining an unbounded collection of pixel maps.
    const size=(v,seen=new Set())=>{
      if(!v||typeof v!=='object'||seen.has(v))return 0;seen.add(v);
      if(ArrayBuffer.isView(v))return v.byteLength;
      if(v instanceof Map)return 64+v.size*64;
      if(v instanceof Set)return 32+v.size*32;
      return 32+Object.values(v).reduce((n,x)=>n+size(x,seen),0);
    };
    const budget=32*1024*1024;
    let total=[...this.history,...this.redoHistory].reduce((n,v)=>n+size(v),0);
    while(this.history.length>1&&(this.history.length>80||total>budget))total-=size(this.history.shift());
    while(this.redoHistory.length>1&&(this.redoHistory.length>80||total>budget))total-=size(this.redoHistory.shift());
  }
  sampleColor(x,y){
    if(!this.regionAt(x,y))return null;
    const i=(Math.floor(y)*this.w+Math.floor(x))*4,d=this.layer.data,e=this.effectData.data,a=e[i+3]/255;
    return '#'+[0,1,2].map(k=>Math.round(d[i+k]*(1-a)+e[i+k]*a).toString(16).padStart(2,'0')).join('');
  }
  captureEffect(keys){
    const d=this.effectData.data,values=new Map();
    for(const p of keys){const i=p*4;values.set(p,(d[i]|d[i+1]<<8|d[i+2]<<16|d[i+3]<<24)>>>0);}
    return values;
  }
  undo(){
    if(this.stroke)return false;
    const last=this.history.pop();if(!last)return false;
    if(last.type==='brush'){
      last.after=this.captureEffect(last.before.keys());this.restoreEffect(last.before);
    }else if(last.type==='reset'){
      this.setColor(last.id,last.color,false);this.restoreEffect(last.before);
    }else if(last.type==='pending-cut'){
      for(const p of last.added)this.pendingCuts.delete(p);
    }else if(last.type==='split'){
      this.edgeDistance=null;
      for(const p of last.previousPending||[])this.pendingCuts.add(p);
      last.groups=last.ids.map(id=>this.overrides.get(id));
      for(const id of last.ids){this.overrides.delete(id);this.colors.delete(id);}
      if(last.oldOverride)this.overrides.set(last.id,last.oldOverride);
      for(const p of last.old)this.labels[p]=last.id;
      this.regionCount=last.oldCount;
      if(last.color!=='#ffffff')this.colors.set(last.id,last.color);
      this.render();
    }else this.setColor(last.id,last.color,false);
    this.redoHistory.push(last);this.trimHistory();return true;
  }
  redo(){
    if(this.stroke)return false;
    const last=this.redoHistory.pop();if(!last)return false;
    if(last.type==='brush'){
      this.restoreEffect(last.after);delete last.after;
    }else if(last.type==='reset'){
      this.setColor(last.id,last.nextColor??'#ffffff',false);this.restoreEffect(new Map(Array.from(last.before.keys(),p=>[p,0])));
    }else if(last.type==='pending-cut'){
      for(const p of last.added)this.pendingCuts.add(p);
    }else if(last.type==='split'){
      this.edgeDistance=null;
      for(const p of last.previousPending||[])this.pendingCuts.delete(p);
      for(let i=0;i<last.ids.length;i++){
        const id=last.ids[i],members=last.groups[i];this.overrides.set(id,members);
        for(const p of members)this.labels[p]=id;
        if(last.color!=='#ffffff')this.colors.set(id,last.color);else this.colors.delete(id);
      }
      this.regionCount=last.oldCount+last.ids.length-1;delete last.groups;this.render();
    }else this.setColor(last.id,last.nextColor,false);
    this.history.push(last);this.trimHistory();return true;
  }
  render(){
    this.paint.getContext('2d').putImageData(this.layer,0,0);
    this.ctx.globalCompositeOperation='source-over';
    this.ctx.drawImage(this.paint,0,0);
    this.ctx.drawImage(this.effects,0,0);
    this.ctx.globalCompositeOperation='multiply';
    this.ctx.drawImage(this.source,0,0);
    this.ctx.globalCompositeOperation='source-over';
  }
}
