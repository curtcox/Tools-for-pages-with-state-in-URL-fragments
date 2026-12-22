import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ID, SLUG, checkFields, checkShape, exactURL, isInteger, isObject, isPlainObject, isPlainText, isSecureURL, isoTime, keys, nestsDeeper, parseData } from '../src/core/validate.js';
import { createServiceCalls } from '../src/connect/service.js';
import { ServiceError } from '../src/connect/errors.js';

const fail = text => { throw new Error(text); };

test('plain objects are the only objects configuration and messages may hold', () => {
  for (const value of [{}, Object.create(null), JSON.parse('{"a":1}')]) assert.equal(isPlainObject(value), true);
  for (const value of [null, undefined, [], 'x', 1, new Date(), new Map(), new (class A {})()]) assert.equal(isPlainObject(value), false);
  assert.equal(isObject(new Date()), true);
});

test('fields and shapes refuse unknown, missing and wrong values, and never read the prototype', () => {
  const shape = { name: { required: true, test: value => typeof value === 'string', says: 'must be text' }, count: { test: value => isInteger(value, 1, 3), says: 'must be 1–3' } };
  assert.deepEqual(checkShape({ name: 'a', count: 2 }, shape, 'thing', fail), { name: 'a', count: 2 });
  assert.throws(() => checkShape([], shape, 'thing', fail), /thing must be an object/);
  assert.throws(() => checkShape({}, shape, 'thing', fail), /thing is missing name/);
  assert.throws(() => checkShape({ name: 'a', count: 4 }, shape, 'thing', fail), /thing\.count must be 1–3/);
  assert.throws(() => checkShape({ name: 'a', count: null }, shape, 'thing', fail), /thing\.count/);
  assert.throws(() => checkShape({ name: undefined }, shape, 'thing', fail), /thing\.name must be text/);
  for (const key of ['other', 'constructor', 'toString']) assert.throws(() => checkShape({ name: 'a', [key]: 1 }, shape, 'thing', fail), /unknown field/);
  assert.throws(() => checkFields(JSON.parse('{"__proto__":1}'), { allowed: ['a'] }, 'thing', fail), /unknown field/);
  assert.throws(() => keys(JSON.parse('{"__proto__":1}'), ['__proto__'], 'thing'), /Unknown thing field/);
});

test('exact URLs are secure, normalized and carry nothing extra', () => {
  for (const value of ['https://a.example/', 'https://a.example/app/', 'http://localhost:8000/', 'http://[::1]/x/']) assert.equal(exactURL(value).href, value);
  for (const value of ['https://a.example', 'https://a.example/app', 'http://a.example/', 'https://u:p@a.example/', 'https://a.example/?q', 'https://a.example/#x', 'https://A.example/', 'ftp://localhost/', 'x', null, 3]) assert.equal(exactURL(value), null, String(value));
  for (const value of ['https://a.example', 'https://a.example/', 'http://127.0.0.1:8001']) assert.equal(exactURL(value, { origin: true }).origin, value.replace(/\/$/, ''));
  for (const value of ['https://a.example/app/', 'http://a.example', 'https://a.example:443', 'https://a.example/?']) assert.equal(exactURL(value, { origin: true }), null, value);
  assert.equal(isSecureURL(new URL('ftp://localhost/')), false);
});

test('ids, slugs, text, times, depth and size are bounded', () => {
  assert.equal(ID.test('a'.repeat(64)), true); assert.equal(ID.test('a'.repeat(65)), false); assert.equal(ID.test('a.b'), false);
  assert.equal(SLUG.test('0-app'), true); assert.equal(SLUG.test('-app'), false); assert.equal(SLUG.test('App'), false);
  assert.equal(isPlainText('a\tb\n', 1, 4), true); assert.equal(isPlainText('a\u0007', 1, 4), false); assert.equal(isPlainText('', 1, 4), false);
  assert.equal(isoTime('2026-12-21T01:02:03Z'), '2026-12-21T01:02:03.000Z');
  for (const value of ['2026-12-21', '2026-13-21T01:02:03Z', null, 5]) assert.equal(isoTime(value), null);
  assert.equal(nestsDeeper([{ a: [] }], 3), false); assert.equal(nestsDeeper([{ a: [[]] }], 2), true);
  assert.throws(() => parseData({ a: 'x'.repeat(50) }, 20), /limit/);
});

test('service calls record what a request cost even when it fails, and refuse undeclared actions', async () => {
  const recorded = [], paid = { record: cost => recorded.push(cost) };
  const error = Object.assign(new ServiceError('x', 'x'), { cost: 0.5 });
  const transport = { send: async ({ service, path }) => { assert.equal(service, 'hashbin'); if (path === '/bad') throw error; return { headers: new Headers(), json: null }; } };
  const { can, call } = createServiceCalls({ service: 'hashbin', config: { actions: ['read'] }, transport, paid, cost: () => 0.25 });
  assert.deepEqual(await call({ path: '/ok' }), {});
  await assert.rejects(call({ path: '/bad' }), error);
  assert.deepEqual(recorded, [0.25, 0.5]);
  can('read'); assert.throws(() => can('write'), /did not ask for HashBin write access/);
});
