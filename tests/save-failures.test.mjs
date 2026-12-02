import assert from 'node:assert/strict';
const maps={projects:new Map(),photos:new Map(),index:new Map(),meta:new Map()},connections=[];let opens=0,attempts=0,fault='',puts=0;
const error=name=>Object.assign(Error(name),{name});
function transaction(){
 attempts++;if(fault==='closed-once'){fault='';throw error('InvalidStateError');}
 const changes=[],tx={error:null,aborted:false,objectStore(name){return{get(key){const r={};setTimeout(()=>{if(tx.aborted)return;r.result=structuredClone(maps[name].get(key));r.onsuccess?.();setTimeout(commit,0);},0);return r;},put(value,key){
  puts++;if(fault==='clone'){throw error('DataCloneError');}
  if(fault==='quota'){const e=error('QuotaExceededError');tx.error=e;setTimeout(()=>{if(tx.aborted)return;tx.onerror?.({target:{error:e}});tx.abort();},0);return{};}
  if(fault==='abort-once'){fault='';tx.error=error('AbortError');setTimeout(()=>tx.abort(),0);return{};}
  changes.push(()=>maps[name].set(key??value.id,structuredClone(value)));setTimeout(commit,0);return{};
 }};},abort(){if(tx.aborted)return;tx.aborted=true;queueMicrotask(()=>tx.onabort?.());}};
 function commit(){if(tx.aborted)return;for(const f of changes)f();tx.oncomplete?.();tx.aborted=true;}
 return tx;
}
globalThis.indexedDB={open(){opens++;const r={};setTimeout(()=>{const db={transaction,close(){this.closed=true;},closed:false};connections.push(db);r.result=db;r.onsuccess();},0);return r;}};
const {saveProject,getProject,saveRefinement}=await import('../storage.js');
const original={id:'cat',name:'cat',updated:1,snapshot:{w:2,h:2,fill:new Uint8ClampedArray(16)}};
maps.projects.set('cat',structuredClone(original));maps.index.set('cat',{id:'cat',updated:1});
fault='closed-once';await saveProject({...original,updated:2});assert.equal(maps.projects.get('cat').updated,2);assert.equal(opens,2,'reopens after InvalidState');
connections.at(-1).onclose();await getProject('cat');assert.equal(opens,3,'abnormal close invalidates cached connection');
const before=structuredClone(maps.projects.get('cat'));fault='quota';const quotaAttempts=attempts;
await assert.rejects(saveProject({...original,updated:3}),{name:'QuotaExceededError'});assert.equal(attempts-quotaAttempts,1,'quota must not retry');assert.deepEqual(maps.projects.get('cat'),before,'failed transaction keeps previous save');
fault='clone';await assert.rejects(saveProject({...original,updated:3}),{name:'DataCloneError'});assert.deepEqual(maps.projects.get('cat'),before);
fault='abort-once';await saveProject({...original,updated:4});assert.equal(maps.projects.get('cat').updated,4,'aborted save retried atomically');
fault='';await assert.rejects(saveRefinement({...original,updated:5,refinement:{}},1),/다른 화면/);assert.equal(maps.projects.get('cat').updated,4,'conflict is never forced');
const {saveTrace}=await import('../trace-storage.js');
const trace={id:'trace',name:'trace',updated:1,document:{layers:[]}},photo=new Blob(['working JPEG'],{type:'image/jpeg'});
await saveTrace(trace,photo);assert.equal(await maps.photos.get('trace').blob.text(),'working JPEG');
fault='quota';await assert.rejects(saveTrace({...trace,updated:2},null),{name:'QuotaExceededError'});assert.equal(maps.projects.get('trace').updated,1);assert.equal(await maps.photos.get('trace').blob.text(),'working JPEG');fault='';
const {SaveGuard}=await import('../save-support.js');
const preferences=new Map(),nodes=[];globalThis.localStorage={setItem:(k,v)=>preferences.set(k,v)};
class Element{
 constructor(){this.style={};this.children=[];this.hidden=false;this.disabled=false;this.textContent='';}
 setAttribute(){}append(...e){this.children.push(...e);}remove(){}click(){this.onclick?.();}
}
globalThis.document={body:{append(...n){nodes.push(...n);}},createElement:()=>new Element()};globalThis.window={prompt(){}};
const timers=globalThis.setTimeout;globalThis.setTimeout=(f,ms)=>ms>1000?0:timers(f,ms);
const guard=new SaveGuard({canvas:()=>({width:2,height:2,toBlob:cb=>cb(new Blob(['PNG'],{type:'image/png'}))}),retry:async()=>true,context:()=>({screen:'coloring',width:2,height:2})});
guard.failed(error('QuotaExceededError'));assert(!guard.panel.hidden);assert(guard.message.textContent.includes('공간'));assert(preferences.has('hue.lastSaveError'));
const detail=JSON.parse(preferences.get('hue.lastSaveError'));assert.equal(detail.name,'QuotaExceededError');assert(!('snapshot' in detail));assert(!('photo' in detail));
guard.backup();assert(guard.message.textContent.includes('편집 내용 저장은 아직 실패'),'PNG download must not claim project saved');
guard.saved();assert(guard.panel.hidden);
console.log('PASS: reconnect once on closed/aborted transaction, auto-close recovery, quota/clone cause preserved with last save intact, no forced conflict overwrite, visible failure panel, local text-only diagnostics, PNG fallback and honest saved-state.');
