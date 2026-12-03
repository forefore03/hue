import {mountWorkspace,showExport,remember} from './workspace-ui.js?v=1.5.0';
import {createPaintTools} from './paint-tools.js?v=1.5.0';
let paintTools=null,workspaceShell=null;
import {SaveGuard} from './save-support.js?v=1.4.1';
import {RefinementSession} from './refinement-engine.js?v=1.4.1';
import {ColoringEngine} from './engine.js?v=1.4.1';
import {getProject,saveRefinement} from './storage.js?v=1.1.10';
import {installTwoFingerUndo} from './gestures.js?v=1.4.1';
const $=id=>document.getElementById(id),stage=$('stage'),canvas=$('canvas'),ctx=canvas.getContext('2d'),view={x:0,y:0,scale:1,angle:0,base:1};
let session=null,record=null,mode='draw',lineKind='boundary',lineErase=false,revision=0,saved=0,saving=null,saveTimer=null,active=null,gesture=null,busy=false;
const touches=new Map(),presets={draw:{size:20,power:100},fill:{size:40,power:80},gradient:{size:40,power:80},photo:{size:40,power:80},solid:{size:35,power:90},air:{size:60,power:50},'shade-dark':{size:60,power:60},'shade-light':{size:60,power:60},fur:{size:45,power:80},pencil:{size:35,power:80},spray:{size:45,power:60},smudge:{size:50,power:75},eraser:{size:35,power:100},reset:{size:40,power:100}};
let tool='draw',brushSize=20,brushPower=100;
const modeColors={draw:'#58412e',paint:'#d48855'};
const saveGuard=new SaveGuard({canvas:()=>canvas,retry:()=>saveAll(),context:()=>({screen:'refinement',width:session?.w||0,height:session?.h||0})});
const ready=()=>!!session&&!busy&&!$('tutorial-dialog').open;
const note=t=>$('status').textContent=t;
function render(){if(session){session.draw(canvas);syncUndo();}}
function syncUndo(){$('undo').disabled=!ready()||!!active||!session.history.length;$('redo').disabled=!ready()||!!active||!session.future.length;}
function transform(){canvas.style.transform='translate('+view.x+'px,'+view.y+'px) rotate('+view.angle+'rad) scale('+view.scale+')';}
function fit(){if(!session)return;view.base=Math.min((stage.clientWidth-24)/session.w,(stage.clientHeight-24)/session.h);view.scale=Math.max(.01,view.base);view.angle=0;view.x=(stage.clientWidth-session.w*view.scale)/2;view.y=(stage.clientHeight-session.h*view.scale)/2;transform();}
function local(e){const r=stage.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};}
function imagePoint(p){const x=p.x-view.x,y=p.y-view.y,c=Math.cos(view.angle),s=Math.sin(view.angle);return{x:(c*x+s*y)/view.scale,y:(-s*x+c*y)/view.scale};}
function changed(){revision++;clearTimeout(saveTimer);$('save-state').textContent='저장 대기';saveTimer=setTimeout(()=>void persist(),1000);syncUndo();}
async function persist(){
 clearTimeout(saveTimer);if(!session)return false;
 if(active||session.drawing||session.current.painter.stroke)return false;
 if(saving){const ok=await saving;if(!ok)return false;return revision===saved?true:persist();}
 if(revision===saved)return true;
 const rev=revision,now=Math.max(Date.now(),(Number(record.updated)||0)+1);let next;try{next={...record,updated:now,refinement:session.snapshot()};}catch(e){saveGuard.failed(e,'snapshot');return false;}
 $('save-state').classList.remove('error');$('save-state').textContent='저장 중…';
 saving=(async()=>{try{const result=await saveRefinement(next,record.updated);record={...result,snapshot:session.base,refinement:undefined};remember('color',record.id);workspaceShell?.refresh();saved=rev;if(revision===saved)saveGuard.saved();$('save-state').textContent=revision===saved?'저장 완료':'저장 대기';return true;}catch(e){console.error(e);$('save-state').classList.add('error');$('save-state').textContent='저장 실패 · 다시 시도';note(e.message||'저장하지 못했습니다. 이 화면을 닫지 마세요.');saveGuard.failed(e);return false;}finally{saving=null;}})();
 return saving;
}
async function saveAll(){if(active)return false;let ok=await persist();while(ok&&revision!==saved)ok=await persist();return ok;}
function syncPass(){
 $('pass').replaceChildren();for(let i=0;i<session.passes.length;i++){const o=document.createElement('option');o.value=i;o.textContent=i?'마무리 덧그림':'첫 덧그림';$('pass').append(o);}$('pass').value=session.active;
 $('add').disabled=session.passes.length>=2;$('add').title=session.passes.length>=2?'밑그림과 두 번의 덧그림까지 사용할 수 있습니다.':'지금 그림 위에 한 번 더 덧그리기';syncUndo();
}
function syncMode(){
 $('draw').setAttribute('aria-pressed',String(mode==='draw'));$('paint').setAttribute('aria-pressed',String(mode==='paint'));
 $('pen-options').hidden=mode!=='draw';$('line-eraser').hidden=mode!=='draw';$('brush').hidden=mode!=='paint';
 $('boundary').setAttribute('aria-pressed',String(lineKind==='boundary'));$('detail').setAttribute('aria-pressed',String(lineKind==='detail'));$('line-eraser').setAttribute('aria-pressed',String(lineErase));
 $('end-color').hidden=mode!=='paint'||$('brush').value!=='gradient';
 const adjustable=mode==='draw'||!['fill','reset','gradient','photo'].includes($('brush').value);$('adjust').disabled=!adjustable;
 if(!adjustable){$('settings').hidden=true;$('shade').hidden=true;}
 $('power').hidden=$('power-label').hidden=mode==='draw';
 note(mode==='draw'?(lineErase?'이번 덧그림의 선만 지웁니다. 아래 그림은 유지됩니다.':lineKind==='detail'?'수염·털·표정처럼 색칠 칸을 나누지 않는 선을 더하세요.':'닫힌 모양을 그리면 그 안을 따로 칠할 수 있습니다.'):'이번 덧그림만 칠합니다. 아래 그림은 그대로 남습니다.');
 syncAdjust();
}
function changeTool(){
 presets[tool]={size:brushSize,power:brushPower};tool=mode==='draw'?'draw':$('brush').value;({size:brushSize,power:brushPower}=presets[tool]);syncMode();
}
function syncAdjust(){paintTools?.refresh();
 $('size').value=brushSize;$('power').value=brushPower;$('size-value').textContent=brushSize;$('power-value').textContent=brushPower+'%';
 $('tool-hint').textContent=mode==='draw'?'선 지우기는 이번 덧그림에만 적용됩니다.':'크기와 강도에 따른 샘플입니다. 색은 각 칸 안에 머뭅니다.';
 drawSample();
}
const diameter=()=>1+259*(brushSize/100)**2;
const lineWidth=()=>Math.max(1,(1+17*(brushSize/100)**2)/view.scale);
function drawSample(){
 const c=$('sample'),p=c.getContext('2d');p.clearRect(0,0,c.width,c.height);
 if(mode==='draw'){p.strokeStyle=$('color').value;p.lineWidth=Math.min(15,1+17*(brushSize/100)**2);p.lineCap='round';p.beginPath();p.moveTo(20,27);p.quadraticCurveTo(100,3,190,25);p.stroke();return;}
 const paper=document.createElement('canvas');paper.width=210;paper.height=42;const q=paper.getContext('2d');q.fillStyle='#fff';q.fillRect(0,0,210,42);
 const e=new ColoringEngine(c);e.load(paper);e.analyze();e.setColor(1,'#c9af8f');const r=Math.max(1,Math.min(17,diameter()/8));e.startStroke(1,$('color').value,$('brush').value,r,brushPower/100);for(let x=20;x<190;x+=Math.max(1,r*.2))e.dab(x,21+Math.sin(x/35)*4);e.endStroke();
}
function undo(redo=false){if(!ready()||active)return;if(redo?session.redo():session.undo()){changed();syncPass();render();}}
function beginGesture(){
 if(touches.size!==2){gesture=null;return;}const [a,b]=[...touches.values()],mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
 gesture={anchor:imagePoint(mid),distance:Math.max(1,Math.hypot(b.x-a.x,b.y-a.y)),rotation:Math.atan2(b.y-a.y,b.x-a.x),scale:view.scale,angle:view.angle};
}
function moveGesture(){
 if(!gesture||touches.size!==2)return;const [a,b]=[...touches.values()],mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
 view.scale=Math.max(view.base*.5,Math.min(view.base*12,gesture.scale*Math.hypot(b.x-a.x,b.y-a.y)/gesture.distance));
 view.angle=gesture.angle+Math.atan2(b.y-a.y,b.x-a.x)-gesture.rotation;const c=Math.cos(view.angle)*view.scale,s=Math.sin(view.angle)*view.scale;
 view.x=mid.x-c*gesture.anchor.x+s*gesture.anchor.y;view.y=mid.y-s*gesture.anchor.x-c*gesture.anchor.y;transform();
}
function endMark(e,cancel=false){
 if(!active||active.id!==e.pointerId)return;
 const a=active;active=null;const q=imagePoint(local(e));
 if(a.type==='line'){if(session.endLine(q,cancel))changed();}
  else if(a.type==='fill'){if(!cancel&&Math.hypot(e.clientX-a.x,e.clientY-a.y)<=8){const p=session.painter(),id=p.regionAt(q.x,q.y);if(a.reset?p.resetRegion(id):p.setColor(id,a.photo?'@photo':$('color').value)){session.commitPaint();changed();}}}
  else if(a.type==='gradient'){if(!cancel&&Math.hypot(q.x-a.start.x,q.y-a.start.y)>=3){const p=session.painter();if(p.setGradient(a.region,a.a,a.b,a.start,q)){session.commitPaint();changed();}}}
 else{
  const p=session.current.painter;if(!cancel)movePaint(q,a);p.endStroke(cancel);if(!cancel&&session.commitPaint())changed();
 }
 render();
}
function cancelMark(){if(active)endMark({pointerId:active.id,clientX:active.clientX,clientY:active.clientY},true);}
function movePaint(q,a){
 const p=session.current.painter,d=Math.hypot(q.x-a.last.x,q.y-a.last.y),n=Math.min(500,Math.max(1,Math.ceil(d/Math.max(.5,p.stroke.r*.2))));
 for(let i=1;i<=n;i++)p.dab(a.last.x+(q.x-a.last.x)*i/n,a.last.y+(q.y-a.last.y)*i/n);a.last=q;p.flushStroke();
}
stage.addEventListener('pointerdown',e=>{
 if(!ready()||(e.pointerType==='mouse'&&e.button!==0))return;e.preventDefault();try{stage.setPointerCapture(e.pointerId);}catch{}
 if(e.pointerType==='touch'&&active?.pointerType==='pen')return;
 if(e.pointerType==='pen'){touches.clear();gesture=null;}
 if(e.pointerType==='touch'){
  touches.set(e.pointerId,local(e));if(touches.size>=2){cancelMark();beginGesture();return;}
  if(mode==='draw'||active)return;
 }else if(active)return;
 const q=imagePoint(local(e));if(q.x<0||q.y<0||q.x>=session.w||q.y>=session.h)return;
 if(mode==='draw'){
  if(session.beginLine(q,{kind:lineKind,erase:lineErase,width:lineErase?lineWidth()*3:lineWidth(),color:$('color').value}))active={id:e.pointerId,type:'line',clientX:e.clientX,clientY:e.clientY};
 }else{
  const kind=$('brush').value,p=session.painter(),id=p.regionAt(q.x,q.y);if(!id){note('선이 아닌 칸 안에서 시작하세요.');return;}
  if(['fill','reset','photo'].includes(kind))active={id:e.pointerId,type:'fill',reset:kind==='reset',photo:kind==='photo',x:e.clientX,y:e.clientY,clientX:e.clientX,clientY:e.clientY};
  else if(kind==='gradient'){active={id:e.pointerId,type:'gradient',start:q,region:id,a:$('color').value,b:$('end-color').value,clientX:e.clientX,clientY:e.clientY};note('끝색을 놓을 위치까지 드래그하세요.');}
  else if(p.startStroke(id,$('color').value,kind,Math.min(180,diameter()/(2*view.scale)),brushPower/100)){active={id:e.pointerId,type:'brush',last:q,clientX:e.clientX,clientY:e.clientY};p.dab(q.x,q.y);p.flushStroke();}
 }
 if(active)active.pointerType=e.pointerType;
 render();
});
stage.addEventListener('pointermove',e=>{
 if(touches.has(e.pointerId)){e.preventDefault();touches.set(e.pointerId,local(e));if(touches.size===2){moveGesture();return;}}
 if(!active||active.id!==e.pointerId)return;e.preventDefault();active.clientX=e.clientX;active.clientY=e.clientY;const q=imagePoint(local(e));
 if(active.type==='line')session.moveLine(q);else if(active.type==='brush')movePaint(q,active);render();
});
function finish(e,cancel=false){endMark(e,cancel);touches.delete(e.pointerId);if(touches.size===2)beginGesture();else gesture=null;}
stage.addEventListener('pointerup',e=>finish(e));stage.addEventListener('pointercancel',e=>finish(e,true));stage.addEventListener('lostpointercapture',e=>{if(active?.id===e.pointerId||touches.has(e.pointerId))finish(e,true);});
installTwoFingerUndo(stage,()=>undo(),ready);
for(const name of ['touchstart','touchmove','touchend','gesturestart','gesturechange','gestureend','dblclick','contextmenu'])stage.addEventListener(name,e=>{if(e.cancelable)e.preventDefault();},{passive:false});
$('draw').onclick=()=>{if(!ready()||active)return;modeColors[mode]=$('color').value;mode='draw';$('color').value=modeColors.draw;changeTool();};$('paint').onclick=()=>{if(!ready()||active)return;modeColors[mode]=$('color').value;mode='paint';$('color').value=modeColors.paint;session.painter();changeTool();};
$('boundary').onclick=()=>{lineKind='boundary';lineErase=false;syncMode();};$('detail').onclick=()=>{lineKind='detail';lineErase=false;syncMode();};$('line-eraser').onclick=()=>{lineErase=!lineErase;syncMode();};
$('brush').onchange=()=>{if(active)return;changeTool();};$('color').oninput=()=>{modeColors[mode]=$('color').value;drawSample();};
$('adjust').onclick=()=>{$('settings').hidden=false;$('shade').hidden=false;syncAdjust();};$('settings-close').onclick=$('shade').onclick=()=>{$('settings').hidden=true;$('shade').hidden=true;};
$('size').oninput=e=>{brushSize=Number(e.target.value);syncAdjust();};$('power').oninput=e=>{brushPower=Number(e.target.value);syncAdjust();};
$('pass').onchange=()=>{if(!active&&session.select(Number($('pass').value))){mode='draw';changeTool();changed();syncPass();render();}};
$('add').onclick=()=>{if(!ready()||active)return;if(session.add()){mode='draw';lineErase=false;changeTool();changed();syncPass();render();note('아래 그림은 그대로 두고, 한 번 더 덧그려 보세요.');}};
$('undo').onclick=()=>undo();$('redo').onclick=()=>undo(true);$('fit').onclick=()=>{if(!active)fit();};$('save').onclick=()=>void saveAll();
const tutorialSeen='hue.refinementTutorial.v1';
function showTutorial(){
 if(!session||active)return;
 $('settings').hidden=true;$('shade').hidden=true;
 const dialog=$('tutorial-dialog'),frame=$('tutorial-frame');if(!frame.getAttribute('src'))frame.setAttribute('src','./tutorial.html?embedded=1');
 if(typeof dialog.showModal==='function')dialog.showModal();else dialog.open=true;
 $('tutorial-close').focus();syncUndo();
}
function tutorialClosed(){try{localStorage.setItem(tutorialSeen,'seen');}catch{}syncUndo();$('help').focus();}
$('help').onclick=showTutorial;
$('tutorial-close').onclick=()=>{const dialog=$('tutorial-dialog');if(typeof dialog.close==='function')dialog.close();else{dialog.open=false;tutorialClosed();}};
$('tutorial-dialog').addEventListener('close',tutorialClosed);
$('home').onclick=async()=>{if(!ready()||active)return;busy=true;if(await saveAll())location.href='./';else busy=false;};
$('export').onclick=async()=>{if(!ready()||active)return;await saveAll();canvas.toBlob(blob=>{if(!blob)return;const a=document.createElement('a'),u=URL.createObjectURL(blob);a.href=u;a.download=record.name.replace(/[\\/:*?"<>|]/g,'_')+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);},'image/png');};
window.addEventListener('beforeunload',e=>{if(revision!==saved||saving){e.preventDefault();e.returnValue='';}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){cancelMark();touches.clear();gesture=null;void persist();}});
window.addEventListener('blur',()=>{cancelMark();touches.clear();gesture=null;});window.addEventListener('pagehide',()=>void persist());
new ResizeObserver(()=>{if(!active)fit();}).observe(stage);
async function open(){
 try{
  const id=new URL(location.href).searchParams.get('open');if(!id)throw Error('컬러링 작품에서 ‘선 더하기’를 눌러 시작하세요.');
  record=await getProject(id);if(!record?.snapshot)throw Error('저장된 작품을 찾지 못했습니다.');
  const alreadyRefined=!!record.refinement;
  session=new RefinementSession(record.snapshot,record.refinement||null);record={...record,refinement:undefined};
  if(record.referencePhoto instanceof Blob){const u=URL.createObjectURL(record.referencePhoto);try{const im=new Image();im.src=u;await im.decode();const c=document.createElement('canvas');c.width=session.w;c.height=session.h;c.getContext('2d').drawImage(im,0,0,c.width,c.height);session.referencePixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;$('brush').querySelector('[value=photo]').hidden=false;c.width=c.height=1;}catch(e){console.error(e);}finally{URL.revokeObjectURL(u);}}
  remember('color',record.id);workspaceShell?.refresh();canvas.width=session.w;canvas.height=session.h;canvas.hidden=false;$('empty').hidden=true;syncPass();syncMode();render();fit();
  if(!alreadyRefined)changed();else $('save-state').textContent='저장 완료';
  let seen=false;try{seen=localStorage.getItem(tutorialSeen)==='seen';}catch{}if(!seen)showTutorial();
 }catch(e){console.error(e);session=null;$('empty').textContent=e.message;for(const b of document.querySelectorAll('button'))b.disabled=true;$('home').disabled=false;$('home').onclick=()=>{location.href='./';};}
}
void open();if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(console.error);


paintTools=createPaintTools({get:()=>({kind:$('brush').value,color:$('color').value,end:$('end-color').value,size:brushSize,power:brushPower,photo:!!session?.referencePixels}),setKind:k=>{if(active||!session)return;$('brush').value=k;changeTool();},setColor:c=>{$('color').value=c;modeColors[mode]=c;drawSample();},setEnd:c=>{$('end-color').value=c;},setValue:(k,v)=>{if(k==='size')brushSize=v;else brushPower=v;syncAdjust();}});
const paintLaunch=document.createElement('button');paintLaunch.textContent='채색 도구';paintLaunch.onclick=()=>{if(ready()&&!active)paintTools.open();};$('brush').after(paintLaunch);$('brush').style.display='none';const oldSync=syncMode;syncMode=function(){oldSync();const toolName=$('brush').selectedOptions?.[0]?.textContent||'채색 도구';paintLaunch.textContent='채색 도구 · '+toolName;paintLaunch.hidden=mode!=='paint';$('adjust').hidden=mode==='paint';workspaceShell?.refresh();};paintLaunch.hidden=mode!=='paint';
workspaceShell=mountWorkspace({phase:'Refining',title:()=>record?.name||'',onGallery:async()=>{if(!ready()||active)return;busy=true;if(await saveAll())location.href='./gallery.html';else busy=false;},onExport:()=>{if(ready()&&!active){void showExport(canvas,record.name);void saveAll();}}});
