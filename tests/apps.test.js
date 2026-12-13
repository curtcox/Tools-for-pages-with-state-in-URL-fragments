import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkAppManifest, parseAppManifest, appManifestUrl, appBaseUrl, checkAppRegistry, parseAppRegistry, fetchAppManifest, loadAppRegistry,
  createAppRegistry, validateAppsConfig, KIT_APP_REGISTRY, createConfig, computeCID } from '../src/index.js';
import { config } from '../testing/fixtures/helpers.js';

const vectors = JSON.parse(fs.readFileSync(new URL('../spec/vectors/256t-app.json', import.meta.url), 'utf8'));
const throwsCode = (fn, code, name) => assert.throws(fn, error => { assert.equal(error.code, code, `${name}: ${error.message}`); return true; }, name);
const rejectsCode = (promise, code, name) => assert.rejects(promise, error => { assert.equal(error.code, code, `${name}: ${error.message}`); return true; }, name);
const python = vectors.manifests.valid[0].manifest;

test('manifests and registries match the spec vectors', () => {
  for (const v of vectors.manifests.valid) { assert.deepEqual(checkAppManifest(structuredClone(v.manifest)), v.manifest, v.name); assert.equal(appManifestUrl(v.manifest), v.url, v.name); assert.deepEqual(parseAppManifest(JSON.stringify(v.manifest), v.url), v.manifest, v.name); }
  for (const v of vectors.manifests.invalid) throwsCode(() => checkAppManifest(v.manifest), v.code, v.name);
  for (const v of vectors.manifests.location) throwsCode(() => parseAppManifest(JSON.stringify(v.manifest), v.fetchedFrom), v.code, v.name);
  for (const v of vectors.registries.valid) assert.deepEqual(parseAppRegistry(JSON.stringify(v.registry)), v.registry, v.name);
  for (const v of vectors.registries.invalid) throwsCode(() => checkAppRegistry(v.registry), v.code, v.name);
  throwsCode(() => parseAppManifest('{'.repeat(10) + ' '.repeat(65536)), 'size', 'over 64 KiB before parsing');
  let deep = {}; for (let i = 0; i < 20; i++) deep = { a: deep };
  throwsCode(() => checkAppManifest({ ...python, links: deep }), 'depth', 'nesting');
  for (const bad of ['javascript:alert(1)', 'https://app.example/x?y=1', 'https://u:p@app.example/', 'https://app.example/a', 'http://app.example/']) throwsCode(() => appBaseUrl(bad), 'base', bad);
  assert.equal(appBaseUrl('https://curtcox.github.io/PythonOnline/'), 'https://curtcox.github.io/PythonOnline/');
});

test('the registry is configuration: empty kit default, a configured one, and choosers filter it', () => {
  assert.deepEqual(config.apps.registry, KIT_APP_REGISTRY);
  assert.throws(() => validateAppsConfig({ other: 1 }), /apps configuration/);
  throwsCode(() => validateAppsConfig({ registry: { format: '256t-registry', version: 1, apps: [{ ...python, script: 'x' }] } }), 'manifest', 'bad registry config');
  const own = createConfig({ ...config, apps: { registry: { format: '256t-registry', version: 1, name: 'Fork', apps: [python] } } });
  assert.ok(Object.isFrozen(own.apps.registry.apps[0].documents[0]));
  const registry = createAppRegistry({ config: own });
  assert.equal(registry.name, 'Fork'); assert.equal(registry.list().length, 1);
  assert.equal(registry.get('https://curtcox.github.io/PythonOnline/').name, 'PythonOnline');
  assert.equal(registry.get('https://curtcox.github.io/Other/'), null);
  assert.equal(registry.find({ type: 'python', version: 1, bytes: 1000 }).length, 1);
  assert.equal(registry.find({ type: 'python', version: 2 }).length, 0);
  assert.equal(registry.find({ media: 'text/x-python', bytes: 2 * 1048576 }).length, 0);
  assert.equal(registry.find({ operation: 'embed' }).length, 0);
  assert.equal(registry.find({ verb: 'run' }).length, 1);
  assert.equal(createAppRegistry({ config }).list().length, 0);
});

test('fetching a chosen app\'s manifest is bounded, exact and never replaces the registry copy unasked', async () => {
  const url = 'https://curtcox.github.io/PythonOnline/.well-known/256t-app.json', seen = [];
  const serve = (body, init = {}, finalUrl = url) => async (href, options) => { seen.push([href, options.redirect, options.credentials]); const response = new Response(body, init); Object.defineProperty(response, 'url', { value: finalUrl }); return response; };
  assert.deepEqual(await fetchAppManifest('https://curtcox.github.io/PythonOnline/', { fetchSource: serve(JSON.stringify(python)) }), python);
  assert.deepEqual(seen, [[url, 'error', 'omit']]);
  await rejectsCode(fetchAppManifest('https://curtcox.github.io/PythonOnline/', { fetchSource: serve(JSON.stringify({ ...python, path: '/Other/' })) }), 'location', 'describes another place');
  await rejectsCode(fetchAppManifest('https://curtcox.github.io/PythonOnline/', { fetchSource: serve(JSON.stringify(python), {}, 'https://evil.example/m.json') }), 'location', 'served elsewhere');
  await rejectsCode(fetchAppManifest('https://curtcox.github.io/PythonOnline/', { fetchSource: serve('x'.repeat(70000)) }), 'size', 'too large');
  await rejectsCode(fetchAppManifest('https://curtcox.github.io/PythonOnline/', { fetchSource: serve('', { status: 404 }) }), 'fetch', 'missing');
  await rejectsCode(fetchAppManifest('https://curtcox.github.io/PythonOnline/', { fetchSource: async () => { throw new TypeError('redirect'); } }), 'fetch', 'redirect refused');

  const changed = { ...python, description: 'Changed.' };
  const registry = createAppRegistry({ registry: { format: '256t-registry', version: 1, apps: [python] }, fetchSource: serve(JSON.stringify(changed)) });
  const check = await registry.check('https://curtcox.github.io/PythonOnline/');
  assert.equal(check.changed, true); assert.equal(check.listed.description, python.description);
  assert.equal(registry.get('https://curtcox.github.io/PythonOnline/').description, python.description, 'T3: the registry copy stays');
  registry.accept(check.fetched);
  assert.equal(registry.get('https://curtcox.github.io/PythonOnline/').description, 'Changed.');
});

test('a registry pinned by CID loads verified from the content base', async () => {
  const body = JSON.stringify({ format: '256t-registry', version: 1, apps: [python] }), cid = await computeCID(body), urls = [];
  const registry = await loadAppRegistry(cid, { contentBase: 'https://content.example/', fetchSource: async href => { urls.push(href); return new Response(body); } });
  assert.equal(registry.apps[0].name, 'PythonOnline'); assert.deepEqual(urls, [`https://content.example/${cid}`]);
  await assert.rejects(loadAppRegistry(cid, { fetchSource: async () => new Response(body + ' ') }));
});
