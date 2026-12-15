/* 青雲問道本機模組快取。
 * 每次導覽只向同源站台檢查 module-versions.json；版本相同直接使用 CacheStorage。
 * 版本不同只重新取得被修改的檔案，不攔截 Firebase、API 或其他使用者資料。
 */
'use strict';

const SCOPE = self.registration.scope;
const MANIFEST_URL = new URL('module-versions.json', SCOPE).href;
const STATIC_CACHE = 'xiuxian-static-versioned-v1';
// 舊版根頁面與新比例外框不可共用文件快取鍵，避免內框再次載入外框。
const DOCUMENT_CACHE = 'xiuxian-stage-documents-v1';
const META_CACHE = 'xiuxian-static-meta-v1';
const ITEM_IMAGE_CACHE = 'xiuxian-item-images-v1';
const ITEM_IMAGE_CACHE_MAX = 400;
const KEY = '__xiuxian_asset_sha';
const TRAINING_ASSET_REVISION = 'weapon-order-geometry-v12';
const trainingAssets = new Set(['cultivation/manual-training-page.js','cultivation/manual-library-view.js','cultivation/manual-rules.js','styles/manual-training-art.css','main.js']);
let currentManifest = null;
let manifestCheck = null;
const pendingAssets = new Map();
const stalePaths = new Set();

function relativePath(url) {
  const resource = new URL(url);
  const base = new URL(SCOPE);
  if (resource.origin !== base.origin || !resource.pathname.startsWith(base.pathname)) return null;
  try { return decodeURI(resource.pathname.slice(base.pathname.length)) || 'index.html'; }
  catch (_) { return null; }
}

function validManifest(raw) {
  return raw && raw.schema === 1 && raw.files && typeof raw.files === 'object' &&
    !Array.isArray(raw.files) && typeof raw.build === 'string' &&
    Object.keys(raw.files).every(path => typeof raw.files[path] === 'string' && /^[a-f0-9]{40}$/.test(raw.files[path]) &&
      !path.startsWith('/') && !path.split('/').includes('..'));
}

async function readStoredManifest() {
  const meta = await caches.open(META_CACHE);
  const saved = await meta.match(MANIFEST_URL);
  if (!saved) return null;
  try {
    const json = await saved.json();
    return validManifest(json) ? json : null;
  } catch (_) { return null; }
}

async function loadManifest(checkNetwork = false) {
  if (manifestCheck) return manifestCheck;
  if (!checkNetwork && currentManifest) return currentManifest;

  manifestCheck = (async () => {
    if (checkNetwork || !currentManifest) {
      try {
        // no-store 保證版本檢查不會被 HTTP 快取吃掉，亦不會動到 Firestore。
        const response = await fetch(MANIFEST_URL, { cache: 'no-store' });
        if (response.ok) {
          const candidate = await response.json();
          if (validManifest(candidate)) {
            const meta = await caches.open(META_CACHE);
            await meta.put(MANIFEST_URL, new Response(JSON.stringify(candidate), {
              headers: { 'Content-Type': 'application/json' }
            }));
            const previous=currentManifest||await readStoredManifest();
            if(previous)for(const [path,sha] of Object.entries(previous.files))if(candidate.files[path]!==sha)stalePaths.add(path);
            currentManifest = candidate;
          }
        }
      } catch (_) { /* 離線時保留最後已下載的版本 */ }
    }
    if (!currentManifest) currentManifest = await readStoredManifest();
    return currentManifest;
  })();

  try { return await manifestCheck; }
  finally { manifestCheck = null; }
}

function cacheKey(path, version) {
  const key = new URL(path, SCOPE);
  key.search = '';
  key.searchParams.set(KEY, version);
  if (trainingAssets.has(path)) key.searchParams.set('__training_revision', TRAINING_ASSET_REVISION);
  return key.href;
}

async function serveStatic(request, path, manifest) {
  const version = manifest?.files?.[path];
  if (!version) return fetch(request);
  const storage = await caches.open(/\.html$/.test(path) ? DOCUMENT_CACHE : STATIC_CACHE);
  const key = cacheKey(path, version);
  const saved = await storage.match(key);
  if (saved) return saved;

  const pendingKey = path + ':' + version;
  if (!pendingAssets.has(pendingKey)) {
    const pending = (async () => {
      // 已知版本不同時，讀取原始同源 URL 並略過舊 HTTP 快取。
      const networkPath = path === 'index.html' && manifest?.files?.['stage.html'] ? 'app.html' : path;
      const network = await fetch(new URL(networkPath, SCOPE).href, { cache: 'no-store' });
      if (!network.ok || network.type === 'opaque') throw new Error('Static asset unavailable: ' + path);
      try{
        await storage.put(key, network.clone());
        if(stalePaths.has(path)&&currentManifest?.files?.[path]===version){
          const canonical=new URL(key);
          for(const old of await storage.keys()){
            const url=new URL(typeof old==='string'?old:old.url);
            if(url.origin===canonical.origin&&url.pathname===canonical.pathname&&url.searchParams.has(KEY)&&url.href!==key)await storage.delete(old);
          }
          stalePaths.delete(path);
        }
      }catch(_){/* quota/cache failures must not trigger another download */}
      return network;
    })();
    pendingAssets.set(pendingKey, pending);
    pending.finally(() => pendingAssets.delete(pendingKey)).catch(() => {});
  }
  try { return (await pendingAssets.get(pendingKey)).clone(); }
  catch (_) {
    // 更新中斷時，不把錯誤頁當成 JS/JSON 存入快取；舊版本保留供下次重試。
    return fetch(request);
  }
}

function isGeneratedItemImage(request) {
  if (request?.method !== 'GET' || request?.destination !== 'image') return false;
  try {
    const url = new URL(request.url);
    return url.pathname.split('/').includes('generated-items');
  } catch (_) {
    return false;
  }
}

async function trimItemImageCache() {
  const storage = await caches.open(ITEM_IMAGE_CACHE);
  if (typeof storage.keys !== 'function' || typeof storage.delete !== 'function') return;
  const keys = await storage.keys();
  const overflow = keys.length - ITEM_IMAGE_CACHE_MAX;
  for (let index = 0; index < overflow; index += 1) {
    await storage.delete(keys[index]);
  }
}

async function serveGeneratedItemImage(request) {
  const storage = await caches.open(ITEM_IMAGE_CACHE);
  const saved = await storage.match(request);
  if (saved) return saved;

  const network = await fetch(request);
  if (network.ok || network.type === 'opaque') {
    await storage.put(request, network.clone());
    trimItemImageCache().catch(() => {});
  }
  return network;
}

// Explicit, bounded intent-only warmup. All actual JS/CSS requests are
// cached on first use by serveStatic; never scan the full manifest for prefetch.
const PREFETCH_CONTEXTS = Object.freeze({
  tower: Object.freeze(['styles/tower-floor-menu.css']),
  trial: Object.freeze([
    'styles/tactical-combat.css',
    'styles/tactical-quarter-controls.css',
    'styles/tactical-quarter-weapons.css'
  ]),
  manuals: Object.freeze([
    'styles/manual-training.css','styles/manual-training-hero.css',
    'styles/manual-training-loadout.css','styles/manual-training-library.css',
    'styles/manual-training-weapons.css'
  ]),
  dungeon: Object.freeze([
    'styles/dungeon-map-view.css','styles/dungeon-trial-boss.css',
    'styles/dungeon-trial-wheel.css'
  ])
});
async function precacheContext(context) {
  if (!Object.prototype.hasOwnProperty.call(PREFETCH_CONTEXTS,context)) return;
  const manifest = await loadManifest(false);
  if (!manifest) return;
  const resources = PREFETCH_CONTEXTS[context]
    .filter(path=>manifest.files[path]&&/\.(?:js|mjs|css)$/.test(path));
  let cursor=0;
  const runners=Array.from({length:Math.min(2,resources.length)},async()=>{
    while(cursor<resources.length){
      const path=resources[cursor++];
      try{await serveStatic(new Request(new URL(path,SCOPE)),path,manifest);}
      catch(_){/* Optional warmup never blocks the page. */}
    }
  });
  await Promise.all(runners);
}

self.addEventListener('install', event => {
  // 不阻塞首次遊戲載入；主要模組會在遊戲腳本完成後低併發預先快取。
  event.waitUntil(loadManifest(true).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('message', event => {
  if (event.data?.type === 'XIUXIAN_PREFETCH_CONTEXT')
    event.waitUntil(precacheContext(event.data?.context));
  // Older pages still sending XIUXIAN_PREFETCH_MODULES must NOT trigger a
  // repository-wide download. Navigation and on-demand requests are cached.
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  if (isGeneratedItemImage(event.request)) {
    event.respondWith(serveGeneratedItemImage(event.request));
    return;
  }

  const path = relativePath(event.request.url);
  if (!path || path === 'module-versions.json' || path === 'sw.js') return;
  // Safari media playback sends byte ranges; leave those requests to the origin
  // rather than returning a cached 200 response in place of the required 206.
  if(path==='assets/audio/title-bgm.mp3'&&event.request.headers?.has('Range'))return;
  if (event.request.mode === 'navigate') {
    // 頁面導覽時只核對小型版本表；獨立演武頁也必須更新，避免 HTML 與特效模組版本不一致。
    if (!['index.html','app.html','stage.html','skill-simulator.html','stage2-simulator.html','trial-moyuan.html','trial-shen.html'].includes(path)) return;
    event.respondWith((async () => {
      const manifest = await loadManifest(true);
      const documentPath = path === 'app.html' ? 'index.html'
        : path === 'index.html' && manifest?.files?.['stage.html'] ? 'stage.html' : path;
      return serveStatic(event.request, documentPath, manifest);
    })());
    return;
  }
  event.respondWith((async () => {
    const manifest = await loadManifest(path === 'cultivation/manual-training-page.js');
    if (!manifest?.files?.[path]) return fetch(event.request);
    return serveStatic(event.request, path, manifest);
  })());
});
