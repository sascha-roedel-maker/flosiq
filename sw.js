/* FLORESQ app shell: network-first, same-origin static resources only.
   Never intercept API/auth requests or store business responses here. */
const CACHE = "floresq-shell-2026-12-24-v1";
const scope = new URL(self.registration.scope);
const allowed = new Set(["index.html","manifest.webmanifest","apple-touch-icon.png","icon-192.png","icon-512.png","multisite-config.js","multisite-context.js","multisite-api.js","standorte.html","standorte.js","standorte.css"]);
self.addEventListener("install", event => event.waitUntil(caches.open(CACHE).then(async cache => {
  // Only install assets that exist. The network remains the normal path.
  for (const path of ["index.html","manifest.webmanifest","icon-192.png","icon-512.png"]) {
    try {const response=await fetch(new URL(path,scope),{cache:"reload"});if(response.ok)await cache.put(new URL(path,scope),response);} catch {}
  }
})));
self.addEventListener("activate", event => event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith("floresq-shell-")&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
  const request=event.request,url=new URL(request.url);
  if(request.method!=="GET"||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
  const path=url.pathname.slice(scope.pathname.length)||"index.html";
  if(!allowed.has(path))return;
  // Site-mode and portal MUST validate membership online; never restore a
  // supposedly authenticated application from this cache following a logout.
  if(url.searchParams.has("site")||path==="standorte.html"||path==="multisite-config.js")return;
  const key=new URL(path,scope);
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try {const response=await fetch(request);if(response.ok&&response.type==="basic")await cache.put(key,response.clone());return response;}
    catch(error){const fallback=await cache.match(key);if(fallback)return fallback;throw error;}
  })());
});
