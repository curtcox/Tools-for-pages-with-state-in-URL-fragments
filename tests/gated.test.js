import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServices, DBA_FRAME } from '../src/connect/index.js';
import { createPending, PENDING_KEY } from '../src/connect/gated.js';
import { createStorage } from '../src/core/storage.js';
import { createBudget } from '../src/ai/budget.js';
import { computeCID } from '../src/core/cid.js';
import { createFakeFrameCore } from '../testing/fixtures/fake-dba/frame-core.js';
import { createFakeSubetha } from '../testing/fixtures/services/fake-subetha.js';
import { createFakeHashbin } from '../testing/fixtures/services/fake-hashbin.js';

const ORIGIN = 'https://app.example';
const config = {
  slug: 'pages', name: 'Pages', storagePrefix: 'pages',
  services: { dba: { frame: DBA_FRAME }, hashbin: { routes: ['dba'], actions: ['content:write'], retentionMonths: 1 },
    subetha: { routes: ['dba'], actions: ['publish', 'subscribe'] }, deployments: { [ORIGIN + '/']: {} }, budget: { day: 1, month: 5 } },
};
function memory() { const map = new Map(); return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) }; }

/** One fake devicebasedauth.org (release 1.4) and its services; `open()` is one page load of the app. */
function world({ durableGates = true } = {}) {
  const hashbin = createFakeHashbin(), subetha = createFakeSubetha(), backing = memory();
  const flaky = { failNext: false, handle(request, context) { if (flaky.failNext) { flaky.failNext = false; throw new Error('connection reset'); } return hashbin.handle(request, context); } };
  const core = createFakeFrameCore({ embedder: ORIGIN, durableGates, services: { 'hashbin.org': flaky, 'subetha.us': subetha }, panel: { show(reason, origin, done) { queueMicrotask(() => done(true)); }, hide() {} } });
  const clients = [];
  async function open() {
    const storage = createStorage({ prefix: 'pages', storage: backing });
    const attach = async () => { const channel = new MessageChannel(); core.attach(channel.port2); return { port: channel.port1, show() {}, hide() {}, remove() { channel.port1.close(); channel.port2.close(); } }; };
    const client = await createServices({ config, href: ORIGIN + '/', location: { origin: ORIGIN, href: ORIGIN + '/' }, storage, attach });
    clients.push(client);
    await client.connect({ consented: true });
    return client;
  }
  return { hashbin, subetha, core, backing, flaky, open, close() { for (const c of clients) c.destroy(); core.close(); } };
}
const doc = 'x'.repeat(1000);
async function publishHeld(w, client) {
  const quote = await client.quote('hashbin.publish', doc, { contentType: 'text/plain' });
  w.core.holdNext({ missing: '2 of 3 approvals', notBefore: 2000000000, expiresAt: 2000086400 });
  return { quote, result: await client.hashbin.publish(doc, { contentType: 'text/plain', confirmedCost: quote.cost }) };
}
const uploads = w => w.hashbin.requests.filter(r => r.path.startsWith('/api/content'));

test('a held paid call resolves with {pending}, keeps its reservation and stores no body', async () => {
  const w = world();
  try {
    const client = await w.open();
    const { quote, result } = await publishHeld(w, client);
    assert.equal(typeof result.pending, 'string');
    assert.equal(uploads(w).length, 0, 'nothing reached HashBin');
    const [item] = client.pending.list();
    assert.deepEqual([item.state, item.service, item.operation, item.name, item.missing, item.notBefore, item.cost], ['waiting', 'hashbin', 'hashbin.publish', await computeCID(doc), '', 2000000000, quote.cost]);
    assert.equal(w.core.sent.find(m => m.type === 'pending').missing, null, 'pending carries no summary; gate_status does');
    assert.equal((await client.pending.refresh())[0].missing, '2 of 3 approvals');
    assert.ok(Math.abs(client.budget.spent().day - quote.cost) < 1e-9, 'the confirmed price stays reserved while waiting');
    const stored = w.backing.map.get('pages:' + PENDING_KEY);
    assert.ok(!stored.includes('xxxx'), 'the document is never stored');
    assert.ok(!/fake-dba-credential|dpop/i.test(stored), 'no credential or proof is stored');
  } finally { w.close(); }
});

test('resuming: refused while waiting, refused with other bytes, sent once when ready', async () => {
  const w = world();
  try {
    const client = await w.open();
    const { quote, result } = await publishHeld(w, client);
    await assert.rejects(client.pending.resume(result.pending, doc, { contentType: 'text/plain' }), { code: 'gate_pending' });
    assert.equal(client.pending.get(result.pending).state, 'waiting', 'a resume the gate has not allowed leaves it waiting');
    assert.equal(uploads(w).length, 0);
    w.core.decideGate(w.core.gates[0], 'allowed');
    assert.equal((await client.pending.refresh())[0].state, 'ready');
    await assert.rejects(client.pending.resume(result.pending, 'y'.repeat(1000), { contentType: 'text/plain' }), { code: 'invalid' }, 'different bytes have a different CID');
    await assert.rejects(client.pending.resume(result.pending, doc, { contentType: 'application/octet-stream' }), { code: 'digest_mismatch' });
    assert.equal(uploads(w).length, 0);
    const published = await client.pending.resume(result.pending, doc, { contentType: 'text/plain', confirmedCost: 99 });
    assert.equal(published.cid, await computeCID(doc));
    assert.equal(uploads(w).length, 1);
    assert.match(uploads(w)[0].path, new RegExp(`max_cost_cents=${Math.round(quote.cost * 100)}$`), 'the originally confirmed price is the ceiling, not a later one');
    assert.equal(client.pending.get(result.pending).state, 'done');
    await assert.rejects(client.pending.resume(result.pending, doc, { contentType: 'text/plain' }), { code: 'invalid' }, 'a done request is never sent again');
    assert.equal(uploads(w).length, 1);
  } finally { w.close(); }
});

test('denied and cancelled requests release their reservation', async () => {
  const w = world();
  try {
    const client = await w.open();
    const first = (await publishHeld(w, client)).result.pending;
    w.core.decideGate(w.core.gates[0], 'denied');
    await client.pending.refresh();
    assert.equal(client.pending.get(first).state, 'denied');
    assert.equal(client.budget.spent().day, 0);
    const second = (await publishHeld(w, client)).result.pending;
    assert.equal((await client.pending.cancel(second)).state, 'cancelled');
    assert.equal(client.budget.spent().day, 0);
    await assert.rejects(client.pending.resume(second, doc, { contentType: 'text/plain' }), { code: 'invalid' });
    assert.equal(uploads(w).length, 0);
  } finally { w.close(); }
});

test('a pending operation survives a reload and resumes with the original idempotency key', async () => {
  const w = world();
  try {
    let client = await w.open();
    const quote = await client.quote('subetha.send', 'inbox', { message: 'hello' });
    w.core.holdNext();
    const { pending } = await client.subetha.send('inbox', { message: 'hello' }, { confirmedCost: quote.cost });
    const original = w.core.sent.find(m => m.type === 'pending');
    assert.ok(original);
    client.destroy();
    client = await w.open();
    assert.equal(client.pending.get(pending).state, 'waiting');
    w.core.decideGate(w.core.gates[0], 'allowed');
    const sent = await client.pending.resume(pending, 'inbox', { message: 'hello' });
    assert.equal(typeof sent.id, 'string');
    assert.equal(w.subetha.messages.length, 1, 'sent once');
    assert.equal(w.core.resumed.length, 1);
    assert.match(w.core.resumed[0].idempotency, /^[0-9a-f-]{36}$/, 'the key from the original click');
    assert.equal(client.pending.get(pending).state, 'done');
    const ledger = JSON.parse(w.backing.map.get('pages:services:budget'));
    const held = ledger.find(r => r.id);
    assert.ok(held && held.cost <= quote.cost + 1e-9, 'the held reservation was settled after the reload');
  } finally { w.close(); }
});

test('a lost reply after resuming is uncertain and never resent', async () => {
  const w = world();
  try {
    const client = await w.open();
    const { quote, result } = await publishHeld(w, client);
    w.core.decideGate(w.core.gates[0], 'allowed');
    w.flaky.failNext = true;
    await assert.rejects(client.pending.resume(result.pending, doc, { contentType: 'text/plain' }), { code: 'network_error' });
    assert.equal(client.pending.get(result.pending).state, 'uncertain');
    assert.ok(Math.abs(client.budget.spent().day - quote.cost) < 1e-9, 'an uncertain charge stays reserved');
    await assert.rejects(client.pending.resume(result.pending, doc, { contentType: 'text/plain' }), { code: 'invalid' });
    assert.deepEqual(w.core.gates, [], 'the frame spent the gate request');
    await client.pending.refresh();
    assert.equal(client.pending.get(result.pending).state, 'uncertain');
  } finally { w.close(); }
});

test('a resume the gate denies ends it; cancelling one already allowed reports it expired', async () => {
  const w = world();
  try {
    const client = await w.open();
    const first = (await publishHeld(w, client)).result.pending;
    w.core.decideGate(w.core.gates[0], 'denied');
    await assert.rejects(client.pending.resume(first, doc, { contentType: 'text/plain' }), { code: 'gate_denied' });
    assert.equal(client.pending.get(first).state, 'denied');
    assert.equal(client.budget.spent().day, 0);
    const second = (await publishHeld(w, client)).result.pending;
    w.core.decideGate(w.core.gates[0], 'allowed');
    assert.equal((await client.pending.cancel(second)).state, 'expired');
    assert.equal(uploads(w).length, 0);
  } finally { w.close(); }
});

test('with 8 requests open in the frame, the next paid call is not durable and waits as before', async () => {
  const w = world();
  try {
    const client = await w.open();
    for (let n = 0; n < 8; n++) {
      const text = `${n}`.repeat(1000);
      const quote = await client.quote('hashbin.publish', text, { contentType: 'text/plain' });
      w.core.holdNext();
      assert.equal(typeof (await client.hashbin.publish(text, { contentType: 'text/plain', confirmedCost: quote.cost })).pending, 'string');
    }
    const quote = await client.quote('hashbin.publish', doc, { contentType: 'text/plain' });
    w.core.holdNext();
    const published = await client.hashbin.publish(doc, { contentType: 'text/plain', confirmedCost: quote.cost });
    assert.equal(published.cid, await computeCID(doc));
    assert.equal(w.core.sent.filter(m => m.type === 'pending').length, 8);
  } finally { w.close(); }
});

test('without durable gates (frame 1.2) nothing is held or stored', async () => {
  const w = world({ durableGates: false });
  try {
    const client = await w.open();
    const quote = await client.quote('hashbin.publish', doc, { contentType: 'text/plain' });
    w.core.holdNext();
    await client.hashbin.publish(doc, { contentType: 'text/plain', confirmedCost: quote.cost });
    assert.equal(uploads(w).length, 1);
    assert.equal(client.pending.list().length, 0);
    await assert.rejects(client.pending.refresh().then(() => client.pending.cancel('nope')), { code: 'not_found' });
  } finally { w.close(); }
});

test('the store: one tab resumes at a time, a full list refuses another hold, onChange reports', () => {
  const backing = memory(), storage = createStorage({ prefix: 'pages', storage: backing });
  const budget = createBudget({ total: 100, day: 100, month: 100, storage, key: 'services:budget' });
  let time = 1000;
  const a = createPending({ storage, budget, frame: {}, tab: 'a', now: () => time, events: null });
  const b = createPending({ storage, budget, frame: {}, tab: 'b', now: () => time, events: null });
  const seen = [];
  a.onChange(items => seen.push(items.length));
  const hold = n => a.hold({ service: 'hashbin', operation: 'hashbin.publish', args: [`cid${n}`], confirmed: 0.01, key: null, budgetId: budget.reserve(0.01, { id: true }).id,
    digest: 'a'.repeat(64), gate: { gateRequest: `gr${n}`, notBefore: null, expiresAt: null, missing: '' } });
  const id = hold(0);
  a.claim(id, 'hashbin.publish', ['cid0']);
  assert.throws(() => b.claim(id, 'hashbin.publish', ['cid0']), { code: 'busy' });
  time += 61 * 1000;
  assert.equal(b.claim(id, 'hashbin.publish', ['cid0']).resuming, true, 'an expired lease can be taken');
  for (let n = 1; n < 20; n++) hold(n);
  assert.throws(() => hold(20), { code: 'limit_exceeded' });
  assert.equal(seen.at(-1), 20);
  backing.setItem('pages:' + PENDING_KEY, '{not json');
  assert.deepEqual(a.list(), [], 'a damaged list reads as empty');
});
