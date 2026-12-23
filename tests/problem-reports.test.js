import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('an app that makes its own panel gives the report its version and document', () => {
  const context = contextAt('https://notes.example/app/', { snapshot: { src: 'first document' } });
  problemReports(context);
  const own = { ...context, snapshotSource: () => () => ({ src: 'my own words' }) }, reports = problemReports(own, { appVersion: 'notes-2' });
  reports.failed(new Error('Cannot read my own words'), { doing: 'Drawing' });
  const report = shownReport(reports);
  assert.equal(report.version, `notes-2:kit-${kit.KIT_VERSION}`);
  assert.equal(report.errors[0].message, 'Cannot read [document]');
});

test('an error says nothing of a document that cannot be read, only where it happened', () => {
  for (const [why, source] of [
    ['throws', () => { throw new Error('Expected a heading.'); }], ['gives nothing', () => null], ['is not ready', async () => ({ src: 'dear diary' })],
  ]) {
    const reports = problemReports({ ...contextAt('https://notes.example/app/'), snapshotSource: () => source });
    const error = new Error('Line 1: dear diary');
    error.stack = 'Error: Line 1: dear diary\nat home, nobody knows\n    at parse (https://notes.example/app/src/parse.js:3:7)\nrun@https://notes.example/app/src/app.js:9:1';
    reports.failed(error);
    const [shown] = shownReport(reports).errors;
    assert.equal(shown.message, '[message left out: the document could not be read]', why);
    assert.match(shown.stack, /parse\.js:3:7/, why);
    assert.match(shown.stack, /app\.js:9:1/, why);
    assert.doesNotMatch(JSON.stringify(shown), /diary|nobody/, why);
  }
});

/** The report the dialog shows, which is the one it would send. A small stand-in for the page is enough to read it. */
function shownReport(reports) {
  const shown = [], { createElement, body } = stubPage(text => shown.push(text));
  const before = { document: globalThis.document, CSSStyleSheet: globalThis.CSSStyleSheet };
  Object.assign(globalThis, { document: { createElement, body, activeElement: null }, CSSStyleSheet: class { replaceSync() {} } });
  try {
    void reports.open();
  } finally { Object.assign(globalThis, before); }
  return JSON.parse(shown.find(text => text.startsWith('{')));
}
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

test('the panel loads no QR code until one is shown or scanned', () => {
  const loaded = new Set(), queue = [new URL('../src/feedback/panel.js', import.meta.url).href];
  while (queue.length) {
    const file = queue.pop();
    if (loaded.has(file)) continue;
    loaded.add(file);
    for (const [, name] of readFileSync(new URL(file), 'utf8').matchAll(/^(?:import|export)\b[^;]*?from '(\.[^']+)'/gm)) queue.push(new URL(name, file).href);
  }
  assert.ok(loaded.size > 20, 'follows the imports');
  assert.deepEqual([...loaded].filter(file => /\/(?:qr|jsqr)\/|qr-player/.test(file)), []);
});
