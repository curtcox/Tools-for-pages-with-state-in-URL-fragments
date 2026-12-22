import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublish } from '../src/feedback/confirmed-sends.js';

/** A publish button over a store that records what it was asked to publish. */
function publishing({ prepare, publish = async () => ({ cid: 'saved' }) }) {
  const said = [], sent = [], finished = [];
  const store = {
    clientId: 'app',
    init: async () => {},
    publish(payload) {
      sent.push(payload);
      return publish();
    },
  };
  const context = { button: textContent => ({ textContent }), store: () => store, snapshotSource: () => null };
  const control = createPublish(context, { prepare, say: text => said.push(text), onPublished: cid => finished.push(cid) });
  return { control, said, sent, finished, click: () => control.button.onclick() };
}
const bundle = payload => ({ payload, cid: 'A'.repeat(40), bytes: 1, report: { app: {}, title: 'x', createdAt: '2026-12-21T00:00:00.000Z' } });
const settle = () => new Promise(resolve => setTimeout(resolve));

test('a report is published during the second click, after the first says who can read it', async () => {
  const { said, sent, finished, click } = publishing({ prepare: async () => bundle('first') });
  click();
  await settle();
  assert.match(said.at(-1), /Anyone with the 256t link or CID can read the whole report/);
  assert.deepEqual(sent, []);
  click();
  assert.deepEqual(sent, ['first'], 'the popup must open inside the click');
  await settle();
  assert.deepEqual(finished, ['saved']);
});

test('a report edited while it is being prepared is not published as it was', async () => {
  let finish;
  const { control, said, sent, click } = publishing({ prepare: () => new Promise(resolve => { finish = resolve; }) });
  click();
  control.reset(); // What the panel does on every edit.
  finish(bundle('old'));
  await settle();
  assert.match(said.at(-1), /changed while it was being prepared/);
  click();
  assert.deepEqual(sent, []);
});
