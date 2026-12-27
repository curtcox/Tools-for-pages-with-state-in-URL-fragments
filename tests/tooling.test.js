import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import { sync, verifyManifest, releaseUrl, DEFAULT_RELEASE_REPO } from '../tools/vendor-sync.mjs';
import { inside, sha256 } from '../tools/lib.mjs';
import { generateOffline } from '../tools/offline-assets.mjs';
import { check } from '../tools/check.mjs';
import { KIT_VERSION } from '../src/core/version.js';
import { DOM_SANDBOX_BOOTSTRAP_HASH } from '../vendor/hashbin-sdk-v0.6.0.mjs';

test('consumer DOM sandbox CSP pins must match the SDK and the parent page', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fragment-kit-dom-csp-'));
  try {
    const config = { slug: 'dom-test', storagePrefix: 'dom-test', sandboxDomBootstrapHash: DOM_SANDBOX_BOOTSTRAP_HASH };
    const configPath = path.join(root, 'config.json');
    const html = hash => `<meta name="viewport" content="viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="script-src 'self' '${hash}'"><p>fragment-kit</p>`;
    await fs.writeFile(configPath, JSON.stringify(config));
    await fs.writeFile(path.join(root, 'index.html'), html(DOM_SANDBOX_BOOTSTRAP_HASH));
    await check({ appConfig: configPath });
    await fs.writeFile(path.join(root, 'index.html'), html('sha256-wrong'));
    await assert.rejects(check({ appConfig: configPath }), /DOM sandbox CSP hash mismatch/);
    await fs.writeFile(path.join(root, 'index.html'), html(DOM_SANDBOX_BOOTSTRAP_HASH));
    await fs.writeFile(configPath, JSON.stringify({ ...config, sandboxDomBootstrapHash: 'sha256-wrong' }));
    await assert.rejects(check({ appConfig: configPath }), /DOM sandbox CSP hash mismatch/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('published checks and release downloads use the configured release repository', async () => {
  assert.equal(releaseUrl('0.8.1', 'manifest.json'), `https://github.com/${DEFAULT_RELEASE_REPO}/releases/download/v0.8.1/manifest.json`);
  assert.equal(releaseUrl('0.8.1', 'fragment-kit-v0.8.1.tgz', 'fork/kit'), 'https://github.com/fork/kit/releases/download/v0.8.1/fragment-kit-v0.8.1.tgz');
  for (const repo of ['fork', 'fork/kit/extra', '../..', '.fork/kit', 'fork/.kit', 'fork kit/x', 'https://evil.example/x', true, '']) assert.throws(() => releaseUrl('0.8.1', 'manifest.json', repo), /owner\/name/, String(repo));
  assert.throws(() => releaseUrl('latest', 'manifest.json'), /version/);
  const target = await fs.mkdtemp(path.join(os.tmpdir(), 'fragment-kit-repo-test-'));
  try {
    const folder = await sync({ target }), local = await verifyManifest(folder), asked = [];
    const fetchSource = body => async url => { asked.push(url); return new Response(JSON.stringify(body)); };
    assert.equal((await verifyManifest(folder, { published: true, repo: 'fork/kit', fetchSource: fetchSource(local) })).version, local.version);
    assert.deepEqual(asked, [`https://github.com/fork/kit/releases/download/v${local.version}/manifest.json`]);
    await assert.rejects(verifyManifest(folder, { published: true, repo: 'fork/kit', fetchSource: fetchSource({ ...local, files: {} }) }), /differs/);
    await assert.rejects(verifyManifest(folder, { published: true, repo: 'fork/kit', fetchSource: async () => new Response('', { status: 404 }) }), /not a published release of fork\/kit/);
  } finally { await fs.rm(target, { recursive: true, force: true }); }
});

test('pinned sync verifies hashes and extras; modified versions are never overwritten', async () => {
  const target = await fs.mkdtemp(path.join(os.tmpdir(), 'fragment-kit-sync-test-'));
  try {
    const folder = await sync({ target }); assert.equal((await verifyManifest(folder)).version, KIT_VERSION);
    assert.equal(await sync({ target }), folder);
    await fs.appendFile(path.join(folder, 'src/core/cid.js'), '\n// edited\n');
    await assert.rejects(verifyManifest(folder), /changed/); await assert.rejects(sync({ target }), /changed/);
    for (const value of ['../outside', '/absolute', 'src/../outside', 'src\\evil']) assert.throws(() => inside(folder, value), /Unsafe/);
  } finally { await fs.rm(target, { recursive: true, force: true }); }
});
test('offline manifest hashes every shipped file, detects staleness, and requires a prefix', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fragment-kit-offline-test-'));
  try {
    await fs.writeFile(path.join(root, 'index.html'), 'hello');
    const file = path.join(root, 'offline.config.json');
    await fs.writeFile(file, JSON.stringify({ prefix: 'test-app', files: ['index.html'] }));
    const manifest = await generateOffline(file); assert.equal(manifest.hashes['index.html'], sha256('hello')); assert.match(manifest.version, /^test-app-/);
    await generateOffline(file, true); await fs.writeFile(path.join(root, 'index.html'), 'changed'); await assert.rejects(generateOffline(file, true), /stale/);
    await fs.writeFile(file, JSON.stringify({ files: ['index.html'] })); await assert.rejects(generateOffline(file), /prefix/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
test('engine-free pins retain the published manifest and reject missing required files',async()=>{
  const target=await fs.mkdtemp(path.join(os.tmpdir(),'fragment-kit-without-engine-'));
  try{
    const folder=await sync({target,withoutBrowserEngine:true}), manifest=await verifyManifest(folder,{withoutBrowserEngine:true});
    const workflow=await fs.readFile(new URL('../.github/workflows/kit-check.yml',import.meta.url),'utf8'), code=workflow.match(/node <<'NODE'\n([\s\S]*?)\n\s*NODE/)[1];
    const published=path.join(target,'published.json');await fs.writeFile(published,JSON.stringify(manifest));
    const independent=()=>spawnSync(process.execPath,['-e',code],{encoding:'utf8',env:{...process.env,KIT_PATH:folder,WITHOUT_BROWSER_ENGINE:'true',PUBLISHED_MANIFEST:published}});
    assert.equal(independent().status,0);
    assert.ok(manifest.optionalFiles.length>=6);assert.ok(manifest.optionalFiles.every(file=>file.startsWith('vendor/wllama-')));
    await assert.rejects(fs.access(path.join(folder,manifest.optionalFiles[0])));
    await assert.rejects(verifyManifest(folder));
    assert.equal(await sync({target,withoutBrowserEngine:true}),folder);
    const copy=await sync({source:folder,target:path.join(target,'copy'),withoutBrowserEngine:true});assert.deepEqual(await verifyManifest(copy,{withoutBrowserEngine:true}),manifest);
    await fs.rm(path.join(folder,'src/core/cid.js'));await assert.rejects(verifyManifest(folder,{withoutBrowserEngine:true}));
    assert.notEqual(independent().status,0);
  }finally{await fs.rm(target,{recursive:true,force:true});}
});

async function worker({ bad = false, options = {}, files, fetchSource } = {}) {
  const stores = new Map(), events = {}, origin = 'https://test.example/app/';
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map()); const data = stores.get(name);
      return { async put(key, response) { data.set(key, response.clone()); }, async match(key) { return data.get(key)?.clone(); }, async delete(key) { return data.delete(key); } };
    }, async keys() { return [...stores.keys()]; }, async delete(name) { return stores.delete(name); },
  };
  const source = await fs.readFile(new URL('../src/offline/sw-core.js', import.meta.url), 'utf8');
  const manifest = { prefix: 'test', version: 'test-v1', assets: ['index.html', 'asset.js'], hashes: { 'index.html': sha256('index'), 'asset.js': sha256('asset') } };
  if (files) { manifest.assets = Object.keys(files); manifest.hashes = Object.fromEntries(Object.entries(files).map(([name,value]) => [name,sha256(value)])); }
  const self = { OfflineAssets: manifest, FragmentKitOfflineConfig: options, registration: { scope: origin }, location: new URL(origin), clients: { claim: async () => {} }, addEventListener(type, handler) { events[type] = handler; }, skipWaiting() {} };
  vm.runInNewContext(source, { self, crypto, caches, Response, Headers, URL, fetch: fetchSource ?? (async url => new Response(bad ? 'wrong' : url.endsWith('asset.js') ? 'asset' : 'index')) });
  async function fire(type, data = {}) { let result; events[type]({ ...data, waitUntil(value) { result = value; }, respondWith(value) { result = value; } }); return result; }
  return { stores, caches, fire, manifest, origin };
}
test('offline install is atomic and activation cleans only its own app prefix', async () => {
  const broken = await worker({ bad: true }); await assert.rejects(broken.fire('install'), /manifest/); assert.deepEqual(await broken.caches.keys(), []);
  const good = await worker(); await good.fire('install'); assert.deepEqual(await good.caches.keys(), ['test-v1']);
  await good.caches.open('test-old'); await good.caches.open('sibling-old'); await good.fire('activate');
  assert.deepEqual((await good.caches.keys()).sort(), ['sibling-old', 'test-v1']);
});
test('offline downloads are bounded and consumer cache families survive activation', async () => {
  let active = 0, peak = 0;
  const files = Object.fromEntries(Array.from({length:20},(_,i)=>['asset-'+i+'.js','asset']));
  const fixture = await worker({files,options:{downloadConcurrency:3,preserveCache:name=>name.startsWith('test-spike-')},fetchSource:async()=>{
    active++;peak=Math.max(peak,active);await new Promise(resolve=>setTimeout(resolve,1));active--;return new Response('asset');
  }});
  await fixture.fire('install');assert.equal(peak,3);
  await fixture.caches.open('test-spike-current');await fixture.caches.open('test-old');await fixture.caches.open('sibling');
  await fixture.fire('activate');assert.deepEqual((await fixture.caches.keys()).sort(),['sibling','test-spike-current','test-v1']);
  await assert.rejects(worker({options:{downloadConcurrency:0}}),/concurrency/);
});
test('offline consumer metadata is versioned, protected and readable from CommonJS', async () => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'fragment-kit-metadata-'));
  try {
    await fs.writeFile(path.join(root,'index.html'),'hello');const file=path.join(root,'offline.config.json');
    const config={prefix:'metadata-test',files:['index.html'],metadata:{webr:'https://runtime.example/',packageHashes:{}}};
    await fs.writeFile(file,JSON.stringify(config));const first=await generateOffline(file);
    const sandbox={globalThis:{},module:{exports:{}}};vm.runInNewContext(await fs.readFile(path.join(root,'offline-assets.js'),'utf8'),sandbox);
    assert.equal(sandbox.module.exports.webr,config.metadata.webr);assert.equal(sandbox.module.exports.version,first.version);
    config.metadata.webr='https://other.example/';await fs.writeFile(file,JSON.stringify(config));assert.notEqual((await generateOffline(file)).version,first.version);
    config.metadata.hashes={};await fs.writeFile(file,JSON.stringify(config));await assert.rejects(generateOffline(file),/override/);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('offline status verifies every cached byte and repair replaces corruption', async () => {
  const fixture = await worker(); await fixture.fire('install');
  const cache = await fixture.caches.open('test-v1'); await cache.put(fixture.origin + 'asset.js', new Response('tampered'));
  let status; const port = { postMessage(value) { status = value; } };
  await fixture.fire('message', { data: { type: 'offline-status' }, ports: [port] }); assert.equal(status.ready, false);
  await fixture.fire('message', { data: { type: 'repair-offline' }, ports: [port] }); assert.equal(status.ready, true);
  const response = await fixture.fire('fetch', { request: { method: 'GET', url: fixture.origin + 'index.html?compressed=secret', mode: 'navigate' } });
  assert.equal(await response.text(), 'index');
});
