import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServices, validateServicesConfig, DBA_FRAME, servicesGrants, servicesManifest } from '../src/connect/index.js';
import { createNames } from '../src/connect/names.js';
import { hostText } from '../src/connect/errors.js';
import { frameError } from '../src/connect/dba.js';
import { httpError, createTransport } from '../src/connect/transport.js';
import { createStorage } from '../src/core/storage.js';
import { createFakeFrameCore } from '../testing/fixtures/fake-dba/frame-core.js';
import { createFakeCronly } from '../testing/fixtures/services/fake-cronly.js';
import { createFakeSubetha } from '../testing/fixtures/services/fake-subetha.js';
import { createFakeHashbin } from '../testing/fixtures/services/fake-hashbin.js';
import { computeCID } from '../src/core/cid.js';

const ORIGIN = 'https://app.example';
const services = (overrides = {}) => ({ dba: { frame: DBA_FRAME }, cronly: { routes: ['dba'], actions: ['read', 'run', 'change'] },
  subetha: { routes: ['dba'], actions: ['publish', 'subscribe', 'notify'], push: { notification: 'generic' } }, deployments: { [ORIGIN + '/']: {} }, budget: { day: 1, month: 5 }, ...overrides });
const appConfig = (overrides = {}) => ({ slug: 'pages', name: 'Pages', storagePrefix: 'pages', services: services(overrides) });
function memory() { const map = new Map(); return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) }; }
function fakePush() {
  const calls = [], endpoint = { endpoint: 'https://push.example/abc', keys: { p256dh: 'BPk', auth: 'au' } };
  let subscribed = null, permission = 'default';
  const listeners = new Set();
  const registration = { active: { postMessage: m => calls.push(['worker', m]) }, pushManager: {
    subscribe: async options => { calls.push(['subscribe', options.userVisibleOnly, options.applicationServerKey.length]); subscribed = { toJSON: () => endpoint, unsubscribe: async () => { calls.push(['unsubscribe']); subscribed = null; return true; } }; return subscribed; },
    getSubscription: async () => subscribed } };
  const navigator = { serviceWorker: { ready: Promise.resolve(registration), getRegistration: async () => registration, addEventListener: (t, f) => listeners.add(f), removeEventListener: (t, f) => listeners.delete(f) } };
  const Notification = { get permission() { return permission; }, requestPermission: () => { calls.push(['permission']); permission = 'granted'; return Promise.resolve('granted'); } };
  return { calls, navigator, Notification, PushManager: function PushManager() {}, deliver: data => { for (const f of listeners) f({ data }); } };
}
async function harness({ config = appConfig(), approve = true, embedder = ORIGIN, href = ORIGIN + '/' } = {}) {
  const cronly = createFakeCronly(), subetha = createFakeSubetha(), hashbin = createFakeHashbin(), backing = memory(), push = fakePush();
  const storage = createStorage({ prefix: config.storagePrefix, storage: backing });
  const core = createFakeFrameCore({ embedder, services: { 'cronly.org': cronly, 'subetha.us': subetha, 'hashbin.org': hashbin }, panel: { show(reason, origin, done) { queueMicrotask(() => done(approve)); }, hide() {} } });
  let attached = 0;
  const attach = async () => { attached++; const channel = new MessageChannel(); core.attach(channel.port2); return { port: channel.port1, show() {}, hide() {}, remove() { channel.port1.close(); channel.port2.close(); } }; };
  const client = await createServices({ config, href, location: { origin: new URL(href).origin, href }, storage, attach, navigator: push.navigator, Notification: push.Notification, PushManager: push.PushManager });
  return { client, cronly, subetha, hashbin, core, backing, push, attachedCount: () => attached, close() { client?.destroy(); core.close(); } };
}
const sentText = core => JSON.stringify(core.sent, (k, v) => v instanceof Uint8Array ? new TextDecoder().decode(v) : v);

test('services configuration is validated strictly', () => {
  const ok = validateServicesConfig(services(), { slug: 'pages' });
  assert.deepEqual(ok.cronly.namespaces, ['pages']);
  assert.equal(ok.deployments[ORIGIN + '/'].dba, true);
  assert.equal(validateServicesConfig(services({ deployments: { 'https://curtcox.github.io/pages/': {} } }), { slug: 'pages' }).deployments['https://curtcox.github.io/pages/'].dba, false, 'shared recovery origins default to DBA off');
  assert.equal(validateServicesConfig(services({ dba: { frame: 'http://127.0.0.1:8001/testing/fixtures/fake-dba/frame/v1/' } }), { slug: 'pages' }).dba.frame.startsWith('http://127.0.0.1:8001/'), true);
  const bad = [
    { dba: { frame: 'https://devicebasedauth.org/frame/v2/' } }, { dba: { frame: 'https://dba.example/frame/v1' } }, { dba: { frame: 'http://dba.example/frame/v1/' } },
    { cronly: { routes: ['dba'], actions: ['read'], origin: 'https://cron.example/x/' } }, { cronly: { routes: ['dba'], actions: ['read'], origin: 'http://cron.example' } },
    { cronly: { routes: ['dba'], actions: ['read'], origin: 'https://subetha.us' } }, { hashbin: { routes: ['dba'], actions: ['content:write'], origin: 'https://cron.example/?x' } },
    { cronly: { routes: ['direct'], actions: ['read'] } }, { cronly: { routes: ['dba', 'direct'], actions: ['read'] } }, { cronly: { routes: ['dba'], actions: ['prose'] } },
    { cronly: { routes: ['dba'], actions: ['secrets:write'] } }, { cronly: { routes: ['dba'], actions: ['read'], namespaces: ['pages_x'] } },
    { cronly: { routes: ['dba'], actions: ['read'], namespaces: ['pages--x'] } }, { cronly: { routes: ['dba'], actions: ['read'], namespaces: ['-pages'] } },
    { cronly: { routes: ['dba'], actions: ['read'], namespaces: ['*'] } }, { subetha: { routes: ['dba'], actions: ['notify', 'subscribe'] } },
    { subetha: { routes: ['dba'], actions: ['publish'], push: {} } }, { deployments: { 'https://app.example/?x=1': {} } }, { deployments: {} },
    { budget: { day: 1 } }, { budget: { day: -1, month: 1 } }, { extra: true }, { cronly: { routes: ['dba'], actions: ['read'], token: 'x' } },
  ];
  for (const overrides of bad) assert.throws(() => validateServicesConfig(services(overrides), { slug: 'pages' }), { code: 'config' }, JSON.stringify(overrides));
  assert.throws(() => validateServicesConfig(services(), { slug: 'Pages_Online' }), /namespaces is required/);
  assert.deepEqual(validateServicesConfig(services({ cronly: { routes: ['dba'], actions: ['read'], namespaces: ['*'], wholeAccount: true } }), { slug: 'pages' }).cronly.namespaces, ['*']);
  assert.equal(validateServicesConfig(undefined), undefined);
});

test('a self-hosted DBA frame and service origins replace the default instances everywhere', async () => {
  const own = { dba: { frame: 'https://dba.example/frame/v1.2/' }, cronly: { routes: ['dba'], actions: ['read', 'run', 'change'], origin: 'https://cron.example' }, subetha: undefined };
  const valid = validateServicesConfig(services(own), { slug: 'pages' });
  assert.equal(valid.dba.frame, 'https://dba.example/frame/v1.2/');
  assert.deepEqual([valid.cronly.origin, valid.cronly.audience, valid.sites.cronly.audience, valid.sites.subetha.audience], ['https://cron.example', 'cron.example', 'cron.example', 'subetha.us']);
  assert.deepEqual(servicesGrants(valid).map(g => g.audience), ['cron.example']);
  const cronlySite = createFakeCronly({ origin: 'https://cron.example', balance: 0 }), backing = memory();
  const core = createFakeFrameCore({ embedder: ORIGIN, sites: { 'cron.example': 'cronly.org' }, services: { 'cron.example': cronlySite }, panel: { show(reason, origin, done) { queueMicrotask(() => done(true)); }, hide() {} } });
  const attach = async () => { const channel = new MessageChannel(); core.attach(channel.port2); return { port: channel.port1, show() {}, hide() {}, remove() { channel.port1.close(); channel.port2.close(); } }; };
  const client = await createServices({ config: appConfig(own), href: ORIGIN + '/', location: { origin: ORIGIN, href: ORIGIN + '/' }, storage: createStorage({ prefix: 'pages', storage: backing }), attach });
  try {
    const described = client.describe();
    assert.equal(described.via, 'https://dba.example');
    assert.deepEqual(described.destinations.map(d => d.origin), ['https://cron.example']);
    assert.deepEqual(described.manifest.grants.map(g => g.aud), ['cron.example']);
    await client.connect({ consented: true });
    const action = { type: 'http', method: 'GET', url: 'https://example.com/ping' };
    await assert.rejects(client.cronly.actions.save('ping', action, { confirmedCost: (await client.quote('cronly.actions.save', 'ping', action)).cost }),
      error => error.code === 'payment_required' && error.depositUrl === 'https://cron.example/app.html#account');
    assert.ok(core.sent.length && !JSON.stringify(core.sent).includes('cronly.org/'), 'nothing goes to the default instance');
    // ^service-host-messages: text names the configured hosts, not the default instances.
    assert.deepEqual(client.hosts, { dba: 'dba.example', cronly: 'cron.example', subetha: 'subetha.us', hashbin: 'hashbin.org', notjustme: 'notjustme.us' });
    assert.equal(frameError('not_connected', 'dba.example').message, 'Connect through dba.example first.');
    const transport = createTransport({ frame: { host: 'dba.example', audiences: ['cron.example'] }, sites: { notjustme: { origin: 'https://nj.example', audience: 'nj.example' } } });
    await assert.rejects(transport.send({ service: 'notjustme', path: '/api/requests' }), error => error.code === 'not_granted' && error.message === "This app's dba.example approval does not include nj.example. Connect again to ask for it.");
    assert.equal(httpError('notjustme', 409, { code: 'job_access_unavailable' }, new Headers(), {}).message.includes('devicebasedauth.org'), true, 'httpError keeps default text; send names hosts');
    assert.equal(hostText('Approve on devicebasedauth.org, then notjustme.us; app.p2pmfa.org and xcronly.org stay.', { dba: 'dba.example', notjustme: 'nj.example', cronly: 'cron.example' }),
      'Approve on dba.example, then nj.example; app.p2pmfa.org and xcronly.org stay.');
  } finally { client.destroy(); core.close(); }
});

test('namespaces map with separators that never occur inside a namespace', () => {
  const cronly = createNames({ service: 'cronly', namespaces: ['pages', 'shared'], separator: '--', full: /^[a-z0-9-]{1,64}$/ });
  assert.equal(cronly.qualify('nightly').full, 'pages--nightly');
  assert.equal(cronly.qualify('shared:nightly').full, 'shared--nightly');
  for (const name of ['pro:x', 'Nightly', 'a--b', 'a_b', '-a', '', 'x'.repeat(70)]) assert.throws(() => cronly.qualify(name), { code: 'namespace' }, name);
  assert.equal(cronly.parse('pages-pro--x'), null, 'pages does not match pages-pro');
  assert.equal(cronly.parse('pages--x').name, 'x');
  assert.equal(cronly.parse('shared--x').name, 'shared:x');
  const topics = createNames({ service: 'subetha', namespaces: ['pages'], separator: '_', full: /^[A-Za-z0-9_-]{1,64}$/ });
  assert.equal(topics.qualify('inbox').full, 'pages_inbox');
  assert.equal(topics.parse('pages-pro_inbox'), null);
  assert.deepEqual(servicesGrants(validateServicesConfig(services(), { slug: 'pages' })).map(g => g.resources), [['job:pages--*', 'action:pages--*'], ['@me/pages_*']]);
});

test('creation does no network work, creates no frame and needs consent', async () => {
  const h = await harness();
  try {
    assert.equal(h.attachedCount(), 0);
    const info = h.client.describe();
    assert.deepEqual(info.destinations.map(d => d.origin), ['https://cronly.org', 'https://subetha.us']);
    assert.equal(info.via, 'https://devicebasedauth.org');
    assert.equal((await h.client.status()).frame.state, 'none');
    assert.equal(h.client.push.status().enabled, false);
    await assert.rejects(h.client.cronly.jobs.list(), { code: 'not_connected' });
    await assert.rejects(h.client.connect(), { code: 'consent' });
    assert.equal(h.attachedCount(), 0, 'no frame before consented connect');
    assert.equal(h.push.calls.length, 0, 'no notification prompt or push subscription');
    assert.equal(h.cronly.requests.length + h.subetha.requests.length, 0);
  } finally { h.close(); }
});

test('recovery and unmatched deployments get no services and no frame', async () => {
  const shared = await harness({ config: appConfig({ deployments: { 'https://curtcox.github.io/pages/': {} } }), href: 'https://curtcox.github.io/pages/' });
  try { assert.equal(shared.client.available, false); assert.match(shared.client.reason, /shared recovery/); assert.equal(shared.client.cronly, null); await assert.rejects(shared.client.connect({ consented: true }), { code: 'unavailable' }); assert.equal(shared.attachedCount(), 0); } finally { shared.close(); }
  const other = await harness({ href: 'https://other.example/' });
  try { assert.equal(other.client.available, false); assert.equal(other.client.subetha, null); } finally { other.close(); }
});

test('cronly jobs, actions, runs and results through the frame', async () => {
  const h = await harness();
  try {
    await h.client.connect({ consented: true });
    assert.equal(h.attachedCount(), 1);
    assert.deepEqual(h.core.sent.find(m => m.type === 'connected').grants[0].resources, ['job:pages--*', 'action:pages--*']);
    const { cronly } = h.client, action = { type: 'http', method: 'GET', url: 'https://example.com/ping' };
    const actionQuote = await h.client.quote('cronly.actions.save', 'ping', action);
    assert.deepEqual(actionQuote, { operation: 'cronly.actions.save', cost: 0.001, currency: 'USD', sufficient: true, balance: 5 }, 'J8 price, sufficiency and balance');
    await cronly.actions.save('ping', action, { confirmedCost: actionQuote.cost });
    assert.ok(h.cronly.actions.has('pages--ping'));
    assert.deepEqual(await cronly.actions.get('ping'), { name: 'ping', type: 'http', method: 'GET', url: 'https://example.com/ping', body: '', timeoutSeconds: 10 });
    const job = { action: 'ping', cron: '0 9 * * 1', timezone: 'UTC', retries: 2, budget: { day: 0.25 } };
    await cronly.jobs.save('nightly', job, { confirmedCost: (await h.client.quote('cronly.jobs.save', 'nightly', job)).cost });
    assert.deepEqual(h.cronly.jobs.get('pages--nightly').budget, { day: 250000 }, 'budgets go to cronly as integer micro-dollars');
    const [listed] = await cronly.jobs.list();
    assert.deepEqual([listed.name, listed.action, listed.enabled, listed.retries, listed.budget.day, listed.runtime.nextFire], ['nightly', 'ping', true, 2, 0.25, '2026-12-07T09:00:00.000Z']);
    assert.deepEqual(cronly.editable(listed), { action: 'ping', cron: '0 9 * * 1', timezone: 'UTC', overlap: 'skip', missed: 'skip', retries: 2, enabled: true, budget: { day: 0.25 } }, 'the editor saves the whole definition back');
    assert.ok(h.cronly.requests.some(r => r.path === '/api/jobs?prefix=pages--'));
    assert.ok(h.cronly.requests.filter(r => r.method !== 'GET' && !r.path.includes('dry_run')).every(r => /^[0-9a-f-]{36}$/.test(r.idempotency)), 'every confirmed change carries its own Idempotency-Key');
    await cronly.jobs.pause('nightly', { confirmedCost: (await h.client.quote('cronly.jobs.pause', 'nightly')).cost });
    assert.equal((await cronly.jobs.get('nightly')).enabled, false);
    await assert.rejects(h.client.quote('cronly.run', 'nightly'), error => error.code === 'conflict' && error.detail === 'job_disabled' && /paused/.test(error.message));
    await cronly.jobs.resume('nightly', { confirmedCost: (await h.client.quote('cronly.jobs.resume', 'nightly')).cost });
    h.cronly.output = '<img src=x onerror=alert(1)>' + 'x'.repeat(100 * 1024);
    const run = await cronly.run('nightly', {}, { confirmedCost: (await h.client.quote('cronly.run', 'nightly')).cost });
    assert.equal(run.job, 'nightly');
    assert.ok(run.id.length > 64 && run.id.includes(':manual:'), 'long manual run ids are accepted');
    const { items, nextCursor } = await cronly.runs.list({ job: 'nightly' });
    assert.equal(nextCursor, null);
    const detail = await cronly.runs.get(items[0].id);
    assert.equal(detail.status, 'success');
    assert.ok(detail.output.startsWith('<img src=x'), 'output stays inert text');
    assert.deepEqual([detail.outputType, detail.contentType, detail.truncated, detail.output.length], ['http', 'text/plain', true, 8192], 'the documented result shape');
    const summaries = await cronly.runs.list();
    assert.equal(summaries.summary, true);
    assert.ok(h.cronly.requests.some(r => r.path === '/api/runs?prefix=pages--'), 'unfiltered history is narrowed to the namespace');
    assert.match((await cronly.explainCron('0 9 * * 1')).explanation, /0 9/);
    await cronly.jobs.remove('nightly', { confirmedCost: (await h.client.quote('cronly.jobs.remove', 'nightly')).cost });
    assert.equal((await cronly.jobs.list()).length, 0);
    assert.ok(Math.abs(h.client.budget.spent().day - 0.007) < 1e-9, 'settled costs are recorded');
  } finally { h.close(); }
});

test('cronly triggers, action rules, refusals and error costs', async () => {
  const h = await harness();
  try {
    await h.client.connect({ consented: true });
    const { cronly } = h.client;
    for (const bad of [{ url: 'https://example.com/', body: 'x' }, { url: 'https://example.com/', method: 'POST', body: 'x'.repeat(32769) }, { url: 'https://example.com/', headers: { Host: 'x' } },
      { url: 'https://example.com/', headers: { 'X-A': 'a\r\nb' } }, { url: 'https://example.com/', success_status: [[299, 200]] }, { url: 'https://{{input.host}}/' },
      { url: 'https://example.com/', headers: { 'X-Token': '{{secret.token}}' } }, { url: 'https://example.com/', headers: { 'X-A': '{{dba.hashbin.org}}' } }]) {
      await assert.rejects(h.client.quote('cronly.actions.save', 'a', bad), { code: 'invalid' }, JSON.stringify(bad));
    }
    const living = { url: 'https://hashbin.org/api/living/x/run', method: 'POST', headers: { Authorization: '{{dba.hashbin.org}}' } };
    await cronly.actions.save('living', living, { confirmedCost: (await h.client.quote('cronly.actions.save', 'living', living)).cost });
    await assert.rejects(h.client.quote('cronly.jobs.save', 'x', { action: 'living', budget: { day: 0.0000001 } }), { code: 'invalid' });
    const job = { action: 'living', cron: null };
    await cronly.jobs.save('hook', job, { confirmedCost: (await h.client.quote('cronly.jobs.save', 'hook', job)).cost });
    const quote = await h.client.quote('cronly.triggers.create', 'hook', { verify: 'github' });
    const created = await cronly.triggers.create('hook', { verify: 'github' }, { confirmedCost: quote.cost });
    assert.match(created.url, /^https:\/\/cronly\.org\/hook\/tk_/);
    assert.match(created.secret, /^ghs_cronly_/);
    assert.ok(![...h.backing.map.values()].some(v => v.includes(created.secret) || v.includes(created.url)), 'trigger secrets are never stored');
    assert.deepEqual((await cronly.triggers.list('hook')).map(t => [t.id, t.verify, t.revoked]), [[created.id, 'github', false]]);
    await cronly.triggers.revoke('hook', created.id, { confirmedCost: (await h.client.quote('cronly.triggers.revoke', 'hook', created.id)).cost });
    assert.equal((await cronly.triggers.list('hook'))[0].revoked, true);
    h.cronly.balance = 10;
    const runQuote = await h.client.quote('cronly.run', 'hook');
    assert.equal(runQuote.sufficient, false, 'quotes say when the balance is too low');
    await assert.rejects(cronly.run('hook', {}, { confirmedCost: runQuote.cost }), error => error.code === 'payment_required' && error.depositUrl === 'https://cronly.org/app.html#account' && error.required === 0.002);
  } finally { h.close(); }
});

test('cronly one-time runs: quoted with their execution price, scheduled with the reviewed definition, listed and cancelled', async () => {
  const h = await harness();
  try {
    await h.client.connect({ consented: true });
    const { cronly } = h.client;
    const ping = { url: 'https://example.com/ping', method: 'POST' };
    await cronly.actions.save('ping', ping, { confirmedCost: (await h.client.quote('cronly.actions.save', 'ping', ping)).cost });
    const job = { action: 'ping', cron: null };
    await cronly.jobs.save('ping', job, { confirmedCost: (await h.client.quote('cronly.jobs.save', 'ping', job)).cost });
    const at = new Date(Date.now() + 3600e3), value = { at, input: { case: 'x1' } };
    await assert.rejects(cronly.once.schedule('ping', value, { confirmedCost: 0.0001 }), { code: 'quote_required' }, 'a one-time run needs its quote first');
    for (const bad of [{ at: '2026-12-12T09:00:00' }, { at: 'soon' }, { at, extra: 1 }, { at, input: { n: 1 } }]) await assert.rejects(h.client.quote('cronly.once.schedule', 'ping', bad), { code: 'invalid' }, JSON.stringify(bad));
    const quote = await h.client.quote('cronly.once.schedule', 'ping', value);
    assert.deepEqual([quote.cost, quote.executionCost], [0.0001, 0.002]);
    const once = await cronly.once.schedule('ping', value, { confirmedCost: quote.cost });
    assert.deepEqual([once.state, once.at, once.executionLimit], ['scheduled', at.toISOString(), 0.002]);
    const sent = h.cronly.requests.find(r => r.method === 'POST' && r.path === '/api/jobs/pages--ping/once');
    assert.ok(sent.idempotency, 'scheduling carries an Idempotency-Key');
    assert.deepEqual((await cronly.once.list('ping')).map(r => [r.id, r.state]), [[once.id, 'scheduled']]);
    assert.equal((await cronly.once.get('ping', once.id)).state, 'scheduled');
    const cancelled = await cronly.once.cancel('ping', once.id, { confirmedCost: (await h.client.quote('cronly.once.cancel', 'ping', once.id)).cost });
    assert.equal(cancelled.state, 'cancelled');
    h.cronly.once.get('pages--ping').get(once.id).state = 'dispatched';
    await assert.rejects(h.client.quote('cronly.once.cancel', 'ping', once.id), { status: 409 });
    await assert.rejects(cronly.once.get('ping', 'short'), { code: 'invalid' });
  } finally { h.close(); }
});

test('subetha topics:setup: an app reads and sets the public-channel part of its own topics\' policy', async () => {
  const h = await harness({ config: appConfig({ subetha: { routes: ['dba'], actions: ['publish', 'subscribe', 'topics:setup'] } }) });
  try {
    await h.client.connect({ consented: true });
    const { subetha } = h.client;
    assert.equal(await subetha.policy('p-w1'), null, 'a topic that does not exist yet has no policy');
    const set = await subetha.setPolicy('p-w1', { publicRead: true, retentionSeconds: 2592000, dailyCap: 0.1, monthlyCap: 1 });
    assert.deepEqual(set, { publicRead: true, retentionSeconds: 2592000, dailyCap: 0.1, monthlyCap: 1, maxCostPerMessage: null, ratePerMinute: null, burst: null });
    assert.deepEqual(h.subetha.policies.get('@alice/pages_p-w1'), { public_read: true, retention_s: 2592000, daily_cap_micros: 100000, monthly_cap_micros: 1000000 });
    assert.equal((await subetha.policy('p-w1')).publicRead, true);
    for (const bad of [{ allowedPublishers: [] }, { publicRead: 'yes' }, { dailyCap: -1 }, { burst: 0 }, { retentionSeconds: 1.5 }]) await assert.rejects(subetha.setPolicy('p-w1', bad), { code: 'invalid' }, JSON.stringify(bad));
  } finally { h.close(); }
  const without = await harness();
  try {
    await without.client.connect({ consented: true });
    await assert.rejects(without.client.subetha.setPolicy('p-w1', { publicRead: true }), { code: 'forbidden_action' });
  } finally { without.close(); }
});

test('names outside the namespaces are refused before any request', async () => {
  const h = await harness();
  try {
    await h.client.connect({ consented: true });
    const before = h.cronly.requests.length + h.subetha.requests.length;
    await assert.rejects(h.client.cronly.jobs.get('other:nightly'), { code: 'namespace' });
    await assert.rejects(h.client.quote('cronly.jobs.save', 'x', { action: 'pro:ping' }), { code: 'namespace' });
    await assert.rejects(h.client.quote('subetha.send', 'Bad Topic', { message: 'hi' }), { code: 'namespace' });
    await assert.rejects(h.client.subetha.subscribe(['other:inbox']), { code: 'namespace' });
    assert.equal(h.cronly.requests.length + h.subetha.requests.length, before);
  } finally { h.close(); }
});

test('every paid call needs a matching quote, a confirmed cost and a reservation first', async () => {
  const h = await harness({ config: appConfig({ budget: { day: 0.0015, month: 5 } }) });
  try {
    await h.client.connect({ consented: true });
    const action = { url: 'https://example.com/' };
    await assert.rejects(h.client.cronly.actions.save('ping', action, { confirmedCost: 1 }), { code: 'quote_required' });
    const quote = await h.client.quote('cronly.actions.save', 'ping', action);
    await assert.rejects(h.client.cronly.actions.save('ping', action, {}), { code: 'quote_required' });
    await assert.rejects(h.client.cronly.actions.save('ping', action, { confirmedCost: quote.cost / 2 }), { code: 'quote_required' });
    await assert.rejects(h.client.cronly.actions.save('other', action, { confirmedCost: quote.cost }), { code: 'quote_required' }, 'quote is per operation and arguments');
    await h.client.cronly.actions.save('ping', action, { confirmedCost: quote.cost });
    await assert.rejects(h.client.cronly.actions.save('ping', action, { confirmedCost: quote.cost }), { code: 'quote_required' }, 'one confirmation per quote');
    const second = await h.client.quote('cronly.actions.save', 'ping', action);
    const writes = () => h.cronly.requests.filter(r => r.method === 'PUT' && !r.path.includes('dry_run')).length;
    const before = writes();
    await assert.rejects(h.client.cronly.actions.save('ping', action, { confirmedCost: second.cost }), { code: 'budget' });
    assert.equal(writes(), before, 'refused reservations send nothing');
    const message = { message: 'hi' };
    await assert.rejects(h.client.subetha.send('inbox', message, { confirmedCost: 1 }), { code: 'quote_required' });
    assert.ok(h.backing.map.has('pages:services:budget'), 'the ledger uses prefixed storage');
  } finally { h.close(); }
});

test('subetha send, live subscribe, catch-up, get and ack', async () => {
  const h = await harness();
  try {
    await h.client.connect({ consented: true });
    const { subetha } = h.client, received = [], controller = new AbortController();
    const quote = await h.client.quote('subetha.send', 'inbox', { title: 'Hi', message: 'first', priority: 4, tags: ['news'] });
    assert.equal(quote.cost, 0.0005);
    assert.equal(h.client.budget.spent().day, 0.0001, 'the dry-run estimate is not recorded as spending');
    const sent = await subetha.send('inbox', { title: 'Hi', message: 'first', priority: 4, tags: ['news'] }, { confirmedCost: quote.cost });
    assert.match(h.subetha.requests.at(-1).idempotency, /^[0-9a-f-]{36}$/, 'sends carry an Idempotency-Key');
    const listening = subetha.subscribe(['inbox'], { signal: controller.signal, onMessage: m => received.push(m) });
    await new Promise(r => setTimeout(r, 20));
    h.subetha.publish('@alice/pages_inbox', { title: '<b>x</b>', message: '<script>alert(1)</script>', click: 'https://evil.example/' });
    h.subetha.publish('@alice/pages-pro_inbox', { message: 'not ours' });
    h.subetha.publish('@alice/pages_inbox', { message: 'ciphertext==', enc: { alg: 'xchacha20poly1305', kid: 'k', nonce: 'n' } });
    await new Promise(r => setTimeout(r, 30));
    controller.abort(); await listening;
    assert.deepEqual(received.map(m => [m.topic, m.message, m.encrypted]), [['inbox', 'first', false], ['inbox', '<script>alert(1)</script>', false], ['inbox', '', true]]);
    assert.equal(received[0].id, sent.id);
    assert.deepEqual([received[0].priority, received[0].tags], [4, ['news']]);
    assert.deepEqual(Object.keys(received[1]).sort(), ['encrypted', 'id', 'message', 'priority', 'tags', 'time', 'title', 'topic', 'truncated'], 'no click URL, actions or icons survive');
    h.subetha.publish('@alice/pages_inbox', { message: 'while closed', tags: ['urgent'] });
    h.subetha.publish('@alice/pages_inbox', { message: 'also closed' });
    const filtered = await subetha.poll(['inbox'], { tagsAny: ['urgent', 'x'] });
    assert.deepEqual(filtered.map(m => m.message), ['while closed'], 'tag filters reach subetha');
    assert.match(h.subetha.requests.at(-1).path, /tags_any=urgent%2Cx/);
    const caught = await subetha.poll(['inbox']);
    assert.deepEqual(caught.map(m => m.message), ['also closed'], 'catch-up starts after the last seen id');
    assert.ok(h.backing.map.has('pages:services:subetha:seen'));
    const message = await subetha.get('inbox', received[0].id);
    assert.equal(message.message, 'first');
    assert.match(h.subetha.requests.at(-1).path, /\?id=0+1$/, 'read by id');
    assert.equal(await subetha.get('inbox', '0'.repeat(25) + '9'), null);
    assert.deepEqual(await subetha.ack('inbox', message.id, { via: 'webpush' }), { acked: true });
    assert.deepEqual(h.subetha.acks, [{ topic: '@alice/pages_inbox', id: message.id, via: 'webpush' }]);
    assert.deepEqual(await subetha.ack('inbox', '0'.repeat(25) + '9'), { acked: false }, 'an expired message is not an error');
    await assert.rejects(h.client.quote('subetha.send', 'inbox', { message: 'é'.repeat(2049) }), { code: 'invalid' }, 'limits count UTF-8 bytes');
  } finally { h.close(); }
});

test('subetha topics that do not exist yet: polls are empty and the live stream joins them once they exist', async () => {
  const h = await harness();
  try {
    await h.client.connect({ consented: true });
    assert.deepEqual(await h.client.subetha.poll(['fresh', 'other']), [], 'a topic subetha has not seen answers 404, which means nothing yet');
    const received = [], controller = new AbortController();
    h.subetha.publish('@alice/pages_other', { message: 'old' });
    const listening = h.client.subetha.subscribe(['fresh', 'other'], { signal: controller.signal, onMessage: m => received.push(m.message) });
    await new Promise(r => setTimeout(r, 30));
    h.subetha.publish('@alice/pages_other', { message: 'live' });
    await new Promise(r => setTimeout(r, 30));
    controller.abort(); await listening;
    assert.deepEqual(received, ['old', 'live']);
    const live = h.subetha.requests.find(r => !r.path.includes('poll=1') && r.path.includes('/json'));
    assert.match(live.path, /^\/@alice\/pages_other\/json\?since=\d+$/, 'only known topics are streamed, from just before catch-up');
  } finally { h.close(); }
});

test('the app\'s own first send to a missing topic wakes a waiting live subscription at once', async () => {
  const h = await harness();
  try {
    await h.client.connect({ consented: true });
    const received = [], controller = new AbortController();
    // Nothing exists yet: the subscription would otherwise wait the full minute before checking again.
    const listening = h.client.subetha.subscribe(['inbox'], { signal: controller.signal, onMessage: m => received.push(m.message) });
    await new Promise(r => setTimeout(r, 20));
    const value = { message: 'first' };
    await h.client.subetha.send('inbox', value, { confirmedCost: (await h.client.quote('subetha.send', 'inbox', value)).cost });
    await new Promise(r => setTimeout(r, 40));
    controller.abort(); await listening;
    assert.deepEqual(received, ['first']);
  } finally { h.close(); }
});

test('unlinked accounts and HTTP errors give typed, fixed-text errors', async () => {
  const h = await harness();
  try {
    await h.client.connect({ consented: true });
    h.cronly.linked = false; h.subetha.linked = false;
    await assert.rejects(h.client.cronly.jobs.list(), error => error.code === 'not_linked' && error.service === 'cronly' && error.linkUrl === 'https://cronly.org/app.html#account' && !/acct_fake/.test(error.message));
    await assert.rejects(h.client.subetha.poll(['inbox']), error => error.code === 'not_linked' && error.service === 'subetha');
    h.cronly.linked = true;
    await assert.rejects(h.client.cronly.jobs.get('missing'), error => error.code === 'not_found' && error.status === 404 && !/not found"/.test(error.message));
  } finally { h.close(); }
});

test('a subetha account without a handle is a typed no_handle error; the handle is cached after success', async () => {
  const h = await harness();
  try {
    await h.client.connect({ consented: true });
    h.subetha.account.handle = null;
    const whoami = () => h.subetha.requests.filter(r => r.path === '/v1/whoami').length;
    await assert.rejects(h.client.subetha.poll(['inbox']), error => error.code === 'no_handle' && error.service === 'subetha' && error.linkUrl === 'https://subetha.us/console/#tab=devices' && /Choose one on subetha\.us/.test(error.message));
    await assert.rejects(h.client.quote('subetha.send', 'inbox', { message: 'hi' }), { code: 'no_handle' });
    assert.equal(whoami(), 2, 'null is not cached');
    h.subetha.account.handle = 'alice';
    await h.client.subetha.poll(['inbox']);
    await h.client.subetha.poll(['inbox']);
    await h.client.quote('subetha.send', 'inbox', { message: 'hi' });
    assert.equal(whoami(), 3, 'the handle is cached after the first success');
    assert.ok(Math.abs(h.client.budget.spent().day - 0.0003) < 1e-9, 'each charged whoami is recorded');
  } finally { h.close(); }
});

test('no credential or proof crosses the port or reaches app storage', async () => {
  const h = await harness();
  try {
    await h.client.connect({ consented: true });
    const action = { url: 'https://example.com/' };
    await h.client.cronly.actions.save('a', action, { confirmedCost: (await h.client.quote('cronly.actions.save', 'a', action)).cost });
    await h.client.subetha.send('inbox', { message: 'm' }, { confirmedCost: (await h.client.quote('subetha.send', 'inbox', { message: 'm' })).cost });
    await h.client.subetha.poll(['inbox']);
    assert.ok(h.core.credential.startsWith('fake-dba-credential-'));
    const text = sentText(h.core) + JSON.stringify([...h.backing.map]);
    assert.ok(!text.includes(h.core.credential) && !text.includes('fake-dpop-proof') && !/authorization|dpop/i.test(JSON.stringify(h.core.sent.filter(m => m.type === 'head'))));
  } finally { h.close(); }
});

test('the frame must answer for this exact embedder; declined consent stays visible', async () => {
  const wrong = await harness({ embedder: 'https://other.example' });
  try { await assert.rejects(wrong.client.connect({ consented: true }), { code: 'frame' }); } finally { wrong.close(); }
  const declined = await harness({ approve: false });
  try { await assert.rejects(declined.client.connect({ consented: true }), { code: 'consent_declined' }); await assert.rejects(declined.client.cronly.jobs.list(), { code: 'not_connected' }); } finally { declined.close(); }
});

test('Web Push turns on only from an explicit confirmed call and stores only ids', async () => {
  const h = await harness();
  try {
    await h.client.connect({ consented: true });
    assert.equal(h.push.calls.length, 0);
    const quote = await h.client.quote('subetha.push.enable', ['inbox']);
    assert.deepEqual([quote.cost, quote.perMessage, quote.perDay], [0, 0.000006, 0.0000092], 'nothing up front; ongoing prices from the public table');
    const pending = h.client.push.enable({ names: ['inbox'], confirmedCost: quote.cost });
    assert.deepEqual(h.push.calls[0], ['permission'], 'permission is requested synchronously inside the call');
    const status = await pending;
    assert.deepEqual([status.enabled, status.topics, status.endpointId], [true, ['inbox'], 'ep_1']);
    assert.deepEqual(h.push.calls[1], ['subscribe', true, 65]);
    assert.deepEqual(JSON.parse(h.backing.map.get('pages:services:push')), { endpointId: 'ep_1', topics: ['inbox'] });
    assert.deepEqual(h.subetha.subscriptions.map(s => s.topic), ['@alice/pages_inbox']);
    assert.deepEqual(JSON.parse(h.subetha.endpoints.get('ep_1').address), { endpoint: 'https://push.example/abc', keys: { p256dh: 'BPk', auth: 'au' } }, 'only the endpoint and keys');
    assert.equal(h.subetha.requests.filter(r => r.path === '/v1/endpoints' && r.method === 'POST').length, 1, 'one request registers and subscribes');
    h.subetha.publish('@alice/pages_inbox', { message: 'x'.repeat(5000) });
    const payload = JSON.parse(h.subetha.deliveries[0].payload);
    assert.equal(payload.truncated, true);
    assert.match(payload.ack_url, /^https:\/\/subetha\.us\/v1\/hooks\/webpush\/ack\?/);
    // Choosing other topics re-registers the same endpoint and drops the old topic.
    const again = await h.client.push.enable({ names: ['alerts'], confirmedCost: (await h.client.quote('subetha.push.enable', ['alerts'])).cost });
    assert.deepEqual([again.endpointId, again.topics], ['ep_1', ['alerts']]);
    assert.deepEqual(h.subetha.subscriptions.map(s => s.topic), ['@alice/pages_alerts']);
    const opened = [];
    h.client.push.onOpen(value => opened.push(value));
    h.push.deliver({ type: 'fragment-kit-push-open', topic: '@alice/pages_inbox', id: '00000000000000000000000001' });
    h.push.deliver({ type: 'fragment-kit-push-open', topic: '@alice/pages-pro_inbox', id: '00000000000000000000000001' });
    h.push.deliver({ type: 'fragment-kit-push-open', topic: '@alice/pages_inbox', id: 'https://evil.example/' });
    assert.deepEqual(opened, [{ name: 'inbox', id: '00000000000000000000000001' }]);
    // subetha removed the endpoint itself (a gone subscription): refresh notices, disable still succeeds.
    h.subetha.endpoints.clear();
    assert.equal((await h.client.push.refresh()).enabled, false);
    h.backing.map.set('pages:services:push', JSON.stringify({ endpointId: 'ep_9', topics: ['inbox'] }));
    await h.client.push.disable();
    assert.equal(h.backing.map.has('pages:services:push'), false, 'a 404 on disable still turns notifications off');
    await assert.rejects(h.client.push.enable({ names: ['inbox'], confirmedCost: 1 }), { code: 'quote_required' });
  } finally { h.close(); }
});

test('the ordinary kit entry never imports the services entry point', async () => {
  const { stdout } = await import('node:child_process').then(cp => ({ stdout: cp.execFileSync('git', ['grep', '-l', 'connect/', '--', 'src'], { encoding: 'utf8' }) })).catch(() => ({ stdout: '' }));
  assert.deepEqual(stdout.split('\n').filter(f => f && !/^src\/(?:connect|named)\//.test(f)), [], 'only src/named, itself opt-in, builds on it');
  assert.doesNotMatch(await fs.readFile(new URL('../src/index.js', import.meta.url), 'utf8'), /connect|\.\/named\//);
});

test('modern frame connections use one exact-origin composite manifest; explicit v1 stays legacy', async () => {
  const h = await harness();
  try {
    assert.equal(h.attachedCount(), 0);
    const description = h.client.describe();
    assert.equal(description.manifest.dba_app, 1);
    assert.deepEqual(description.manifest.origins, [ORIGIN]);
    assert.equal(description.manifest.budget_usd_per_month, 5);
    await h.client.connect({ consented: true });
    assert.deepEqual(h.core.manifest, description.manifest);
    assert.deepEqual(h.core.manifest.grants.map(g => g.aud), ['cronly.org', 'subetha.us']);
    assert.ok(h.core.manifest.grants.every(g => g.budget_usd_per_month === 5));
  } finally { h.close(); }
  const legacy = await harness({ config: appConfig({ dba: { frame: 'https://devicebasedauth.org/frame/v1/' } }) });
  try { await legacy.client.connect({ consented: true }); assert.equal(legacy.core.manifest, null); } finally { legacy.close(); }
  const value = servicesManifest(validateServicesConfig(services(), { slug: 'pages' }), { name: 'Pages', origin: ORIGIN });
  assert.ok(value.purpose.length > 0);
});

test('frame 1.2: releases, shared hosts, exact budgets, credential grants, gates and forget', async () => {
  assert.equal(DBA_FRAME, 'https://devicebasedauth.org/frame/v1.2/');
  for (const frame of ['https://devicebasedauth.org/frame/v1.1/', 'https://devicebasedauth.org/frame/v1.2/', 'https://devicebasedauth.org/frame/v1.4/', 'https://devicebasedauth.org/frame/v1/']) assert.equal(validateServicesConfig(services({ dba: { frame } }), { slug: 'pages' }).dba.frame, frame);
  for (const host of ['https://team.gitlab.io/app/', 'https://x.codeberg.page/', 'https://contoso.sharepoint.com/sites/a/', 'https://abc.googleusercontent.com/']) assert.equal(validateServicesConfig(services({ deployments: { [host]: {} } }), { slug: 'pages' }).deployments[host].dba, false, host);
  assert.equal(validateServicesConfig(services({ deployments: { 'https://notgithub.io.example/': {} } }), { slug: 'pages' }).deployments['https://notgithub.io.example/'].dba, true);
  assert.throws(() => validateServicesConfig(services({ budget: { day: 1, month: 0.1234567 } }), { slug: 'pages' }), { code: 'config' });
  const shares = validateServicesConfig(services({ cronly: { routes: ['dba'], actions: ['read'], budget: { month: 2 } } }), { slug: 'pages' });
  assert.deepEqual(servicesManifest(shares, { name: 'Pages', origin: ORIGIN }).grants.map(g => g.budget_usd_per_month), [2, 5], 'per-site shares within one combined limit');
  assert.throws(() => validateServicesConfig(services({ cronly: { routes: ['dba'], actions: ['read'], budget: { month: 6 } } }), { slug: 'pages' }), { code: 'config' });
  assert.throws(() => servicesManifest(shares, { name: 'x', purpose: '中'.repeat(1000), origin: 'https://' + 'a'.repeat(6000) + '.example' }), { code: 'config' }, 'manifests stay within 8 KiB');
  assert.equal(servicesManifest(shares, { name: '😀'.repeat(60), origin: ORIGIN }).name.length, 100, 'names are cut on whole code points');

  const h = await harness();
  try {
    const status = await h.client.connect({ consented: true });
    assert.deepEqual(status.grants.map(g => g.audience), ['cronly.org', 'subetha.us'], 'audiences follow from the credential grants\' action prefixes');
    assert.ok(Number.isInteger(status.expiresAt), 'expires_at is epoch seconds');
    h.core.gate(true);
    await new Promise(r => setTimeout(r, 5));
    assert.equal((await h.client.status()).connected, true);
    await h.client.cronly.explainCron('0 9 * * 1');
    h.core.gate(false);
    h.cronly.output = 'y'.repeat(200 * 1024);
    const job = { action: 'ping', cron: '0 9 * * 1' };
    await h.client.cronly.actions.save('ping', { url: 'https://example.com/' }, { confirmedCost: (await h.client.quote('cronly.actions.save', 'ping', { url: 'https://example.com/' })).cost });
    await h.client.cronly.jobs.save('big', job, { confirmedCost: (await h.client.quote('cronly.jobs.save', 'big', job)).cost });
    await h.client.cronly.run('big', {}, { confirmedCost: (await h.client.quote('cronly.run', 'big')).cost });
    // Full run records carry the whole 200 KiB excerpt: the buffered response is one chunk above 64 KiB.
    const { items } = await h.client.cronly.runs.list({ job: 'big' });
    assert.equal(items.length, 1, 'buffered responses above 64 KiB arrive whole');
    const forgetting = h.client.forget();
    const forgotten = await forgetting;
    assert.equal(forgotten.state, 'revoked');
  } finally { h.close(); }
  const partial = await harness();
  try {
    partial.core.approveOnly = ['cronly.org'];
    await partial.client.connect({ consented: true });
    const before = partial.subetha.requests.length;
    await assert.rejects(partial.client.subetha.poll(['inbox']), { code: 'not_granted', service: 'subetha' });
    assert.equal(partial.subetha.requests.length, before, 'nothing is sent to a site the owner did not approve');
  } finally { partial.close(); }
});

test('balances: free last-known values from replies, and metered summaries only with whole-account account:read', async () => {
  assert.throws(() => validateServicesConfig(services({ cronly: { routes: ['dba'], actions: ['read', 'account:read'] } }), { slug: 'pages' }), /account:read needs wholeAccount/);
  const whole = services({ cronly: { routes: ['dba'], actions: ['read', 'account:read'], namespaces: ['*'], wholeAccount: true }, subetha: { routes: ['dba'], actions: ['publish', 'account:read'], namespaces: ['*'], wholeAccount: true } });
  const grants = servicesGrants(validateServicesConfig(whole, { slug: 'pages' }));
  assert.deepEqual(grants.map(g => [g.actions, g.resources]), [[['cronly:read', 'cronly:account:read'], undefined], [['subetha:publish', 'subetha:account:read'], undefined]]);
  const scoped = await harness();
  try {
    await scoped.client.connect({ consented: true });
    await scoped.client.cronly.jobs.list();
    assert.equal(scoped.client.balances().cronly.balance, 5, 'cronly reports the balance on ordinary replies');
    await assert.rejects(scoped.client.balance('cronly'), { code: 'forbidden_action' });
  } finally { scoped.close(); }
  const h = await harness({ config: { slug: 'pages', name: 'Pages', storagePrefix: 'pages', services: whole } });
  try {
    await h.client.connect({ consented: true });
    const summary = await h.client.balance('subetha');
    assert.deepEqual([summary.balance, summary.held, summary.caps.day, summary.caps.month, summary.status], [2.5, 0.001, 1, null, 'active']);
    assert.equal((await h.client.balance('cronly')).balance, 5);
    assert.equal(h.client.balances().subetha.balance, 2.5);
    assert.ok(h.client.budget.spent().day >= 0.000031, 'summary reads are metered and recorded');
    assert.match(h.client.describe().destinations[1].names, /account balance/);
  } finally { h.close(); }
});

test('hashbin: account-wide grant, calculator quotes, capped raw uploads with verified CIDs, personal aliases', async () => {
  const hb = { routes: ['dba'], actions: ['content:write', 'aliases:read', 'aliases:write', 'aliases:purchase', 'account:read'], retentionMonths: 3 };
  for (const bad of [{ ...hb, namespaces: ['pages'] }, { ...hb, actions: ['aliases:purchase'] }, { ...hb, actions: ['content:read'] }, { ...hb, retentionMonths: 0 }, { ...hb, routes: ['sdk'] }])
    assert.throws(() => validateServicesConfig(services({ hashbin: bad }), { slug: 'pages' }), { code: 'config' }, JSON.stringify(bad));
  const only = { dba: { frame: DBA_FRAME }, hashbin: hb, deployments: { [ORIGIN + '/']: {} }, budget: { day: 1, month: 5 } };
  const valid = validateServicesConfig(only, { slug: 'pages' });
  assert.deepEqual(servicesGrants(valid), [{ audience: 'hashbin.org', actions: hb.actions.map(a => `hashbin:${a}`), limits: { spend_usd_per_month: 5 } }], 'HashBin grants carry no resources');
  const h = await harness({ config: { slug: 'pages', name: 'Pages', storagePrefix: 'pages', services: only } });
  try {
    assert.match(h.client.describe().destinations[0].names, /whole HashBin account/);
    await h.client.connect({ consented: true });
    const doc = 'x'.repeat(1000), cid = await computeCID(doc);
    const quote = await h.client.quote('hashbin.publish', doc, { contentType: 'text/plain' });
    assert.deepEqual([quote.cost, quote.cid], [0.06, cid], 'priced by the public calculator for the configured retention');
    await assert.rejects(h.client.hashbin.publish(doc, { contentType: 'text/plain', confirmedCost: 0.05 }), { code: 'quote_required' });
    const published = await h.client.hashbin.publish(doc, { contentType: 'text/plain', confirmedCost: quote.cost });
    assert.deepEqual([published.cid, published.cost, published.extended], [cid, 0.06, false]);
    const upload = h.hashbin.requests.find(r => r.path.startsWith('/api/content'));
    assert.equal(upload.path, '/api/content?retention_months=3&max_cost_cents=6', 'the confirmed price is a ceiling HashBin enforces');
    assert.deepEqual([upload.contentType, upload.idempotency], ['text/plain', null]);
    assert.ok(!h.hashbin.requests.some(r => r.path.includes('dry_run')), 'HashBin has no dry run; none is ever sent');
    assert.equal(h.hashbin.balanceCents, 494);
    await h.client.hashbin.publish(doc, { contentType: 'text/plain', confirmedCost: (await h.client.quote('hashbin.publish', doc, { contentType: 'text/plain' })).cost });
    assert.equal(h.hashbin.content.get(cid).months, 6, 'the same bytes again extend retention, and are charged');
    const tiny = await h.client.quote('hashbin.publish', 'hi');
    assert.equal(tiny.cost, 0, 'inline content is free and needs no calculator call');
    h.hashbin.corruptCid = true;
    await assert.rejects(h.client.hashbin.publish('y'.repeat(100), { confirmedCost: (await h.client.quote('hashbin.publish', 'y'.repeat(100))).cost }), { code: 'invalid_response' });
    h.hashbin.corruptCid = false;
    const before = h.hashbin.requests.length;
    await assert.rejects(h.client.quote('hashbin.publish', new Uint8Array(1024 * 1024 + 1)), { code: 'too_large' });
    assert.equal(h.hashbin.requests.length, before);

    const aliasQuote = await h.client.quote('hashbin.aliases.create', 'notes', cid, { months: 6 });
    assert.equal(aliasQuote.cost, 0.06);
    const created = await h.client.hashbin.aliases.create('notes', cid, { months: 6, confirmedCost: aliasQuote.cost });
    assert.deepEqual([created.name, created.cid], ['notes', cid]);
    assert.match(JSON.parse(JSON.stringify(h.hashbin.requests.at(-1))).path, /personal$/);
    await assert.rejects(h.client.quote('hashbin.aliases.create', 'Bad..Name', cid), { code: 'invalid' });
    const other = await computeCID('z'.repeat(200));
    assert.equal((await h.client.hashbin.aliases.point('notes', other)).cid, other);
    const list = await h.client.hashbin.aliases.list();
    assert.deepEqual([list.personal.length, list.changesLeft, list.monthlyPrice], [1, 99, 0.01]);
    assert.deepEqual(await h.client.hashbin.aliases.resolve('notes'), { cid: other, source: 'personal' });
    await assert.rejects(h.client.hashbin.aliases.create('notes', cid, { months: 6, confirmedCost: (await h.client.quote('hashbin.aliases.create', 'notes', cid, { months: 6 })).cost }), { code: 'conflict', detail: 'name_taken' });
    h.hashbin.balanceCents = 0;
    await assert.rejects(h.client.hashbin.aliases.create('broke', cid, { months: 6, confirmedCost: (await h.client.quote('hashbin.aliases.create', 'broke', cid, { months: 6 })).cost }),
      { code: 'payment_required', depositUrl: 'https://hashbin.org/deposit.html', required: 0.06 });
    h.hashbin.balanceCents = 250;
    assert.equal((await h.client.balance('hashbin')).balance, 2.5);
  } finally { h.close(); }
});
