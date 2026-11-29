import { json, authorize, allows, matches } from './common.js';

// A valid uncompressed P-256 point shape (0x04 + 64 bytes) for the fake VAPID key.
const VAPID = btoa(String.fromCharCode(4, ...Array.from({ length: 64 }, (_, i) => i + 1))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const TOPIC = /^@[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/[A-Za-z0-9_-]{1,64}$/;

/** Fake subetha.us: publish, NDJSON subscribe/poll, ack, and Web Push for DBA devices (services plan A3). */
export function createFakeSubetha({ handle = 'alice', prices = { publish: 500, notify: 3000, whoami: 100 } } = {}) {
  const messages = [], listeners = new Set(), endpoints = new Map(), subscriptions = [], deliveries = [];
  const account = { handle };
  const state = { account, messages, endpoints, subscriptions, deliveries, requests: [], acks: [], linked: true, vapid: VAPID };
  let sequence = 0;
  const nextId = () => String(++sequence).padStart(26, '0');
  const error = (status, code, extra = {}) => json({ error: code, http: status, message: code.replace(/_/g, ' '), ...extra }, status);
  // `@me/` resolves to the linked account's handle (A3).
  const resources = grant => grant?.resources?.map(r => r.replace(/^@me\//, `@${account.handle}/`));
  /** Store a message and fan it out, as the relay does. Tests may call it directly to simulate other senders. */
  function publish(topic, { title, message }) {
    const stored = { id: nextId(), time: Math.floor(Date.now() / 1000), event: 'message', topic, ...(title ? { title } : {}), message };
    messages.push(stored);
    for (const listener of listeners) listener(stored);
    for (const sub of subscriptions.filter(s => s.topic === topic)) {
      let payload = JSON.stringify(stored);
      if (payload.length > 3800) payload = JSON.stringify({ id: stored.id, topic, title: stored.title, message: stored.message.slice(0, 3000), truncated: true });
      deliveries.push({ endpoint: sub.endpoint_id, payload });
    }
    return stored;
  }
  async function handle_(request, auth) {
    const url = new URL(request.url);
    state.requests.push({ method: request.method, path: url.pathname + url.search });
    const access = authorize(request, auth); if (access.error) return access.error;
    if (!state.linked) return error(403, 'forbidden', { reason: 'account_not_linked', dba_account: 'acct_fake' });
    const grant = access.grant('subetha.us'), scope = resources(grant);
    const can = (action, topic) => allows(grant, `subetha:${action}`) && (topic === undefined || matches(scope, topic));
    const dry = ['1', 'true', 'yes'].includes(request.headers.get('x-dry-run') ?? '');
    // One api_request is charged; 403 without a publish, subscribe or notify action; null before a handle is chosen.
    if (url.pathname === '/v1/whoami' && request.method === 'GET') {
      if (!['publish', 'subscribe', 'notify'].some(a => allows(grant, `subetha:${a}`))) return error(403, 'forbidden');
      return json({ handle: account.handle }, 200, { 'x-cost-micros': String(prices.whoami) });
    }
    if (url.pathname === '/v1/config' && request.method === 'GET') return json({ environment: 'fake', clerk_publishable_key: null, vapid_public_key: VAPID });
    if (url.pathname === '/' && request.method === 'POST') {
      const body = await request.json();
      if (!TOPIC.test(body.topic ?? '') || typeof body.message !== 'string') return error(400, 'invalid_request');
      if (!can('publish', body.topic)) return error(403, 'forbidden');
      if (dry) return json({ dry_run: true, estimate_usd_micros: prices.publish, plan: [], message: body });
      const stored = publish(body.topic, body);
      return json(stored, 200, { 'x-cost-micros': String(prices.publish), 'x-message-id': stored.id });
    }
    if (url.pathname === '/v1/ack' && request.method === 'POST') {
      const body = await request.json();
      if (!can('subscribe', body.topic)) return error(403, 'forbidden');
      state.acks.push(body); return json({ acked: true });
    }
    if (url.pathname === '/v1/endpoints' && request.method === 'POST') {
      if (!can('notify')) return error(403, 'forbidden');
      if (dry) return json({ dry_run: true, estimate_usd_micros: prices.notify });
      const body = await request.json();
      if (body.kind !== 'webpush' || typeof body.address !== 'string') return error(400, 'invalid_request');
      const id = `ep_${endpoints.size + 1}`; endpoints.set(id, JSON.parse(body.address));
      return json({ id, kind: 'webpush', address: '(browser)', verified: true, created_at: Date.now() }, 201, { 'x-cost-micros': String(prices.notify) });
    }
    if (url.pathname.startsWith('/v1/endpoints/') && request.method === 'DELETE') {
      const id = url.pathname.split('/')[3];
      if (!can('notify') || !endpoints.delete(id)) return error(404, 'not_found');
      for (let i = subscriptions.length - 1; i >= 0; i--) if (subscriptions[i].endpoint_id === id) subscriptions.splice(i, 1);
      return json({ deleted: true });
    }
    if (url.pathname === '/v1/subscriptions' && request.method === 'POST') {
      const body = await request.json();
      if (!can('notify') || !can('subscribe', body.topic) || !endpoints.has(body.endpoint_id)) return error(403, 'forbidden');
      const sub = { id: `sub_${subscriptions.length + 1}`, topic: body.topic, endpoint_id: body.endpoint_id }; subscriptions.push(sub);
      return json(sub, 201);
    }
    const stream = /^\/(.+)\/json$/.exec(url.pathname);
    if (stream && request.method === 'GET') {
      const topics = decodeURIComponent(stream[1]).split(',');
      if (!topics.every(t => TOPIC.test(t) && can('subscribe', t))) return error(403, 'forbidden');
      const since = url.searchParams.get('since');
      const backlog = since === null ? [] : messages.filter(m => topics.includes(m.topic) && (since === 'all' || m.id > since));
      const line = value => new TextEncoder().encode(JSON.stringify(value) + '\n');
      if (url.searchParams.get('poll') === '1') return new Response(backlog.map(m => JSON.stringify(m) + '\n').join(''), { headers: { 'content-type': 'application/x-ndjson' } });
      let listener;
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(line({ id: 'open', time: 0, event: 'open', topic: topics.join(',') }));
          for (const m of backlog) controller.enqueue(line(m));
          listener = m => { if (topics.includes(m.topic)) controller.enqueue(line(m)); };
          listeners.add(listener);
        },
        cancel() { listeners.delete(listener); },
      });
      request.signal?.addEventListener('abort', () => listeners.delete(listener));
      return new Response(body, { headers: { 'content-type': 'application/x-ndjson' } });
    }
    return error(404, 'not_found');
  }
  return Object.assign(state, { handle: handle_, publish });
}
