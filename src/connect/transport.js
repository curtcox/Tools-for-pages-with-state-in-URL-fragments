import { ServiceError } from './errors.js';
import { SERVICES } from './config.js';
import { readResponse } from '../core/bytes.js';

export const RESPONSE_LIMIT = 4 * 1024 * 1024;
export const LINE_LIMIT = 64 * 1024;
export const LINK_PAGES = Object.freeze({ cronly: 'https://cronly.org/', subetha: 'https://subetha.us/' });
const HEADERS = ['Accept', 'Content-Type', 'Idempotency-Key', 'If-None-Match', 'Last-Event-ID', 'X-Dry-Run'];
const LABELS = { cronly: 'cronly', subetha: 'subetha' };
const STATUS_CODES = { 401: 'unauthorized', 402: 'payment_required', 403: 'forbidden', 404: 'not_found', 409: 'conflict', 413: 'too_large', 429: 'rate_limited' };
const MESSAGES = {
  unauthorized: 'was not authorized. Connect again.', payment_required: 'needs more account balance.', forbidden: 'refused this request for this app.',
  not_found: 'has no such item.', conflict: 'reported a conflicting change. Refresh and try again.', too_large: 'refused an oversized request.',
  rate_limited: 'is rate limiting requests. Try again shortly.', http: 'request failed.',
};

const decodeJSON = (bytes, service) => {
  if (!bytes.length) return null;
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new ServiceError('invalid_response', `${LABELS[service]} sent an invalid response.`, { service }); }
};
/** Maps an HTTP error to fixed text. Only short machine codes are read from the body. */
export function httpError(service, status, json) {
  const code = typeof json?.code === 'string' ? json.code : typeof json?.error === 'string' ? json.error : '';
  const label = LABELS[service];
  if (code === 'account_not_linked' || json?.reason === 'account_not_linked') {
    const error = new ServiceError('not_linked', `Your devicebasedauth.org account is not linked to ${label}. Link it on ${label}, then try again.`, { service, status });
    error.linkUrl = LINK_PAGES[service]; return error;
  }
  const kind = STATUS_CODES[status] ?? 'http';
  const error = new ServiceError(kind, `${label} ${MESSAGES[kind]} (HTTP ${status})`, { service, status });
  if (/^[a-z_]{1,64}$/.test(code)) error.detail = code;
  return error;
}

export function createTransport({ frame, timeout = 30000 }) {
  async function send({ service, method = 'GET', path, query, body, headers = {}, signal, stream = false, maxBytes = RESPONSE_LIMIT }) {
    const info = SERVICES[service];
    if (!info || typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) throw new ServiceError('config', 'Invalid service request.');
    const url = new URL(path, info.origin);
    for (const [name, value] of Object.entries(query ?? {})) if (value !== undefined && value !== null) url.searchParams.set(name, String(value));
    if (url.origin !== info.origin) throw new ServiceError('config', 'Invalid service request.');
    // The owner may approve fewer sites than the app asked for; say so instead of sending a doomed request.
    const granted = frame.audiences;
    if (granted && !granted.includes(info.audience)) throw new ServiceError('not_granted', `This app's devicebasedauth.org approval does not include ${LABELS[service]}. Connect again to ask for it.`, { service });
    const outgoing = {};
    for (const [name, value] of Object.entries(headers)) { if (!HEADERS.includes(name)) throw new ServiceError('config', 'Invalid service request header.'); outgoing[name] = String(value); }
    let text;
    if (body !== undefined) { text = JSON.stringify(body); outgoing['Content-Type'] = 'application/json'; }
    const signals = [signal, stream ? null : AbortSignal.timeout(timeout)].filter(Boolean);
    const combined = signals.length ? AbortSignal.any(signals) : undefined;
    const response = await frame.request({ method, url: url.href, headers: outgoing, body: text, stream, signal: combined });
    if (stream && response.ok) return response;
    let bytes;
    try { bytes = await readResponse(response, response.ok ? maxBytes : LINE_LIMIT); }
    catch (error) {
      if (error instanceof ServiceError) throw error;
      if (combined?.aborted) throw combined.reason;
      throw new ServiceError('response_too_large', `${LABELS[service]} sent too much data.`, { service });
    }
    if (!response.ok) { let json = null; try { json = decodeJSON(bytes, service); } catch {} throw httpError(service, response.status, json); }
    return { status: response.status, headers: response.headers, json: decodeJSON(bytes, service) };
  }
  return Object.freeze({ send });
}

/** Bounded NDJSON reader. Each line is limited before it is decoded. */
export async function* ndjson(response, { service, maxLine = LINE_LIMIT } = {}) {
  const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      let index;
      while ((index = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, index).trim(); pending = pending.slice(index + 1);
        if (line.length > maxLine) throw new ServiceError('response_too_large', 'A message was too large.', { service });
        if (line) yield parseLine(line, service);
      }
      if (pending.length > maxLine) throw new ServiceError('response_too_large', 'A message was too large.', { service });
    }
    const last = (pending + decoder.decode()).trim();
    if (last) yield parseLine(last, service);
  } finally { try { await reader.cancel(); } catch {} reader.releaseLock?.(); }
}
function parseLine(line, service) {
  try { return JSON.parse(line); } catch { throw new ServiceError('invalid_response', `${LABELS[service]} sent an invalid message.`, { service }); }
}
/** USD from integer micros: cronly `cost_microdollars`, subetha `x-cost-micros` / `estimate_usd_micros`. */
export function usd(micros) {
  const value = typeof micros === 'string' && /^\d{1,15}$/.test(micros) ? Number(micros) : micros;
  return Number.isSafeInteger(value) && value >= 0 ? value / 1e6 : null;
}
