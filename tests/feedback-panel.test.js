import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as kit from '../src/index.js';
import * as aiKit from '../src/ai/index.js';
import { getRuntimeContext, registerFeedbackPanel, unregisterFeedbackPanel } from '../src/core/runtime-context.js';

const root = fileURLToPath(new URL('../', import.meta.url));

test('feedback non-AI APIs are exported from main entry and AI feedback stays exclusively in src/ai/index.js', () => {
  for (const name of [
    'REPORT_FORMAT', 'REPORT_VERSION', 'REPORT_KINDS', 'ReportError',
    'redactSensitive', 'sanitizeUrl', 'normalizeReport', 'serializeReport', 'parseReportBundle',
    'formatReportMarkdown', 'reportSizeBreakdown',
    'createDiagnosticsCollector', 'collectEnvironment', 'processScreenshotBlob', 'captureDisplayScreenshot', 'captureAppScreenshot',
    'report256tUrl', 'reportFileName', 'githubIssueUrl', 'mailtoUrl',
    'buildSubethaReportPayload', 'quoteSubethaReport', 'sendSubethaReport', 'shareReport',
    'encodeQrSequence', 'parseQrFrame', 'createQrSequenceReceiver',
    'createQrSequencePlayer', 'createReportViewer', 'createFeedbackPanel',
    'createPasteFeedbackAssistant', 'buildReportZip', 'reportViewerUrl', 'copyReportRich', 'openGitHubGist', 'submitReportWebhook', 'openScreenshotAnnotator',
    'KIT_VERSION', 'validateFeedbackConfig', 'collectAsyncEnvironment',
  ]) {
    assert.ok(name in kit, `expected ${name} in src/index.js`);
  }
  assert.equal('createFeedbackAssistant' in kit, false, 'AI assistant must not be exported from src/index.js');
  assert.equal(typeof aiKit.createFeedbackAssistant, 'function');
  assert.equal(typeof aiKit.prepareFeedbackAnalysis, 'function');
  assert.equal(typeof aiKit.prepareFeedbackOptimization, 'function');
});

test('src/feedback and src/qr modules never statically or dynamically import src/ai or src/connect', async () => {
  for (const dir of ['src/feedback', 'src/qr']) {
    const entries = await fs.readdir(path.join(root, dir));
    for (const file of entries) {
      if (!file.endsWith('.js')) continue;
      const text = await fs.readFile(path.join(root, dir, file), 'utf8');
      assert.doesNotMatch(text, /['"][^'"]*\/ai\//, `${dir}/${file} must not import src/ai`);
      assert.doesNotMatch(text, /['"][^'"]*\/connect\//, `${dir}/${file} must not import src/connect`);
      assert.doesNotMatch(text, /\.innerHTML\s*=/, `${dir}/${file} must never assign innerHTML`);
    }
  }
});

test('createPasteFeedbackAssistant provides zero-network prompt/review/apply workflow without src/ai', async () => {
  const pasteAi = kit.createPasteFeedbackAssistant({ config: { slug: 'demo' } });
  assert.equal(pasteAi.mode, 'paste');
  const models = await pasteAi.ai.models();
  assert.equal(models.length, 1);
  assert.equal(models[0].ref, 'paste:chat');

  const draft = {
    kind: 'bug',
    title: 'Rough bug',
    notes: 'Crash with Bearer secret_token_123456789012345',
    app: { slug: 'demo' },
    logs: [
      { at: '2026-12-09T00:00:00.000Z', level: 'debug', message: 'noise' },
      { at: '2026-12-09T00:00:01.000Z', level: 'error', message: 'boom' },
    ],
  };
  const session = await pasteAi.prepareAnalysis(draft);
  assert.doesNotMatch(session.prompt, /secret_token_123456789012345/);
  const analysis = pasteAi.reviewAnalysis(session, JSON.stringify({
    completeness: 'needs-info',
    missingContext: ['Repro steps'],
    questions: [{ id: 'q1', question: 'What did you click?' }],
    privacyWarnings: [],
  }));
  assert.equal(analysis.completeness, 'needs-info');
  assert.equal(analysis.questions.length, 1);

  const optSession = await pasteAi.prepareOptimization(draft, [{ question: 'What did you click?', answer: 'Export' }]);
  const opt = pasteAi.reviewOptimization(optSession, JSON.stringify({
    title: 'Crash on export',
    summary: 'Clicking export triggers boom.',
    notes: 'Clicked export.',
    keepLogIndices: [1],
    prunedReason: 'Dropped debug noise.',
  }));
  assert.equal(opt.preview.title, 'Crash on export');
  assert.equal(opt.preview.logs.length, 1);
  assert.equal(opt.stats.logsPruned, 1);
});

test('runtime context replaces default feedback panel cleanly when explicit feedback is created', () => {
  const fakeDoc = {};
  let defaultDestroyed = false;
  const defPanel = { destroy() { defaultDestroyed = true; } };
  const expPanel = { destroy() {} };
  registerFeedbackPanel(defPanel, { explicit: false }, fakeDoc);
  assert.equal(getRuntimeContext(fakeDoc).defaultFeedback, defPanel);
  registerFeedbackPanel(expPanel, { explicit: true }, fakeDoc);
  assert.equal(defaultDestroyed, true);
  assert.equal(getRuntimeContext(fakeDoc).defaultFeedback, null);
  assert.equal(getRuntimeContext(fakeDoc).explicitFeedback, expPanel);
  unregisterFeedbackPanel(expPanel, fakeDoc);
  assert.equal(getRuntimeContext(fakeDoc).explicitFeedback, null);
});
