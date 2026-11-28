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
 tx.objectStore('meta').put(p.id,'active');await done;
}
export async function getProject(id){const db=await open();return request(db.transaction('projects').objectStore('projects').get(id));}
export async function getActive(){const db=await open();const id=await request(db.transaction('meta').objectStore('meta').get('active'));return id?getProject(id):null;}
export async function listProjects(){const db=await open();const rows=await request(db.transaction('index').objectStore('index').getAll());return rows.sort((a,b)=>b.updated-a.updated);}
export async function setActive(id){const db=await open(),tx=db.transaction('meta','readwrite'),done=complete(tx);tx.objectStore('meta').put(id,'active');await done;}
