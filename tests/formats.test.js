import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { FORMATS, MESSAGE_TYPES } from '../src/core/formats.js';
import { ID } from '../src/core/validate.js';
import { PUSH_MESSAGES } from '../src/connect/index.js';
import { createReport } from '../src/ai/index.js';
import { KIT_VERSION, REPORT_FORMAT, computeCID } from '../src/index.js';

test('format and message names are distinct, and modules use the shared ones', () => {
  const names = [...Object.values(FORMATS), ...Object.values(MESSAGE_TYPES)];
  assert.equal(new Set(names).size, names.length);
  assert.equal(REPORT_FORMAT, FORMATS.report);
  assert.deepEqual(PUSH_MESSAGES, { open: MESSAGE_TYPES.pushOpen, pending: MESSAGE_TYPES.pushPending });
});

test('the classic push worker, which cannot import, repeats the shared names and id pattern exactly', async () => {
  const source = await fs.readFile(new URL('../src/offline/sw-push.js', import.meta.url), 'utf8');
  assert.ok(source.includes(`OPEN = '${MESSAGE_TYPES.pushOpen}', PENDING = '${MESSAGE_TYPES.pushPending}'`));
  assert.ok(source.includes(`const ID = ${ID};`));
});

test('an evaluation report names the kit that made it', async () => {
  const report = createReport({ suiteCID: await computeCID('{}'), results: [], parameters: {} });
  assert.equal(report.kitVersion, KIT_VERSION);
});
