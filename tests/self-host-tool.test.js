import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { add, check, sync } from '../tools/self-host-256t.mjs';
import { computeCID } from '../src/index.js';

test('self-host tool lists, downloads verified copies and checks the directory offline', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fk-256t-')), payload = 'gallery '.repeat(20), cid = await computeCID(payload);
  const urls = [], fetchSource = async url => { urls.push(url); return new Response(url.endsWith(cid) ? payload : 'nope', { status: url.endsWith(cid) ? 200 : 404 }); };
  assert.deepEqual(await add(dir, [`https://256t.us/${cid}`], { fetchSource }), [cid]);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, 'index.json'), 'utf8')), { format: '256t-self-hosted/v1', cids: [cid] });
  assert.equal(await fs.readFile(path.join(dir, cid), 'utf8'), payload);
  assert.deepEqual(await sync(dir, { fetchSource }), []); assert.equal(urls.length, 1);
  await fs.writeFile(path.join(dir, cid), payload + '!');
  await assert.rejects(check(dir), /does not match/);
  await fs.rm(path.join(dir, cid)); await assert.rejects(check(dir), /missing/);
  assert.deepEqual(await sync(dir, { fetchSource }), [cid]);
  await fs.writeFile(path.join(dir, 'stray.txt'), 'x'); await assert.rejects(check(dir), /Unlisted/);
  await fs.rm(path.join(dir, 'stray.txt'));
  const tampered = async () => new Response(payload.toUpperCase());
  const other = await computeCID('other '.repeat(20));
  await assert.rejects(add(dir, [other], { fetchSource: tampered }), /wrong length|match/);
  await assert.rejects(add(dir, ['not a cid']), /Not a 256t CID/);
  assert.deepEqual(await check(dir), [cid]);
});
