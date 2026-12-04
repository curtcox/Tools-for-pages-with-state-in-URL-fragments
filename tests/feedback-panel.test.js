import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as kit from '../src/index.js';
import * as aiKit from '../src/ai/index.js';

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
