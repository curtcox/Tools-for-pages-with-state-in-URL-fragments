import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeCID, createConfig, loadContent, parseSelfHostedManifest, selfHostedSource, validateSelfHostedConfig, SELF_HOSTED_FORMAT } from '../src/index.js';
import { config as baseConfig } from '../testing/fixtures/helpers.js';

const payload = 'self-hosted '.repeat(20), cid = await computeCID(payload);
const text = bytes => new TextDecoder().decode(bytes);
function server(routes) {
  const seen = [];
  const fetchSource = async (url, init) => {
    seen.push([url, init?.credentials]);
    const route = routes[url];
    if (route instanceof Error) throw route;
    return route === undefined ? new Response('', { status: 404 }) : new Response(route);
  };
  return { seen, fetchSource };
}

test('a listed CID loads from the app copy and never reaches 256t.us', async () => {
  const { seen, fetchSource } = server({ 'https://app.test/a/256t/index.json': JSON.stringify({ format: SELF_HOSTED_FORMAT, cids: [cid] }), [`https://app.test/a/256t/${cid}`]: payload });
  const selfHosted = selfHostedSource({ manifestUrl: '256t/index.json' }, { fetchSource, base: 'https://app.test/a/' });
  assert.equal(text(await loadContent(cid, { maxBytes: 1000, fetchSource, selfHosted })), payload);
  assert.equal(text(await loadContent(cid, { maxBytes: 1000, fetchSource, selfHosted })), payload);
  assert.deepEqual(seen.map(([url]) => url), ['https://app.test/a/256t/index.json', `https://app.test/a/256t/${cid}`, `https://app.test/a/256t/${cid}`]);
  assert.equal(seen[1][1], 'same-origin');
});

test('missing, tampered, oversized or unreachable copies fall back to 256t.us', async () => {
  for (const local of [undefined, payload.replace('s', 'S'), payload + 'x', new TypeError('offline')]) {
    const { seen, fetchSource } = server({ [`https://app.test/c/${cid}`]: local, [`https://256t.us/${cid}`]: payload });
    const selfHosted = selfHostedSource({ baseUrl: 'https://app.test/c/', cids: [cid] }, { fetchSource });
    assert.equal(text(await loadContent(cid, { maxBytes: 1000, fetchSource, selfHosted })), payload);
    assert.deepEqual(seen.at(-1), [`https://256t.us/${cid}`, 'omit']);
  }
  const { fetchSource } = server({ [`https://256t.us/${cid}`]: 'wrong' });
  await assert.rejects(loadContent(cid, { maxBytes: 1000, fetchSource, selfHosted: { baseUrl: 'https://app.test/d/', cids: [cid] } }), /match/);
});

test('unlisted CIDs and unreadable manifests go straight to 256t.us; a later manifest read retries', async () => {
  const routes = { [`https://256t.us/${cid}`]: payload };
  const { seen, fetchSource } = server(routes);
  const selfHosted = selfHostedSource({ manifestUrl: 'https://app.test/e/index.json' }, { fetchSource });
  assert.equal(text(await loadContent(cid, { maxBytes: 1000, fetchSource, selfHosted })), payload);
  routes['https://app.test/e/index.json'] = JSON.stringify([cid]); routes[`https://app.test/e/${cid}`] = payload;
  assert.equal(await selfHosted.has(cid), true);
  assert.equal(seen.filter(([url]) => url.endsWith('index.json')).length, 2);
  routes['https://app.test/f/index.json'] = '{"format":"256t-self-hosted/v1","cids":["../etc"]}';
  assert.equal(await selfHostedSource({ manifestUrl: 'https://app.test/f/index.json' }, { fetchSource }).has(cid), false);
});

test('a relative manifest with no page to resolve it falls back to 256t.us', async () => {
  const { seen, fetchSource } = server({ [`https://256t.us/${cid}`]: payload });
  assert.equal(globalThis.location, undefined);
  assert.equal(text(await loadContent(cid, { maxBytes: 1000, fetchSource, selfHosted: { manifestUrl: '256t/index.json' } })), payload);
  assert.deepEqual(seen.map(([url]) => url), [`https://256t.us/${cid}`]);
});

test('config validates selfHosted strictly', () => {
  assert.deepEqual(createConfig({ ...baseConfig, selfHosted: { manifestUrl: '256t/index.json' } }).selfHosted, { manifestUrl: '256t/index.json' });
  assert.equal(createConfig(baseConfig).selfHosted, undefined);
  for (const bad of [null, [], {}, { manifestUrl: '' }, { cids: ['nope'] }, { manifestUrl: 'x', extra: 1 }]) assert.throws(() => validateSelfHostedConfig(bad), /selfHosted|Self-hosted/);
  assert.throws(() => selfHostedSource({ manifestUrl: 'javascript:alert(1)' }), /HTTP/);
  assert.equal(selfHostedSource({ manifestUrl: '256t/index.json' }, { base: undefined }), null);
  assert.equal(selfHostedSource({ baseUrl: 'copies/', cids: [cid] }, { base: undefined }), null);
  assert.throws(() => parseSelfHostedManifest({ cids: [cid] }), /256t-self-hosted\/v1/);
});
