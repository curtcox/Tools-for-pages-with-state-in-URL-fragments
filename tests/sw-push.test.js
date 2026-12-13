import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source = await fs.readFile(new URL('../src/offline/sw-push.js', import.meta.url), 'utf8');
const SCOPE = 'https://pages.example/app/';
function worker({ config, windows = [] } = {}) {
  const listeners = {}, notifications = [], opened = [], fetched = [];
  const self = {
    fetch: async (url, options) => { fetched.push([url, options]); return { type: 'opaque' }; },
    FragmentKitPushConfig: config, registration: { scope: SCOPE, showNotification: async (title, options) => { notifications.push({ title, options }); } },
    clients: { matchAll: async () => windows, openWindow: async url => { opened.push(url); return null; } },
    addEventListener: (type, listener) => { (listeners[type] ??= []).push(listener); },
  };
  vm.runInNewContext(source, { self, TextDecoder, JSON, Error, Promise, URL });
  const fire = async (type, event) => { const work = []; event.waitUntil = p => work.push(p); for (const l of listeners[type] ?? []) l(event); await Promise.all(work); };
  const payload = value => ({ arrayBuffer: () => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value)).buffer });
  return { self, notifications, opened, fetched, fire, payload };
}
const message = { id: '01HZXAMPLE0000000000000001', topic: '@alice/pages_inbox', title: 'Secret‮ title <img src=x onerror=alert(1)>', message: 'Body\nwith https://evil.example/ link', click: 'https://evil.example/', icon: 'https://evil.example/i.png', actions: [{ action: 'view', label: 'Open', url: 'https://evil.example/' }] };

test('generic push notifications show only the topic, with no icon, image, actions or URL', async () => {
  const w = worker();
  await w.fire('push', { data: w.payload(message) });
  assert.equal(w.notifications.length, 1);
  const [{ title, options }] = w.notifications;
  assert.equal(title, 'New message in @alice/pages_inbox');
  assert.deepEqual(Object.keys(options).sort(), ['body', 'data', 'tag']);
  assert.equal(options.body, '');
  assert.deepEqual(JSON.parse(JSON.stringify(options.data)), { id: message.id, topic: message.topic });
  assert.ok(!JSON.stringify(w.notifications).includes('evil.example'));
});

test('text mode shows bounded, cleaned text only', async () => {
  const w = worker({ config: { notification: 'text' } });
  await w.fire('push', { data: w.payload({ ...message, message: 'x'.repeat(1000) }) });
  const [{ title, options }] = w.notifications;
  assert.ok(!/[‮\n]/.test(title) && title.length <= 120);
  assert.equal(options.body.length, 240);
  assert.equal(options.icon, undefined); assert.equal(options.actions, undefined); assert.equal(options.image, undefined);
});

test('oversized or invalid payloads show a generic notification with no data', async () => {
  const w = worker({ config: { appName: 'Pages' } });
  await w.fire('push', { data: w.payload({ ...message, message: 'x'.repeat(5000) }) });
  await w.fire('push', { data: w.payload('not json') });
  await w.fire('push', { data: w.payload({ ...message, topic: 'https://evil.example/' }) });
  await w.fire('push', { data: null });
  assert.deepEqual(w.notifications.map(n => [n.title, n.options.data]), Array(4).fill(['Pages', null]));
  assert.throws(() => worker({ config: { notification: 'html' } }), /Invalid push notification mode/);
});

test('a click opens the scope root and hands over only the topic and id', async () => {
  const w = worker();
  const notification = { data: { id: message.id, topic: message.topic, url: 'https://evil.example/' }, close() { this.closed = true; } };
  await w.fire('notificationclick', { notification });
  assert.equal(notification.closed, true);
  assert.deepEqual([...w.opened], [SCOPE], 'never the message URL, never content in the URL');
  const sent = [], plain = v => JSON.parse(JSON.stringify(v));
  await w.fire('message', { data: { type: 'fragment-kit-push-pending' }, source: { postMessage: m => sent.push(m) } });
  assert.deepEqual(plain(sent), [{ type: 'fragment-kit-push-open', id: message.id, topic: message.topic }]);
  await w.fire('message', { data: { type: 'fragment-kit-push-pending' }, source: { postMessage: m => sent.push(m) } });
  assert.equal(sent.length, 1, 'handover is one-shot');
});

test('an open app window is focused and told the id; invalid data opens the app without a handover', async () => {
  const posted = [];
  const client = { url: SCOPE + 'index.html#v1.x', focus: async () => { client.focused = true; }, postMessage: m => posted.push(m) };
  const w = worker({ windows: [{ url: 'https://other.example/', focus() {}, postMessage() { throw new Error('wrong window'); } }, client] });
  await w.fire('notificationclick', { notification: { data: { id: message.id, topic: message.topic }, close() {} } });
  assert.equal(client.focused, true);
  assert.deepEqual(JSON.parse(JSON.stringify(posted)), [{ type: 'fragment-kit-push-open', id: message.id, topic: message.topic }]);
  assert.deepEqual(w.opened, []);
  const fresh = worker();
  await fresh.fire('notificationclick', { notification: { data: { id: '../x', topic: 'javascript:alert(1)' }, close() {} } });
  assert.deepEqual(fresh.opened, [SCOPE]);
});

const ACK = `https://subetha.us/v1/hooks/webpush/ack?topic=${encodeURIComponent(message.topic)}&id=${message.id}&t=abcdefghijklmnopqrstuv`;
test('a click acks the message through subetha\'s exact ack link, credential-free; any other link is ignored', async () => {
  const w = worker();
  await w.fire('push', { data: w.payload({ ...message, ack_url: ACK }) });
  const [{ options }] = w.notifications;
  assert.equal(options.data.ack, ACK);
  await w.fire('notificationclick', { notification: { data: options.data, close() {} } });
  assert.deepEqual(w.fetched.map(([url, o]) => [url, o.method, o.mode, o.credentials]), [[ACK, 'POST', 'no-cors', 'omit']]);
  for (const bad of [ACK.replace('subetha.us', 'evil.example'), ACK.replace('http', 'http').replace('https:', 'http:'), ACK.replace('/ack?', '/ack/x?'), ACK.replace('pages_inbox', 'pages_other'),
    ACK.replace('t=abcdefghijklmnopqrstuv', 't=short'), ACK + '&extra=1', ACK + '#x', 'javascript:alert(1)']) {
    const other = worker();
    await other.fire('push', { data: other.payload({ ...message, ack_url: bad }) });
    assert.equal(other.notifications[0].options.data.ack, undefined, bad);
    await other.fire('notificationclick', { notification: { data: { ...other.notifications[0].options.data, ack: bad }, close() {} } });
    assert.deepEqual(other.fetched, [], bad);
  }
});

test('a configured ackOrigin replaces subetha.us, and only that exact origin is acked', async () => {
  const own = ACK.replace('https://subetha.us', 'https://sub.example');
  const w = worker({ config: { ackOrigin: 'https://sub.example' } });
  await w.fire('push', { data: w.payload({ ...message, ack_url: own }) });
  assert.equal(w.notifications[0].options.data.ack, own);
  const other = worker({ config: { ackOrigin: 'https://sub.example' } });
  await other.fire('push', { data: other.payload({ ...message, ack_url: ACK }) });
  assert.equal(other.notifications[0].options.data.ack, undefined, 'the default instance is not acked');
  for (const ackOrigin of ['http://sub.example', 'https://sub.example/', 'https://sub.example/x', 'https://user@sub.example', 7]) assert.throws(() => worker({ config: { ackOrigin } }), /ack origin/, String(ackOrigin));
});

test('encrypted messages never show their ciphertext, even in text mode', async () => {
  const w = worker({ config: { notification: 'text' } });
  await w.fire('push', { data: w.payload({ ...message, title: 'cipher-title', message: 'Q2lwaGVydGV4dA==', enc: { alg: 'xchacha20poly1305', kid: 'k', nonce: 'n' } }) });
  const [{ title, options }] = w.notifications;
  assert.equal(title, 'New message in @alice/pages_inbox');
  assert.equal(options.body, '');
});
