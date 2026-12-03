import {TraceEngine} from './trace-engine.js?v=1.4.2';
const make=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
// Read-only compositor: no label analysis, editor sessions, or saved-data mutation.
export function renderArtwork(record,type,maxSide=1800){
 const s=type==='trace'?record:record.snapshot,{w,h}=s;if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||Math.max(w,h)>1800)throw Error('지원하지 않는 작품 크기');
 const scale=Math.min(1,maxSide/Math.max(w,h)),out=make(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale))),c=out.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,out.width,out.height);
 const strokes=(list)=>{const layer=make(out.width,out.height),e=new TraceEngine(layer);e.ctx.scale(out.width/w,out.height/h);e.history=list;e.replay();c.drawImage(layer,0,0);layer.width=layer.height=1;};
 if(type==='trace'){for(const layer of record.document.layers)if(layer.visible!==false)strokes(layer.strokes);return out;}
 const n=w*h*4;if(s.fill?.length!==n||s.effects?.length!==n||(s.displayGray||s.gray)?.length!==w*h)throw Error('작품 이미지 데이터 오류');
 const passes=record.refinement?.passes||[];if(passes.length>2)throw Error('덧그림 데이터 오류');const planes=[s.fill,s.effects,...passes.flatMap(v=>[v.fill,v.effects])];for(const plane of planes)if(plane?.length!==n)throw Error('덧그림 이미지 데이터 오류');
 const strip=make(w,Math.min(128,h)),q=strip.getContext('2d');
 for(let y=0;y<h;y+=128){const rows=Math.min(128,h-y);strip.height=rows;const img=q.createImageData(w,rows),data=img.data;
  for(let p=0;p<w*rows;p++){const source=(y*w+p)*4,d=p*4;data[d]=data[d+1]=data[d+2]=255;data[d+3]=255;
   for(const plane of planes){const a=plane[source+3]/255;for(let k=0;k<3;k++)data[d+k]=plane[source+k]*a+data[d+k]*(1-a);}
   const gray=(s.displayGray||s.gray)[y*w+p]/255;for(let k=0;k<3;k++)data[d+k]*=gray;
  }q.putImageData(img,0,0);c.drawImage(strip,0,0,w,rows,0,y*out.height/h,out.width,rows*out.height/h);
 }strip.width=strip.height=1;
 for(const pass of passes)for(const kind of ['boundary','detail'])strokes(pass.lines.filter(v=>v.kind===kind||v.kind==='all').map(v=>v.stroke));return out;
}
