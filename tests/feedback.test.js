import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  REPORT_FORMAT, REPORT_VERSION, ReportError, redactSensitive, sanitizeUrl,
  normalizeReport, serializeReport, parseReportBundle, reportSizeBreakdown, formatReportMarkdown, encodeBase64Bytes,
} from '../src/feedback/schema.js';
import { createDiagnosticsCollector, collectEnvironment, collectAsyncEnvironment, processScreenshotBlob, captureAppScreenshot } from '../src/feedback/collector.js';
import {
  report256tUrl, reportViewerUrl, reportFileName, reportZipFileName, buildReportZip,
  githubIssueUrl, mailtoUrl, formatReportHtml, copyReportRich, openGitHubGist, submitReportWebhook,
  buildSubethaReportPayload, quoteSubethaReport, sendSubethaReport, shareReport, copyReportJson, copyReportMarkdown,
} from '../src/feedback/export.js';
import { applyAnnotationOps } from '../src/feedback/annotate.js';
import { createDocuments, HashBinStore, computeCID, createConfig, KIT_VERSION } from '../src/index.js';
import { config, type, memory } from '../testing/fixtures/helpers.js';
import { unpackReport } from '../tools/unpack-report.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Tiny valid 1x1 PNG bytes for screenshot tests.
const TINY_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);
const TINY_PNG_B64 = encodeBase64Bytes(TINY_PNG);

test('redactSensitive strips tokens, keys, auth headers, and secret URL params', () => {
  const sample = [
    'Authorization: Bearer super_secret_token_1234567890',
    'https://example.test/app/?access_token=abc123&safe=1#hashbin_publish=tx999',
    'key=' + 'sk' + '-proj-' + 'AbCdEf0123456789GhIjKlMnOp',
    '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----',
  ].join('\n');
  const redacted = redactSensitive(sample);
  assert.ok(redacted.count >= 4);
  assert.doesNotMatch(redacted.text, /super_secret_token/);
  assert.doesNotMatch(redacted.text, /abc123/);
  assert.doesNotMatch(redacted.text, /tx999/);
  assert.doesNotMatch(redacted.text, /AbCdEf0123456789/);
  assert.doesNotMatch(redacted.text, /MIIEowIBAAKCAQEA/);
  assert.match(redacted.text, /safe=1/);
  assert.equal(sanitizeUrl('https://user:pass@example.test/app/index.html?token=1#secret'), 'https://example.test/app/index.html');
  assert.equal(sanitizeUrl('javascript:alert(1)'), '');
});

test('report bundle serializes with exact 256t CID, parses strictly, and is rejected as document source', async () => {
  const draft = {
    kind: 'bug',
    title: 'Preview fails on empty input',
    summary: 'Clearing the editor leaves stale preview text.',
    notes: 'Reproduced after clicking Clear. Token Bearer secret_token_123456789012345 should vanish.',
    details: { stepsToReproduce: '1. Clear editor', expected: 'Blank preview', actual: 'Old text remains' },
    app: { slug: config.slug, name: config.name, repo: config.repo, documentType: type.type, appVersion: '1.2.3', kitVersion: '0.6.0', deployment: 'https://demo.hashbin.page/app/?code=secret#frag' },
    environment: { userAgent: 'TestBrowser/1.0', viewport: { width: 1280, height: 720, dpr: 2 }, online: true, serviceWorker: 'controlled' },
    document: { included: true, envelope: JSON.stringify({ format: 'hashbin-diagram', version: 1, type: 'demo', src: 'hello' }) },
    logs: [{ at: '2026-12-04T12:00:00.000Z', level: 'error', message: 'TypeError: cannot read property of null' }],
    screenshots: [{ id: 'shot-1', name: 'preview.png', mime: 'image/png', width: 1, height: 1, caption: 'Stale preview', bytes: TINY_PNG.byteLength, data: TINY_PNG_B64 }],
    qa: [{ question: 'Does reload fix it?', answer: 'Yes, reloading shows a blank preview.' }],
    extra: { renderRevision: 4 },
  };

  const serialized = await serializeReport(draft);
  assert.equal(serialized.cid, await computeCID(serialized.payload));
  assert.equal(serialized.report.format, REPORT_FORMAT);
  assert.equal(serialized.report.version, REPORT_VERSION);
  assert.equal(serialized.report.app.deployment, 'https://demo.hashbin.page/app/');
  assert.doesNotMatch(serialized.payload, /secret_token_123456789012345/);
  assert.ok(serialized.report.redactions.count >= 1);

  const parsed = parseReportBundle(serialized.payload);
  assert.equal(parsed.title, draft.title);
  assert.equal(parsed.screenshots.length, 1);
  assert.equal(parsed.logs.length, 1);
  assert.equal(parsed.qa.length, 1);

  const withoutShots = await serializeReport(draft, { omitScreenshots: true });
  assert.equal(withoutShots.report.screenshots.length, 0);
  assert.ok(withoutShots.bytes < serialized.bytes);

  const breakdown = reportSizeBreakdown(serialized.report);
  assert.ok(breakdown.total > 0);
  assert.ok(breakdown.sections.screenshots > 0);

  // Document envelope parser MUST reject report bundles so they never open as document source.
  const docs = createDocuments(type);
  assert.throws(() => docs.parse(serialized.payload), /bug\/feature report/i);
});

test('parseReportBundle rejects tampered, unknown-field, prototype-key, and invalid-image bundles', async () => {
  const base = (await serializeReport({ kind: 'feature', title: 'Dark mode', notes: 'Add toggle', app: { slug: 'demo' } })).report;

  assert.throws(() => parseReportBundle('not json'), ReportError);
  assert.throws(() => parseReportBundle(JSON.stringify({ ...base, format: 'other' })), /not a Fragment Kit report/);
  assert.throws(() => parseReportBundle(JSON.stringify({ ...base, version: 99 })), /unsupported version/);
  assert.throws(() => parseReportBundle(JSON.stringify({ ...base, sneaky: true })), /unknown field/);
  assert.throws(() => parseReportBundle('{"format":"fragment-kit-report","version":1,"__proto__":{"polluted":true}}'), /unknown field|invalid/i);
  assert.throws(() => parseReportBundle(JSON.stringify({
    ...base,
    screenshots: [{ mime: 'image/svg+xml', data: TINY_PNG_B64 }],
  })), /unsupported image type/);
  assert.throws(() => parseReportBundle(JSON.stringify({
    ...base,
    screenshots: [{ mime: 'image/png', bytes: 999, data: TINY_PNG_B64 }],
  })), /byte size does not match/);
});

test('HashBinStore supports detached report publish and verifies CID', async () => {
  const { payload, cid } = await serializeReport({ kind: 'bug', title: 'Save bug', notes: 'Details', app: { slug: config.slug } });
  let seenState = null;
  const store = new HashBinStore({
    config, type, clientId: 'test-client',
    transactionStorage: memory(),
    loadSDK: async () => ({
      HashBinClient: class {
        async publish(body, opts) { seenState = opts.clientState; return { cid: await computeCID(body), redirected: false }; }
      },
    }),
  });
  await store.init();
  const result = await store.publish(payload, { src: 'editor text' }, { kind: 'report', cid, fileName: 'demo-bug.fk-report.json', contentType: 'application/json' });
  assert.equal(result.kind, 'report');
  assert.equal(result.cid, cid);
  assert.equal(seenState.kind, 'report');
  assert.equal(seenState.cid, cid);
  assert.deepEqual(seenState.snapshot, { src: 'editor text' });
});

test('diagnostics collector captures console, errors, rejections, handles circular objects, redacts, and restores on destroy', () => {
  const listeners = new Map();
  const seenOrig = [];
  const fakeConsole = {
    log: (...a) => seenOrig.push(['log', ...a]),
    warn: (...a) => seenOrig.push(['warn', ...a]),
    error: (...a) => seenOrig.push(['error', ...a]),
    info: (...a) => seenOrig.push(['info', ...a]),
    debug: (...a) => seenOrig.push(['debug', ...a]),
  };
  const fakeGlobal = {
    console: fakeConsole,
    addEventListener: (ev, fn) => listeners.set(ev, fn),
    removeEventListener: (ev, fn) => { if (listeners.get(ev) === fn) listeners.delete(ev); },
  };
  const collector = createDiagnosticsCollector({ maxEntries: 5, global: fakeGlobal, now: () => '2026-12-04T00:00:00.000Z' });
  const circular = { a: 1 }; circular.self = circular;
  fakeConsole.log('hello', circular, 'Bearer my_secret_token_value_1234');
  fakeConsole.error(new Error('boom'));
  collector.breadcrumb('clicked export', 'ui');
  listeners.get('error')({ message: 'Script error', filename: 'https://a.test/app.js?token=xyz', lineno: 10, colno: 2 });
  listeners.get('unhandledrejection')({ reason: 'promise failed' });
  fakeConsole.warn('sixth entry pushes out first');

  assert.equal(seenOrig.length, 3);
  const all = collector.entries();
  assert.equal(all.length, 5);
  assert.equal(all[0].level, 'error');
  assert.match(all[0].message, /boom/);
  assert.equal(all[2].level, 'exception');
  assert.doesNotMatch(all[2].source, /token=xyz/);
  assert.equal(all[3].level, 'rejection');
  assert.equal(collector.entries({ levels: ['error', 'warn'] }).length, 2);

  collector.destroy();
  assert.equal(listeners.size, 0);
  fakeConsole.log('after destroy');
  assert.equal(collector.count(), 5);
});

test('collectEnvironment and headless screenshot helpers produce valid schema objects', async () => {
  const { app, environment } = collectEnvironment({
    config,
    appVersion: '2.4.1',
    kitVersion: '0.6.0',
    offlineStatus: true,
    href: 'https://demo.hashbin.page/app/?access_token=abc#state',
    window: { innerWidth: 390, innerHeight: 844, devicePixelRatio: 3, matchMedia: () => ({ matches: true }) },
    navigator: { userAgent: 'UA', platform: 'Mac', language: 'en-US', onLine: true, serviceWorker: { controller: {} } },
  });
  assert.equal(app.deployment, 'https://demo.hashbin.page/app/');
  assert.equal(app.appVersion, '2.4.1');
  assert.equal(environment.viewport.width, 390);
  assert.equal(environment.serviceWorker, 'controlled');
  assert.equal(environment.offlineReady, true);

  const blob = new Blob([TINY_PNG], { type: 'image/png' });
  const shot = await processScreenshotBlob(blob, { name: 'capture.png', caption: 'Rendered view', document: null });
  assert.equal(shot.mime, 'image/png');
  assert.equal(shot.bytes, TINY_PNG.byteLength);
  assert.equal(shot.data, TINY_PNG_B64);

  const hooked = await captureAppScreenshot(async () => ({ mime: 'image/png', width: 1, height: 1, bytes: TINY_PNG.byteLength, data: TINY_PNG_B64, name: 'canvas.png' }), { document: null });
  assert.equal(hooked.name, 'canvas.png');
  await assert.rejects(() => processScreenshotBlob(new Blob(['hi'], { type: 'text/plain' }), { document: null }), /Only image files/);
});

test('export helpers build bounded GitHub Issue, mailto, Subetha, Web Share, Markdown, and clipboard handoffs', async () => {
  const { report, payload, cid } = await serializeReport({
    kind: 'feature',
    title: 'Support SVG export',
    summary: 'Allow exporting rendered output directly as SVG.',
    notes: 'Detailed context ' + 'x'.repeat(5000),
    app: { slug: config.slug, name: config.name, repo: config.repo, appVersion: '1.0.0', kitVersion: '0.6.0' },
  });
  assert.equal(report256tUrl(cid), `https://256t.us/${cid}`);
  assert.match(reportFileName(report, cid), /^test-feature-[\w-]+\.fk-report\.json$/);

  const md = formatReportMarkdown(report, { cid });
  assert.match(md, new RegExp(`https://256t\\.us/${cid}`));
  assert.match(md, /\[Feature Request\] Support SVG export/);

  const ghUrl = githubIssueUrl(report, { cid, maxUrlLength: 1200 });
  assert.ok(ghUrl.startsWith(`https://github.com/${config.repo}/issues/new?`));
  assert.ok(ghUrl.length <= 1200);
  assert.ok(decodeURIComponent(ghUrl).includes(`https://256t.us/${cid}`));
  assert.ok(decodeURIComponent(ghUrl).includes('labels=enhancement'));

  const mail = mailtoUrl(report, { cid, to: 'support@example.test', maxUrlLength: 900 });
  assert.ok(mail.startsWith('mailto:support%40example.test?'));
  assert.ok(mail.length <= 900);
  assert.ok(decodeURIComponent(mail).includes(`https://256t.us/${cid}`));

  const subPayload = buildSubethaReportPayload(report, { cid });
  assert.ok(subPayload.title.length <= 256);
  assert.ok(subPayload.message.includes(`https://256t.us/${cid}`));
  const quoted = [];
  const sent = [];
  const fakeServices = {
    available: true,
    quote: async (op, topic, body) => { quoted.push([op, topic, body]); return { cost: 0.001 }; },
    subetha: { send: async (topic, body, opts) => { sent.push([topic, body, opts]); return { id: 'msg-1' }; } },
  };
  const q = await quoteSubethaReport({ services: fakeServices, topic: 'feedback', report, cid });
  assert.equal(q.quote.cost, 0.001);
  const s = await sendSubethaReport({ services: fakeServices, topic: 'feedback', report, cid, confirmedCost: 0.001 });
  assert.equal(s.id, 'msg-1');
  assert.equal(sent[0][2].confirmedCost, 0.001);

  const shared = [];
  const fakeNav = { canShare: () => false, share: async data => shared.push(data) };
  const res = await shareReport(report, { cid, payload, navigator: fakeNav });
  assert.equal(res.mode, 'link');
  assert.equal(shared[0].url, `https://256t.us/${cid}`);

  const copied = [];
  const fakeClip = { writeText: async t => copied.push(t) };
  await copyReportJson(payload, { clipboard: fakeClip });
  await copyReportMarkdown(report, { cid, clipboard: fakeClip });
  assert.equal(copied[0], payload);
  assert.match(copied[1], /Support SVG export/);
});

test('every report link names the configured content base, and 256t.us only by default', async () => {
  const { report, payload, cid } = await serializeReport({ kind: 'bug', title: 'Broken', summary: 'It broke.', notes: 'x'.repeat(4000), app: { slug: config.slug, name: config.name, repo: config.repo } });
  const contentBase = createConfig({ ...config, hashbin: { contentBase: 'https://content.example' } }).hashbin.contentBase;
  const own = `https://content.example/${cid}`;
  assert.equal(report256tUrl(cid, { contentBase }), own);
  assert.equal(report256tUrl(cid, { contentBase: null }), `https://256t.us/${cid}`);
  const texts = [
    formatReportMarkdown(report, { cid, contentBase }),
    decodeURIComponent(githubIssueUrl(report, { cid, contentBase, maxUrlLength: 1200 })),
    decodeURIComponent(mailtoUrl(report, { cid, contentBase, maxUrlLength: 900 })),
    buildSubethaReportPayload(report, { cid, contentBase }).message,
    formatReportHtml(report, { cid, contentBase }),
    new TextDecoder().decode(buildReportZip(report, { cid, contentBase, payload }).bytes),
  ];
  for (const text of texts) { assert.ok(text.includes(own), text.slice(0, 200)); assert.ok(!text.includes('256t.us'), text.slice(0, 200)); }
  const shared = [];
  await shareReport(report, { cid, contentBase, navigator: { canShare: () => false, share: async data => shared.push(data) } });
  assert.equal(shared[0].url, own);
  const copied = [];
  await copyReportMarkdown(report, { cid, contentBase, clipboard: { writeText: async t => copied.push(t) } });
  await copyReportRich(report, { cid, contentBase, clipboard: { writeText: async t => copied.push(t) } });
  await openGitHubGist(report, { cid, contentBase, clipboard: { writeText: async t => copied.push(t) }, window: { open() {} } });
  assert.equal(copied.length, 3); assert.ok(copied.every(t => t.includes(own) && !t.includes('256t.us')));
  const sent = [];
  await sendSubethaReport({ services: { available: true, subetha: { send: async (topic, body) => sent.push(body) } }, topic: 'feedback', report, cid, contentBase, confirmedCost: 0.001 });
  assert.ok(sent[0].message.includes(own));
  let body;
  await submitReportWebhook('https://intake.example.test/reports', { report, cid, contentBase, fetchSource: async (url, init) => { body = JSON.parse(init.body); return new Response('{}'); } });
  assert.equal(body.url, own); assert.ok(body.markdown.includes(own));
});

test('unpackReport fetches a verified 256t CID or local file and extracts markdown, logs, doc, and screenshots', async () => {
  const { payload, cid } = await serializeReport({
    kind: 'bug',
    title: 'Render glitch',
    notes: 'Repro notes',
    app: { slug: config.slug, name: config.name, repo: config.repo, appVersion: '1.0.0', kitVersion: '0.6.0' },
    document: { included: true, envelope: JSON.stringify({ format: 'hashbin-diagram', version: 1, type: 'test', src: 'hello' }) },
    logs: [{ at: '2026-12-04T12:00:00.000Z', level: 'error', message: 'Boom!' }],
    screenshots: [{ id: 's1', name: 'glitch.png', mime: 'image/png', width: 1, height: 1, caption: 'Broken frame', bytes: TINY_PNG.byteLength, data: TINY_PNG_B64 }],
  });

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'fk-report-unpack-'));
  try {
    const outRemote = path.join(tmp, 'from-cid');
    const res = await unpackReport(`https://256t.us/${cid}`, {
      outDir: outRemote,
      fetchSource: async () => new Response(payload, { status: 200 }),
    });
    assert.equal(res.cid, cid);
    assert.deepEqual(res.files.sort(), ['console.log', 'document.json', 'report.json', 'report.md', 'screenshots/01-glitch.png']);
    const md = await fs.readFile(path.join(outRemote, 'report.md'), 'utf8');
    assert.match(md, /screenshots\/01-glitch\.png/);
    assert.match(md, new RegExp(`https://256t\\.us/${cid}`));
    const shotBytes = new Uint8Array(await fs.readFile(path.join(outRemote, 'screenshots/01-glitch.png')));
    assert.deepEqual(shotBytes, TINY_PNG);
    const logsTxt = await fs.readFile(path.join(outRemote, 'console.log'), 'utf8');
    assert.match(logsTxt, /\[ERROR\] Boom!/);

    // Local file unpack works identically.
    const outLocal = path.join(tmp, 'from-file');
    const localRes = await unpackReport(path.join(outRemote, 'report.json'), { outDir: outLocal });
    assert.equal(localRes.cid, cid);

    // Tampered 256t response fails CID verification before writing anything.
    await assert.rejects(
      () => unpackReport(cid, {
        outDir: path.join(tmp, 'tampered'),
        fetchSource: async () => new Response(payload.replace('Render glitch', 'Render glitc!'), { status: 200 }),
      }),
      /does not match its CID/
    );
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('config.feedback defaults enabled, supports opt-out and strict validation', () => {
  const base = { slug: 'demo', name: 'Demo', storagePrefix: 'demo', canonicalOrigin: 'https://demo.hashbin.page/', recoveryOrigin: 'https://curtcox.github.io/demo/', repo: 'curtcox/demo', docs: 'docs/', gallery: 'gallery.html', documentType: 'demo' };
  assert.equal(createConfig(base).feedback.enabled, true);
  assert.equal(createConfig({ ...base, feedback: false }).feedback.enabled, false);
  const custom = createConfig({
    ...base,
    feedback: { appVersion: '2.0.0', supportEmail: 'help@example.test', webhookUrl: 'https://intake.example.test/reports', webhookHeaders: { 'X-Client': 'demo' } },
  });
  assert.equal(custom.feedback.enabled, true);
  assert.equal(custom.feedback.appVersion, '2.0.0');
  assert.equal(custom.feedback.webhookUrl, 'https://intake.example.test/reports');
  assert.throws(() => createConfig({ ...base, feedback: { webhookUrl: 'http://insecure.example/reports' } }), /HTTPS/);
  assert.throws(() => createConfig({ ...base, feedback: { webhookHeaders: { Authorization: 'Bearer nope' } } }), /credentials/);
  assert.throws(() => createConfig({ ...base, feedback: { bogus: true } }), /Invalid feedback/);
});

test('diagnostics collector captures failed fetch & resource errors with sanitized URLs and richer environment', async () => {
  const listeners = new Map();
  const fakeFetch = async url => {
    if (String(url).includes('/500')) return { status: 500 };
    if (String(url).includes('/boom')) throw Object.assign(new Error('offline'), { name: 'TypeError' });
    return { status: 200 };
  };
  const fakeGlobal = {
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
    fetch: fakeFetch,
    location: { href: 'https://demo.hashbin.page/' },
    addEventListener: (ev, fn) => listeners.set(ev, fn),
    removeEventListener: (ev, fn) => { if (listeners.get(ev) === fn) listeners.delete(ev); },
  };
  const collector = createDiagnosticsCollector({ global: fakeGlobal, now: () => '2026-12-09T00:00:00.000Z' });
  await fakeGlobal.fetch('https://api.example.test/ok?token=secret');
  await fakeGlobal.fetch('https://api.example.test/500?api_key=secret123#frag', { method: 'POST' });
  await assert.rejects(() => fakeGlobal.fetch('https://api.example.test/boom?secret=xyz'));
  listeners.get('error')({ target: { tagName: 'SCRIPT', src: 'https://cdn.example.test/a.js?token=nope' } });
  listeners.get('offline')();

  const entries = collector.entries();
  assert.equal(entries.length, 4);
  assert.equal(entries[0].level, 'network');
  assert.match(entries[0].message, /POST https:\/\/api\.example\.test\/500 -> HTTP 500/);
  assert.doesNotMatch(entries[0].message, /secret123|frag/);
  assert.equal(entries[1].level, 'network');
  assert.match(entries[1].message, /GET https:\/\/api\.example\.test\/boom failed/);
  assert.doesNotMatch(entries[1].message, /secret=xyz/);
  assert.equal(entries[2].level, 'network');
  assert.match(entries[2].message, /<script> https:\/\/cdn\.example\.test\/a\.js/);
  assert.doesNotMatch(entries[2].message, /token=nope/);
  assert.equal(entries[3].level, 'breadcrumb');

  collector.destroy();
  assert.equal(fakeGlobal.fetch, fakeFetch);

  const asyncEnv = await collectAsyncEnvironment({ navigator: { storage: { estimate: async () => ({ usage: 4096, quota: 1048576 }) } } });
  assert.deepEqual(asyncEnv.storage, { usage: 4096, quota: 1048576 });

  const { app, environment } = collectEnvironment({
    config,
    storageEstimate: asyncEnv.storage,
    window: { innerWidth: 1024, innerHeight: 768, devicePixelRatio: 2, screen: { width: 1920, height: 1080 } },
    navigator: { userAgent: 'Test/1', hardwareConcurrency: 8, deviceMemory: 16, onLine: true },
    performance: { now: () => 1234.5, memory: { usedJSHeapSize: 1000000, totalJSHeapSize: 2000000 }, getEntriesByType: () => [{ type: 'navigate', domContentLoadedEventEnd: 120, loadEventEnd: 240 }] },
  });
  assert.equal(app.kitVersion, KIT_VERSION);
  assert.deepEqual(environment.screen, { width: 1920, height: 1080 });
  assert.equal(environment.hardwareConcurrency, 8);
  assert.equal(environment.deviceMemory, 16);
  assert.deepEqual(environment.storage, { usage: 4096, quota: 1048576 });
  assert.equal(environment.memory.usedJSHeapSize, 1000000);
  assert.equal(environment.performance.domContentLoadedMs, 120);

  const bundle = await serializeReport({ kind: 'bug', title: 'Env test', notes: 'notes', app, environment, logs: entries });
  const parsed = parseReportBundle(bundle.payload);
  assert.deepEqual(parsed.environment.storage, { usage: 4096, quota: 1048576 });
  assert.equal(parsed.environment.performance.navigationType, 'navigate');
  const md = formatReportMarkdown(parsed, { cid: bundle.cid });
  assert.match(md, /Storage estimate:/);
  assert.match(md, /Timing:/);
});

test('ZIP export, reportViewerUrl, rich clipboard copy, Gist handoff, webhook submission, and annotation ops work safely', async () => {
  const { payload, cid, report } = await serializeReport({
    kind: 'bug',
    title: 'XSS <script>alert(1)</script> test',
    summary: 'Click & drag issue',
    notes: 'Observed <b>bold</b> text.',
    app: { slug: 'demo', name: 'Demo', repo: 'curtcox/demo', appVersion: '1.0.0' },
    document: { included: true, envelope: JSON.stringify({ format: 'hashbin-diagram', version: 1, type: 'test', src: 'hi' }) },
    logs: [{ at: '2026-12-09T00:00:00.000Z', level: 'error', message: 'Failed render' }],
    screenshots: [{ id: 'shot-1', name: 'screen.png', mime: 'image/png', width: 1, height: 1, caption: 'Bug', bytes: TINY_PNG.byteLength, data: TINY_PNG_B64 }],
  });

  // Viewer URL strips existing search/hash and validates CID.
  const vUrl = reportViewerUrl(cid, { baseUrl: 'https://demo.hashbin.page/app/?example=1#old' });
  assert.equal(vUrl, `https://demo.hashbin.page/app/?report=${cid}`);
  assert.throws(() => reportViewerUrl('not-a-cid', { baseUrl: 'https://demo.hashbin.page/' }), ReportError);
  assert.throws(() => reportViewerUrl(cid, { baseUrl: 'javascript:alert(1)' }), ReportError);

  // Pure-JS PKZIP archive contains all unpacked files and valid ZIP signatures.
  const zip = buildReportZip(report, { cid, payload });
  assert.equal(zip.fileName, reportZipFileName(report, cid));
  assert.deepEqual([...zip.files].sort(), ['console.log', 'document.json', 'report.json', 'report.md', 'screenshots/01-screen.png']);
  const view = new DataView(zip.bytes.buffer, zip.bytes.byteOffset, zip.bytes.byteLength);
  assert.equal(view.getUint32(0, true), 0x04034b50); // Local header signature
  assert.equal(view.getUint32(zip.bytes.length - 22, true), 0x06054b50); // EOCD signature
  assert.equal(view.getUint16(zip.bytes.length - 12, true), 5); // Entry count

  // Rich HTML copy escapes untrusted HTML strictly and supports ClipboardItem + text fallback.
  const html = formatReportHtml(report, { cid, viewerUrl: vUrl });
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, new RegExp(cid));

  const writtenItems = [];
  class FakeClipboardItem { constructor(map) { this.map = map; } }
  const richRes = await copyReportRich(report, {
    cid, viewerUrl: vUrl,
    clipboard: { write: async items => writtenItems.push(...items) },
    ClipboardItem: FakeClipboardItem,
  });
  assert.equal(richRes.mode, 'rich');
  assert.equal(writtenItems.length, 1);
  assert.ok(writtenItems[0].map['text/html']);
  assert.ok(writtenItems[0].map['text/plain']);

  let fallbackText = '';
  const textRes = await copyReportRich(report, {
    cid,
    clipboard: { writeText: async t => { fallbackText = t; } },
    ClipboardItem: undefined,
  });
  assert.equal(textRes.mode, 'text');
  assert.match(fallbackText, /Failed render/);

  // GitHub Gist handoff copies Markdown and opens gist.github.com with noopener,noreferrer.
  let gistCopied = '', opened = null;
  const gistRes = await openGitHubGist(report, {
    cid,
    clipboard: { writeText: async t => { gistCopied = t; } },
    window: { open: (...args) => { opened = args; } },
  });
  assert.equal(gistRes.copied, true);
  assert.match(gistCopied, new RegExp(cid));
  assert.deepEqual(opened, ['https://gist.github.com/', '_blank', 'noopener,noreferrer']);

  // Webhook submission validates URL/headers and sends bounded JSON with credentials omitted.
  let posted = null;
  const hookRes = await submitReportWebhook('https://intake.example.test/reports', {
    report, cid, headers: { 'X-App': 'demo' },
    fetchSource: async (url, init) => { posted = { url, init }; return { ok: true, status: 201 }; },
  });
  assert.equal(hookRes.status, 201);
  assert.equal(posted.init.credentials, 'omit');
  assert.equal(posted.init.headers['X-App'], 'demo');
  assert.equal(JSON.parse(posted.init.body).cid, cid);
  await assert.rejects(() => submitReportWebhook('http://insecure.example/reports', { report }), /HTTPS/);
  await assert.rejects(() => submitReportWebhook('https://intake.example.test/reports', { report, headers: { Authorization: 'Bearer nope' } }), /credentials/);
  await assert.rejects(() => submitReportWebhook('https://intake.example.test/reports', { report, fetchSource: async () => ({ ok: false, status: 502 }) }), /HTTP 502/);

  // Annotation ops invoke fillRect / strokeRect / pixelation cleanly.
  const calls = [];
  const pixels = new Uint8ClampedArray(16 * 16 * 4).fill(100);
  const fakeCtx = {
    canvas: { width: 16, height: 16 },
    save() {}, restore() {},
    fillRect(x, y, w, h) { calls.push(['fill', x, y, w, h]); },
    strokeRect(x, y, w, h) { calls.push(['stroke', x, y, w, h]); },
    getImageData() { return { data: pixels }; },
    putImageData(img, x, y) { calls.push(['put', x, y, img.data.length]); },
  };
  applyAnnotationOps(fakeCtx, [
    { tool: 'redact', x: 1, y: 2, w: 6, h: 4 },
    { tool: 'blur', x: 0, y: 0, w: 12, h: 12 },
    { tool: 'highlight', x: 2, y: 2, w: 8, h: 8 },
  ]);
  assert.deepEqual(calls.map(c => c[0]), ['fill', 'put', 'stroke']);
});
