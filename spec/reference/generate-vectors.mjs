// Regenerates spec/vectors/r1.json and spec/vectors/256t-app.json from the reference validator.
// Usage: node spec/reference/generate-vectors.mjs   (review the diff: vectors are a contract)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
const ref = await import(root + '/spec/reference/deep-links.mjs');
const { encode64, bytes } = await import(root + '/src/core/bytes.js');
const enc = obj => '#r1.' + encode64(bytes(typeof obj === 'string' ? obj : JSON.stringify(obj)));
const S = 'n4bd2OspS7vVsEZr8Hc7Qw'; // 22 chars
const ok = { from: 'https://hashbin.org', verb: 'publish', state: S, result: { ok: { cid: 'AAAAAAAFaGVsbG8' } } };
const deep = (n) => { let v = 1; for (let i = 0; i < n; i++) v = [v]; return v; };
const r1 = {
  format: 'r1-vectors', version: 1,
  fragments: {
    valid: [
      { name: 'ok with a CID result', payload: ok },
      { name: 'cancelled', payload: { ...ok, verb: 'pick', result: { cancelled: true } } },
      { name: 'error', payload: { ...ok, result: { error: { code: 'budget_exceeded', message: 'The monthly budget is spent.' } } } },
      { name: 'ok with null data', payload: { ...ok, result: { ok: null } } },
      { name: 'loopback http origin', payload: { ...ok, from: 'http://127.0.0.1:8000' } },
      { name: 'non-ASCII data', payload: { ...ok, result: { ok: { title: 'Grüße – 日本' } } } },
    ].map(v => ({ ...v, fragment: ref.buildR1Fragment(v.payload) })),
    notCallbacks: ['#v1.abc', '#AAAAAAAFaGVsbG8', '', '#hashbin_publish=x', '#R1.e30'],
    invalid: [
      { name: 'not base64url', fragment: '#r1.e30=', code: 'encoding' },
      { name: 'noncanonical base64url', fragment: '#r1.e31', code: 'encoding' },
      { name: 'not JSON', fragment: enc('not json'), code: 'encoding' },
      { name: 'array payload', fragment: enc([]), code: 'payload' },
      { name: 'unknown field', fragment: enc({ ...ok, extra: 1 }), code: 'payload' },
      { name: 'missing state', fragment: enc({ from: ok.from, verb: ok.verb, result: ok.result }), code: 'payload' },
      { name: 'from has a path', fragment: enc({ ...ok, from: 'https://hashbin.org/' }), code: 'from' },
      { name: 'from is plain http', fragment: enc({ ...ok, from: 'http://hashbin.org' }), code: 'from' },
      { name: 'uppercase verb', fragment: enc({ ...ok, verb: 'Publish' }), code: 'verb' },
      { name: 'short state', fragment: enc({ ...ok, state: 'abc' }), code: 'state' },
      { name: 'two result kinds', fragment: enc({ ...ok, result: { ok: 1, cancelled: true } }), code: 'result' },
      { name: 'cancelled false', fragment: enc({ ...ok, result: { cancelled: false } }), code: 'result' },
      { name: 'bad error code', fragment: enc({ ...ok, result: { error: { code: 'Bad Code', message: '' } } }), code: 'result' },
      { name: 'error message with control character', fragment: enc({ ...ok, result: { error: { code: 'x', message: 'a\u0007b' } } }), code: 'result' },
      { name: 'empty result', fragment: enc({ ...ok, result: {} }), code: 'result' },
      { name: 'too deep', fragment: enc({ ...ok, result: { ok: deep(20) } }), code: 'depth' },
      { name: 'decoded JSON over 12288 bytes', fragment: enc({ ...ok, result: { ok: 'x'.repeat(12300) } }), code: 'size' },
      { name: 'encoded over 16384 characters', fragment: '#r1.' + 'A'.repeat(16388), code: 'size' },
    ],
  },
  requests: {
    valid: [
      { name: 'return, state and verb', href: 'https://hashbin.org/publish?return=https%3A%2F%2Fcurtcox.github.io%2FPythonOnline%2F&state=' + S + '&verb=publish#v1.abc', expect: { return: 'https://curtcox.github.io/PythonOnline/', state: S, verb: 'publish' } },
      { name: 'without verb', href: 'https://b.example/app/?state=' + S + '&return=https%3A%2F%2Fa.example%2Fx%3Fview%3Dsplit', expect: { return: 'https://a.example/x?view=split', state: S, verb: null } },
      { name: 'no callback request', href: 'https://b.example/app/#v1.abc', expect: null },
    ],
    invalid: [
      { name: 'return without state', href: 'https://b.example/?return=https%3A%2F%2Fa.example%2F', code: 'request' },
      { name: 'two returns', href: 'https://b.example/?return=https%3A%2F%2Fa.example%2F&return=https%3A%2F%2Fc.example%2F&state=' + S, code: 'request' },
      { name: 'return has a fragment', href: 'https://b.example/?return=https%3A%2F%2Fa.example%2F%23x&state=' + S, code: 'return' },
      { name: 'return has credentials', href: 'https://b.example/?return=https%3A%2F%2Fu%3Ap%40a.example%2F&state=' + S, code: 'return' },
      { name: 'return not normalized', href: 'https://b.example/?return=https%3A%2F%2Fa.example&state=' + S, code: 'return' },
      { name: 'return is javascript:', href: 'https://b.example/?return=javascript%3Aalert(1)&state=' + S, code: 'return' },
      { name: 'state too short', href: 'https://b.example/?return=https%3A%2F%2Fa.example%2F&state=short', code: 'state' },
      { name: 'bad verb', href: 'https://b.example/?return=https%3A%2F%2Fa.example%2F&state=' + S + '&verb=PUB', code: 'verb' },
    ],
  },
  acceptance: {
    pending: { state: S, origin: 'https://hashbin.org', verb: 'publish', expiresAt: 2000, now: 1000 },
    valid: [{ name: 'matching response', payload: ok }],
    invalid: [
      { name: 'other state', payload: { ...ok, state: 'x'.repeat(22) }, code: 'state_mismatch' },
      { name: 'other origin', payload: { ...ok, from: 'https://evil.example' }, code: 'from_mismatch' },
      { name: 'other verb', payload: { ...ok, verb: 'pick' }, code: 'verb_mismatch' },
      { name: 'expired', payload: ok, pending: { state: S, origin: 'https://hashbin.org', verb: 'publish', expiresAt: 999, now: 1000 }, code: 'expired' },
    ],
  },
};
const app = {
  format: '256t-app', version: 1, name: 'PythonOnline', description: 'Run Python in the browser.',
  origin: 'https://curtcox.github.io', path: '/PythonOnline/', opens: ['v1', 'cid', 'legacy'],
  operations: ['inspect', 'import', 'run', 'export'],
  documents: [{ type: 'python', versions: [1], maxBytes: 5242880 }],
  accepts: [{ media: 'text/x-python', maxBytes: 1048576 }],
  exports: [{ media: 'text/plain', name: 'stdout' }, { media: 'image/png', name: 'figure' }],
  callbacks: [{ verb: 'run', input: ['text/x-python'], returns: ['text/plain'] }],
  links: { docs: 'https://curtcox.github.io/PythonOnline/docs/', source: 'https://github.com/curtcox/PythonOnline' },
};
const minimal = { format: '256t-app', version: 1, name: 'Minimal', origin: 'https://min.example', path: '/', opens: ['v1'], operations: [] };
const withEmbed = { ...minimal, name: 'Embeddable', operations: ['embed'], embed: { path: '/embed/', protocol: 1 } };
const bad = (name, manifest, code) => ({ name, manifest, code });
const apps = {
  format: '256t-app-vectors', version: 1,
  manifests: {
    valid: [{ name: 'full', manifest: app, url: ref.manifestUrl(app) }, { name: 'minimal', manifest: minimal, url: ref.manifestUrl(minimal) }, { name: 'embed', manifest: withEmbed, url: ref.manifestUrl(withEmbed) }],
    invalid: [
      bad('wrong format', { ...minimal, format: 'app' }, 'format'),
      bad('version 2', { ...minimal, version: 2 }, 'version'),
      bad('unknown field', { ...minimal, scripts: ['x.js'] }, 'manifest'),
      bad('missing opens', (({ opens, ...m }) => m)(minimal), 'manifest'),
      bad('empty name', { ...minimal, name: '' }, 'name'),
      bad('origin with path', { ...minimal, origin: 'https://min.example/app' }, 'origin'),
      bad('http origin', { ...minimal, origin: 'http://min.example' }, 'origin'),
      bad('path without trailing slash', { ...minimal, path: '/app' }, 'path'),
      bad('path traversal', { ...minimal, path: '/a/../' }, 'path'),
      bad('unknown open form', { ...minimal, opens: ['v2'] }, 'opens'),
      bad('duplicate operation', { ...minimal, operations: ['run', 'run'] }, 'operations'),
      bad('unknown operation', { ...minimal, operations: ['execute'] }, 'operations'),
      bad('document without versions', { ...minimal, documents: [{ type: 'x', versions: [], maxBytes: 10 }] }, 'documents'),
      bad('bad media type', { ...minimal, accepts: [{ media: 'Text/Plain' }] }, 'accepts'),
      bad('duplicate callback verb', { ...minimal, callbacks: [{ verb: 'run', returns: [] }, { verb: 'run', returns: ['text/plain'] }] }, 'callbacks'),
      bad('embed operation without embed', { ...minimal, operations: ['embed'] }, 'embed'),
      bad('embed outside path', { ...withEmbed, path: '/app/', embed: { path: '/embed/', protocol: 1 } }, 'embed'),
      bad('link to javascript:', { ...minimal, links: { docs: 'javascript:alert(1)' } }, 'links'),
      bad('unknown link', { ...minimal, links: { home: 'https://min.example/' } }, 'links'),
    ],
    location: [
      { name: 'fetched from elsewhere', manifest: minimal, fetchedFrom: 'https://other.example/.well-known/256t-app.json', code: 'location' },
    ],
  },
  registries: {
    valid: [{ name: 'two apps', registry: { format: '256t-registry', version: 1, name: 'Example registry', apps: [app, minimal] } }],
    invalid: [
      { name: 'duplicate app', registry: { format: '256t-registry', version: 1, apps: [minimal, { ...minimal, name: 'Again' }] }, code: 'registry' },
      { name: 'invalid entry', registry: { format: '256t-registry', version: 1, apps: [{ ...minimal, version: 3 }] }, code: 'version' },
      { name: 'wrong format', registry: { format: 'registry', version: 1, apps: [] }, code: 'format' },
    ],
  },
};
fs.mkdirSync(root + '/spec/vectors', { recursive: true });
fs.writeFileSync(root + '/spec/vectors/r1.json', JSON.stringify(r1, null, 2) + '\n');
fs.writeFileSync(root + '/spec/vectors/256t-app.json', JSON.stringify(apps, null, 2) + '\n');
