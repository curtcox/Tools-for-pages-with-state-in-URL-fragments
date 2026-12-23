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

test('an error loses the lines and quoted words it repeats from the open document', () => {
  const doc = { src: 'dear diary\n  I told nobody about it\nx = 1', notes: { theme: 'paper' } };
  assert.equal(withoutDocument('line 2: I told nobody about it\n ^', doc), 'line 2: [document]\n ^');
  assert.equal(withoutDocument('Unexpected word "diary" near \'nobody\'', doc), 'Unexpected word "[document]" near \'[document]\'');
  assert.equal(withoutDocument('Cannot read "length" of undefined', doc), 'Cannot read "length" of undefined');
  assert.equal(withoutDocument('No document', null), 'No document');
});
