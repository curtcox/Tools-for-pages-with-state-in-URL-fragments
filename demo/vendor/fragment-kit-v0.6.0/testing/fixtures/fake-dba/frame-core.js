/**
 * Fake devicebasedauth.org frame, protocol v1 (device-based-auth spec/frame.md).
 * Test fixture only. It enforces the spec's request policy and limits, keeps a
 * fake credential to itself, and forwards signed requests to in-process fake
 * services instead of the network. Approval happens in its own panel, not a popup.
 */
const LIMITS = { message: 1024 * 1024, requests: 16, streams: 4, body: 1024 * 1024, response: 4 * 1024 * 1024, chunk: 64 * 1024 };
const REQUEST_HEADERS = ['accept', 'content-type', 'idempotency-key', 'if-none-match', 'last-event-id', 'x-dry-run'];
const RESPONSE_HEADERS = ['content-type', 'content-length', 'etag', 'retry-after'];
const EXPOSED = { 'cronly.org': ['x-next-before'], 'subetha.us': ['x-cost-micros', 'x-message-id', 'retry-after'] };
const MESSAGES = { unknown_type: 'Unknown message type.', limit_exceeded: 'Limit exceeded.', not_connected: 'Not connected.', forbidden_destination: 'Forbidden destination.', forbidden_header: 'Forbidden header.', forbidden_action: 'Forbidden action.', consent_declined: 'Consent declined.', network_error: 'Network error.', response_too_large: 'Response too large.', aborted: 'Aborted.' };
export const AUDIENCE_ORIGINS = { 'cronly.org': 'https://cronly.org', 'subetha.us': 'https://subetha.us' };
const SHARED = [/\.github\.io$/i];

export function validEmbedder(origin) {
  if (typeof origin !== 'string' || origin === 'null') return false;
  try { const url = new URL(origin); return url.origin === origin && (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))); } catch { return false; }
}

export function createFakeFrameCore({ embedder, services, panel, randomId = () => crypto.randomUUID() }) {
  let port = null, state = 'none', credential = null, grants = [], expires = null, pendingDecision = null, activeManifest = null;
  const open = new Map(), sent = [];
  const send = message => { sent.push(message); port?.postMessage(message); };
  const fail = (code, id) => send({ type: 'error', ...(id !== undefined ? { id } : {}), code, message: MESSAGES[code] ?? 'Error.' });
  const status = () => send({ type: 'status', state, audiences: grants.map(g => g.audience), grants: structuredClone(grants), expires_at: expires, shared_origin: SHARED.some(p => p.test(new URL(embedder).hostname)) });
  const covers = requested => credential && requested.every(r => grants.some(g => g.audience === r.audience && r.actions.every(a => g.actions.includes(a)) && JSON.stringify(g.resources ?? null) === JSON.stringify(r.resources ?? null)));
  function decide(reason) {
    send({ type: 'show', reason, height: 220 });
    return new Promise(resolve => {
      pendingDecision = value => { pendingDecision = null; send({ type: 'hide' }); panel?.hide(); resolve(value); };
      panel?.show(reason, embedder, pendingDecision);
    });
  }
  async function connect(data) {
    const candidate = data.manifest ?? null;
    if (candidate && (data.grants !== undefined || candidate.dba_app !== 1 || !candidate.origins?.includes(embedder) || !Array.isArray(candidate.grants) || !Number.isFinite(candidate.budget_usd_per_month))) return fail('invalid_manifest');
    const requested = candidate ? candidate.grants.map(g => ({ audience: g.aud, actions: g.actions, ...(g.resources ? { resources: g.resources } : {}), limits: { spend_usd_per_month: g.budget_usd_per_month } })) : data.grants;
    if (!Array.isArray(requested) || !requested.length || requested.length > 16) return fail('limit_exceeded');
    for (const g of requested) {
      if (!AUDIENCE_ORIGINS[g?.audience] || !Array.isArray(g.actions) || !g.actions.length || g.actions.length > 16) return fail('forbidden_action');
      if (g.actions.some(a => /:session$/.test(a) || a === 'cronly:secrets:write' || !a.startsWith(g.audience.split('.')[0] + ':'))) return fail('forbidden_action');
      if (!Number.isFinite(g.limits?.spend_usd_per_month)) return fail('forbidden_action');
      if (['when', 'where', 'net', 'require'].some(k => k in g)) return fail('forbidden_action');
    }
    if (covers(requested) && JSON.stringify(candidate) === JSON.stringify(activeManifest)) { state = 'active'; send({ type: 'connected', audiences: grants.map(g => g.audience), grants: structuredClone(grants), expires_at: expires }); return; }
    state = 'pending'; status();
    if (!await decide('consent')) { state = credential ? 'active' : 'none'; return fail('consent_declined'); }
    activeManifest = structuredClone(candidate); credential = `fake-dba-credential-${randomId()}`; grants = structuredClone(requested); expires = new Date(Date.now() + 30 * 86400000).toISOString(); state = 'active';
    send({ type: 'connected', audiences: grants.map(g => g.audience), grants: structuredClone(grants), expires_at: expires });
  }
  async function request(data) {
    const { id } = data;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || open.has(id)) return fail('limit_exceeded', typeof id === 'string' ? id : undefined);
    if (open.size >= LIMITS.requests || (data.stream && [...open.values()].filter(r => r.stream).length >= LIMITS.streams)) return fail('limit_exceeded', id);
    if (state !== 'active') return fail('not_connected', id);
    let url; try { url = new URL(data.url); } catch { return fail('forbidden_destination', id); }
    const audience = Object.entries(AUDIENCE_ORIGINS).find(([, origin]) => origin === url.origin)?.[0];
    if (url.protocol !== 'https:' || url.username || url.password || !audience || !grants.some(g => g.audience === audience)) return fail('forbidden_destination', id);
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(data.method)) return fail('forbidden_destination', id);
    const headers = new Headers();
    for (const [name, value] of Object.entries(data.headers ?? {})) { if (!REQUEST_HEADERS.includes(name.toLowerCase())) return fail('forbidden_header', id); headers.set(name, value); }
    if (data.body !== undefined && (typeof data.body !== 'string' || new TextEncoder().encode(data.body).length > LIMITS.body)) return fail('limit_exceeded', id);
    headers.set('authorization', `DBA ${credential}`); headers.set('dpop', `fake-dpop-proof-${randomId()}`);
    const controller = new AbortController(); open.set(id, { controller, stream: Boolean(data.stream) });
    try {
      const response = await services[audience].handle(new Request(url, { method: data.method, headers, body: data.body, signal: controller.signal }), { credential, grants });
      const passed = {};
      for (const name of [...RESPONSE_HEADERS, ...EXPOSED[audience]]) { const value = response.headers.get(name); if (value !== null) passed[name] = value; }
      if (!open.has(id)) return;
      if (!data.stream) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length > LIMITS.response) return fail('response_too_large', id);
        send({ type: 'head', id, status: response.status, headers: passed });
        for (let i = 0; i < bytes.length; i += LIMITS.chunk) send({ type: 'chunk', id, bytes: bytes.slice(i, i + LIMITS.chunk) });
        return send({ type: 'end', id });
      }
      send({ type: 'head', id, status: response.status, headers: passed });
      const reader = response.body.getReader(); open.get(id).reader = reader;
      while (true) {
        const { value, done } = await reader.read();
        if (done || !open.has(id)) break;
        for (let i = 0; i < value.length; i += LIMITS.chunk) send({ type: 'chunk', id, bytes: value.slice(i, i + LIMITS.chunk) });
      }
      if (open.has(id)) send({ type: 'end', id });
    } catch { if (open.has(id)) fail(controller.signal.aborted ? 'aborted' : 'network_error', id); }
    finally { open.delete(id); }
  }
  function abort(id, notify = true) {
    const entry = open.get(id); if (!entry) return;
    open.delete(id); entry.controller.abort(); entry.reader?.cancel().catch(() => {});
    if (notify) fail('aborted', id);
  }
  function receive(event) {
    const data = event.data;
    let size; try { size = JSON.stringify(data, (k, v) => v instanceof Uint8Array ? v.length : v).length; } catch { size = Infinity; }
    if (size > LIMITS.message) return fail('limit_exceeded');
    switch (data?.type) {
      case 'hello': return send({ type: 'ready', v: 1, release: 'fake-1.1', embedder, storage: 'session' });
      case 'status': return status();
      case 'connect': return void connect(data);
      case 'request': return void request(data);
      case 'abort': return abort(data.id);
      case 'disconnect': for (const id of [...open.keys()]) abort(id); state = 'none'; return;
      case 'forget': return void (async () => {
        if (!await decide('confirm_forget')) return status();
        for (const id of [...open.keys()]) abort(id, false); credential = null; activeManifest = null; grants = []; expires = null; state = 'none'; status();
      })();
      default: return fail('unknown_type');
    }
  }
  return {
    sent, get manifest() { return structuredClone(activeManifest); }, get state() { return state; }, get credential() { return credential; },
    attach(value) { port = value; port.onmessage = receive; },
    /** Node tests decide without a panel. */
    decide(value) { pendingDecision?.(value); },
    close() { for (const id of [...open.keys()]) abort(id, false); port?.close(); },
  };
}
