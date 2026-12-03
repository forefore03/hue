// hue. v1.5.0 — application shell only; personal artwork stays in local storage.
const CACHE='hue-shell-v1.5.0-r3',PREFIX='hue-shell-';
const url=p=>new URL(p,self.registration.scope).href;
const SHELL=['./color-options.js?v=1.5.0','./gallery.html','./gallery.js?v=1.5.0','./workspace-ui.js?v=1.5.0','./workspace.css?v=1.5.0','./paint-tools.js?v=1.5.0','./artwork-renderer.js?v=1.5.0','./save-support.js?v=1.4.1','./tutorial.html','./tutorial-assets/cat-1.webp','./tutorial-assets/cat-2.webp','./tutorial-assets/cat-3.webp','./tutorial-assets/cat-4.webp','./tutorial-assets/cat-5.webp','./tutorial-assets/cat-6.webp','./studio.html','./studio.js?v=1.5.0','./refinement-engine.js?v=1.4.1','./gestures.js?v=1.4.1','./index.html','./tracing.html','./trace-engine.js?v=1.4.2','./trace-storage.js?v=1.1.8','./guide.html','./engine.js?v=1.4.1','./storage.js?v=1.1.10','./sample.png','./manifest.webmanifest','./apple-touch-icon.png?v=1','./icon-192.svg','./icon-512.svg'].map(url);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);await cache.addAll(SHELL.map(p=>new Request(p,{cache:'reload'})));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==CACHE)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url),scope=new URL(self.registration.scope);
 if(r.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 const page=['index.html','tracing.html','studio.html','gallery.html','tutorial.html','guide.html'].find(p=>u.pathname===new URL(p,scope).pathname)||(u.pathname===scope.pathname?'index.html':null);
 if(r.mode==='navigate'&&page){
  event.respondWith((async()=>{try{const response=await fetch(r);if(response.ok)return response;}catch{}const cached=await caches.match(url('./'+page),{cacheName:CACHE});return cached||Response.error();})());return;
 }
 if(SHELL.includes(r.url))event.respondWith((async()=>{const cached=await caches.match(r,{cacheName:CACHE});return cached||fetch(r);})());
});

