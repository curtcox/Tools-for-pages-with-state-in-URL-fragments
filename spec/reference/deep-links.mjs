// Reference validators for spec/r1-callbacks.md and spec/256t-app.md.
// Data only: nothing here fetches, navigates, stores or runs anything.
// Every function throws a SpecError whose `code` names the first rule broken.
import { encode64, decode64, bytes, text } from '../../src/core/bytes.js';

export class SpecError extends Error {
  constructor(code, message) { super(message ?? code); this.name = 'SpecError'; this.code = code; }
}
const fail = (code, message) => { throw new SpecError(code, message); };
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const exactKeys = (value, required, optional, code) => {
  if (!isObject(value)) fail(code, 'Expected an object.');
  for (const key of Object.keys(value)) if (!required.includes(key) && !optional.includes(key)) fail(code, `Unknown field: ${key}`);
  for (const key of required) if (!Object.hasOwn(value, key)) fail(code, `Missing field: ${key}`);
};
const plain = (value, min, max) => typeof value === 'string' && value.length >= min && value.length <= max
  && !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value);

// ---------------------------------------------------------------- shared grammar
export const LIMITS = Object.freeze({
  returnUrl: 2048,           // characters
  r1Encoded: 16384,          // base64url characters after "#r1."
  r1Json: 12288,             // UTF-8 bytes of the decoded JSON
  depth: 16,                 // JSON nesting
  manifestBytes: 65536,      // UTF-8 bytes of 256t-app.json
  registryBytes: 1048576,    // UTF-8 bytes of a registry
  registryApps: 500,
});
export const STATE = /^[A-Za-z0-9_-]{22,64}$/;
export const VERB = /^[a-z][a-z0-9-]{0,31}$/;
export const ERROR_CODE = /^[a-z][a-z0-9_]{0,63}$/;
export const MEDIA = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,63}$/;
export const DOC_TYPE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const OPERATIONS = ['inspect', 'import', 'embed', 'run', 'export'];
const OPENS = ['v1', 'cid', 'legacy'];

const loopback = host => host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
/** An exact origin: https, or http on loopback; no path, credentials, query or fragment. */
export function checkOrigin(value, code = 'origin') {
  if (typeof value !== 'string') fail(code, 'Origin must be a string.');
  let url; try { url = new URL(value); } catch { fail(code, 'Invalid origin.'); }
  if (url.origin !== value) fail(code, 'Not an exact origin.');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback(url.hostname))) fail(code, 'Origin must be HTTPS.');
  return value;
}
/** An absolute URL usable as a destination: exact-origin rules, no credentials or fragment. */
export function checkUrl(value, code, max = LIMITS.returnUrl) {
  if (typeof value !== 'string' || value.length > max) fail(code, 'URL missing or too long.');
  let url; try { url = new URL(value); } catch { fail(code, 'Invalid URL.'); }
  checkOrigin(url.origin, code);
  if (url.username || url.password) fail(code, 'URL carries credentials.');
  if (value.includes('#')) fail(code, 'URL carries a fragment.');
  if (url.href !== value) fail(code, 'URL is not in normalized form.');
  return url;
}
function depth(value, level = 0) {
  if (level > LIMITS.depth) fail('depth', 'JSON nests too deeply.');
  if (Array.isArray(value)) value.forEach(item => depth(item, level + 1));
  else if (isObject(value)) Object.values(value).forEach(item => depth(item, level + 1));
}

// ---------------------------------------------------------------- r1 callbacks
/** Read the callback request from B's URL. Returns {return, state, verb} or null if absent. */
export function parseR1Request(href) {
  const url = new URL(href), ret = url.searchParams.getAll('return'), state = url.searchParams.getAll('state'), verb = url.searchParams.getAll('verb');
  if (!ret.length && !state.length && !verb.length) return null;
  if (ret.length !== 1 || state.length !== 1 || verb.length > 1) fail('request', 'Exactly one return and one state are required.');
  checkUrl(ret[0], 'return');
  if (!STATE.test(state[0])) fail('state', 'Invalid state nonce.');
  if (verb.length && !VERB.test(verb[0])) fail('verb', 'Invalid verb.');
  return { return: ret[0], state: state[0], verb: verb[0] ?? null };
}
function checkResult(result) {
  if (!isObject(result) || Object.keys(result).length !== 1) fail('result', 'result must have exactly one of ok, cancelled, error.');
  if (Object.hasOwn(result, 'cancelled')) { if (result.cancelled !== true) fail('result', 'cancelled must be true.'); return; }
  if (Object.hasOwn(result, 'error')) {
    exactKeys(result.error, ['code', 'message'], [], 'result');
    if (!ERROR_CODE.test(result.error.code)) fail('result', 'Invalid error code.');
    if (!plain(result.error.message, 0, 1000)) fail('result', 'Invalid error message.');
    return;
  }
  if (!Object.hasOwn(result, 'ok')) fail('result', 'result must have exactly one of ok, cancelled, error.');
}
export function checkR1Payload(payload) {
  exactKeys(payload, ['from', 'verb', 'state', 'result'], [], 'payload');
  checkOrigin(payload.from, 'from');
  if (typeof payload.verb !== 'string' || !VERB.test(payload.verb)) fail('verb', 'Invalid verb.');
  if (typeof payload.state !== 'string' || !STATE.test(payload.state)) fail('state', 'Invalid state nonce.');
  depth(payload);
  checkResult(payload.result);
  return payload;
}
/** Build the fragment B appends to the return URL. */
export function buildR1Fragment(payload) {
  checkR1Payload(payload);
  const json = bytes(JSON.stringify(payload));
  if (json.length > LIMITS.r1Json) fail('size', 'Payload too large; return a CID instead.');
  return '#r1.' + encode64(json);
}
/** Parse a fragment. Returns null when it is not an r1 callback; throws when it is one but invalid. */
export function parseR1Fragment(hash) {
  if (typeof hash !== 'string' || !hash.startsWith('#r1.')) return null;
  const encoded = hash.slice(4);
  if (encoded.length > LIMITS.r1Encoded) fail('size', 'Encoded payload too large.');
  let json, payload;
  try { json = decode64(encoded, LIMITS.r1Json); } catch (error) { fail(/limit/.test(error.message) ? 'size' : 'encoding', error.message); }
  try { payload = JSON.parse(text(json)); } catch { fail('encoding', 'Payload is not UTF-8 JSON.'); }
  return checkR1Payload(payload);
}
/** A's acceptance check: the payload answers a pending request made to that origin and verb. */
export function acceptR1(payload, pending) {
  if (!pending || payload.state !== pending.state) fail('state_mismatch', 'No pending request has this state.');
  if (payload.from !== pending.origin) fail('from_mismatch', 'Response is not from the origin that was called.');
  if (pending.verb && payload.verb !== pending.verb) fail('verb_mismatch', 'Response answers a different verb.');
  if (pending.expiresAt != null && pending.now != null && pending.now > pending.expiresAt) fail('expired', 'Pending request has expired.');
  return payload.result;
}

// ---------------------------------------------------------------- 256t-app.json
function checkPath(value) {
  if (typeof value !== 'string' || !/^\/(?:[A-Za-z0-9._~-]+\/)*$/.test(value) || value.length > 256 || /\/\.\.?\//.test(value)) fail('path', 'path must start and end with "/".');
}
function list(value, code, max, check) {
  if (!Array.isArray(value) || value.length > max) fail(code, 'Expected a bounded array.');
  value.forEach(check);
  const keys = value.map(item => JSON.stringify(item));
  if (new Set(keys).size !== keys.length) fail(code, 'Duplicate entries.');
}
const maxBytes = (value, code) => { if (!Number.isSafeInteger(value) || value < 1 || value > 1073741824) fail(code, 'maxBytes must be 1..1 GiB.'); };
export function checkAppManifest(manifest) {
  exactKeys(manifest, ['format', 'version', 'name', 'origin', 'path', 'opens', 'operations'],
    ['description', 'documents', 'accepts', 'exports', 'callbacks', 'embed', 'links'], 'manifest');
  if (manifest.format !== '256t-app') fail('format', 'format must be "256t-app".');
  if (manifest.version !== 1) fail('version', 'Unsupported version.');
  if (!plain(manifest.name, 1, 100)) fail('name', 'name must be 1-100 plain characters.');
  if (Object.hasOwn(manifest, 'description') && !plain(manifest.description, 1, 1000)) fail('description', 'description must be 1-1000 plain characters.');
  checkOrigin(manifest.origin);
  checkPath(manifest.path);
  list(manifest.opens, 'opens', OPENS.length, item => { if (!OPENS.includes(item)) fail('opens', `Unknown form: ${item}`); });
  list(manifest.operations, 'operations', OPERATIONS.length, item => { if (!OPERATIONS.includes(item)) fail('operations', `Unknown operation: ${item}`); });
  if (Object.hasOwn(manifest, 'documents')) list(manifest.documents, 'documents', 32, item => {
    exactKeys(item, ['type', 'versions', 'maxBytes'], [], 'documents');
    if (!DOC_TYPE.test(item.type)) fail('documents', 'Invalid document type.');
    list(item.versions, 'documents', 32, v => { if (!Number.isSafeInteger(v) || v < 1) fail('documents', 'Invalid version.'); });
    if (!item.versions.length) fail('documents', 'versions must not be empty.');
    maxBytes(item.maxBytes, 'documents');
  });
  for (const key of ['accepts', 'exports']) if (Object.hasOwn(manifest, key)) list(manifest[key], key, 32, item => {
    exactKeys(item, ['media'], ['maxBytes', 'name'], key);
    if (!MEDIA.test(item.media)) fail(key, 'Invalid media type.');
    if (Object.hasOwn(item, 'maxBytes')) maxBytes(item.maxBytes, key);
    if (Object.hasOwn(item, 'name') && !VERB.test(item.name)) fail(key, 'Invalid name.');
  });
  if (Object.hasOwn(manifest, 'callbacks')) list(manifest.callbacks, 'callbacks', 32, item => {
    exactKeys(item, ['verb', 'returns'], ['input'], 'callbacks');
    if (!VERB.test(item.verb)) fail('callbacks', 'Invalid verb.');
    for (const key of ['returns', 'input']) if (Object.hasOwn(item, key)) list(item[key], 'callbacks', 16, m => { if (!MEDIA.test(m)) fail('callbacks', 'Invalid media type.'); });
  });
  if (Object.hasOwn(manifest, 'callbacks') && new Set(manifest.callbacks.map(c => c.verb)).size !== manifest.callbacks.length) fail('callbacks', 'Duplicate verb.');
  if (Object.hasOwn(manifest, 'embed')) {
    exactKeys(manifest.embed, ['path', 'protocol'], [], 'embed');
    checkPath(manifest.embed.path);
    if (!manifest.embed.path.startsWith(manifest.path)) fail('embed', 'embed.path must be inside path.');
    if (manifest.embed.protocol !== 1) fail('embed', 'Unsupported embed protocol.');
  }
  if (manifest.operations.includes('embed') !== Object.hasOwn(manifest, 'embed')) fail('embed', 'The embed operation and the embed field go together.');
  if (Object.hasOwn(manifest, 'links')) {
    exactKeys(manifest.links, [], ['docs', 'gallery', 'source', 'issues'], 'links');
    for (const value of Object.values(manifest.links)) checkUrl(value, 'links');
  }
  depth(manifest);
  return manifest;
}
/** The URL a manifest is served from: the app's base URL + ".well-known/256t-app.json". */
export const manifestUrl = ({ origin, path }) => origin + path + '.well-known/256t-app.json';
/** Parse fetched bytes; the manifest must describe the place it was fetched from. */
export function parseAppManifest(data, fetchedFrom) {
  const raw = typeof data === 'string' ? bytes(data) : data;
  if (raw.length > LIMITS.manifestBytes) fail('size', 'Manifest too large.');
  let manifest; try { manifest = JSON.parse(text(raw)); } catch { fail('encoding', 'Manifest is not UTF-8 JSON.'); }
  checkAppManifest(manifest);
  if (fetchedFrom != null && manifestUrl(manifest) !== fetchedFrom) fail('location', 'Manifest does not describe the URL it was fetched from.');
  return manifest;
}
export function checkRegistry(registry) {
  exactKeys(registry, ['format', 'version', 'apps'], ['name'], 'registry');
  if (registry.format !== '256t-registry') fail('format', 'format must be "256t-registry".');
  if (registry.version !== 1) fail('version', 'Unsupported version.');
  if (Object.hasOwn(registry, 'name') && !plain(registry.name, 1, 100)) fail('registry', 'Invalid name.');
  if (!Array.isArray(registry.apps) || registry.apps.length > LIMITS.registryApps) fail('registry', 'apps must be a bounded array.');
  const seen = new Set();
  for (const entry of registry.apps) {
    checkAppManifest(entry);
    const key = entry.origin + entry.path;
    if (seen.has(key)) fail('registry', `Duplicate app: ${key}`);
    seen.add(key);
  }
  if (bytes(JSON.stringify(registry)).length > LIMITS.registryBytes) fail('size', 'Registry too large.');
  return registry;
}
