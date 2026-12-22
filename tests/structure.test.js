import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { checkStructure, compareDensity, tightenDensity, DENSITY } from '../scripts/structure.mjs';

/** The problems found in a src/ folder holding only `files`. */
async function problemsIn(files, baseline) {
  const src = await fs.mkdtemp(path.join(os.tmpdir(), 'fragment-kit-structure-'));
  try {
    for (const [file, text] of Object.entries(files)) {
      await fs.mkdir(path.dirname(path.join(src, file)), { recursive: true });
      await fs.writeFile(path.join(src, file), text);
    }
    return (await checkStructure({ src, baseline })).problems;
  } finally { await fs.rm(src, { recursive: true, force: true }); }
}
const refuses = async (files, ...expected) => {
  const problems = await problemsIn(files);
  for (const pattern of expected) assert.ok(problems.some(problem => pattern.test(problem)), `${pattern} not in:\n${problems.join('\n')}`);
  assert.equal(problems.length, expected.length, problems.join('\n'));
};

test('sound code passes', async () => {
  assert.deepEqual(await problemsIn({
    'index.js': "export * from './core/a.js';\n",
    'core/a.js': 'export const one = () => 1;\n',
    'ui/b.js': "import { one } from '../core/a.js';\nexport const two = () => one() + 1;\n",
  }), []);
});

test('imports against the layering, from unknown areas, of packages and in cycles are refused', async () => {
  const ui = { 'ui/b.js': 'export const b = 1;\n' };
  await refuses({ ...ui, 'core/a.js': "export { b } from '../ui/b.js';\n" }, /core\/a\.js:1: core may not import ui\/b\.js/);
  await refuses({ ...ui, 'core/a.js': "export const load = () => import('../ui/b.js');\n" }, /core may not import ui\/b\.js/);
  await refuses({ ...ui, 'core/a.js': "export const url = new URL('../ui/b.js', import.meta.url);\n" }, /core may not import ui\/b\.js/);
  await refuses({ 'index.js': "export * from './ai/a.js';\n", 'ai/a.js': 'export const a = 1;\n' }, /index\.js may not import ai\/a\.js/);
  await refuses({ 'other/a.js': 'export const a = 1;\n' }, /area "other" is not in LAYERS/);
  await refuses({ 'core/a.js': "export { parse } from 'espree';\n" }, /not a relative path/);
  await refuses({ 'ui/a.js': "export { default } from '../../vendor/x.mjs';\n" }, /ui may not import vendor/);
  await refuses({ 'core/a.js': "export { b } from './b.js';\nexport const a = 1;\n", 'core/b.js': "export { a as b } from './a.js';\n" }, /import cycle: core\/a\.js → core\/b\.js → core\/a\.js/);
});

test('repeated patterns, helper names and format names are refused', async () => {
  await refuses({ 'core/a.js': 'export const A = /^[a-z]{1,64}$/;\n', 'ui/b.js': 'export const B = value => /^[a-z]{1,64}$/.test(value);\n' }, /pattern .* is written 2 times/);
  await refuses({ 'core/a.js': 'export const plain = value => Boolean(value);\n', 'ui/b.js': 'export function plain(value) {\n  return value === null;\n}\n' }, /helper plain\(\) is defined 2 times/);
  await refuses({ 'core/formats.js': "export const FORMATS = { report: 'kit-report' };\n", 'ui/b.js': "export const isReport = value => value === 'kit-report';\n" }, /ui\/b\.js:1: use the name in core\/formats\.js for 'kit-report'/);
});

test('copied blocks are refused whatever they are called', async () => {
  const block = name => `export function ${name}(a, b) {
  let start = 0, end = 0;
  while (start < Math.min(a.length, b.length) && a[start] === b[start]) start++;
  while (end < Math.min(a.length, b.length) - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return { start, end };
}
`;
  await refuses({ 'core/a.js': block('first'), 'ui/b.js': block('second') }, /copied code: core\/a\.js:\d+-\d+ and ui\/b\.js|copied code: ui\/b\.js:\d+-\d+ and core\/a\.js/);
});

test('storage outside the facade is refused however it is reached', async () => {
  for (const use of ["localStorage.getItem('x')", 'window.sessionStorage', "globalThis['localStorage']", "view?.localStorage?.setItem('x', '1')"]) {
    await refuses({ 'ui/a.js': `export const read = view => [view, ${use}];\n` }, /prefixed storage facade/);
  }
  assert.deepEqual(await problemsIn({ 'core/storage.js': 'export const read = () => localStorage;\n' }), []);
  await refuses({ 'ui/a.js': '/* eslint-disable */\nexport const read = () => localStorage;\n' }, /prefixed storage facade/);
});

test('unused and undefined names are refused', async () => {
  await refuses({ 'core/a.js': "import { b } from './b.js';\nexport const a = missing;\n", 'core/b.js': 'export const b = 1;\n' }, /'b' is defined but never used/, /'missing' is not defined/);
});

test('long lines, stacked statements and long files are refused beyond the baseline, which only tightens', async () => {
  await refuses({ 'core/a.js': `export const a = '${'x'.repeat(DENSITY['max-len'])}';\n` }, /core\/a\.js: 1 × max-len/);
  await refuses({ 'core/a.js': 'export const a = 1; export const b = 2;\n' }, /core\/a\.js: 1 × max-statements-per-line/);
  await refuses({ 'core/a.js': Array.from({ length: DENSITY['max-lines'] + 1 }, (_, line) => `// ${line}\n`).join('') }, /core\/a\.js: 1 × max-lines/);
  const counts = { 'a.js': { 'max-len': 2 } };
  assert.deepEqual(compareDensity(counts, { 'a.js': { 'max-len': 2 } }), []);
  assert.match(compareDensity(counts, { 'a.js': { 'max-len': 1 } })[0], /allows 1/);
  assert.match(compareDensity(counts, { 'a.js': { 'max-len': 3 } })[0], /fell from 3 to 2/);
  assert.match(compareDensity({}, { 'gone.js': { 'max-len': 3 } })[0], /fell from 3 to 0/);
  assert.deepEqual(tightenDensity({ 'a.js': { 'max-len': 5 }, 'new.js': { 'max-len': 1 } }, { 'a.js': { 'max-len': 3 }, 'gone.js': { 'max-len': 1 } }), { 'a.js': { 'max-len': 3 } });
});
