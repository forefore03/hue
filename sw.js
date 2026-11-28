// hue. v1.0 — versioned offline application shell, never caches personal artwork.
const CACHE='hue-shell-v1.0.0',PREFIX='hue-shell-';
const url=p=>new URL(p,self.registration.scope).href;
const SHELL=['./index.html','./engine.js?v=0.2.10','./storage.js?v=0.2.3','./sample.png','./manifest.webmanifest','./apple-touch-icon.png?v=1','./icon-192.svg','./icon-512.svg'].map(url);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(SHELL.map(p=>new Request(p,{cache:'reload'})));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==CACHE)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url),scope=new URL(self.registration.scope);
 if(r.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 if(r.mode==='navigate'&&(u.pathname===scope.pathname||u.pathname===new URL('index.html',scope).pathname)){
  event.respondWith((async()=>{try{const response=await fetch(r);if(response.ok)return response;}catch{}const cached=await caches.match(url('./index.html'),{cacheName:CACHE});return cached||Response.error();})());return;
 }
 if(SHELL.includes(r.url))event.respondWith((async()=>{const cached=await caches.match(r,{cacheName:CACHE});return cached||fetch(r);})());
});