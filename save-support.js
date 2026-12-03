// Local diagnostics only. No photo, project name, drawing or server upload.
export function storageFailure(error){const e=error||new Error('저장 처리 실패');return {name:String(e.name||'Error'),message:String(e.message||'저장을 완료하지 못했습니다.').slice(0,500)};}
export function transactionDone(tx){
 return new Promise((resolve,reject)=>{let cause=null;tx.oncomplete=resolve;tx.onerror=e=>{cause=e?.target?.error||tx.error||cause;};tx.onabort=()=>reject(cause||tx.error||Object.assign(Error('저장 작업이 중단됐습니다.'),{name:'AbortError'}));});
}
export function createStorageConnection(name,version,upgrade){
 let current=null,opening=null;
 function clear(db){if(!db||current===db){current=null;opening=null;}}
 async function get(){
  if(current)return current;if(opening)return opening;
  opening=new Promise((resolve,reject)=>{
   const r=indexedDB.open(name,version);let expired=false,timer=null;
   r.onblocked=()=>{timer=setTimeout(()=>{expired=true;opening=null;reject(Object.assign(Error('다른 hue 창이 저장소를 사용 중입니다. PNG로 보관한 뒤 다른 창을 닫아 주세요.'),{name:'BlockedError'}));},8000);};
   r.onupgradeneeded=()=>upgrade?.(r.result,r.transaction);
   r.onerror=()=>{clearTimeout(timer);opening=null;reject(r.error||Error('저장소 연결 실패'));};
   r.onsuccess=()=>{clearTimeout(timer);const db=r.result;if(expired){db.close();return;}current=db;opening=null;db.onversionchange=()=>{clear(db);db.close();};db.onclose=()=>clear(db);resolve(db);};
  });
  return opening;
 }
 return {get,async run(operation){
  for(let attempt=0;;attempt++){
   let db;
   try{db=await get();return await operation(db);}
   catch(e){
    const {name,message}=storageFailure(e),retry=['InvalidStateError','AbortError','UnknownError'].includes(name)&&!/quota|disk.*full|space.*full/i.test(message);
    if(attempt||!retry)throw e;
    clear(db);try{db?.close();}catch{}
    await new Promise(resolve=>setTimeout(resolve,100));
   }
  }
 }};
}
export class SaveGuard{
 constructor({canvas,retry,context=()=>({}),temporary=false}){
  this.canvas=canvas;this.retry=retry;this.context=context;this.temporary=temporary;this.diagnostic=null;this.panel=null;
 }
 saved(){if(this.panel)this.panel.hidden=true;}
 failed(error,phase='write'){
  this.diagnostic={time:new Date().toISOString(),app:'1.5.0',phase,...storageFailure(error),...this.context()};
  try{localStorage.setItem('hue.lastSaveError',JSON.stringify(this.diagnostic));}catch{}
  if(!this.panel)this.build();
  const name=this.diagnostic.name,msg=this.diagnostic.message;
  this.message.textContent=name==='QuotaExceededError'?'저장 공간이 부족합니다. 먼저 PNG로 그림을 보관해 주세요.':name==='VersionError'?'PNG로 그림을 보관한 뒤 hue 창을 모두 닫고 다시 열어 주세요.':/다른 화면|이어 그리기|다른 hue 창/.test(msg)?msg:'저장하지 못했습니다. 화면을 닫기 전에 PNG로 그림을 보관해 주세요.';
  this.panel.hidden=false;
 }
 build(){
  const p=document.createElement('aside');p.setAttribute('role','alert');p.setAttribute('aria-label','저장 실패 · 그림 보호');
  p.style.cssText='position:fixed;z-index:100;left:8px;right:8px;bottom:8px;max-width:660px;margin:auto;padding:12px;background:#fff7ed;color:#773d24;border:1px solid #cf9e79;border-radius:12px;box-shadow:0 4px 20px #0003;font:14px/1.45 -apple-system,BlinkMacSystemFont,sans-serif';
  const title=document.createElement('strong');title.textContent='저장 실패 · 그림을 먼저 보호해 주세요';
  this.message=document.createElement('div');this.message.style.margin='5px 0 8px';
  const row=document.createElement('div');row.style.cssText='display:flex;gap:6px;flex-wrap:wrap';
  const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='font:inherit;padding:8px 10px;min-height:38px;border:1px solid #d8b99b;border-radius:8px;background:white;color:#773d24';b.onclick=fn;row.append(b);return b;};
  button('PNG로 그림 보관',()=>this.backup());
  const again=button('저장 다시 시도',async()=>{again.disabled=true;try{if(await this.retry())this.saved();}catch(e){this.failed(e);}finally{again.disabled=false;}});
  button('오류 정보',()=>{if(this.diagnostic)window.prompt('원인 확인용 정보입니다. 그림과 사진은 포함되지 않습니다.',JSON.stringify(this.diagnostic,null,2));});
  p.append(title,this.message,row);document.body.append(p);this.panel=p;
 }
 backup(){
  let c;try{c=this.canvas();if(!c?.width||!c?.height)throw Error('그림이 아직 준비되지 않았습니다.');
   c.toBlob(blob=>{
    if(this.temporary){c.width=c.height=1;}
    if(!blob){this.message.textContent='이미지를 만들지 못했습니다. 지금 화면을 캡처해 보관하고 창을 유지해 주세요.';return;}
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='hue-emergency-'+Date.now()+'.png';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
    this.message.textContent='PNG 보관을 요청했습니다. 파일 또는 공유 화면에서 저장을 완료해 주세요. 편집 내용 저장은 아직 실패 상태입니다.';
   },'image/png');
  }catch(e){if(this.temporary&&c){c.width=c.height=1;}this.message.textContent='PNG를 만들지 못했습니다. 지금 화면을 캡처해 보관하고 창을 유지해 주세요.';}
 }
}

