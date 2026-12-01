import assert from 'node:assert/strict';
const maps={projects:new Map(),index:new Map(),meta:new Map()};
const clone=structuredClone;
function transaction(names){
 const changes=[],tx={error:null,aborted:false,objectStore(name){return {get(key){const r={};setTimeout(()=>{if(tx.aborted)return;r.result=clone(maps[name].get(key));r.onsuccess?.();setTimeout(commit,0);},0);return r;},put(value,key){changes.push(()=>maps[name].set(key??value.id,clone(value)));},delete(key){changes.push(()=>maps[name].delete(key));}};},abort(){tx.aborted=true;queueMicrotask(()=>tx.onabort?.());}};
 function commit(){if(tx.aborted)return;for(const f of changes)f();tx.aborted=true;tx.oncomplete?.();}
 return tx;
}
globalThis.indexedDB={open(){const r={};setTimeout(()=>{r.result={transaction,close(){}};r.onsuccess();},0);return r;}};
const {saveRefinement,saveProject}=await import('../storage.js');
const original={id:'cat',name:'고양이',updated:10,snapshot:{w:2,h:2,fill:new Uint8ClampedArray(16)},traceSourceId:'trace-original'};
maps.projects.set(original.id,clone(original));maps.index.set(original.id,{id:'cat',name:'고양이'});
for(let i=0;i<5;i++){const current=maps.projects.get('cat');await saveRefinement({...current,updated:11+i,refinement:{version:1,active:i%2}},current.updated);}
assert.equal(maps.projects.size,1);assert.equal(maps.index.size,1);assert.deepEqual(maps.projects.get('cat').snapshot,original.snapshot);assert.equal(maps.projects.get('cat').traceSourceId,'trace-original');
await assert.rejects(saveRefinement({...original,updated:100,refinement:{}},10),/다른 화면/);
assert.equal(maps.projects.get('cat').updated,15);
await assert.rejects(saveRefinement({...original,id:'missing',updated:100,refinement:{}},10),/원래 작품/);
assert.equal(maps.projects.size,1);
await assert.rejects(saveProject({...original,updated:200}),/이어 그리기/);
assert.equal(maps.projects.get('cat').updated,15);
console.log('PASS: five saves still one gallery row; original snapshot and trace link intact; stale tab and deleted project rejected without overwrite.');
