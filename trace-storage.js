// Tracing projects are local to this browser. Photos are written once, separately from strokes.
import {createStorageConnection,transactionDone} from './save-support.js?v=1.4.1';
const connection=createStorageConnection('hue-tracing',1,db=>{for(const name of ['projects','photos','index'])if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:'id'});});
const open=()=>connection.get();
const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
const complete=transactionDone;
// Gallery reads the drawing document without decoding or loading the photo store.
export async function getTraceDocument(id){const db=await open();return req(db.transaction('projects').objectStore('projects').get(id));}
export async function saveTrace(p,photo){return connection.run(async db=>{const tx=db.transaction(['projects','photos','index'],'readwrite'),done=complete(tx);try{tx.objectStore('projects').put(p);if(photo)tx.objectStore('photos').put({id:p.id,blob:photo});tx.objectStore('index').put({id:p.id,name:p.name,updated:p.updated,thumbnail:p.thumbnail,layerCount:p.document.layers.length});}catch(e){tx.abort();await done.catch(()=>{});throw e;}await done;});}
export async function getTrace(id){const db=await open(),tx=db.transaction(['projects','photos'],'readonly');const [p,photo]=await Promise.all([req(tx.objectStore('projects').get(id)),req(tx.objectStore('photos').get(id))]);if(!p||!photo?.blob)throw Error('작품 또는 참조 사진이 없습니다.');return{project:p,photo:photo.blob};}
export async function listTraces(){const db=await open();const list=await req(db.transaction('index').objectStore('index').getAll());return list.sort((a,b)=>b.updated-a.updated);}
export async function renameTrace(id,name){const db=await open(),tx=db.transaction(['projects','index'],'readwrite'),done=complete(tx),ps=tx.objectStore('projects'),idx=tx.objectStore('index'),r=ps.get(id);r.onsuccess=()=>{const p=r.result;if(!p){tx.abort();return;}p.name=name;ps.put(p);idx.put({id:p.id,name,updated:p.updated,thumbnail:p.thumbnail,layerCount:p.document.layers.length});};await done;}
export async function deleteTrace(id){const db=await open(),tx=db.transaction(['projects','photos','index'],'readwrite'),done=complete(tx);for(const s of ['projects','photos','index'])tx.objectStore(s).delete(id);await done;}

