import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServices, RECONNECT_DBA_FRAME } from '../src/connect/index.js';
import { createNamedDocuments } from '../src/named/index.js';
import { createUrlState, documentName, namedLink, parseNamedFragment, HashBinStore } from '../src/index.js';
import { createStorage } from '../src/core/storage.js';
import { createFakeFrameCore } from '../testing/fixtures/fake-dba/frame-core.js';
import { createFakeHashbin, createFakeWorld } from '../testing/fixtures/services/fake-hashbin.js';
import { config as base } from '../testing/fixtures/helpers.js';

const ORIGIN = 'https://app.example', INVITE = `${'i'.repeat(16)}.${'s'.repeat(40)}`;
const config = { ...base, services: { dba: { frame: RECONNECT_DBA_FRAME }, hashbin: { routes: ['dba'], actions: ['content:write', 'aliases:read', 'aliases:write', 'aliases:share', 'aliases:purchase'], retentionMonths: 1 }, deployments: { [ORIGIN + '/']: {} }, budget: { day: 1, month: 5 } } };
const type = { type: 'list', fileName: 'list.json', contentType: 'application/json', normalize: value => { if (typeof value.src !== 'string') throw new Error('src'); return { src: value.src, theme: value.theme ?? 'paper' }; } };
const memory = () => { const map = new Map(); return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) }; };
const list = (...items) => ({ src: ['# Groceries', ...items.map(item => `- [ ] ${item}`)].join('\n') + '\n', theme: 'paper' });

/** One device signed in to `hashbin` (an account). Devices of one account share it; accounts that share names share a world. */
async function device(hashbin, { backing = memory(), changes = [] } = {}) {
  const storage = createStorage({ prefix: 'app', storage: backing });
  const core = createFakeFrameCore({ embedder: ORIGIN, services: { 'hashbin.org': hashbin }, panel: { show(reason, origin, done) { queueMicrotask(() => done(true)); }, hide() {} } });
  const attach = async () => { const channel = new MessageChannel(); core.attach(channel.port2); return { port: channel.port1, show() {}, hide() {}, remove() { channel.port1.close(); channel.port2.close(); } }; };
  const services = await createServices({ config, href: ORIGIN + '/', location: { origin: ORIGIN, href: ORIGIN + '/' }, storage, attach });
  const loads = [];
  const store = new HashBinStore({ config, type, transactionStorage: memory(), fetchSource: async url => { const cid = String(url).split('/').at(-1), item = hashbin.content.get(cid); loads.push(cid); return item ? new Response(item.data) : new Response('', { status: 404 }); } });
  await services.connect({ consented: true });
  const named = createNamedDocuments({ services, store, storage, confirmUpTo: 0.02, onChange: value => changes.push(value) });
  return { named, services, storage, backing, loads, changes, close() { services.destroy(); core.close(); } };
}
async function saved(phone, doc) { const offer = await phone.named.save('groceries', doc); await phone.named.save('groceries', doc, { create: true, confirmedCost: offer.cost }); }

test('named links: a name, an invitation, and nothing else', () => {
  for (const [input, expected] of [['/Groceries', 'groceries'], [' shopping list ', 'shopping-list'], ['presents', 'presents'], ['a..b', null], ['', null], ['/a/b', null], ['x'.repeat(64), null], [5, null]]) assert.equal(documentName(input), expected, String(input));
  assert.equal(namedLink('https://app.example/x/?run=0#old', 'groceries'), 'https://app.example/x/#n1.groceries');
  assert.deepEqual(parseNamedFragment(new URL(namedLink('https://app.example/', 'groceries', INVITE)).hash), { name: 'groceries', invite: INVITE });
  for (const bad of ['#n1.', '#n1.Groceries', '#n1.a~', '#n1.a~b', `#n1.a~${INVITE}~x`, '#n1.a%20b']) assert.throws(() => parseNamedFragment(bad), /Invalid link to a named/, bad);
  const options = { config, type, history: {}, location: { href: ORIGIN + '/' } };
  assert.deepEqual(createUrlState({ ...options, named: true }).parse(ORIGIN + '/#n1.groceries'), { run: true, view: undefined, settings: {}, kind: 'named', name: 'groceries', invite: null });
  assert.throws(() => createUrlState({ ...options, named: true }).parse(ORIGIN + '/#n1.No'), /Invalid link/);
  assert.equal(createUrlState(options).parse(ORIGIN + '/#n1.groceries').kind, 'source', 'an app without named documents reads it as before');
});

test('one account, two devices: create, load, save, and saves that meet are combined', async () => {
  const account = createFakeHashbin(), phone = await device(account), laptop = await device(account);
  try {
    const offer = await phone.named.save('groceries', list('Milk', 'Eggs', 'Plain flour for bread'));
    assert.deepEqual([offer.status, offer.cost], ['new', 0.14], 'a new name is never bought without asking');
    assert.equal(account.content.size, 0, 'and nothing is uploaded before the answer');
    const created = await phone.named.save('groceries', list('Milk', 'Eggs', 'Plain flour for bread'), { create: true, confirmedCost: offer.cost });
    assert.deepEqual([created.status, created.created, phone.named.current.name], ['saved', true, 'groceries']);
    assert.equal((await phone.named.save('groceries', list('Milk', 'Eggs', 'Plain flour for bread'))).status, 'same');

    const opened = await laptop.named.open('groceries');
    assert.equal(laptop.named.current, null, 'opening attaches only once the app has shown it');
    opened.attach();
    assert.deepEqual(opened.doc, list('Milk', 'Eggs', 'Plain flour for bread'));
    laptop.named.changed(list('Milk', 'Eggs', 'Plain flour for bread', 'Tea'));
    assert.equal(laptop.named.current.changed, true);
    const second = await laptop.named.save('groceries', list('Milk', 'Eggs', 'Plain flour for bread', 'Tea'));
    assert.deepEqual([second.status, second.cost, laptop.named.current.changed], ['saved', 0.02, false]);

    // The phone still has the first version, and changes something else.
    const before = account.aliases.get('groceries').cid, uploads = account.content.size;
    const met = await phone.named.save('groceries', list('Oat milk', 'Eggs', 'Plain flour for bread'));
    assert.deepEqual([met.status, met.known, met.clean, met.by.you], ['changed', true, true, true]);
    assert.deepEqual([account.aliases.get('groceries').cid, account.content.size], [before, uploads], 'nothing was overwritten or paid for');
    assert.deepEqual(met.merged, list('Oat milk', 'Eggs', 'Plain flour for bread', 'Tea'));
    phone.named.adopt(met, met.merged);
    assert.equal(phone.named.current.changed, true);
    assert.equal((await phone.named.save('groceries', met.merged)).status, 'saved');
    assert.deepEqual((await laptop.named.open('groceries')).doc, met.merged);
    assert.equal((await laptop.named.get('groceries')).history.length, 2);
  } finally { phone.close(); laptop.close(); }
});

test('changes that clash are reported with both sides, and settled only by a choice', async () => {
  const account = createFakeHashbin(), phone = await device(account), laptop = await device(account);
  try {
    await saved(phone, list('Milk', 'Eggs', 'Plain flour for bread'));
    (await laptop.named.open('groceries')).attach();
    await laptop.named.save('groceries', list('Goat milk', 'Eggs', 'Plain flour for bread', 'Tea'));
    const met = await phone.named.save('groceries', list('Oat milk', 'Eggs', 'Plain flour for bread'));
    assert.deepEqual([met.status, met.clean], ['changed', false]);
    assert.deepEqual(met.conflicts, [{ line: 2, base: ['- [ ] Milk'], mine: ['- [ ] Oat milk'], theirs: ['- [ ] Goat milk'] }]);
    assert.deepEqual(await met.settle('mine'), list('Oat milk', 'Eggs', 'Plain flour for bread', 'Tea'));
    assert.deepEqual(await met.settle('theirs'), list('Goat milk', 'Eggs', 'Plain flour for bread', 'Tea'));
    assert.deepEqual(await met.settle('both'), list('Oat milk', 'Goat milk', 'Eggs', 'Plain flour for bread', 'Tea'));
    // A list that never came from the name has no version to compare with.
    const tablet = await device(account), other = await tablet.named.save('groceries', list('Nothing in common with that list'));
    assert.deepEqual([other.status, other.known, other.clean], ['changed', false, false]);
    assert.deepEqual(await other.settle('mine'), list('Nothing in common with that list'));
    assert.deepEqual(await other.settle('theirs'), list('Goat milk', 'Eggs', 'Plain flour for bread', 'Tea'));
    tablet.close();
  } finally { phone.close(); laptop.close(); }
});

test('a save that loses the race after looking is refused by HashBin and reported', async () => {
  const account = createFakeHashbin(), phone = await device(account), laptop = await device(account);
  try {
    await saved(phone, list('Milk', 'Eggs', 'Plain flour for bread'));
    (await laptop.named.open('groceries')).attach();
    const handle = account.handle;
    let raced = false;
    const theirs = list('Milk', 'Eggs', 'Plain flour for bread', 'Tea');
    // Between the phone's upload and its change of the name, the laptop saves.
    account.handle = async (request, auth) => { if (!raced && request.method === 'PUT') { raced = true; assert.equal((await laptop.named.save('groceries', theirs)).status, 'saved'); } return handle(request, auth); };
    const met = await phone.named.save('groceries', list('Oat milk', 'Eggs', 'Plain flour for bread'));
    assert.deepEqual([met.status, met.clean], ['changed', true]);
    assert.deepEqual(met.merged, list('Oat milk', 'Eggs', 'Plain flour for bread', 'Tea'));
  } finally { phone.close(); laptop.close(); }
});

test('two accounts: an invitation, changes both ways with names, and removal', async () => {
  const world = createFakeWorld(), ann = createFakeHashbin({ world }), ben = createFakeHashbin({ world }), hers = await device(ann), his = await device(ben);
  try {
    await saved(hers, list('Milk', 'Eggs', 'Plain flour for bread'));
    await assert.rejects(his.named.open('groceries'), { detail: 'alias_not_found' });
    const { invite, code } = await hers.named.invite('groceries');
    assert.ok(!namedLink(ORIGIN, 'groceries', invite).includes(code));
    await assert.rejects(his.named.join(invite, 'WRONG-CODES', 'Ben'), { code: 'forbidden', detail: 'wrong_code' });
    assert.equal((await his.named.join(invite, code, 'Ben', { name: 'anns-groceries' })).role, 'member');
    await assert.rejects(his.named.join(invite, code, 'Ben'), { detail: 'invite_not_found' });
    assert.deepEqual(await his.named.list(), [{ name: 'anns-groceries', shared: true }]);
    (await his.named.open('anns-groceries')).attach();
    assert.equal((await his.named.save('anns-groceries', list('Milk', 'Eggs', 'Plain flour for bread', 'Tea'))).status, 'saved');
    const met = await hers.named.save('groceries', list('Oat milk', 'Eggs', 'Plain flour for bread'));
    assert.deepEqual([met.status, met.clean, met.by], ['changed', true, { you: false, label: 'Ben' }]);
    hers.named.adopt(met, met.merged); await hers.named.save('groceries', met.merged);
    const [member] = (await hers.named.get('groceries')).members;
    assert.equal(member.label, 'Ben');
    await hers.named.removeMember('groceries', member.id);
    await assert.rejects(his.named.save('anns-groceries', list('Milk', 'Tea', 'Something else entirely')), { code: 'gone', detail: 'share_ended' });
    assert.equal((await his.named.remove('anns-groceries')).left, true);
    assert.equal(his.named.current, null);
  } finally { hers.close(); his.close(); }
});

test('a reload takes the name up again; another document does not', async () => {
  const account = createFakeHashbin(), backing = memory(), phone = await device(account, { backing });
  const edited = list('Milk', 'Eggs', 'Plain flour for bread', 'Rice');
  try { await saved(phone, list('Milk', 'Eggs', 'Plain flour for bread')); phone.named.changed(edited); } finally { phone.close(); }
  const again = await device(account, { backing });
  try {
    again.named.opened(list('Unrelated'));
    assert.equal(again.named.current, null);
    again.named.opened(edited);
    assert.deepEqual([again.named.current.name, again.named.current.changed], ['groceries', true]);
    assert.equal((await again.named.save('groceries', edited)).status, 'saved', 'the version it started from is still known');
  } finally { again.close(); }
});

test('a dearer version is confirmed first, and a failed change of the name does not charge twice', async () => {
  const account = createFakeHashbin({ centsPerMonth: 1 }), phone = await device(account);
  try {
    await saved(phone, list('Milk', 'Eggs', 'Plain flour for bread'));
    const next = list('Milk', 'Eggs', 'Plain flour for bread', 'Tea');
    account.changesLeft = 0;
    await assert.rejects(phone.named.save('groceries', next), { detail: 'change_limit' });
    const balance = account.balanceCents; account.changesLeft = 10;
    assert.equal((await phone.named.save('groceries', next)).cost, 0);
    assert.equal(account.balanceCents, balance);
    const dear = createNamedDocuments({ services: phone.services, storage: phone.storage, confirmUpTo: 0, store: new HashBinStore({ config, type, transactionStorage: memory(), fetchSource: async url => new Response(account.content.get(String(url).split('/').at(-1)).data) }) });
    (await dear.open('groceries')).attach();
    const offer = await dear.save('groceries', list('Milk', 'Eggs', 'Plain flour for bread', 'Rice'));
    assert.deepEqual([offer.status, offer.cost], ['price', 0.01]);
    assert.equal((await dear.save('groceries', list('Milk', 'Eggs', 'Plain flour for bread', 'Rice'), { confirmedCost: 0.01 })).status, 'saved');
  } finally { phone.close(); }
});
