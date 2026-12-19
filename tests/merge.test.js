import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeText, mergeDocuments, textChanges } from '../src/core/merge.js';

const list = (...lines) => lines.join('\n') + '\n';
const base = list('# Groceries', '- [ ] Milk', '- [ ] Eggs', '- [ ] Bread');
const merged = (mine, theirs, options) => mergeText(base, mine, theirs, options);

test('merge: one side changed', () => {
  const other = base.replace('[ ] Eggs', '[x] Eggs');
  assert.deepEqual(merged(other, base), { text: other, clean: true, conflicts: [] });
  assert.deepEqual(merged(base, other), { text: other, clean: true, conflicts: [] });
  assert.equal(merged(other, other).text, other);
});

test('merge: ticks on neighbouring lines are separate changes', () => {
  const result = merged(base.replace('[ ] Milk', '[x] Milk'), base.replace('[ ] Eggs', '[x] Eggs'));
  assert.deepEqual([result.clean, result.text], [true, base.replace('[ ] Milk', '[x] Milk').replace('[ ] Eggs', '[x] Eggs')]);
  const overlapping = merged(base.replace('[ ] Milk', '[x] Milk').replace('[ ] Eggs', '[x] Eggs'), base.replace('[ ] Eggs', '[x] Eggs').replace('[ ] Bread', '[x] Bread'));
  assert.deepEqual([overlapping.clean, overlapping.text], [true, base.replaceAll('[ ]', '[x]')]);
});

test('merge: both add at the end, theirs first', () => {
  assert.equal(merged(base + '- [ ] Tea\n', base + '- [ ] Rice\n').text, base + '- [ ] Rice\n- [ ] Tea\n');
  assert.equal(merged(base + '- [ ] Tea\n', base + '- [ ] Tea\n').text, base + '- [ ] Tea\n');
  const mine = base + '- [ ] Tea\n- [ ] Jam\n', theirs = base + '- [ ] Rice\n- [ ] Tea\n';
  assert.equal(merged(mine, theirs).text, base + '- [ ] Rice\n- [ ] Tea\n- [ ] Tea\n- [ ] Jam\n');
  assert.equal(merged(mine, theirs, { once: true }).text, base + '- [ ] Rice\n- [ ] Tea\n- [ ] Jam\n');
  assert.equal(mergeText('a\nb', 'a\nb\nc', 'a\nb\nd').text, 'a\nb\nd\nc');
  assert.equal(mergeText('', 'a', 'b').clean, false);
});

test('merge: an edit beside a deletion, an addition beside an edit', () => {
  const result = merged(base.replace('- [ ] Milk\n', ''), base.replace('[ ] Eggs', '[x] Eggs') + '- [ ] Tea\n');
  assert.deepEqual([result.clean, result.text], [true, list('# Groceries', '- [x] Eggs', '- [ ] Bread', '- [ ] Tea')]);
});

test('merge: different changes to one line clash, and nothing is dropped unsaid', () => {
  const mine = base.replace('Milk', 'Oat milk'), theirs = base.replace('[ ] Milk', '[x] Milk').replace('Bread', 'Rye bread');
  const result = merged(mine, theirs);
  assert.equal(result.clean, false);
  assert.deepEqual(result.conflicts, [{ line: 2, base: ['- [ ] Milk'], mine: ['- [ ] Oat milk'], theirs: ['- [x] Milk'] }]);
  assert.equal(result.text, mine.replace('Bread', 'Rye bread'));
  assert.equal(merged(mine, theirs, { prefer: 'theirs' }).text, theirs);
  assert.equal(merged(mine, theirs, { prefer: 'both' }).text, list('# Groceries', '- [ ] Oat milk', '- [x] Milk', '- [ ] Eggs', '- [ ] Rye bread'));
  const deleted = merged(base.replace('- [ ] Milk\n', ''), theirs);
  assert.deepEqual(deleted.conflicts[0], { line: 2, base: ['- [ ] Milk'], mine: [], theirs: ['- [x] Milk'] });
});

test('merge: random edits keep every change that does not clash', () => {
  let seed = 7;
  const random = n => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const edit = (lines, side) => lines.flatMap((line, i) => { const roll = random(8); return roll === 0 ? [] : roll === 1 ? [`${line} ${side}`] : roll === 2 ? [line, `${side}${i}`] : [line]; });
  for (let round = 0; round < 500; round++) {
    const lines = Array.from({ length: random(9) + 1 }, (_, i) => `line ${i}`), mine = edit(lines, 'm'), theirs = edit(lines, 't');
    const texts = [lines, mine, theirs].map(value => value.join('\n'));
    const result = mergeText(...texts), swapped = mergeText(texts[0], texts[2], texts[1]);
    assert.equal(result.clean, swapped.clean, JSON.stringify(texts));
    const out = mergeText(...texts, { prefer: 'both' }).text.split('\n');
    for (const line of [...mine, ...theirs]) if (!lines.includes(line) && line) assert.ok(out.includes(line), `${line} lost: ${JSON.stringify(texts)}`);
    if (result.clean) for (const line of lines) assert.equal(out.includes(line), mine.includes(line) && theirs.includes(line), `${line}: ${JSON.stringify(texts)}`);
    assert.equal(mergeText(texts[0], texts[1], texts[0]).text, texts[1]);
    assert.equal(mergeText(texts[0], texts[0], texts[2]).text, texts[2]);
  }
});

test('merge: documents merge their text by line and the rest by value', () => {
  const doc = (src, todo) => ({ src, todo });
  const result = mergeDocuments({ base: doc('a', { layout: 'outline', show: 'all' }), mine: doc('a\nb', { layout: 'board', show: 'all' }), theirs: doc('a', { layout: 'gantt', show: 'done' }) });
  assert.deepEqual(result, { doc: doc('a\nb', { layout: 'board', show: 'done' }), clean: true, conflicts: [] });
});

test('merge: a long text is bounded, and what changed can be listed', () => {
  const long = Array.from({ length: 6000 }, (_, i) => `line ${i}`).join('\n');
  assert.equal(mergeText(long, 'top\n' + long, long + '\nend').text, 'top\n' + long + '\nend');
  assert.deepEqual(textChanges(base, base.replace('Milk', 'Oat milk')), { added: ['- [ ] Oat milk'], removed: ['- [ ] Milk'] });
});
