import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  parseR1Fragment, buildR1Fragment, parseR1Request, acceptR1,
  checkAppManifest, parseAppManifest, manifestUrl, checkRegistry,
} from '../spec/reference/deep-links.mjs';

const read = name => JSON.parse(fs.readFileSync(new URL(`../spec/vectors/${name}`, import.meta.url), 'utf8'));
const r1 = read('r1.json'), apps = read('256t-app.json');
const throwsCode = (fn, code, name) => assert.throws(fn, error => {
  assert.equal(error.code, code, `${name}: expected ${code}, got ${error.code} (${error.message})`);
  return true;
}, name);

test('r1 vectors: valid fragments build and parse back', () => {
  for (const vector of r1.fragments.valid) {
    assert.equal(buildR1Fragment(vector.payload), vector.fragment, vector.name);
    assert.deepEqual(parseR1Fragment(vector.fragment), vector.payload, vector.name);
  }
});

test('r1 vectors: other fragments are not callbacks', () => {
  for (const fragment of r1.fragments.notCallbacks) assert.equal(parseR1Fragment(fragment), null, fragment);
});

test('r1 vectors: invalid fragments fail with their code', () => {
  for (const vector of r1.fragments.invalid) throwsCode(() => parseR1Fragment(vector.fragment), vector.code, vector.name);
});

test('r1 vectors: requests', () => {
  for (const vector of r1.requests.valid) assert.deepEqual(parseR1Request(vector.href), vector.expect, vector.name);
  for (const vector of r1.requests.invalid) throwsCode(() => parseR1Request(vector.href), vector.code, vector.name);
});

test('r1 vectors: acceptance against the pending request', () => {
  for (const vector of r1.acceptance.valid) assert.deepEqual(acceptR1(vector.payload, r1.acceptance.pending), vector.payload.result);
  for (const vector of r1.acceptance.invalid) throwsCode(() => acceptR1(vector.payload, vector.pending ?? r1.acceptance.pending), vector.code, vector.name);
});

test('256t-app vectors: manifests', () => {
  for (const vector of apps.manifests.valid) {
    assert.deepEqual(checkAppManifest(vector.manifest), vector.manifest, vector.name);
    assert.equal(manifestUrl(vector.manifest), vector.url, vector.name);
    assert.deepEqual(parseAppManifest(JSON.stringify(vector.manifest), vector.url), vector.manifest, vector.name);
  }
  for (const vector of apps.manifests.invalid) throwsCode(() => checkAppManifest(vector.manifest), vector.code, vector.name);
  for (const vector of apps.manifests.location) throwsCode(() => parseAppManifest(JSON.stringify(vector.manifest), vector.fetchedFrom), vector.code, vector.name);
});

test('256t-app vectors: registries', () => {
  for (const vector of apps.registries.valid) assert.deepEqual(checkRegistry(vector.registry), vector.registry, vector.name);
  for (const vector of apps.registries.invalid) throwsCode(() => checkRegistry(vector.registry), vector.code, vector.name);
});

test('256t-app: oversized manifest bytes are refused before parsing', () => {
  throwsCode(() => parseAppManifest('{' + ' '.repeat(65536) + '}'), 'size', 'oversized');
});
