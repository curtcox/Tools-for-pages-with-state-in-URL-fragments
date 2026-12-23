import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as kit from '../src/index.js';
import { getRuntimeContext } from '../src/core/runtime-context.js';
import { validateProblemReports } from '../src/core/problem-reports.js';
import { problemReports, withoutDocument } from '../src/feedback/problem-reports.js';

const X = 'x'.repeat(43), Y = 'y'.repeat(43);
const settings = (extra = {}) => ({ topic: '@owner/notes-reports', key: { kty: 'EC', crv: 'P-256', x: X, y: Y }, deployments: ['https://notes.example/app/'], ...extra });
/** The parts of a feedback panel's context that problem reports use. */
function contextAt(href, { feedback = kit.validateFeedbackConfig({ problemReports: settings(), appVersion: '1.2.3' }), snapshot = null } = {}) {
  const document = {}, location = new URL(href);
  return { document, window: { location }, config: () => ({ name: 'Notes', feedback }), snapshotSource: () => snapshot && (() => snapshot) };
}

test('problem report settings need a topic, a public key and the addresses they are for', () => {
  const valid = validateProblemReports(settings());
  assert.equal(valid.relay, 'https://subetha.us');
  assert.equal(valid.days, 30);
  assert.ok(Object.isFrozen(valid.key));
  for (const [extra, message] of [
    [{ topic: 'notes' }, /topic must be a SubEtha topic/], [{ topic: undefined }, /topic must be/],
    [{ key: { kty: 'EC', crv: 'P-256', x: X, y: Y, d: X } }, /unknown field "d"/], [{ key: { kty: 'EC', crv: 'P-256', x: X } }, /missing y/],
    [{ deployments: [] }, /deployments must list/], [{ deployments: ['http://notes.example/'] }, /deployments must list/],
    [{ relay: 'https://relay.example/path' }, /relay must be/], [{ days: 91 }, /days must be/], [{ note: 'x' }, /unknown field "note"/],
  ]) assert.throws(() => validateProblemReports(settings(extra)), message);
  assert.throws(() => kit.validateFeedbackConfig({ problemReports: { topic: '@a/b' } }), /problemReports is missing key/);
});

test('problem reports are on only at the addresses the settings are for, so a fork has none', () => {
  assert.equal(problemReports(contextAt('https://notes.example/app/?x#v1.document')).enabled, true);
  for (const href of ['https://fork.example/app/', 'https://notes.example/other/', 'https://notes.example.evil/app/']) assert.equal(problemReports(contextAt(href)).enabled, false, href);
  assert.equal(problemReports(contextAt('https://notes.example/app/', { feedback: { enabled: true } })).enabled, false, 'no topic');
  assert.equal(problemReports(contextAt('https://notes.example/app/', { feedback: { ...kit.validateFeedbackConfig({ problemReports: settings() }), enabled: false } })).enabled, false, 'feedback is off');
});

test('each page has one recorder, which takes the steps noted before it was ready', () => {
  const context = contextAt('https://notes.example/app/');
  kit.recordStep('ran the program', { seconds: 2 }, { document: context.document });
  assert.equal(getRuntimeContext(context.document).steps.length, 1);
  const reports = problemReports(context);
  assert.equal(problemReports(context), reports);
  assert.equal(getRuntimeContext(context.document).steps.length, 0);
});

test('an app that makes its own panel gives the report its version and document', async () => {
  const context = contextAt('https://notes.example/app/', { snapshot: { src: 'first document' } }), sent = [];
  problemReports(context);
  const own = { ...context, snapshotSource: () => () => ({ src: 'my own words' }) }, reports = problemReports(own, { appVersion: 'notes-2' });
  reports.failed(new Error('Cannot read my own words'), { doing: 'Drawing' });
  // The dialog shows the report it would send, so a small stand-in for the page is enough to read it.
  const { createElement, body } = stubPage(text => sent.push(text));
  const before = { document: globalThis.document, CSSStyleSheet: globalThis.CSSStyleSheet };
  Object.assign(globalThis, { document: { createElement, body, activeElement: null }, CSSStyleSheet: class { replaceSync() {} } });
  try {
    void reports.open();
  } finally { Object.assign(globalThis, before); }
  const report = JSON.parse(sent.find(text => text.startsWith('{')));
  assert.equal(report.version, `notes-2:kit-${kit.KIT_VERSION}`);
  assert.equal(report.errors[0].message, 'Cannot read [document]');
});
/** Elements that do nothing but pass on the text they are given. */
function stubPage(onText) {
  const createElement = () => ({
    dataset: {}, append() {}, addEventListener() {}, setAttribute() {}, showModal() {}, focus() {}, attachShadow: () => ({ append() {} }),
    set textContent(text) { onText(text); },
  });
  return { createElement, body: { append() {} } };
}

test('an error loses the lines and quoted words it repeats from the open document', () => {
  const doc = { src: 'dear diary\n  I told nobody about it\nx = 1', notes: { theme: 'paper' } };
  assert.equal(withoutDocument('line 2: I told nobody about it\n ^', doc), 'line 2: [document]\n ^');
  assert.equal(withoutDocument('Unexpected word "diary" near \'nobody\'', doc), 'Unexpected word "[document]" near \'[document]\'');
  assert.equal(withoutDocument('Cannot read "length" of undefined', doc), 'Cannot read "length" of undefined');
  const list = { src: '- [ ] Buy oat milk for Ana due:2026-12-24' };
  assert.equal(withoutDocument('No date was found for Buy oat milk in the list', list), 'No date was found for [document] in the list');
  assert.equal(withoutDocument('No document', null), 'No document');
});
