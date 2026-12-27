import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServices, validateServicesConfig, DBA_FRAME, servicesGrants, servicesManifest, NOTJUSTME_ORIGIN } from '../src/connect/index.js';
import { createStorage } from '../src/core/storage.js';
import { createFakeFrameCore } from '../testing/fixtures/fake-dba/frame-core.js';
import { createFakeNotjustme } from '../testing/fixtures/services/fake-notjustme.js';
import { createFakeCronly } from '../testing/fixtures/services/fake-cronly.js';

const ORIGIN = 'https://app.example';
const A = 'sec_' + 'a'.repeat(20), B = 'sec_' + 'b'.repeat(20);
const services = (overrides = {}) => ({ dba: { frame: DBA_FRAME }, notjustme: { routes: ['dba'], actions: ['request'], secrets: [A, B] }, deployments: { [ORIGIN + '/']: {} }, budget: { day: 1, month: 5 }, ...overrides });
const appConfig = (overrides = {}) => ({ slug: 'pages', name: 'Pages', storagePrefix: 'pages', services: services(overrides) });
function memory() { const map = new Map(); return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) }; }

async function harness({ config = appConfig(), narrow } = {}) {
  const vault = createFakeNotjustme(), cronly = createFakeCronly(), backing = memory(), opened = [];
  vault.addSecret(A); vault.addSecret(B);
  const storage = createStorage({ prefix: config.storagePrefix, storage: backing });
  const core = createFakeFrameCore({ embedder: ORIGIN, services: { 'notjustme.us': vault, 'cronly.org': cronly }, panel: { show(reason, origin, done) { queueMicrotask(() => done(true)); }, hide() {} } });
  if (narrow) core.narrow = narrow;
  const attach = async () => { const channel = new MessageChannel(); core.attach(channel.port2); return { port: channel.port1, show() {}, hide() {}, remove() { channel.port1.close(); channel.port2.close(); } }; };
  const document = { visibilityState: 'visible', defaultView: { open: (...args) => { opened.push(args); return null; } } };
  const client = await createServices({ config, href: ORIGIN + '/', location: { origin: ORIGIN, href: ORIGIN + '/' }, storage, attach, document });
  return { client, vault, core, backing, opened, close() { client?.destroy(); core.close(); } };
}

test('notjustme configuration: request only, reveal refused, plain grants', () => {
  const ok = validateServicesConfig(services(), { slug: 'pages' });
  assert.deepEqual(ok.notjustme, { routes: ['dba'], wholeAccount: false, actions: ['request'], secrets: [A, B], reveal: false, origin: 'https://notjustme.us', audience: 'notjustme.us' });
  const base = { routes: ['dba'], actions: ['request'], secrets: [A] };
  assert.equal(validateServicesConfig(services({ notjustme: { ...base, reveal: false, budget: { month: 1 } } })).notjustme.budget.month, 1);
  assert.throws(() => validateServicesConfig(services({ notjustme: { ...base, reveal: true } })), {
    code: 'config', message: /notjustme\.reveal must be false or omitted\. Secret values stay on the vault origin/,
  });
  for (const notjustme of [{ ...base, actions: ['approve'] }, { ...base, actions: ['request', 'manage'] },
    { ...base, routes: ['direct'] }, { ...base, namespaces: ['x'] }, { ...base, budget: { month: 9 } },
    { routes: ['dba'], actions: ['request'] }, { ...base, secrets: [] }, { ...base, secrets: [A, A] }, { ...base, secrets: ['sec_*'] }, { ...base, secrets: ['sec_' + 'A'.repeat(20)] },
    { ...base, secrets: Array.from({ length: 9 }, (_, i) => 'sec_' + String(i).padStart(20, '0')) }])
    assert.throws(() => validateServicesConfig(services({ notjustme })), { code: 'config' }, JSON.stringify(notjustme));
  // Always scoped: the vault treats a credential without resources as the person's own device.
  assert.deepEqual(servicesGrants(ok), [{ audience: 'notjustme.us', actions: ['notjustme:request'], resources: [`secret:${A}`, `secret:${B}`], limits: { spend_usd_per_month: 5 } }]);
  assert.throws(() => servicesManifest(ok, { name: 'Pages', origin: ORIGIN }), { code: 'config' }, 'DBA manifests name only sibling sites');
});

test('notjustme: plain-grants connect, drills only, list, get, cancel, nothing else sent', async () => {
  const h = await harness({ config: appConfig({ cronly: { routes: ['dba'], actions: ['read'] } }) });
  try {
    const info = h.client.describe();
    assert.equal(info.manifest, null); assert.equal(info.combinedBudget, false);
    assert.deepEqual(info.destinations.map(d => d.origin), ['https://cronly.org', NOTJUSTME_ORIGIN]);
    assert.match(info.destinations[1].names, new RegExp(`drills on 2 secrets \\(${A}, ${B}\\), and nothing else on your account`));
    await h.client.connect({ consented: true });
    // The fake frame refuses manifests naming notjustme.us, so connecting at all shows plain grants were used.
    const connected = h.core.sent.find(m => m.type === 'connected');
    assert.deepEqual(connected.audiences, ['cronly.org', 'notjustme.us']);
    const { requests } = h.client.notjustme;
    await assert.rejects(requests.open(A, { purpose: 'test', kind: 'reveal' }), { code: 'invalid' });
    for (const purpose of ['', ' ', 'x'.repeat(281), 'a‮b', 'a\nb']) await assert.rejects(requests.open(A, { purpose }), { code: 'invalid' }, JSON.stringify(purpose));
    await assert.rejects(requests.open('sec_nope', { purpose: 'x' }), { code: 'invalid' });
    await assert.rejects(requests.open('sec_' + 'c'.repeat(20), { purpose: 'x' }), { code: 'not_granted' }, 'not configured');
    assert.equal(h.vault.requests.length, 0, 'refused before any request');
    const view = await requests.open(A, { purpose: 'Quarterly drill' });
    assert.equal(view.state, 'open'); assert.equal(view.kind, 'drill'); assert.equal(view.final, false); assert.match(view.matchingNumber, /^\d{2}$/);
    assert.equal(view.missing, 'Needs 2 more approvals');
    const sent = h.vault.opened[0];
    assert.match(sent.key, /^04[0-9a-f]{128}$/); assert.equal(sent.kind, 'drill'); assert.equal(sent.purpose, 'Quarterly drill');
    assert.equal(JSON.stringify(h.backing.map.size ? [...h.backing.map.values()] : []).includes(sent.key), false, 'the key is not stored');
    const list = await requests.list(A);
    assert.deepEqual(list.map(r => r.digest), [view.digest]);
    h.vault.setState(A, view.digest, 'ready', { missing: 'x' });
    assert.equal((await requests.get(A, view.digest)).state, 'ready');
    const cancelled = await requests.cancel(A, view.digest);
    assert.equal(cancelled.state, 'cancelled'); assert.equal(cancelled.final, true);
    await assert.rejects(requests.cancel(A, view.digest), { status: 409 });
    await assert.rejects(requests.get(A, 'short'), { code: 'invalid' });
    assert.ok(h.vault.requests.every(r => r.path.startsWith(`/api/v1/secrets/${A}/requests`)));
  } finally { h.close(); }
});

test('notjustme: the grant names the configured secrets, and one the owner narrowed further is honoured before any request', async () => {
  const h = await harness({ narrow: { 'notjustme.us': [`secret:${A}`] } });
  try {
    await h.client.connect({ consented: true });
    assert.deepEqual(h.core.sent.find(m => m.type === 'connected').grants.find(g => g.actions.includes('notjustme:request')).resources, [`secret:${A}`]);
    await h.client.notjustme.requests.open(A, { purpose: 'drill' });
    const before = h.vault.requests.length;
    await assert.rejects(h.client.notjustme.requests.list(B), { code: 'not_granted' });
    await assert.rejects(h.client.notjustme.requests.open(B, { purpose: 'drill' }), { code: 'not_granted' });
    assert.equal(h.vault.requests.length, before);
  } finally { h.close(); }
});

test('notjustme: watch polls to a final state; handoff opens only the request route', async () => {
  const h = await harness();
  try {
    await h.client.connect({ consented: true });
    const { requests, handoff } = h.client.notjustme;
    const view = await requests.open(A, { purpose: 'drill' });
    const states = [];
    const watching = requests.watch(A, view.digest, { interval: 1000, onState: v => { states.push(v.state); if (v.state === 'open') h.vault.setState(A, view.digest, 'rehearsed'); } });
    const last = await watching;
    assert.deepEqual(states, ['open', 'rehearsed']); assert.equal(last.final, true);
    const controller = new AbortController(); controller.abort();
    assert.equal(await requests.watch(A, view.digest, { signal: controller.signal }), null);
    await assert.rejects(requests.watch(A, view.digest, { interval: 10 }), { code: 'invalid' });
    const url = handoff.approve(A, view.digest);
    assert.equal(url, `https://notjustme.us/app/#/s/${A}/r/${view.digest}`);
    assert.deepEqual(h.opened, [[url, '_blank', 'noopener,noreferrer']]);
  } finally { h.close(); }
});
