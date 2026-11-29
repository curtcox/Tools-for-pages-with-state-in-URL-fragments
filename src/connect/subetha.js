import { ServiceError } from './errors.js';
import { createNames } from './names.js';
import { ndjson, usd, LINK_PAGES } from './transport.js';
import { text } from './cronly.js';

const SERVICE = 'subetha';
export const TOPIC_NAME = /^[A-Za-z0-9_-]{1,64}$/;
export const HANDLE = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/;
export const MESSAGE_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const MESSAGE_LIMITS = Object.freeze({ title: 256, message: 4096, received: 64 * 1024 });
const SEEN_KEY = 'services:subetha:seen';
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const bad = what => { throw new ServiceError('invalid', `Invalid ${what}.`, { service: SERVICE }); };

export function createSubetha({ transport, paid, config, storage }) {
  const names = createNames({ service: SERVICE, namespaces: config.namespaces, separator: '_', full: TOPIC_NAME });
  const can = action => { if (!config.actions.includes(action)) throw new ServiceError('forbidden_action', `This app did not ask for subetha ${action} access.`, { service: SERVICE }); };
  let handle = null;
  async function call(request) { const result = await transport.send({ service: SERVICE, ...request }); paid.record(usd(result.headers.get('x-cost-micros'))); return result; }
  /** The linked account's handle names this app's topics (`@<handle>/<ns>_<name>`). Cached after the first success. */
  async function whoami(signal) {
    if (handle) return handle;
    const { json } = await call({ path: '/v1/whoami', signal });
    if (plain(json) && json.handle === null) {
      // Not cached: once the user chooses a handle on subetha.us, the next call succeeds.
      const error = new ServiceError('no_handle', 'Your subetha account has no handle yet. Choose one on subetha.us, then try again.', { service: SERVICE });
      error.linkUrl = LINK_PAGES.subetha; throw error;
    }
    if (!plain(json) || typeof json.handle !== 'string' || !HANDLE.test(json.handle)) throw new ServiceError('invalid_response', 'subetha sent an invalid account handle.', { service: SERVICE });
    return handle = json.handle;
  }
  const topic = async (name, signal) => { const qualified = names.qualify(name); return `@${await whoami(signal)}/${qualified.full}`; };
  function parseTopic(value) {
    if (typeof value !== 'string' || !handle || !value.startsWith(`@${handle}/`)) return null;
    return names.parse(value.slice(handle.length + 2));
  }
  function seen() {
    try { const value = JSON.parse(storage.getItem(SEEN_KEY) ?? '{}'); return plain(value) ? value : {}; } catch { return {}; }
  }
  function markSeen(full, id) {
    const value = seen();
    if (value[full] && value[full] >= id) return;
    value[full] = id;
    const entries = Object.entries(value).slice(-256);
    try { storage.setItem(SEEN_KEY, JSON.stringify(Object.fromEntries(entries))); } catch {}
  }
  /** Messages are untrusted text: only id, topic, time, title and body survive, all bounded. */
  function view(data) {
    if (!plain(data) || (data.event !== undefined && data.event !== 'message') || typeof data.id !== 'string' || !MESSAGE_ID.test(data.id)) return null;
    const parsed = parseTopic(data.topic); if (!parsed) return null;
    return Object.freeze({ id: data.id, topic: parsed.name, time: Number.isSafeInteger(data.time) ? data.time : null,
      title: text(data.title, MESSAGE_LIMITS.title) ?? '', message: text(data.message, MESSAGE_LIMITS.received) ?? '', truncated: data.truncated === true });
  }
  function content(value) {
    if (!plain(value) || Object.keys(value).some(k => !['title', 'message'].includes(k))) bad('message');
    if (typeof value.message !== 'string' || !value.message.trim() || value.message.length > MESSAGE_LIMITS.message) bad('message text');
    if (value.title !== undefined && (typeof value.title !== 'string' || value.title.length > MESSAGE_LIMITS.title)) bad('message title');
    return { ...(value.title ? { title: value.title } : {}), message: value.message };
  }
  async function topics(list, signal) {
    if (!Array.isArray(list) || !list.length || list.length > 16) bad('topic list');
    return Promise.all(list.map(name => topic(name, signal)));
  }
  /** The oldest last-seen id across these topics, so opening the app catches up; undefined when none was seen. */
  const since = full => { const ids = full.map(t => seen()[t]).filter(id => typeof id === 'string' && MESSAGE_ID.test(id)).sort(); return ids[0]; };
  function accept(data, onMessage) {
    const message = view(data); if (!message) return null;
    const full = data.topic;
    if (seen()[full] && seen()[full] >= message.id) return null;
    markSeen(full, message.id); onMessage?.(message); return message;
  }
  return Object.freeze({
    names,
    whoami,
    topicFor: topic,
    async quote(operation, name, value) {
      if (operation !== 'subetha.send') throw new ServiceError('invalid', 'Unknown subetha operation.', { service: SERVICE });
      can('publish'); const body = { topic: await topic(name), ...content(value) };
      const { json } = await call({ method: 'POST', path: '/', body, headers: { 'X-Dry-Run': '1' } });
      return paid.remember(operation, [name, value], usd(json?.estimate_usd_micros));
    },
    async send(name, value, { confirmedCost, signal } = {}) {
      can('publish'); const body = content(value);
      const reservation = paid.reserve('subetha.send', [name, value], confirmedCost);
      const response = await transport.send({ service: SERVICE, method: 'POST', path: '/', body: { topic: await topic(name, signal), ...body }, signal });
      reservation.settle(usd(response.headers.get('x-cost-micros')));
      const id = response.headers.get('x-message-id') ?? response.json?.id;
      return Object.freeze({ id: typeof id === 'string' && MESSAGE_ID.test(id) ? id : null });
    },
    /** NDJSON over fetch through the frame; resolves when the stream ends or `signal` aborts. */
    async subscribe(list, { since: from, signal, onMessage } = {}) {
      can('subscribe'); const full = await topics(list, signal);
      const start = from ?? since(full);
      if (start !== undefined && start !== null && (typeof start !== 'string' || !MESSAGE_ID.test(start))) bad('since');
      const response = await transport.send({ service: SERVICE, path: `/${full.join(',')}/json`, query: { since: start ?? undefined }, signal, stream: true });
      try { for await (const data of ndjson(response, { service: SERVICE })) accept(data, onMessage); }
      catch (error) { if (signal?.aborted) return; throw error; }
    },
    async poll(list, { since: from, signal } = {}) {
      can('subscribe'); const full = await topics(list, signal);
      const start = from ?? since(full) ?? 'all';
      if (start !== 'all' && !MESSAGE_ID.test(start)) bad('since');
      const response = await transport.send({ service: SERVICE, path: `/${full.join(',')}/json`, query: { poll: 1, since: start }, signal, stream: true });
      const messages = [];
      for await (const data of ndjson(response, { service: SERVICE })) { const message = accept(data); if (message) messages.push(message); if (messages.length >= 1000) break; }
      return messages;
    },
    /** subetha has no message-by-id read for devices; this polls the topic and picks the id. */
    async get(name, id, { signal } = {}) {
      can('subscribe'); if (typeof id !== 'string' || !MESSAGE_ID.test(id)) bad('message id');
      const full = await topic(name, signal);
      const response = await transport.send({ service: SERVICE, path: `/${full}/json`, query: { poll: 1, since: 'all' }, signal, stream: true });
      for await (const data of ndjson(response, { service: SERVICE })) if (data?.id === id) { const message = view(data); if (message) { markSeen(full, message.id); return message; } }
      return null;
    },
    async ack(name, id, { signal } = {}) {
      can('subscribe'); if (typeof id !== 'string' || !MESSAGE_ID.test(id)) bad('message id');
      await call({ method: 'POST', path: '/v1/ack', body: { topic: await topic(name, signal), id }, signal });
    },
  });
}
