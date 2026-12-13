import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCallbacks, callbackResponse, takeCallbackRequest, parseCallbackRequest, parseCallbackFragment, buildCallbackFragment, createUrlState } from '../src/index.js';
import { config, type, memory } from '../testing/fixtures/helpers.js';

const r1 = JSON.parse(fs.readFileSync(new URL('../spec/vectors/r1.json', import.meta.url), 'utf8'));
const throwsCode = (fn, code, name) => assert.throws(fn, error => { assert.equal(error.code, code, `${name}: ${error.message}`); return true; }, name);

test('#r1. fragments and requests match the spec vectors', () => {
  for (const v of r1.fragments.valid) { assert.equal(buildCallbackFragment(v.payload), v.fragment, v.name); assert.deepEqual(parseCallbackFragment(v.fragment), v.payload, v.name); }
  for (const hash of r1.fragments.notCallbacks) assert.equal(parseCallbackFragment(hash), null, hash);
  for (const v of r1.fragments.invalid) throwsCode(() => parseCallbackFragment(v.fragment), v.code, v.name);
  for (const v of r1.requests.valid) {
    const parsed = parseCallbackRequest(v.href);
    if (v.expect === null) { assert.equal(parsed, null, v.name); continue; }
    const { origin, ...request } = parsed; assert.deepEqual(request, v.expect, v.name); assert.equal(origin, new URL(v.expect.return).origin);
  }
  for (const v of r1.requests.invalid) throwsCode(() => parseCallbackRequest(v.href), v.code, v.name);
});

test('A records a pending request, accepts its answer once, and refuses every mismatch', () => {
  let time = 1000; const storage = memory();
  const a = createCallbacks({ config, storage, now: () => time });
  const asked = a.request('https://bin.example/publish?keep=1&state=old#v1.abc', { verb: 'publish', returnUrl: 'https://app.example/editor/?run=0#v1.secret' });
  const url = new URL(asked.href);
  assert.equal(url.hash, '#v1.abc', 'B\'s own state stays in B\'s fragment');
  assert.equal(url.searchParams.get('keep'), '1');
  assert.equal(url.searchParams.get('return'), 'https://app.example/editor/?run=0', 'A\'s fragment never goes out');
  assert.equal(url.searchParams.getAll('state').length, 1); assert.match(asked.state, /^[A-Za-z0-9_-]{22}$/);
  assert.notEqual(a.request('https://bin.example/', { returnUrl: 'https://app.example/' }).state, asked.state, 'each request gets a new state');
  assert.ok([...storage.values.keys()].every(key => key.startsWith('test:r1:')), 'pending requests use the app prefix');

  const answer = (payload, request = parseCallbackRequest(asked.href)) => '#' + callbackResponse(request, { from: 'https://bin.example', allowedOrigins: ['https://app.example'], ...payload }).split('#')[1];
  const ok = answer({ result: { ok: { cid: 'AAAAAAAFaGVsbG8' } } });
  assert.deepEqual(a.accept(ok), { from: 'https://bin.example', verb: 'publish', result: { ok: { cid: 'AAAAAAAFaGVsbG8' } } });
  throwsCode(() => a.accept(ok), 'state_mismatch', 'replay');
  assert.equal(a.accept('#v1.abc'), null);

  const fresh = () => parseCallbackRequest(a.request('https://bin.example/', { verb: 'publish', returnUrl: 'https://app.example/' }).href);
  throwsCode(() => a.accept(answer({ from: 'https://evil.example', result: { cancelled: true } }, fresh())), 'from_mismatch', 'other origin');
  throwsCode(() => a.accept(answer({ verb: 'pick', result: { cancelled: true } }, fresh())), 'verb_mismatch', 'other verb');
  const late = answer({ result: { cancelled: true } }, fresh()); time += 60 * 60 * 1000 + 1;
  throwsCode(() => a.accept(late), 'expired', 'expired');
  throwsCode(() => a.request('https://bin.example/', { verb: 'Bad verb', returnUrl: 'https://app.example/' }), 'verb', 'bad verb');
  throwsCode(() => a.request('http://bin.example/', { returnUrl: 'https://app.example/' }), 'origin', 'plain http');
  throwsCode(() => a.request('https://bin.example/', {}), 'return', 'no return URL outside a page');
  throwsCode(() => a.request('https://bin.example/', { returnUrl: 'https://u:p@app.example/' }), 'return', 'credentials');
  assert.throws(() => createCallbacks({ config, storage, ttl: 2 * 60 * 60 * 1000 }), /one hour/);
});

test('B removes the request from its URL first and answers only allowed or approved origins', () => {
  const replaced = [], location = { href: 'https://bin.example/publish?keep=1&return=https%3A%2F%2Fapp.example%2F&state=n4bd2OspS7vVsEZr8Hc7Qw&verb=publish#v1.abc' };
  const history = { state: null, replaceState: (_s, _t, href) => replaced.push(href) };
  const request = takeCallbackRequest({ location, history });
  assert.deepEqual(replaced, ['https://bin.example/publish?keep=1#v1.abc']);
  assert.equal(request.origin, 'https://app.example');
  assert.equal(takeCallbackRequest({ location: { href: 'https://bin.example/#v1.abc' }, history }), null); assert.equal(replaced.length, 1);
  const bad = { href: 'https://bin.example/?return=https%3A%2F%2Fapp.example%2F%23x&state=n4bd2OspS7vVsEZr8Hc7Qw' };
  throwsCode(() => takeCallbackRequest({ location: bad, history }), 'return', 'fragment in return'); assert.equal(replaced.at(-1), 'https://bin.example/', 'an invalid request is removed too');

  throwsCode(() => callbackResponse(request, { from: 'https://bin.example', result: { cancelled: true } }), 'origin', 'not allowed');
  const href = callbackResponse(request, { from: 'https://bin.example', result: { cancelled: true }, approved: true });
  assert.deepEqual(parseCallbackFragment(new URL(href).hash), { from: 'https://bin.example', verb: 'publish', state: request.state, result: { cancelled: true } });
  throwsCode(() => callbackResponse(request, { from: 'https://bin.example', approved: true, result: { ok: 'x'.repeat(13000) } }), 'size', 'too large');
  throwsCode(() => callbackResponse({ ...request, verb: null }, { from: 'https://bin.example', approved: true, result: { cancelled: true } }), 'verb', 'no verb');
});

test('url-state reads #r1. before other forms and scrubs callback parameters', () => {
  const state = createUrlState({ config, type, history: { replaceState() {} }, location: { href: config.canonicalOrigin } });
  const [valid] = r1.fragments.valid;
  const intent = state.parse(`${config.canonicalOrigin}?run=0${valid.fragment}`);
  assert.equal(intent.kind, 'callback'); assert.equal(intent.hash, valid.fragment); assert.deepEqual(intent.callback, valid.payload); assert.equal(intent.run, false);
  throwsCode(() => state.parse(`${config.canonicalOrigin}#r1.e30=`), 'encoding', 'invalid r1 fails visibly');
  throwsCode(() => state.parse(`${config.canonicalOrigin}${valid.fragment}~P2PMFA-LINK1.abcdefghijklmnop`), 'encoding', 'no signature on r1');
  const scrubbed = new URL(state.scrub(`${config.canonicalOrigin}?return=x&state=y&verb=z&keep=1`));
  assert.deepEqual([...scrubbed.searchParams.keys()], ['keep']);
});
