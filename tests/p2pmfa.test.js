import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createConfig, createUrlState, computeCID, validateP2pmfaConfig, LINK_SIGNATURE } from '../src/index.js';
import { createP2pmfaHandoffs, P2PMFA_ORIGIN, p2pmfaCID } from '../src/connect/index.js';

const base = { slug: 'test', name: 'Test', storagePrefix: 'test', canonicalOrigin: 'https://test.hashbin.page/', recoveryOrigin: 'https://curtcox.github.io/test/', repo: 'curtcox/test', docs: 'docs/', gallery: 'gallery.html', documentType: 'test' };
const config = createConfig(base);
const type = { type: 'test', normalize: doc => ({ src: doc.src }), isDefault: () => true };
const TOKEN = 'P2PMFA-LINK1.' + 'abcDEF012_-'.repeat(4);
const long = 'A long enough document to be hashed rather than inlined in its CID.';

test('p2pmfa configuration is strict and off by default', () => {
  assert.equal(config.p2pmfa, undefined);
  assert.deepEqual(createConfig({ ...base, p2pmfa: { check: true } }).p2pmfa, { check: true, signedLinks: false, origin: 'https://app.p2pmfa.org' });
  assert.equal(createConfig({ ...base, p2pmfa: { check: true, origin: 'https://p2pmfa.example' } }).p2pmfa.origin, 'https://p2pmfa.example');
  for (const bad of [null, [], { check: 'yes' }, { verify: true }, { check: true, origin: 'http://p2pmfa.example' }, { check: true, origin: 'https://p2pmfa.example/app/' }, { check: true, origin: 'https://user@p2pmfa.example' }]) assert.throws(() => validateP2pmfaConfig(bad), JSON.stringify(bad));
});

test('signed links: the reader returns the token opaquely and never changes the document', async () => {
  const kit = createUrlState({ config, type });
  const cid = await computeCID(long), small = await computeCID('inline');
  const signed = kit.parse(`${config.canonicalOrigin}#${cid}~${TOKEN}`);
  assert.deepEqual({ kind: signed.kind, cid: signed.cid, signature: signed.signature }, { kind: 'cid', cid, signature: { scheme: 'p2pmfa-link-1', token: TOKEN } });
  assert.equal(kit.parse(`${config.canonicalOrigin}#${small}~${TOKEN}`).cid, small);
  assert.equal('signature' in kit.parse(`${config.canonicalOrigin}#${cid}`), false, 'unsigned intents are unchanged');
  const v1 = kit.build({ src: 'hello ~ world' }).href;
  const parsed = kit.parse(`${v1}~${TOKEN}`);
  assert.equal(parsed.doc.src, 'hello ~ world'); assert.equal(parsed.signature.token, TOKEN);
  assert.equal(kit.build(parsed.doc).href, v1, 'build drops the signature');
  for (const suffix of ['~', '~P2PMFA-LINK1.short', `~${TOKEN}!`, `~${TOKEN}~${TOKEN}`, '~P2PMFA-LINK2.' + 'a'.repeat(20), '~P2PMFA-LINK1.' + 'a'.repeat(1025), '~%3Cb%3E']) {
    assert.throws(() => kit.parse(`${config.canonicalOrigin}#${cid}${suffix}`), /Invalid link signature/, suffix);
    assert.throws(() => kit.parse(`${v1}${suffix}`), /Invalid link signature/, suffix);
  }
  // Elsewhere `~` is ordinary text: no signature is recognised.
  const plain = kit.parse(`${config.canonicalOrigin}#a~${TOKEN}`);
  assert.equal(plain.doc.src, `a~${TOKEN}`); assert.equal(plain.signature, undefined);
  assert.throws(() => kit.build({ src: 'x' }, { signature: TOKEN }), /not written/);
  assert.throws(() => kit.link(v1, cid, { signature: TOKEN }), /not written/);
  assert.ok(LINK_SIGNATURE.test(TOKEN));
});

function fakeWindow() {
  const opened = [], listeners = new Set();
  const window = { opened, block: false,
    open(url, target, features) { if (window.block) return null; const tab = { url, closed: false }; opened.push({ url, target, features, tab }); return tab; },
    addEventListener: (type, f) => listeners.add(f), removeEventListener: (type, f) => listeners.delete(f),
    post: (event) => { for (const f of [...listeners]) f(event); }, listeners };
  return window;
}

test('handoffs open fixed P2PMFA routes carrying only a full CID (and a token to verify)', async () => {
  const window = fakeWindow(), cid = await computeCID(long);
  assert.equal(p2pmfaCID(cid), true); assert.equal(p2pmfaCID(await computeCID('inline')), false);
  const off = createP2pmfaHandoffs({ config, window });
  assert.throws(() => off.check(cid), { code: 'unavailable' });
  assert.throws(() => off.sign(cid), { code: 'unavailable' });
  const on = createP2pmfaHandoffs({ config: createConfig({ ...base, p2pmfa: { check: true, signedLinks: true } }), window });
  assert.equal(on.check(cid), `${P2PMFA_ORIGIN}/#/check?cid=${cid}`);
  assert.equal(on.verify(cid, TOKEN), `${P2PMFA_ORIGIN}/#/verify-link?cid=${cid}&token=${TOKEN}`);
  assert.deepEqual(window.opened.map(o => o.features), ['noopener,noreferrer', 'noopener,noreferrer']);
  const self = createP2pmfaHandoffs({ config: createConfig({ ...base, p2pmfa: { check: true, origin: 'https://p2pmfa.example' } }), window });
  assert.equal(self.origin, 'https://p2pmfa.example');
  assert.equal(self.check(cid), `https://p2pmfa.example/#/check?cid=${cid}`);
  assert.deepEqual({ ...self.enabled }, { check: true, signedLinks: false });
  window.opened.length -= 1;
  const small = await computeCID('inline');
  assert.throws(() => on.check(small), { code: 'invalid' });
  assert.throws(() => on.check('https://hashbin.org/' + cid), { code: 'invalid' });
  assert.throws(() => on.verify(cid, 'P2PMFA-LINK1.<b>'), { code: 'invalid' });
});

test('sign: only a matching message from the P2PMFA tab, or a paste, completes it', async () => {
  const window = fakeWindow(), cid = await computeCID(long);
  const handoffs = createP2pmfaHandoffs({ config: createConfig({ ...base, p2pmfa: { signedLinks: true } }), window });
  const signing = handoffs.sign(cid);
  const { tab, url, features } = window.opened.at(-1);
  assert.equal(url, `${P2PMFA_ORIGIN}/#/sign-link?cid=${cid}`); assert.equal(features, undefined, 'keeps an opener for the reply');
  const good = { source: 'p2pmfa', type: 'link-token', cid, token: TOKEN };
  window.post({ origin: 'https://evil.example', source: tab, data: good });
  window.post({ origin: P2PMFA_ORIGIN, source: {}, data: good });
  window.post({ origin: P2PMFA_ORIGIN, source: tab, data: { ...good, cid: 'other' } });
  window.post({ origin: P2PMFA_ORIGIN, source: tab, data: { ...good, token: 'P2PMFA-LINK1.<b>' } });
  window.post({ origin: P2PMFA_ORIGIN, source: tab, data: good });
  assert.equal(await signing, TOKEN);
  assert.equal(window.listeners.size, 0);

  const pasted = handoffs.sign(cid);
  assert.throws(() => handoffs.pasteToken('nonsense'), { code: 'invalid' });
  assert.equal(handoffs.pasteToken(`  ${TOKEN}\n`), TOKEN);
  assert.equal(await pasted, TOKEN);

  // COOP severs the opener, so the tab looks closed at once: still waits for a paste.
  const severed = handoffs.sign(cid);
  window.opened.at(-1).tab.closed = true;
  await new Promise(resolve => setTimeout(resolve, 20));
  handoffs.pasteToken(TOKEN);
  assert.equal(await severed, TOKEN);
  const controller = new AbortController(), cancelled = handoffs.sign(cid, { signal: controller.signal });
  controller.abort();
  await assert.rejects(cancelled, { code: 'aborted' });
  const replaced = handoffs.sign(cid), newer = handoffs.sign(cid);
  await assert.rejects(replaced, { code: 'aborted' });
  handoffs.pasteToken(TOKEN); assert.equal(await newer, TOKEN);
  window.block = true;
  await assert.rejects(handoffs.sign(cid), { code: 'blocked' });
  assert.equal(window.listeners.size, 0);
});
