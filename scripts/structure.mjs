#!/usr/bin/env node
// Checks that src/ keeps one definition per rule, imports that follow the layering, and readable lines.
//
//   node scripts/structure.mjs            check src/ (npm run check does this)
//   node scripts/structure.mjs --update   tighten the density baseline (drop or shrink counts only)
//
// This lives outside tools/ on purpose: it needs dev dependencies (eslint, espree, jscpd), and tools/ ships
// in the kit and runs in consumers, which have none. See todo/architecture_plan.md for why these tools.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as espree from 'espree';
import { ESLint } from 'eslint';

const REPOSITORY = fileURLToPath(new URL('../', import.meta.url));
const BASELINE = 'scripts/structure.baseline.json';

/** Which areas (folders of src/) each area may import, besides itself. Nothing may import the entry points. */
export const LAYERS = Object.freeze({
  core: [],
  ui: ['core'],
  drafts: ['core'],
  offline: ['core'],
  gallery: ['core', 'ui'],
  qr: ['core', 'ui'],
  share: ['core', 'ui'],
  hashbin: ['core', 'ui'],
  library: ['core', 'ui'],
  feedback: ['core', 'ui', 'qr'],
  ai: ['core', 'ui', 'feedback'],
  connect: ['core', 'ui'],
  named: ['core', 'ui', 'connect'],
});
/** Files directly in src/. The opt-in areas are left out of the ordinary entry on purpose. */
export const ENTRIES = Object.freeze({
  'index.js': ['core', 'ui', 'drafts', 'offline', 'gallery', 'qr', 'share', 'hashbin', 'library', 'feedback'],
  'globals.js': ['index.js'],
});
/** The areas that wrap a pinned vendor file. */
const VENDOR_USERS = ['core', 'qr', 'hashbin', 'feedback'];
/** The module that owns format names and message types. */
const FORMATS_FILE = 'core/formats.js';
/** A classic worker cannot import, so it repeats shared names; tests/formats.test.js compares them. */
const CANNOT_IMPORT = ['offline/sw-push.js', 'offline/sw-core.js'];
/** Names that bind a shared check to one module's own error type, so they are meant to differ. */
const LOCAL_BY_DESIGN = ['fail', 'invalid', 'bad'];
/** Shorter patterns (`/\s/`) are not worth a name. */
const SHORT_PATTERN = 12;
const CLONE = { tokens: 50, lines: 3 };
export const DENSITY = Object.freeze({ 'max-len': 160, 'max-statements-per-line': 1, 'max-lines': 400 });

const isNode = value => value !== null && typeof value === 'object' && typeof value.type === 'string';
function* nodes(node) {
  yield node;
  for (const value of Object.values(node)) for (const child of Array.isArray(value) ? value : [value]) if (isNode(child)) yield* nodes(child);
}

/** Parsed sources: `[{ file, tree }]`, `file` relative to `src`. */
export async function readSources(src) {
  const files = (await fs.readdir(src, { recursive: true })).filter(file => file.endsWith('.js')).map(file => file.split(path.sep).join('/')).sort();
  return Promise.all(files.map(async file => {
    const text = await fs.readFile(path.join(src, file), 'utf8');
    return { file, tree: espree.parse(text, { ecmaVersion: 'latest', sourceType: 'module', loc: true }) };
  }));
}

/** Every module a file names: static and dynamic imports, re-exports, and `new URL('./x.js', import.meta.url)`. */
function importsOf({ file, tree }) {
  const found = [];
  for (const node of nodes(tree)) {
    const isURL = node.type === 'NewExpression' && node.callee.name === 'URL' && node.arguments[1]?.type === 'MemberExpression' && node.arguments[1].object.type === 'MetaProperty';
    const source = isURL ? node.arguments[0] : /^(?:Import|Export).*Declaration$|^ImportExpression$/.test(node.type) ? node.source : null;
    if (typeof source?.value !== 'string' || (isURL && !source.value.endsWith('.js'))) continue;
    found.push({ line: node.loc.start.line, name: source.value, target: path.posix.normalize(path.posix.join(path.posix.dirname(file), source.value)) });
  }
  return found;
}
const areaOf = file => file.includes('/') ? file.split('/')[0] : file;

export function checkImports(sources) {
  const problems = [], graph = new Map();
  for (const source of sources) {
    const area = areaOf(source.file), allowed = ENTRIES[area] ?? LAYERS[area];
    if (!allowed) { problems.push(`${source.file}: area "${area}" is not in LAYERS; say what it may import`); continue; }
    const local = [];
    for (const { line, name, target } of importsOf(source)) {
      const at = `${source.file}:${line}`;
      if (!name.startsWith('.')) problems.push(`${at}: "${name}" is not a relative path, so a browser cannot load it unbundled`);
      else if (target.startsWith('../vendor/')) { if (!VENDOR_USERS.includes(area)) problems.push(`${at}: ${area} may not import vendor files`); }
      else if (target.startsWith('..')) problems.push(`${at}: imports ${target}, outside src/`);
      else {
        local.push(target);
        if (areaOf(target) !== area && !allowed.includes(areaOf(target))) problems.push(`${at}: ${area} may not import ${target} (allowed: ${allowed.join(', ') || 'nothing'})`);
      }
    }
    graph.set(source.file, local);
  }
  return [...problems, ...findCycles(graph)];
}
function findCycles(graph) {
  const done = new Set(), trail = [], problems = [];
  const visit = file => {
    if (done.has(file)) return;
    if (trail.includes(file)) { problems.push(`import cycle: ${[...trail.slice(trail.indexOf(file)), file].join(' → ')}`); return; }
    trail.push(file);
    for (const next of graph.get(file) ?? []) visit(next);
    trail.pop();
    done.add(file);
  };
  for (const file of graph.keys()) visit(file);
  return problems;
}

const unwrap = node => /^Export/.test(node.type) && node.declaration ? node.declaration : node;
const isFunction = node => /Function/.test(node?.type ?? '');
function helpersOf(tree) {
  return tree.body.map(unwrap).flatMap(node => node.type === 'FunctionDeclaration' ? [node.id] :
    node.type === 'VariableDeclaration' ? node.declarations.filter(item => isFunction(item.init)).map(item => item.id) : []);
}

/** Patterns, module-level helpers and format names written in more than one place. */
export function checkRepeats(sources) {
  const patterns = new Map(), helpers = new Map(), problems = [];
  const add = (map, key, at) => map.set(key, [...map.get(key) ?? [], at]);
  const formats = new Set();
  const strings = sources.flatMap(({ file, tree }) => [...nodes(tree)].filter(node => node.type === 'Literal').map(node => ({ file, node })));
  for (const { file, node } of strings) if (file === FORMATS_FILE && typeof node.value === 'string') formats.add(node.value);
  for (const { file, node } of strings) {
    if (CANNOT_IMPORT.includes(file)) continue;
    if (node.regex && node.raw.length > SHORT_PATTERN) add(patterns, node.raw, `${file}:${node.loc.start.line}`);
    if (file !== FORMATS_FILE && formats.has(node.value)) problems.push(`${file}:${node.loc.start.line}: use the name in ${FORMATS_FILE} for '${node.value}'`);
  }
  for (const { file, tree } of sources) for (const id of helpersOf(tree)) if (!LOCAL_BY_DESIGN.includes(id.name)) add(helpers, id.name, `${file}:${id.loc.start.line}`);
  for (const [raw, places] of patterns) if (places.length > 1) problems.push(`pattern ${raw} is written ${places.length} times; name it once: ${places.join(', ')}`);
  for (const [name, places] of helpers) if (places.length > 1) problems.push(`helper ${name}() is defined ${places.length} times; share one, or name them apart: ${places.join(', ')}`);
  return problems;
}

/** Copied blocks, by jscpd. */
export async function checkClones(src) {
  const output = await fs.mkdtemp(path.join(os.tmpdir(), 'fragment-kit-clones-'));
  try {
    const binary = path.join(REPOSITORY, 'node_modules/.bin/jscpd');
    await promisify(execFile)(binary, ['--min-tokens', String(CLONE.tokens), '--min-lines', String(CLONE.lines), '--reporters', 'json', '--output', output, '--format', 'javascript', src]);
    const { duplicates } = JSON.parse(await fs.readFile(path.join(output, 'jscpd-report.json'), 'utf8'));
    const place = file => `${path.relative(src, path.resolve(src, file.name))}:${file.start}-${file.end}`;
    return duplicates.map(({ firstFile, secondFile }) => `copied code: ${place(firstFile)} and ${place(secondFile)}`);
  } finally { await fs.rm(output, { recursive: true, force: true }); }
}

const STORAGE = '/^(?:localStorage|sessionStorage)$/';
const storageMessage = 'Use the prefixed storage facade (core/storage.js).';
const BROWSER_GLOBALS = `window document navigator location history crypto performance indexedDB caches self globalThis console fetch atob btoa
  structuredClone setTimeout clearTimeout setInterval clearInterval URL URLSearchParams TextEncoder TextDecoder Blob File FileReader Response Headers
  AbortController AbortSignal DOMException Event CustomEvent MessageChannel BroadcastChannel ReadableStream CompressionStream DecompressionStream
  Notification Image DOMParser queueMicrotask
  localStorage sessionStorage OffscreenCanvas createImageBitmap ClipboardItem Worker IDBKeyRange XMLSerializer`.split(/\s+/);
/** Linting: density rules are ratcheted, the others allow nothing. */
async function lint(src) {
  const eslint = new ESLint({
    cwd: src, overrideConfigFile: true, allowInlineConfig: false,
    overrideConfig: [
      { languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: Object.fromEntries(BROWSER_GLOBALS.map(name => [name, 'readonly'])) } },
      { rules: {
        'max-len': ['error', { code: DENSITY['max-len'] }],
        'max-statements-per-line': ['error', { max: DENSITY['max-statements-per-line'] }],
        'max-lines': ['error', DENSITY['max-lines']],
        'no-undef': 'error',
        'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true, varsIgnorePattern: '^_' }],
      } },
      { ignores: ['core/storage.js'], rules: { 'no-restricted-syntax': ['error',
        // Any mention, however it is reached: localStorage, window.localStorage, view['localStorage'].
        { selector: `Identifier[name=${STORAGE}]`, message: storageMessage },
        { selector: `MemberExpression > Literal.property[value=${STORAGE}]`, message: storageMessage },
      ] } },
    ],
  });
  const results = await eslint.lintFiles(['.']);
  return results.flatMap(result => result.messages.map(({ ruleId, line, message }) =>
    ({ file: path.relative(src, result.filePath).split(path.sep).join('/'), rule: ruleId ?? 'syntax', line, message })));
}

function countDensity(messages) {
  const counts = {};
  for (const { file, rule } of messages) if (Object.hasOwn(DENSITY, rule)) ((counts[file] ??= {})[rule] ??= 0, counts[file][rule]++);
  return counts;
}
/** Compares density with the baseline: more is refused, and less must be locked in with --update. */
export function compareDensity(counts, baseline) {
  const problems = [];
  for (const file of new Set([...Object.keys(counts), ...Object.keys(baseline)])) for (const rule of Object.keys(DENSITY)) {
    const now = counts[file]?.[rule] ?? 0, allowed = baseline[file]?.[rule] ?? 0;
    if (now > allowed) problems.push(`${file}: ${now} × ${rule} (limit ${DENSITY[rule]}); the baseline allows ${allowed}`);
    if (now < allowed) problems.push(`${file}: ${rule} fell from ${allowed} to ${now}; lock it in with node scripts/structure.mjs --update`);
  }
  return problems;
}
/** Only what both the baseline and the code still have: an entry never grows and is never added. */
export function tightenDensity(counts, baseline) {
  const entries = Object.entries(baseline).map(([file, rules]) =>
    [file, Object.fromEntries(Object.entries(rules).map(([rule, allowed]) => [rule, Math.min(allowed, counts[file]?.[rule] ?? 0)]).filter(([, count]) => count > 0))]);
  return Object.fromEntries(entries.filter(([, rules]) => Object.keys(rules).length));
}

/** Every structure problem in `src`, as text. */
export async function checkStructure({ src = path.join(REPOSITORY, 'src'), baseline = {} } = {}) {
  const [sources, clones, messages] = await Promise.all([readSources(src), checkClones(src), lint(src)]);
  const strict = messages.filter(({ rule }) => !Object.hasOwn(DENSITY, rule)).map(({ file, line, message }) => `${file}:${line}: ${message}`);
  const counts = countDensity(messages);
  return { counts, problems: [...checkImports(sources), ...checkRepeats(sources), ...clones, ...strict, ...compareDensity(counts, baseline)] };
}

async function main(argv) {
  if (argv.some(flag => flag !== '--update')) { console.error(`Unknown option ${argv[0]}`); return 2; }
  const file = path.join(REPOSITORY, BASELINE), recorded = JSON.parse(await fs.readFile(file, 'utf8'));
  const { counts, problems } = await checkStructure({ baseline: recorded.files });
  if (argv.length) {
    await fs.writeFile(file, JSON.stringify({ ...recorded, files: tightenDensity(counts, recorded.files) }, null, 2) + '\n');
    console.log('Tightened the density baseline.');
    return 0;
  }
  for (const problem of problems) console.error(problem);
  if (!problems.length) console.log(`Structure OK (${Object.keys(recorded.files).length} files over the density limits, none worse than recorded).`);
  return problems.length ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => { console.error(error.message); process.exitCode = 2; });
}
