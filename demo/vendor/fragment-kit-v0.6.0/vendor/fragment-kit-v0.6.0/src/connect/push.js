import { ServiceError } from './errors.js';
import { usd } from './transport.js';
import { HANDLE, MESSAGE_ID, TOPIC_NAME } from './subetha.js';
import { decode64 } from '../core/bytes.js';

const SERVICE = 'subetha';
const PUSH_KEY = 'services:push';
export const PUSH_MESSAGES = Object.freeze({ open: 'fragment-kit-push-open', pending: 'fragment-kit-push-pending' });
const ENDPOINT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));

/** Parses a worker handover `{topic, id}`; the full topic is `@<handle>/<ns>_<name>`. */
export function parseHandover(data, names) {
  if (!plain(data) || data.type !== PUSH_MESSAGES.open || typeof data.id !== 'string' || !MESSAGE_ID.test(data.id) || typeof data.topic !== 'string') return null;
  const match = /^@([^/]+)\/(.+)$/.exec(data.topic);
  if (!match || !HANDLE.test(match[1]) || !TOPIC_NAME.test(match[2])) return null;
  const parsed = names.parse(match[2]);
  return parsed ? Object.freeze({ name: parsed.name, id: data.id }) : null;
}

export function createPush({ transport, paid, subetha, config, storage, navigator = globalThis.navigator, Notification = globalThis.Notification, PushManager = globalThis.PushManager, timeout = 10000 }) {
  const supported = Boolean(navigator?.serviceWorker && PushManager && Notification);
  function stored() {
    try { const value = JSON.parse(storage.getItem(PUSH_KEY) ?? 'null'); return plain(value) && ENDPOINT_ID.test(value.endpointId) && Array.isArray(value.topics) ? value : null; } catch { return null; }
  }
  const list = names => {
    if (!Array.isArray(names) || !names.length || names.length > 16 || new Set(names).size !== names.length) throw new ServiceError('invalid', 'Choose 1–16 topics for notifications.', { service: SERVICE });
    return names.map(name => subetha.names.qualify(name).name);
  };
  const can = () => { if (!config.actions.includes('notify')) throw new ServiceError('forbidden_action', 'This app did not ask for subetha notify access.', { service: SERVICE }); };
  async function registration() {
    let timer;
    try {
      return await Promise.race([navigator.serviceWorker.ready, new Promise((_, reject) => { timer = setTimeout(() => reject(new ServiceError('push_unsupported', 'Notifications need this app’s offline service worker. Reload once online, then try again.', { service: SERVICE })), timeout); })]);
    } finally { clearTimeout(timer); }
  }
  async function vapidKey(signal) {
    const { json } = await transport.send({ service: SERVICE, path: '/v1/config', signal });
    try {
      const key = decode64(json?.vapid_public_key, 65);
      if (key.length !== 65 || key[0] !== 4) throw new Error('bad key');
      return key;
    } catch { throw new ServiceError('invalid_response', 'subetha sent an invalid notification key.', { service: SERVICE }); }
  }
  const api = Object.freeze({
    /** Reads state only; it never prompts, subscribes or makes a request. */
    status() {
      const value = stored();
      return Object.freeze({ supported, permission: supported ? Notification.permission : 'unsupported', enabled: Boolean(value), endpointId: value?.endpointId ?? null,
        topics: value ? [...value.topics] : [], notification: config.push?.notification ?? 'generic',
        note: 'On iPhone and iPad, notifications arrive only when this app is installed to the Home Screen (iOS 16.4 or later).' });
    },
    async quote(names) {
      can(); const short = list(names);
      const topics = await Promise.all(short.map(name => subetha.topicFor(name)));
      const { json } = await transport.send({ service: SERVICE, method: 'POST', path: '/v1/endpoints', body: { kind: 'webpush', topics }, headers: { 'X-Dry-Run': '1' } });
      return paid.remember('subetha.push.enable', [short], usd(json?.estimate_usd_micros));
    },
    /** Call synchronously from the click: the permission prompt and budget reservation happen before any await. */
    enable({ names, confirmedCost, signal } = {}) {
      can();
      if (!supported) return Promise.reject(new ServiceError('push_unsupported', 'This browser cannot show notifications for web apps.', { service: SERVICE }));
      let short, permission, reservation;
      try {
        short = list(names);
        permission = Notification.requestPermission();
        reservation = paid.reserve('subetha.push.enable', [short], confirmedCost);
      } catch (error) { return Promise.reject(error); }
      return (async () => {
        let cost = 0, subscription, endpointId;
        const add = response => { cost += usd(response.headers.get('x-cost-micros')) ?? 0; return response.json; };
        try {
          if (await permission !== 'granted') throw new ServiceError('permission', 'Notifications were not allowed in this browser.', { service: SERVICE });
          const key = await vapidKey(signal);
          const worker = await registration();
          subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
          const address = JSON.stringify(subscription.toJSON());
          if (address.length > 4096) throw new ServiceError('invalid', 'The browser push subscription is too large.', { service: SERVICE });
          const endpoint = add(await transport.send({ service: SERVICE, method: 'POST', path: '/v1/endpoints', body: { kind: 'webpush', address }, signal }));
          if (!ENDPOINT_ID.test(endpoint?.id ?? '')) throw new ServiceError('invalid_response', 'subetha sent an invalid endpoint.', { service: SERVICE });
          endpointId = endpoint.id;
          for (const name of short) add(await transport.send({ service: SERVICE, method: 'POST', path: '/v1/subscriptions', body: { topic: await subetha.topicFor(name, signal), endpoint_id: endpointId }, signal }));
          // Only the endpoint id and topic names are kept; the push subscription stays in the browser.
          storage.setItem(PUSH_KEY, JSON.stringify({ endpointId, topics: short }));
          reservation.settle(cost);
          return api.status();
        } catch (error) {
          if (endpointId) await transport.send({ service: SERVICE, method: 'DELETE', path: `/v1/endpoints/${endpointId}` }).catch(() => {});
          await subscription?.unsubscribe().catch(() => {});
          if (!endpointId && !subscription) reservation.settle(0);
          throw error;
        }
      })();
    },
    async disable({ signal } = {}) {
      const value = stored();
      if (supported) { const worker = await navigator.serviceWorker.getRegistration?.(); await (await worker?.pushManager?.getSubscription())?.unsubscribe(); }
      if (value) {
        await transport.send({ service: SERVICE, method: 'DELETE', path: `/v1/endpoints/${value.endpointId}`, signal });
        storage.removeItem(PUSH_KEY);
      }
      return api.status();
    },
    /** Receives `{name, id}` when a notification is clicked; the page then fetches and acks the message. */
    onOpen(callback) {
      if (!supported) return () => {};
      const container = navigator.serviceWorker;
      const receive = event => { const value = parseHandover(event.data, subetha.names); if (value) callback(value); };
      container.addEventListener('message', receive);
      container.ready.then(worker => worker.active?.postMessage({ type: PUSH_MESSAGES.pending })).catch(() => {});
      return () => container.removeEventListener('message', receive);
    },
  });
  return api;
}
