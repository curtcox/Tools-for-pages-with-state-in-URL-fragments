import { ServiceError } from './errors.js';
import { createDialog, element } from '../ui/dialog.js';

/** devicebasedauth.org frame protocol v1 (device-based-auth `spec/frame.md`). */
export const FRAME_VERSION = 1;
export const FRAME_LIMITS = Object.freeze({ message: 1024 * 1024, control: 64 * 1024, chunk: 64 * 1024, body: 1024 * 1024, requests: 16, streams: 4 });
const STATES = ['none', 'pending', 'active', 'gate_pending', 'revoked'];
// Fixed kit text per frame error code; the frame's own `message` is never shown.
const FRAME_ERRORS = {
  unknown_type: 'devicebasedauth.org did not understand the request.',
  limit_exceeded: 'Too many or too large service requests. Try again shortly.',
  not_connected: 'Connect through devicebasedauth.org first.',
  forbidden_destination: 'devicebasedauth.org refused that destination.',
  forbidden_header: 'devicebasedauth.org refused a request header.',
  invalid_manifest: 'devicebasedauth.org refused the app manifest or its origin.',
  forbidden_action: 'devicebasedauth.org refused an action this app asked for.',
  consent_declined: 'Connection was declined.',
  enrollment_expired: 'The approval expired. Connect again.',
  gate_denied: 'The request was denied on devicebasedauth.org.',
  gate_timeout: 'Approval on devicebasedauth.org timed out.',
  revoked: 'This app’s device was revoked. Connect again.',
  storage_unavailable: 'devicebasedauth.org storage is unavailable in this browser.',
  network_error: 'The service could not be reached.',
  response_too_large: 'The service response was too large.',
  aborted: 'The request was cancelled.',
};
export const frameError = code => new ServiceError(Object.hasOwn(FRAME_ERRORS, code) ? code : 'frame', FRAME_ERRORS[code] ?? 'devicebasedauth.org reported an error.', { service: 'dba' });

const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const ID = /^[A-Za-z0-9_-]{1,64}$/;
function size(value) { try { return JSON.stringify(value).length; } catch { return Infinity; } }
function randomId() { const bytes = crypto.getRandomValues(new Uint8Array(12)); return Array.from(bytes, b => (b % 36).toString(36)).join(''); }
const strings = (value, max = 16, length = 256) => Array.isArray(value) && value.length <= max && value.every(item => typeof item === 'string' && item.length <= length) ? [...value] : [];
function cleanGrants(value) {
  if (!Array.isArray(value) || value.length > 16) return [];
  return value.filter(plain).map(g => ({ audience: String(g.audience ?? '').slice(0, 128), actions: strings(g.actions), resources: strings(g.resources), ...(plain(g.limits) && Number.isFinite(g.limits.spend_usd_per_month) ? { limits: { spend_usd_per_month: g.limits.spend_usd_per_month } } : {}) }));
}
function cleanStatus(data) {
  return Object.freeze({ state: STATES.includes(data.state) ? data.state : 'none', audiences: strings(data.audiences), grants: cleanGrants(data.grants),
    expiresAt: typeof data.expires_at === 'string' || Number.isFinite(data.expires_at) ? data.expires_at : null, sharedOrigin: data.shared_origin === true });
}

/** Browser attachment: a lazily created iframe inside the kit dialog, shown only when the frame asks. */
function iframeAttachment({ frameUrl, document, timeout }) {
  const origin = new URL(frameUrl).origin;
  return () => new Promise((resolve, reject) => {
    let dialog = createDialog('devicebasedauth.org', { document, id: 'fk-dba-frame', onClose: () => handlers.onClose?.() });
    const note = element('p', 'Approvals, keys and credentials stay on devicebasedauth.org. This app only receives service responses.', { className: 'fk-connect-note' }, document);
    const iframe = element('iframe', null, { title: 'devicebasedauth.org', src: frameUrl, referrerpolicy: 'no-referrer', className: 'fk-dba-frame' }, document);
    iframe.style.height = '0px';
    const handlers = {};
    dialog.body.append(note, iframe);
    const timer = setTimeout(() => { remove(); reject(new ServiceError('unavailable', 'devicebasedauth.org did not load. Check your connection and try again.', { service: 'dba' })); }, timeout);
    function remove() { clearTimeout(timer); dialog?.destroy(); dialog = null; }
    iframe.addEventListener('load', () => {
      clearTimeout(timer);
      const channel = new MessageChannel();
      // An exact target origin: the port reaches only devicebasedauth.org (or the configured loopback frame).
      iframe.contentWindow.postMessage({ dba: 'frame', v: FRAME_VERSION }, origin, [channel.port2]);
      resolve({ port: channel.port1, handlers,
        // Inline display keeps the frame visible under the kit's empty-element rule.
        show(height) { iframe.style.display = 'block'; iframe.style.width = '100%'; iframe.style.height = `${Math.max(160, Math.min(900, Number(height) || 0))}px`; dialog?.open(); },
        hide() { if (dialog?.dialog.open) { handlers.hiding = true; dialog.dialog.close(); handlers.hiding = false; } },
        remove });
    }, { once: true });
  });
}

export function createDbaFrame({ frameUrl, document = globalThis.document, location = globalThis.location, timeout = 15000, attach } = {}) {
  const attachFrame = attach ?? iframeAttachment({ frameUrl, document, timeout });
  let session = null, starting = null, chain = Promise.resolve(), waiter = null, status = null;
  const open = new Map();
  let streams = 0;
  function fail(error) {
    for (const [id, entry] of open) finishRequest(id, error);
    waiter?.reject(error); waiter = null;
  }
  function finishRequest(id, error) {
    const entry = open.get(id); if (!entry) return;
    open.delete(id); if (entry.stream) streams--;
    entry.signal?.removeEventListener('abort', entry.onAbort);
    if (!error) { try { entry.controller?.close(); } catch {} return; }
    if (!entry.head) entry.reject(error); else { try { entry.controller.error(error); } catch {} }
  }
  function receive(event) {
    const data = event.data;
    if (!plain(data) || typeof data.type !== 'string') return;
    if (data.type === 'chunk') {
      const entry = open.get(data.id);
      if (!entry?.head || !(data.bytes instanceof Uint8Array) || data.bytes.byteLength > FRAME_LIMITS.chunk) { if (entry) { session.port.postMessage({ type: 'abort', id: data.id }); finishRequest(data.id, frameError('response_too_large')); } return; }
      try { entry.controller.enqueue(data.bytes); } catch {}
      return;
    }
    if (size(data) > FRAME_LIMITS.control) return;
    switch (data.type) {
      case 'ready': session.onReady?.(data); return;
      case 'status': status = cleanStatus(data); settle('status', status); return;
      case 'connected': status = cleanStatus({ ...data, state: 'active' }); settle('connected', status); return;
      case 'show': session.show(data.height); return;
      case 'hide': session.hide(); return;
      case 'head': {
        const entry = open.get(data.id);
        if (!entry || entry.head || !Number.isInteger(data.status) || data.status < 100 || data.status > 599) return;
        const headers = new Headers();
        if (plain(data.headers)) for (const [name, value] of Object.entries(data.headers).slice(0, 32)) if (typeof value === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(name)) headers.set(name, value.slice(0, 1024));
        entry.head = true;
        entry.resolve({ status: data.status, ok: data.status < 400, headers, body: entry.body });
        return;
      }
      case 'end': if (open.get(data.id)?.head) finishRequest(data.id); return;
      case 'error': {
        const error = frameError(data.code);
        if (data.id !== undefined) finishRequest(data.id, error);
        else if (waiter) { waiter.reject(error); waiter = null; }
        if (data.code === 'revoked' || data.code === 'not_connected') status = cleanStatus({ state: data.code === 'revoked' ? 'revoked' : 'none' });
        return;
      }
    }
  }
  function settle(type, value) { if (waiter?.types.includes(type)) { waiter.resolve(value); waiter = null; } }
  async function start() {
    if (session) return session;
    return starting ??= (async () => {
      const attached = await attachFrame();
      const current = { ...attached };
      session = current;
      attached.handlers && (attached.handlers.onClose = () => { if (!attached.handlers.hiding && waiter?.types.includes('connected')) { waiter.reject(frameError('consent_declined')); waiter = null; } });
      current.port.onmessage = receive;
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new ServiceError('unavailable', 'devicebasedauth.org did not answer. Check your connection and try again.', { service: 'dba' })), timeout);
        current.onReady = data => {
          clearTimeout(timer); current.onReady = null;
          if (data.v !== FRAME_VERSION || data.embedder !== location.origin) reject(new ServiceError('frame', 'devicebasedauth.org answered for a different app or protocol.', { service: 'dba' }));
          else { current.release = String(data.release ?? '').slice(0, 32); current.storage = data.storage === 'session' ? 'session' : 'persistent'; resolve(); }
        };
        current.port.postMessage({ type: 'hello' });
      }).catch(error => { destroy(); throw error; });
      return current;
    })().finally(() => { starting = null; });
  }
  function control(message, types) {
    const run = async () => {
      const current = await start();
      return new Promise((resolve, reject) => { waiter = { types, resolve, reject }; current.port.postMessage(message); });
    };
    const result = chain.then(run, run); chain = result.catch(() => {}); return result;
  }
  function destroy() {
    fail(new ServiceError('aborted', 'The connection was closed.', { service: 'dba' }));
    try { session?.port.close(); } catch {}
    session?.remove?.(); session = null; status = null;
  }
  return Object.freeze({
    get created() { return Boolean(session || starting); },
    get release() { return session?.release ?? null; },
    get storage() { return session?.storage ?? null; },
    /** Never creates a frame: without a session the state is `none`. */
    async status() { if (!session) return cleanStatus({ state: 'none' }); return control({ type: 'status' }, ['status']); },
    connectManifest(manifest) { return control({ type: 'connect', manifest }, ['connected']); },
    connect(grants, label) { return control({ type: 'connect', grants, ...(label ? { label: String(label).slice(0, 80) } : {}) }, ['connected']); },
    async request({ method, url, headers = {}, body, stream = false, signal }) {
      signal?.throwIfAborted();
      if (!session || status?.state !== 'active') throw frameError('not_connected');
      if (open.size >= FRAME_LIMITS.requests || (stream && streams >= FRAME_LIMITS.streams)) throw frameError('limit_exceeded');
      if (body !== undefined && (typeof body !== 'string' || new TextEncoder().encode(body).length > FRAME_LIMITS.body)) throw frameError('limit_exceeded');
      let id; do id = randomId(); while (open.has(id) || !ID.test(id));
      const port = session.port;
      return new Promise((resolve, reject) => {
        const entry = { resolve, reject, stream, signal, head: false };
        entry.body = new ReadableStream({ start(controller) { entry.controller = controller; }, cancel() { if (open.has(id)) { port.postMessage({ type: 'abort', id }); finishRequest(id); } } });
        entry.onAbort = () => { port.postMessage({ type: 'abort', id }); finishRequest(id, signal.reason ?? frameError('aborted')); };
        open.set(id, entry); if (stream) streams++;
        signal?.addEventListener('abort', entry.onAbort, { once: true });
        port.postMessage({ type: 'request', id, method, url, headers, ...(body !== undefined ? { body } : {}), ...(stream ? { stream: true } : {}) });
      });
    },
    disconnect() {
      if (!session) return;
      session.port.postMessage({ type: 'disconnect' });
      fail(frameError('aborted')); status = cleanStatus({ state: 'none' });
    },
    async forget() { await control({ type: 'forget' }, ['status']); return status; },
    destroy,
  });
}
