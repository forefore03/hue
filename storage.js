// Local-only project storage. A single transaction stores content, list entry and last-opened ID.
const DB='hue-projects',VERSION=1;
let opening;
function open(){
 if(!opening)opening=new Promise((resolve,reject)=>{
  const r=indexedDB.open(DB,VERSION);
  r.onupgradeneeded=()=>{const db=r.result;db.createObjectStore('projects',{keyPath:'id'});db.createObjectStore('index',{keyPath:'id'});db.createObjectStore('meta');};
  r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>{db.close();opening=null;};resolve(db);};
  r.onerror=()=>reject(r.error);
 }).catch(e=>{opening=null;throw e;});
 return opening;
}
function request(r){return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function complete(tx){return new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Storage aborted'));});}
export async function saveProject(p){
 const db=await open(),tx=db.transaction(['projects','index','meta'],'readwrite'),done=complete(tx);
 tx.objectStore('projects').put(p);
 tx.objectStore('index').put({id:p.id,name:p.name,updated:p.updated,w:p.snapshot.w,h:p.snapshot.h});
 tx.objectStore('meta').put(p.id,'active');tx.objectStore('meta').put(true,'initialized');await done;
}
export async function getProject(id){const db=await open();return request(db.transaction('projects').objectStore('projects').get(id));}
export async function getActive(){const db=await open();const id=await request(db.transaction('meta').objectStore('meta').get('active'));return id?getProject(id):null;}
export async function listProjects(){const db=await open();const rows=await request(db.transaction('index').objectStore('index').getAll());return rows.sort((a,b)=>b.updated-a.updated);}
export async function setActive(id){const db=await open(),tx=db.transaction('meta','readwrite'),done=complete(tx);tx.objectStore('meta').put(id,'active');await done;}

export async function renameProject(id,name){
 const db=await open(),tx=db.transaction(['projects','index'],'readwrite'),done=complete(tx);
 const ps=tx.objectStore('projects'),idx=tx.objectStore('index'),r=ps.get(id);
 r.onsuccess=()=>{const p=r.result;if(!p){tx.abort();return;}p.name=name;ps.put(p);idx.put({id:p.id,name:p.name,updated:p.updated,w:p.snapshot.w,h:p.snapshot.h});};
 await done;
}
export async function deleteProject(id){
 const db=await open(),tx=db.transaction(['projects','index','meta'],'readwrite'),done=complete(tx);
 tx.objectStore('projects').delete(id);tx.objectStore('index').delete(id);
 const meta=tx.objectStore('meta'),r=meta.get('active');
 r.onsuccess=()=>{if(r.result===id)meta.delete('active');};
 meta.put(true,'initialized');await done;
}
export async function wasInitialized(){const db=await open();return Boolean(await request(db.transaction('meta').objectStore('meta').get('initialized')));}

// Single in-flight transfer slot; the saved tracing document is never modified.
// New sends replace only the pending copy, not any saved coloring project.
export async function stageTraceTransfer(p){
 const db=await open(),tx=db.transaction('meta','readwrite'),done=complete(tx);tx.objectStore('meta').put(p,'trace-transfer');await done;
}
export async function getTraceTransfer(id){
 const db=await open(),p=await request(db.transaction('meta').objectStore('meta').get('trace-transfer'));return p?.id===id?p:null;
}
export async function finishTraceTransfer(id){
 const db=await open(),tx=db.transaction('meta','readwrite'),done=complete(tx),s=tx.objectStore('meta'),r=s.get('trace-transfer');r.onsuccess=()=>{if(r.result?.id===id)s.delete('trace-transfer');};await done;
}
