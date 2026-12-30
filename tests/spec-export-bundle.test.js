import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bytes } from '../src/core/bytes.js';
import { cidLength, verify } from '../src/core/cid.js';
import { parseExportBundle } from '../spec/reference/export-bundle.mjs';

const vectors = JSON.parse(readFileSync(new URL('../spec/vectors/export-bundle.json', import.meta.url), 'utf8'));
const sample = vectors.valid[0].manifest;

test('export bundle vectors: referenced standalone bytes match their CIDs', async () => {
  for (const { name, manifest, documents } of vectors.valid) {
    const parsed = parseExportBundle(bytes(JSON.stringify(manifest)));
    assert.deepEqual(parsed, manifest, name);
    assert.equal(parsed.exports.length, documents.length, name);

    for (const { service, cid } of parsed.exports) {
      const document = documents.find(item => item.service === service);
      assert.ok(document, `${name}: missing ${service} fixture`);
      const raw = bytes(document.bytes);
      assert.equal(raw.byteLength, cidLength(cid), name);
      assert.equal(await verify(cid, raw), true, name);
      await assert.rejects(verify(cid, bytes(document.bytes.replace('synthetic', 'Synthetic'))), /does not match its CID/);
    }
  }
});

test('export bundle vectors: malformed manifests fail with their code', () => {
  for (const { name, manifest, code } of vectors.invalid) {
    assert.throws(() => parseExportBundle(JSON.stringify(manifest)), { code }, name);
  }
});

test('export bundles accept sealed references without opening them', () => {
  const manifest = { ...sample, exports: [{ ...sample.exports[0], access: 'sealed' }] };
  assert.deepEqual(parseExportBundle(JSON.stringify(manifest)), manifest);
});

test('export bundles enforce UTF-8, size and entry count before processing references', () => {
  assert.throws(() => parseExportBundle(new Uint8Array([0xff])), { code: 'encoding' });
  assert.throws(() => parseExportBundle('[' + ' '.repeat(65536)), { code: 'size' });
  assert.throws(() => parseExportBundle('é'.repeat(32769)), { code: 'size' });
  const oversized = { ...sample, exports: Array(257).fill(sample.exports[0]) };
  assert.throws(() => parseExportBundle(JSON.stringify(oversized)), { code: 'exports' });
});
