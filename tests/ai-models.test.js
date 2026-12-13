import test from 'node:test';
import assert from 'node:assert/strict';
import { parseManifest, createWeightStore, modelSuggestion } from '../src/ai/index.js';
import { computeCID } from '../src/core/cid.js';
const a = new TextEncoder().encode('A'.repeat(100)), b = new TextEncoder().encode('B'.repeat(100));
async function fixture() { return { format: 'fragment-kit-model', version: 1, name: 'Test model', license: { id: 'MIT', url: 'https://example.org/LICENSE' }, source: 'https://example.org/model', engine: { id: 'wllama', format: 'gguf' }, capabilities: ['generate'], contextTokens: 2048, requires: { webgpu: false, memoryBytes: 1024 }, files: [{ path: 'model.gguf', bytes: 200, shards: [{ cid: await computeCID(a), offset: 0 }, { cid: await computeCID(b), offset: 100 }] }], mirrors: ['https://bad.example/{cid}', 'https://good.example/{cid}'] }; }
function fakeCaches() { const caches = new Map(); return { async keys() { return [...caches.keys()]; }, async delete(name) { return caches.delete(name); }, async open(name) { if (!caches.has(name)) { const map = new Map(); caches.set(name, { match: async k => map.get(k)?.clone(), put: async (k, r) => map.set(k, r.clone()), delete: async k => map.delete(k), map }); } return caches.get(name); } }; }
test('model manifests reject linked code, gaps, size mismatch and mutable ranges', async () => {
  const m = await fixture(); assert.equal(parseManifest(m).name, 'Test model');
  m.engine.id = 'https://evil/code.js'; assert.throws(() => parseManifest(m), /allowlisted/); m.engine.id = 'wllama';
  m.files[0].shards[1].offset = 101; assert.throws(() => parseManifest(m), /offset/); m.files[0].shards[1].offset = 100;
  m.mirrors = [{ url: 'https://huggingface.co/x/resolve/main/{path}', ranges: true }]; assert.throws(() => parseManifest(m), /commit-pinned/);
  assert.throws(() => modelSuggestion('https://app.example/?model=garbage'), /Invalid/);
});
test('weights require consent, fall back on corruption, resume verified shards, and verify cache reads', async () => {
  const m = await fixture(), caches = fakeCaches(); let requests = 0;
  const store = createWeightStore({ prefix: 'test', caches, fetchSource: async url => { requests++; return new Response(url.startsWith('https://bad') ? b : url.endsWith(m.files[0].shards[0].cid) ? a : b); } });
  await assert.rejects(store.download(m), /Approve/); assert.equal(requests, 0);
  await store.download(m, { consent: true }); assert.equal(requests, 3); // bad mirror's B is correct for shard B
  await store.download(m, { consent: true }); assert.equal(requests, 3);
  const files = await store.files(m); assert.equal(await files[0].text(), 'A'.repeat(100) + 'B'.repeat(100));
  const cache = await caches.open((await store.list())[0]); const key = [...cache.map.keys()][0]; cache.map.set(key, new Response(b));
  await assert.rejects(store.files(m), /missing/); await store.download(m, { consent: true }); assert.equal(requests, 5);
  assert.equal(await store.remove(m), true);
});
test('all corrupt mirrors fail without caching unverified content', async () => {
  const m = await fixture(), caches = fakeCaches();
  const store = createWeightStore({ prefix: 'test', caches, fetchSource: async () => new Response(b) });
  await assert.rejects(store.download(m, { consent: true }), /failed verification/);
  await assert.rejects(store.files(m), /missing/);
});
test('browser worker is terminated promptly on cancellation, including while loading', async () => {
  const { createBrowserEngine } = await import('../src/ai/browser/engine.js'); let instance;
  class Worker extends EventTarget { constructor() { super(); instance = this; } postMessage() {} terminate() { this.terminated = true; } }
  const engine = createBrowserEngine({ manifest: await fixture(), cid: await computeCID('manifest'), weights: { files: async () => [new Blob([a])] }, Worker });
  const controller = new AbortController(), pending = engine.generate({ messages: [{ role: 'user', content: 'Hi' }], maxTokens: 10, signal: controller.signal });
  while (!instance) await new Promise(r => setImmediate(r)); controller.abort(); await assert.rejects(pending, /abort/i); assert.equal(instance.terminated, true);
});
test('model manifests and evaluation reports load from the app\'s configured content base and hosts', async () => {
  const { createAi, loadReport } = await import('../src/ai/index.js');
  const { createConfig, contentOptions } = await import('../src/index.js');
  const { config } = await import('../testing/fixtures/helpers.js');
  const own = createConfig({ ...config, hashbin: { contentBase: 'https://content.example' } });
  assert.deepEqual(contentOptions(own), { allowedHosts: own.allowedHosts, contentBase: 'https://content.example/' });
  assert.deepEqual(contentOptions(undefined), {});
  const manifest = JSON.stringify(await fixture()), cid = await computeCID(manifest), seen = [];
  const fetchSource = async url => { seen.push(String(url)); return new Response(manifest); };
  const ai = await createAi({ config: { ...own, ai: { deployments: { [own.canonicalOrigin]: { connection: 'direct' } }, routes: ['browser'] } }, href: own.canonicalOrigin, fetchSource, type: { type: 't', normalize: v => v } });
  assert.equal((await ai.loadModel(`https://content.example/${cid}`)).cid, cid);
  assert.deepEqual(seen, [`https://content.example/${cid}`]);
  await assert.rejects(ai.loadModel(`https://256t.us/${cid}`), /valid model manifest/);
  ai.destroy();
  const urls = [];
  await assert.rejects(loadReport(`https://content.example/${cid}`, { ...contentOptions(own), fetchSource: async url => { urls.push(String(url)); return new Response(manifest); } }));
  assert.deepEqual(urls, [`https://content.example/${cid}`], 'the report is fetched from the configured content base (it is not a report, so parsing fails)');
  await assert.rejects(loadReport(`https://256t.us/${cid}`, contentOptions(own)), /valid evaluation CID/);
});
