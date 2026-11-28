// hue. v0.1 — image-region engine, independent of UI.
export class ColoringEngine {
  constructor(canvas) {
    this.canvas=canvas; this.ctx=canvas.getContext('2d');
    this.source=document.createElement('canvas');
    this.paint=document.createElement('canvas');
    this.colors=new Map(); this.history=[];
  }
  load(image) {
    const scale=Math.min(1,1800/Math.max(image.naturalWidth||image.width,image.naturalHeight||image.height));
    const w=Math.max(1,Math.round((image.naturalWidth||image.width)*scale));
    const h=Math.max(1,Math.round((image.naturalHeight||image.height)*scale));
    for(const c of [this.canvas,this.source,this.paint]) {c.width=w;c.height=h;}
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
  }
  analyze(threshold=165,gap=0){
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
    const labels=new Int32Array(n), pixels=new Int32Array(n), offsets=[0,0];
    let tail=0,id=0;
    for(let i=0;i<n;i++){
      if(walls[i]||labels[i])continue;
      id++; offsets[id]=tail;
      let head=tail; pixels[tail++]=i;labels[i]=id;
      while(head<tail){
        const p=pixels[head++],x=p%w;
        let q=p-1;
        if(x&&!walls[q]&&!labels[q]){labels[q]=id;pixels[tail++]=q;}
        q=p+1;if(x<w-1&&!walls[q]&&!labels[q]){labels[q]=id;pixels[tail++]=q;}
        q=p-w;if(q>=0&&!walls[q]&&!labels[q]){labels[q]=id;pixels[tail++]=q;}
        q=p+w;if(q<n&&!walls[q]&&!labels[q]){labels[q]=id;pixels[tail++]=q;}
      }
    }
    offsets[id+1]=tail;
    this.labels=labels;this.pixels=pixels;this.offsets=offsets;
    this.regionCount=id;this.colors.clear();this.history=[];this.overrides=new Map();
    this.layer=this.paint.getContext('2d').createImageData(w,h);
    this.layer.data.fill(255);
    this.render();
    return id;
  }
  regionAt(x,y){
    x=Math.floor(x);y=Math.floor(y);
    if(x<0||y<0||x>=this.w||y>=this.h)return 0;
    return this.labels[y*this.w+x];
  }
  setColor(id,color,record=true){
    if(!id||id>this.regionCount)return false;
    const prev=this.colors.get(id)||'#ffffff';
    if(prev===color)return false;
    if(record)this.history.push({id,color:prev});
    if(color==='#ffffff')this.colors.delete(id);else this.colors.set(id,color);
    const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
    const d=this.layer.data;
    for(const pixel of this.members(id)){
      const p=pixel*4;d[p]=rgb[0];d[p+1]=rgb[1];d[p+2]=rgb[2];
    }
    this.render();return true;
  }
  members(id){
    return this.overrides.get(id)||this.pixels.subarray(this.offsets[id],this.offsets[id+1]);
  }
  // Split a connected region using an invisible straight cut. Original pixels
  // and existing paint are preserved; only the region index is changed.
  split(a,b){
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
    for(const p of crossed)if(labels[p]===target)marks[p]=-1;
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
    if(count<2)return false;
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
    this.history.push({type:'split',id:target,old,oldOverride,oldCount,ids,color});
    return true;
  }
  undo(){
    const last=this.history.pop();if(!last)return;
    if(last.type!=='split'){this.setColor(last.id,last.color,false);return;}
    for(const id of last.ids){this.overrides.delete(id);this.colors.delete(id);}
    if(last.oldOverride)this.overrides.set(last.id,last.oldOverride);
    for(const p of last.old)this.labels[p]=last.id;
    this.regionCount=last.oldCount;
    // Later color edits have already been undone; all pieces share original color.
    if(last.color!=='#ffffff')this.colors.set(last.id,last.color);
    this.render();
  }
  render(){
    this.paint.getContext('2d').putImageData(this.layer,0,0);
    this.ctx.globalCompositeOperation='source-over';
    this.ctx.drawImage(this.paint,0,0);
    this.ctx.globalCompositeOperation='multiply';
    this.ctx.drawImage(this.source,0,0);
    this.ctx.globalCompositeOperation='source-over';
  }
}
