const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join, relative, extname } = require('node:path');
const { createHash } = require('node:crypto');
const vm = require('node:vm');

const root = join(__dirname, '..', 'public');
const read = path => readFileSync(join(root, path), 'utf8');
const manifest = JSON.parse(read('module-versions.json'));
const worker = read('sw.js');
const index = read('index.html');
const main = read('main.js');

test('every local static resource has an up-to-date independent version', () => {
  const extensions = new Set(['.html', '.js', '.mjs', '.css', '.json', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.mp3']);
  const found = {};
  const walk = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const absolute = join(dir, entry.name);
      if (entry.isDirectory()) { walk(absolute); continue; }
      if (!entry.isFile() || (extname(absolute) && !extensions.has(extname(absolute).toLowerCase()))) continue;
      const name = relative(root, absolute).split('\\').join('/');
      if (name === 'sw.js' || name === 'module-versions.json') continue;
      const content = readFileSync(absolute);
      found[name] = createHash('sha1').update(Buffer.from('blob ' + content.length + '\0')).update(content).digest('hex');
    }
  };
  walk(root);
  assert.equal(manifest.schema, 1);
  assert.deepEqual(manifest.files, found, 'Run npm run build:module-versions after editing a local asset');
  assert.equal(manifest.build, found['index.html']);
  assert.ok(Object.keys(found).length >= 150);
});

test('service worker installs early but only preloads explicit page-intent CSS',()=>{
  assert.match(index, /navigator\.serviceWorker\.register\('\.\/sw\.js'/);
  assert.match(index, /prefetchXiuxianContext/);
  assert.match(index, /XIUXIAN_PREFETCH_CONTEXT/);
  assert.doesNotMatch(index, /XIUXIAN_PREFETCH_MODULES/);
  const featureBuild=main.match(/XIUXIAN_FEATURE_BUILD = '([^']+)'/)?.[1];
  assert.ok(featureBuild);
  // Entry-shell versioning is separate from the optional gameplay module build.
  const entryBuild=index.match(/src="main\.js\?v=([^"]+)"/)?.[1];
  assert.ok(entryBuild);
  assert.ok(main.includes("./main-legacy.js?v="+entryBuild));
  const legacy=read('main-legacy.js');
  const titleBuild=legacy.match(/title-screen\/title-screen\.js\?v=([^'"]+)/)?.[1];
  assert.ok(titleBuild);
  assert.ok(index.includes("styles/title-screen.css?v="+titleBuild));
  assert.ok(index.includes("cultivation/title-screen/title-screen.js?v="+titleBuild));
  assert.match(worker, /PREFETCH_CONTEXTS/);
  assert.match(worker, /precacheContext\(event\.data\?\.context\)/);
  assert.doesNotMatch(worker, /Object\.keys\(manifest\.files\)\.filter/);
  assert.doesNotMatch(worker, /firestore\.googleapis\.com|runTransaction|users\/\$\{/);
});

function mockWorker() {
  const events = new Map();
  const cacheStores = new Map();
  const networkCalls = [];
  const scope = 'https://example.github.io/chjhsQAfighting/';
  const versions = {
    schema: 1, build: 'f'.repeat(40),
    files: { 'index.html': 'a'.repeat(40), 'main.js': 'b'.repeat(40),
      'style.css': 'c'.repeat(40),'assets/portrait.png': 'd'.repeat(40),
      'skill-simulator.html':'6'.repeat(40),'cultivation/skill-simulator.js':'7'.repeat(40),'cultivation/weapon-effects.js':'8'.repeat(40),'cultivation/tactical-renderer.js':'9'.repeat(40),
      'styles/tactical-combat.css':'1'.repeat(40),
      'styles/tactical-quarter-controls.css':'2'.repeat(40),
      'styles/tactical-quarter-weapons.css':'3'.repeat(40),
      'styles/manual-training.css':'4'.repeat(40),
      'cultivation/unrelated-admin.js':'5'.repeat(40) }
  };
  let offline = false;
  const caches = {
    async open(name) {
      if (!cacheStores.has(name)) cacheStores.set(name, new Map());
      const store = cacheStores.get(name);
      const normalizeKey = key => typeof key === 'string' ? key : (key?.url || String(key));
      return {
        async match(key) { return store.get(normalizeKey(key))?.clone() || undefined; },
        async put(key, response) { store.set(normalizeKey(key), response.clone()); },
        async keys() { return [...store.keys()]; },
        async delete(key) { return store.delete(normalizeKey(key)); }
      };
    }
  };
  async function fetch(request, options = {}) {
    if (offline) throw new Error('offline');
    const uri = new URL(typeof request === 'string' ? request : request.url);
    const base = new URL(scope);
    const path = uri.origin === base.origin && uri.pathname.startsWith(base.pathname)
      ? uri.pathname.slice(base.pathname.length)
      : uri.pathname.replace(/^\/+/, '');
    networkCalls.push({ path, url: uri.href, options });
    if (uri.pathname.endsWith('/module-versions.json')) return new Response(JSON.stringify(versions), { status:200 });
    if (path === 'app.html') return new Response('file:index.html',{status:200});
    if ((path === '' || path === 'index.html') && versions.files['stage.html']) return new Response('file:stage.html',{status:200});
    return new Response('file:' + path, { status:200 });
  }
  const self = {
    registration: { scope },
    addEventListener(type, callback) { events.set(type, callback); },
    skipWaiting: async () => {},
    clients: { claim: async () => {} }
  };
  vm.runInNewContext(worker, { self, caches, fetch, URL, Request, Response, Map, console });
  async function resource(name, mode = 'cors') {
    const event = {
      request: { url: new URL(name, scope).href, method:'GET', mode },
      respondWith(p) { this.result = p; }
    };
    events.get('fetch')(event);
    assert.ok(event.result, 'versioned local asset should be intercepted');
    return (await event.result).text();
  }
  async function imageResource(url) {
    const event = {
      request: { url, method:'GET', mode:'no-cors', destination:'image' },
      respondWith(p) { this.result = p; }
    };
    events.get('fetch')(event);
    assert.ok(event.result, 'generated item image should be intercepted');
    return (await event.result).text();
  }
  async function message(type,context){
    let job;
    events.get('message')({data:{type,context},waitUntil(p){job=p;}});
    if(job)await job;
  }
  return { events, scope, versions, networkCalls, resource, imageResource,
    message,setOffline(v) { offline = v; },
    async seedLegacyDocument(path,body) {
      const key=new URL(path,scope);key.searchParams.set('__xiuxian_asset_sha',versions.files[path]);
      await (await caches.open('xiuxian-static-versioned-v1')).put(key.href,new Response(body));
    }
  };
}

test('cached version is reused without another asset download, even with a changed query string', async () => {
  const sw = mockWorker();
  assert.equal(await sw.resource('main.js?v=old'), 'file:main.js');
  assert.equal(await sw.resource('main.js?v=new'), 'file:main.js');
  assert.equal(sw.networkCalls.filter(x => x.path === 'main.js').length, 1);
  assert.equal(sw.networkCalls.filter(x => x.path === 'module-versions.json').length, 1);
});

test('navigation checks only the lightweight manifest and changed assets update independently', async () => {
  const sw = mockWorker();
  await sw.resource('main.js');
  await sw.resource('style.css');
  sw.versions.files['main.js'] = 'e'.repeat(40);
  assert.equal(await sw.resource('index.html', 'navigate'), 'file:index.html');
  await sw.resource('style.css');
  await sw.resource('main.js');
  assert.equal(sw.networkCalls.filter(x => x.path === 'style.css').length, 1);
  assert.equal(sw.networkCalls.filter(x => x.path === 'main.js').length, 2);
  assert.equal(sw.networkCalls.filter(x => x.path === 'module-versions.json').length, 2);
});

test('offline navigation uses the previous manifest and local code', async () => {
  const sw = mockWorker();
  await sw.resource('index.html', 'navigate');
  await sw.resource('main.js');
  sw.setOffline(true);
  assert.equal(await sw.resource('index.html', 'navigate'), 'file:index.html');
  assert.equal(await sw.resource('main.js'), 'file:main.js');
});

test('stage and app navigation never reuse the same HTML cache, including an old worker upgrade',async()=>{
  const sw=mockWorker();sw.versions.files['stage.html']='e'.repeat(40);
  await sw.seedLegacyDocument('index.html','file:stage.html');
  assert.equal(await sw.resource('index.html','navigate'),'file:stage.html');
  assert.equal(await sw.resource('app.html','navigate'),'file:index.html');
  sw.setOffline(true);
  assert.equal(await sw.resource('index.html','navigate'),'file:stage.html');
  assert.equal(await sw.resource('app.html','navigate'),'file:index.html');
});

test('generated R2 item images are cache-first and remain available offline', async () => {
  const sw = mockWorker();
  const imageUrl = 'https://pub-example.r2.dev/generated-items/artifacts/seven-treasure-ruler/icon.jpg';
  assert.equal(
    await sw.imageResource(imageUrl),
    'file:generated-items/artifacts/seven-treasure-ruler/icon.jpg'
  );
  assert.equal(
    await sw.imageResource(imageUrl),
    'file:generated-items/artifacts/seven-treasure-ruler/icon.jpg'
  );
  assert.equal(sw.networkCalls.filter(x => x.url === imageUrl).length, 1);
  sw.setOffline(true);
  assert.equal(
    await sw.imageResource(imageUrl),
    'file:generated-items/artifacts/seven-treasure-ruler/icon.jpg'
  );
});

test('item image cache is isolated and bounded', () => {
  assert.match(worker, /ITEM_IMAGE_CACHE = 'xiuxian-item-images-v1'/);
  assert.match(worker, /ITEM_IMAGE_CACHE_MAX = 400/);
  assert.match(worker, /pathname\.split\('\/'\)\.includes\('generated-items'\)/);
  assert.match(worker, /if \(saved\) return saved/);
  assert.match(worker, /trimItemImageCache/);
});

test('non-versioned URLs and remote Firebase requests are never put in the module cache', () => {
  const sw = mockWorker();
  for (const name of [sw.scope + 'api/quiz', 'https://firestore.googleapis.com/v1/projects/question-learning/']) {
    const event = { request: { url: name, method:'GET', mode:'cors' }, respondWith(p) { this.result = p; } };
    sw.events.get('fetch')(event);
    if (name.includes('firestore.googleapis.com')) assert.equal(event.result, undefined);
  }
});

test('legacy full-cache message does nothing, and context warmup requests only matching CSS',async()=>{
  const sw=mockWorker();
  await sw.message('XIUXIAN_PREFETCH_MODULES');
  assert.equal(sw.networkCalls.length,0,'legacy global prefetch must not start');
  await sw.message('XIUXIAN_PREFETCH_CONTEXT','invalid');
  assert.equal(sw.networkCalls.length,0,'unknown contexts must not start');
  await sw.message('XIUXIAN_PREFETCH_CONTEXT','trial');
  const requested=sw.networkCalls.map(x=>x.path);
  assert.deepEqual(requested.sort(),[
    'module-versions.json','styles/tactical-combat.css',
    'styles/tactical-quarter-controls.css','styles/tactical-quarter-weapons.css'
  ].sort());
  await sw.message('XIUXIAN_PREFETCH_CONTEXT','trial');
  assert.equal(sw.networkCalls.length,4,'already cached assets are not downloaded again');
  await sw.message('XIUXIAN_PREFETCH_CONTEXT','manuals');
  assert.equal(sw.networkCalls.filter(x=>x.path==='styles/manual-training.css').length,1);
  assert.equal(sw.networkCalls.some(x=>x.path==='cultivation/unrelated-admin.js'),false);
  assert.equal(sw.networkCalls.some(x=>x.path==='assets/portrait.png'),false);
});

test('standalone simulator navigation refreshes the manifest and only changed VFX modules',async()=>{
  const sw=mockWorker();
  await sw.resource('skill-simulator.html','navigate');
  for(const path of ['cultivation/skill-simulator.js','cultivation/weapon-effects.js','cultivation/tactical-renderer.js','style.css'])await sw.resource(path);
  sw.versions.files['skill-simulator.html']='a'.repeat(40);
  sw.versions.files['cultivation/skill-simulator.js']='b'.repeat(40);
  sw.versions.files['cultivation/weapon-effects.js']='c'.repeat(40);
  sw.versions.files['cultivation/tactical-renderer.js']='d'.repeat(40);
  assert.equal(await sw.resource('skill-simulator.html?v=new','navigate'),'file:skill-simulator.html');
  for(const path of ['cultivation/skill-simulator.js','cultivation/weapon-effects.js','cultivation/tactical-renderer.js','style.css'])await sw.resource(path+'?v=new');
  for(const path of ['skill-simulator.html','cultivation/skill-simulator.js','cultivation/weapon-effects.js','cultivation/tactical-renderer.js','module-versions.json'])
    assert.equal(sw.networkCalls.filter(c=>c.path===path).length,2,path);
  assert.equal(sw.networkCalls.filter(c=>c.path==='style.css').length,1);
  sw.setOffline(true);
  assert.equal(await sw.resource('skill-simulator.html','navigate'),'file:skill-simulator.html');
  assert.equal(await sw.resource('cultivation/weapon-effects.js'),'file:cultivation/weapon-effects.js');
});

// The ambush preview used to skip navigation refresh, leaving its motion and FX modules stale.
test('stage two simulator navigation refreshes changed movement modules even with old URL versions',async()=>{
  const sw=mockWorker();
  const page='stage2-simulator.html',modules=['cultivation/stage2-simulator.js','cultivation/moyuan-story-rules.js','cultivation/moyuan-entrance-fx.js','styles/stage2-simulator.css'];
  for(const p of [page,...modules])sw.versions.files[p]='a'.repeat(40);
  await sw.resource(page,'navigate');
  for(const p of modules)await sw.resource(p+'?v=old');
  for(const p of [page,...modules.slice(0,3)])sw.versions.files[p]='b'.repeat(40);
  assert.equal(await sw.resource(page+'?v=old','navigate'),'file:'+page);
  for(const p of modules)assert.equal(await sw.resource(p+'?v=old'),'file:'+p);
  for(const p of [page,...modules.slice(0,3),'module-versions.json'])assert.equal(sw.networkCalls.filter(c=>c.path===p).length,2,p);
  assert.equal(sw.networkCalls.filter(c=>c.path===modules[3]).length,1);
  sw.setOffline(true);
  assert.equal(await sw.resource(page,'navigate'),'file:'+page);
  assert.equal(await sw.resource(modules[0]),'file:'+modules[0]);
});

test('title background audio byte ranges bypass full-response service worker caching',()=>{
  const sw=mockWorker();
  sw.versions.files['assets/audio/title-bgm.mp3']='f'.repeat(40);
  const event={request:{url:new URL('assets/audio/title-bgm.mp3',sw.scope).href,method:'GET',headers:new Headers({Range:'bytes=0-1'})},respondWith(){throw Error('Range request was intercepted');}};
  assert.doesNotThrow(()=>sw.events.get('fetch')(event));
});
