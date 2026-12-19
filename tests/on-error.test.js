import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeError, isReportable, showFailure } from '../src/index.js';
import { ServiceError } from '../src/connect/errors.js';
import { HashBinStore } from '../src/hashbin/store.js';

const FAULT = 'internal error; reference = u6ehnq0598af2rkejgtf8f2d';

test('faults can be reported; choices and limits the message explains cannot', () => {
  for (const error of [new Error(FAULT), new TypeError('x is undefined'), new ServiceError('invalid_response', 'Unreadable answer'), new ServiceError('unavailable', 'Down')]) assert.equal(isReportable(error), true, error.message);
  for (const error of [null, new DOMException('stopped', 'AbortError'), new ServiceError('payment_required', 'Add funds'), new ServiceError('conflict', 'Newer'), Object.assign(new Error('Enter a CID'), { expected: true })]) assert.equal(isReportable(error), false);
});

test('a report keeps what helps find the error and leaves other properties out', () => {
  const error = new ServiceError('invalid_response', FAULT, { service: 'hashbin', status: 500, cause: new Error('socket closed') });
  error.approval = 'private-value';
  const { title, text } = describeError(error, { doing: 'Saving to HashBin' });
  assert.equal(title, `Saving to HashBin: ${FAULT}`);
  for (const part of [FAULT, 'code: invalid_response', 'service: hashbin', 'status: 500', 'Caused by: Error: socket closed']) assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /private-value/);
});

test('without a feedback panel the message is still shown, alone', () => {
  const appended = [], node = { ownerDocument: {}, append: (...items) => appended.push(...items) };
  showFailure(node, new Error(FAULT));
  assert.equal(node.textContent, FAULT);
  assert.deepEqual(appended, []);
});

test('a HashBin save says whether its failure was expected, and keeps the cause', async () => {
  const store = Object.assign(Object.create(HashBinStore.prototype), { config: { maxBytes: 1000 }, type: {} });
  const fail = async message => { store.client = { publish: () => Promise.reject(new Error(message)) }; return store.publish('{}', {}).then(() => null, error => error); };
  assert.equal(isReportable(await fail('access_denied')), false);
  const fault = await fail(FAULT);
  assert.equal(isReportable(fault), true);
  assert.equal(fault.cause.message, FAULT);
});
