import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDbaFrame, validateServicesConfig, RECONNECT_DBA_FRAME } from '../src/connect/index.js';

const ORIGIN = 'https://app.example', soon = () => Math.floor(Date.now() / 1000) + 600;
const READY = { type: 'ready', v: 1, release: '1.6', embedder: ORIGIN, storage: 'persistent' };
const connected = (extra = {}) => ({ type: 'connected', audiences: ['subetha.us'], grants: [], expires_at: soon(), ...extra });
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

function harness(options = {}, { ready = READY } = {}) {
  const sent = [], state = { removed: 0, closed: 0, shown: [] };
  const port = { postMessage(m) { sent.push(m); if (m.type === 'hello' && ready) queueMicrotask(() => port.onmessage({ data: ready })); }, close() { state.closed++; } };
  const attach = async () => ({ port, show: height => state.shown.push(height), hide() {}, remove() { state.removed++; } });
  const frame = createDbaFrame({ frameUrl: RECONNECT_DBA_FRAME, location: { origin: ORIGIN }, attach, release: '1.6', strict: true, ...options });
  return { frame, sent, state, receive: data => port.onmessage({ data }), port,
    async connect(reply = connected()) { const done = frame.connect([]); await settle(); port.onmessage({ data: reply }); return done; } };
}
const request = { method: 'GET', url: 'https://subetha.us/v1/whoami' };

test('frame 1.6 is a listed release', () => {
  assert.equal(validateServicesConfig({ dba: { frame: RECONNECT_DBA_FRAME }, cronly: { routes: ['dba'], actions: ['read'] }, deployments: { [ORIGIN + '/']: {} }, budget: { day: 1, month: 1 } }, { slug: 'pages' }).dba.frame, RECONNECT_DBA_FRAME);
});

test('a pinned release refuses any other, and the default accepts them', async () => {
  for (const release of ['1.5', '1.60', undefined]) {
    const h = harness({}, { ready: { ...READY, release } });
    await assert.rejects(h.frame.connect([]), { code: 'frame' });
    assert.equal(h.state.removed, 1);
  }
  const open = harness({ release: undefined, strict: false }, { ready: { ...READY, release: '1.2' } });
  assert.equal((await open.connect()).state, 'active'); open.frame.destroy();
});

test('validateConnection sees the whole approval, and only true accepts it', async () => {
  const grants = [{ actions: ['hashbin:content:write'], resources: ['x'], limits: { spend_usd_per_month: 1, uses: { count: 1 } }, require: { gates_reuse_s: 0 } }];
  let seen;
  const ok = harness({ validateConnection: message => { seen = message; return true; } });
  await ok.connect(connected({ grants })); assert.deepEqual(seen.grants, grants); ok.frame.destroy();
  for (const answer of [false, undefined, 1]) {
    const h = harness({ validateConnection: () => answer });
    await assert.rejects(h.connect(), { code: 'frame' });
    assert.equal(h.state.removed, 1); assert.equal(h.state.closed, 1);
    assert.deepEqual(h.sent.at(-1), { type: 'disconnect' });
    await assert.rejects(h.frame.request(request), { code: 'not_connected' });
  }
});

test('strict mode closes the connection on a message outside the protocol', async () => {
  const bytes = new Uint8Array(11), head = { type: 'head', status: 200, headers: {} };
  for (const bad of [[{ type: 'surprise' }], ['text'], [READY], [{ type: 'end' }], [{ type: 'chunk', bytes }], [head, head],
    [{ ...head, headers: { Authorization: 'DBA x' } }], [{ ...head, headers: { 'set-cookie': 'a=b' } }], [{ ...head, headers: { 'content-length': '11' } }],
    [{ ...head, status: 99 }], [head, { type: 'chunk', bytes: [1] }], [head, { type: 'chunk', bytes }],
    [{ type: 'show', reason: 'gate', height: 1601 }], [{ type: 'show', reason: 'advert', height: 200 }], [connected({ expires_at: 1 })]]) {
    const h = harness({ maxResponse: 10 }); await h.connect();
    const pending = h.frame.request(request).then(reply => new Response(reply.body).arrayBuffer());
    const id = h.sent.at(-1).id;
    const rejected = assert.rejects(pending, undefined, JSON.stringify(bad));
    for (const message of bad) if (h.port.onmessage) h.receive(typeof message === 'string' || ['ready', 'connected', 'show', 'surprise'].includes(message.type) ? message : { ...message, id });
    await rejected; assert.equal(h.state.removed, 1, JSON.stringify(bad));
  }
});

test('strict mode allows the ordinary exchange and ignores a late reply to an aborted request', async () => {
  const h = harness({ maxResponse: 10 }); await h.connect();
  const controller = new AbortController(), aborted = h.frame.request({ ...request, signal: controller.signal }), old = h.sent.at(-1).id;
  controller.abort(); await assert.rejects(aborted, { name: 'AbortError' });
  h.receive({ type: 'head', id: old, status: 200, headers: {} }); h.receive({ type: 'end', id: old });
  const pending = h.frame.request(request), id = h.sent.at(-1).id;
  h.receive({ type: 'status', state: 'gate_pending' }); h.receive({ type: 'show', reason: 'gate', height: 0 }); h.receive({ type: 'hide' });
  h.receive({ type: 'head', id, status: 200, headers: { 'content-length': '10' } });
  h.receive({ type: 'chunk', id, bytes: new Uint8Array(4) }); h.receive({ type: 'chunk', id, bytes: new Uint8Array(6) }); h.receive({ type: 'end', id });
  assert.equal((await new Response((await pending).body).arrayBuffer()).byteLength, 10);
  assert.deepEqual(h.state.shown, [0]); assert.equal(h.state.removed, 0); h.frame.destroy();
});

test('disconnecting tells the frame to abort each request in flight', async () => {
  const h = harness(); await h.connect();
  const pending = h.frame.request(request), id = h.sent.at(-1).id, rejected = assert.rejects(pending, { code: 'aborted' });
  h.frame.disconnect(); await rejected;
  assert.deepEqual(h.sent.slice(-2), [{ type: 'abort', id }, { type: 'disconnect' }]); h.frame.destroy();
});

test('destroying during the handshake ends it at once', async () => {
  const h = harness({}, { ready: null }), waiting = h.frame.connect([]);
  await settle(); h.frame.destroy();
  await assert.rejects(waiting, { code: 'aborted' }); assert.equal(h.state.removed, 1);
});

test('a response limit must be within the frame’s own', () => {
  for (const maxResponse of [0, 1.5, 5 * 1024 * 1024]) assert.throws(() => createDbaFrame({ frameUrl: RECONNECT_DBA_FRAME, maxResponse }), { code: 'config' });
});
