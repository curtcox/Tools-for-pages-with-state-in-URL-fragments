import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createAi, createFeedbackAssistant, pasteHandoff,
  prepareFeedbackAnalysis, parseFeedbackAnalysis,
  prepareFeedbackOptimization, parseFeedbackOptimization, applyFeedbackOptimization,
} from '../src/ai/index.js';
import { encodeBase64Bytes } from '../src/feedback/schema.js';
import { createConfig } from '../src/index.js';
import { type } from '../testing/fixtures/helpers.js';

const TINY_PNG_B64 = encodeBase64Bytes(Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]));

const aiConfig = createConfig({
  slug: 'test', name: 'Test', storagePrefix: 'test',
  canonicalOrigin: 'https://test.hashbin.page/', recoveryOrigin: 'https://curtcox.github.io/test/',
  repo: 'curtcox/test', docs: 'docs/', gallery: 'gallery.html', documentType: 'test',
  ai: {
    deployments: { 'https://test.hashbin.page/': { connection: 'direct' } },
    routes: ['paste', 'openai'],
    budget: { total: 1, day: 1, month: 1 },
    models: [{ ref: 'openai:gpt-test', name: 'Test Model', capabilities: ['generate'], destination: 'OpenAI', pinned: true, prices: { input: 1, output: 2 } }],
  },
});

const sampleReport = {
  kind: 'bug',
  title: 'Crash when clicking export',
  notes: 'It broke for user alice@private.example with Bearer super_secret_token_9999999999.',
  app: { slug: 'test', name: 'Test', repo: 'curtcox/test', appVersion: '1.0.0', kitVersion: '0.6.0' },
  environment: { userAgent: 'TestUA', viewport: { width: 1200, height: 800, dpr: 2 } },
  document: { included: true, envelope: JSON.stringify({ format: 'hashbin-diagram', version: 1, type: 'test', src: 'hello world' }) },
  logs: [
    { at: '2026-12-04T10:00:00.000Z', level: 'debug', message: 'mouse move 1' },
    { at: '2026-12-04T10:00:01.000Z', level: 'debug', message: 'mouse move 2' },
    { at: '2026-12-04T10:00:02.000Z', level: 'error', message: 'TypeError: export failed for alice@private.example' },
    { at: '2026-12-04T10:00:03.000Z', level: 'debug', message: 'heartbeat ok' },
  ],
  screenshots: [
    { id: 'shot-1', name: 'crash.png', mime: 'image/png', width: 1, height: 1, caption: 'Blank modal', bytes: 67, data: TINY_PNG_B64 },
  ],
};

test('AI feedback prompts never include raw screenshot base64 bytes and redact secrets first', async () => {
  const session = await prepareFeedbackAnalysis({ report: sampleReport, config: aiConfig, type });
  assert.doesNotMatch(session.prompt, new RegExp(TINY_PNG_B64.slice(0, 20)));
  assert.doesNotMatch(session.prompt, /super_secret_token_9999999999/);
  assert.match(session.prompt, /crash\.png/);
  assert.match(session.prompt, /Blank modal/);
});

test('createFeedbackAssistant enforces consent/budget, supports Q&A + pruning + redaction, and never mutates automatically', async () => {
  const seenCalls = [];
  const fakeConnection = {
    async call(kind, req) {
      seenCalls.push({ kind, req });
      const sys = req.messages[0].content;
      if (sys.includes('analyze')) {
        return {
          text: JSON.stringify({
            completeness: 'needs-info',
            missingContext: ['Steps to reproduce'],
            questions: [{ id: 'q1', question: 'Which export button did you click?', reason: 'Narrows down the handler', placeholder: 'e.g. Download JSON' }],
            privacyWarnings: [{ location: 'notes', excerpt: 'alice@private.example', reason: 'Personal email address' }],
          }),
          json: null,
          usage: { input: 200, output: 100 },
          cost: 0.0004,
          finish: 'stop',
          timing: { ms: 12 },
          model: req.model,
          provider: 'openai',
        };
      }
      return {
        text: JSON.stringify({
          title: 'TypeError when clicking Download JSON export',
          summary: 'Clicking Download JSON throws a TypeError in the export handler.',
          notes: 'Clicking Download JSON triggers an unhandled TypeError.',
          details: { stepsToReproduce: '1. Open Feedback\n2. Click Download JSON', expected: 'File downloads', actual: 'TypeError logged' },
          keepLogIndices: [2],
          prunedReason: 'Dropped repetitive debug mouse/heartbeat noise.',
          redactions: ['alice@private.example'],
          includeDocument: true,
          documentReason: 'Small repro document helps reproduce.',
          screenshotAdvice: [{ id: 'shot-1', keep: true, caption: 'Empty export modal after TypeError' }],
        }),
        json: null,
        usage: { input: 300, output: 180 },
        cost: 0.0006,
        finish: 'stop',
        timing: { ms: 15 },
        model: req.model,
        provider: 'openai',
      };
    },
    disconnect() {},
  };

  const ai = await createAi({ config: aiConfig, type, href: 'https://test.hashbin.page/', connection: fakeConnection });
  const assistant = createFeedbackAssistant({ ai, config: aiConfig, type });

  // Without consent, calling analyze fails closed.
  await assert.rejects(() => assistant.analyze({ report: sampleReport, model: 'openai:gpt-test' }), /Review and allow sending/);

  ai.consent('OpenAI', true);
  const analysis = await assistant.analyze({ report: sampleReport, model: 'openai:gpt-test' });
  assert.equal(analysis.completeness, 'needs-info');
  assert.equal(analysis.questions.length, 1);
  assert.equal(analysis.privacyWarnings.length, 1);

  const optimized = await assistant.optimize({
    report: sampleReport,
    answers: [{ question: analysis.questions[0].question, answer: 'Download JSON' }],
    model: 'openai:gpt-test',
  });
  // Original draft is untouched.
  assert.equal(sampleReport.logs.length, 4);
  assert.equal(sampleReport.title, 'Crash when clicking export');

  // Preview + stats reflect pruning and redaction cleanly.
  assert.equal(optimized.stats.logsBefore, 4);
  assert.equal(optimized.stats.logsAfter, 1);
  assert.equal(optimized.stats.logsPruned, 3);
  assert.ok(optimized.stats.redactionsApplied >= 1);
  assert.equal(optimized.preview.logs.length, 1);
  assert.doesNotMatch(JSON.stringify(optimized.preview), /alice@private\.example/);
  assert.equal(optimized.preview.screenshots[0].caption, 'Empty export modal after TypeError');
  assert.equal(optimized.preview.qa.length, 1);
  assert.equal(seenCalls.length, 2);
});

test('paste handoff works without a live model and strict validators reject malicious/invalid proposals', async () => {
  const ai = await createAi({ config: aiConfig, type, href: 'https://test.hashbin.page/' });
  const assistant = createFeedbackAssistant({ ai, config: aiConfig, type });

  const analyzeSession = await assistant.prepareAnalysis(sampleReport);
  const handoff = pasteHandoff(analyzeSession);
  assert.ok(handoff.bytes > 0);
  const fencedReply = '```json\n{"completeness":"ready","missingContext":[],"questions":[],"privacyWarnings":[]}\n```';
  const parsedAnalysis = assistant.reviewAnalysis(analyzeSession, fencedReply);
  assert.equal(parsedAnalysis.completeness, 'ready');

  const optSession = await assistant.prepareOptimization(sampleReport);
  // Out-of-bounds log index is rejected!
  assert.throws(() => assistant.reviewOptimization(optSession, JSON.stringify({ title: 'T', keepLogIndices: [99] })), /Invalid log index/);
  // Unknown field is rejected!
  assert.throws(() => parseFeedbackAnalysis('{"completeness":"ready","evil":true}'), /unknown field/i);
  assert.throws(() => parseFeedbackOptimization('{"title":"T","runScript":"alert(1)"}', optSession.snapshot), /unknown field/i);

  // Cancelling invalidates pending paste session.
  assistant.cancel();
  const validOpt = JSON.stringify({ title: 'Clean title', keepLogIndices: [2], redactions: ['alice@private.example'] });
  const manual = parseFeedbackOptimization(validOpt, optSession.snapshot);
  const applied = applyFeedbackOptimization(optSession.snapshot, manual);
  assert.equal(applied.report.logs.length, 1);
  assert.equal(applied.report.title, 'Clean title');
});
