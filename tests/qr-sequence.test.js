import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeQrSequence, parseQrFrame, createQrSequenceReceiver, QR_SEQUENCE_PRESETS } from '../src/qr/sequence.js';
import { decodePixels, QrScanner } from '../src/qr/scan.js';
import { acceptScannedText } from '../src/qr/accept.js';
import { createUrlState, computeCID } from '../src/index.js';
import { config, type } from '../testing/fixtures/helpers.js';

function pixels(qr, scale = 3) {
  const width = (qr.size + 8) * scale, data = new Uint8ClampedArray(width * width * 4);
  data.fill(255);
  qr.modules.forEach((row, y) => row.forEach((dark, x) => {
    if (!dark) return;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const offset = (((y + 4) * scale + dy) * width + (x + 4) * scale + dx) * 4;
      data[offset] = data[offset + 1] = data[offset + 2] = 0;
    }
  }));
  return { data, width, height: width };
}

test('QR sequence round-trips UTF-8 JSON through actual QR image encode and decode out of order', async () => {
  const payload = JSON.stringify({
    format: 'fragment-kit-report',
    notes: 'Café 😀 日本語 ' + 'bug context detail line\n'.repeat(80),
    numbers: Array.from({ length: 120 }, (_, i) => i),
  });
  const seq = await encodeQrSequence(payload, { preset: 'easy' });
  assert.ok(seq.total >= 2, `expected multi-frame sequence, got ${seq.total}`);
  assert.equal(seq.cid, await computeCID(payload));
  assert.equal(seq.encoding, 'z');

  const receiver = createQrSequenceReceiver();
  // Scan out of order with duplicates through actual QR encode -> pixel decode!
  const order = [...Array(seq.total).keys()].reverse();
  order.splice(1, 0, order[0]);
  for (const idx of order) {
    const decodedText = decodePixels(pixels(seq.qrAt(idx), 3));
    assert.equal(decodedText, seq.frameAt(idx));
    const parsed = parseQrFrame(decodedText);
    assert.equal(parsed.index, idx + 1);
    const step = receiver.add(decodedText);
    if (idx === order[0] && step.duplicate) continue;
    assert.equal(step.cid, seq.cid);
  }
  assert.equal(receiver.status().complete, true);
  assert.deepEqual(receiver.status().missing, []);

  const assembled = await receiver.assemble();
  assert.equal(assembled.cid, seq.cid);
  assert.equal(assembled.text, payload);
});

test('QR sequence supports uncompressed mode and empty payloads', async () => {
  const shortText = 'short payload';
  const uncompressed = await encodeQrSequence(shortText, { compress: false });
  assert.equal(uncompressed.encoding, 'u');
  const r1 = createQrSequenceReceiver();
  for (const frame of uncompressed.frames) r1.add(frame);
  assert.equal((await r1.assemble()).text, shortText);

  const empty = await encodeQrSequence('');
  assert.equal(empty.total, 1);
  const r2 = createQrSequenceReceiver();
  r2.add(empty.frameAt(0));
  const out = await r2.assemble();
  assert.equal(out.bytes.byteLength, 0);
  assert.equal(out.text, '');
});

test('QR sequence receiver rejects corrupt bytes, sequence mismatches, and oversized payloads', async () => {
  const seqA = await encodeQrSequence('alpha '.repeat(200), { maxChunkChars: 80 });
  const seqB = await encodeQrSequence('beta '.repeat(200), { maxChunkChars: 80 });
  const receiver = createQrSequenceReceiver();
  assert.equal(receiver.add(seqA.frameAt(0)).accepted, true);
  const wrong = receiver.add(seqB.frameAt(0));
  assert.equal(wrong.accepted, false);
  assert.equal(wrong.mismatch, true);

  // Tamper with a character in the last frame so decompression or CID verification fails.
  const tampered = createQrSequenceReceiver();
  for (let i = 0; i < seqA.total; i++) {
    let f = seqA.frameAt(i);
    if (i === seqA.total - 1) {
      const last = f.slice(-1);
      f = f.slice(0, -1) + (last === 'A' ? 'B' : 'A');
    }
    tampered.add(f);
  }
  await assert.rejects(() => tampered.assemble(), /CID|Noncanonical|decompressed|length/i);

  // Tamper with an uncompressed payload so CID digest verification specifically rejects it.
  const seqRaw = await encodeQrSequence('hello uncompressed verification', { compress: false, maxChunkChars: 32 });
  const tamperedRaw = createQrSequenceReceiver();
  for (let i = 0; i < seqRaw.total; i++) {
    let f = seqRaw.frameAt(i);
    if (i === 0) {
      const idx = f.lastIndexOf(':') + 1;
      f = f.slice(0, idx) + (f[idx] === 'A' ? 'B' : 'A') + f.slice(idx + 1);
    }
    tamperedRaw.add(f);
  }
  await assert.rejects(() => tamperedRaw.assemble(), /does not match its CID/);

  // Rejects declared CID larger than receiver maxBytes immediately on first frame.
  const tinyReceiver = createQrSequenceReceiver({ maxBytes: 100 });
  const denied = tinyReceiver.add(seqA.frameAt(0));
  assert.equal(denied.accepted, false);
  assert.match(denied.reason, /limit/);
});

test('acceptScannedText recognizes FKQR1 frames and presets are valid', async () => {
  const urlState = createUrlState({ config, type });
  const seq = await encodeQrSequence('hello world', { preset: 'balanced' });
  const outcome = acceptScannedText(seq.frameAt(0), { config, urlState });
  assert.equal(outcome.kind, 'qr-frame');
  assert.equal(outcome.frame.cid, seq.cid);
  assert.equal(outcome.frame.index, 1);
  assert.ok(QR_SEQUENCE_PRESETS.easy.maxChunkChars < QR_SEQUENCE_PRESETS.balanced.maxChunkChars);
  assert.ok(QR_SEQUENCE_PRESETS.balanced.maxChunkChars < QR_SEQUENCE_PRESETS.dense.maxChunkChars);
});

test('QrScanner.fromCamera continuous mode reads multiple frames until callback returns true', async () => {
  const frames = ['frame-1', 'frame-1', 'frame-2', 'frame-3'];
  let idx = 0, stopped = false;
  const fakeScanner = new QrScanner({
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() { stopped = true; } }] }) } },
    BarcodeDetector: class {
      static async getSupportedFormats() { return ['qr_code']; }
      async detect() { return [{ rawValue: frames[Math.min(idx++, frames.length - 1)] }]; }
    },
    timers: { setTimeout: fn => { queueMicrotask(fn); return 1; }, clearTimeout() {} },
  });
  const seen = [];
  const video = { play: async () => {} };
  await new Promise(resolve => {
    fakeScanner.fromCamera(video, {
      continuous: true,
      onResult: value => {
        seen.push(value);
        if (seen.length === 3) { queueMicrotask(resolve); return true; }
      },
    });
  });
  assert.deepEqual(seen, ['frame-1', 'frame-2', 'frame-3']);
  assert.equal(stopped, true);
});
