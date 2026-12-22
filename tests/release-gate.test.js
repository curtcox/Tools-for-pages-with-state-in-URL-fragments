import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const read = file => fs.readFile(new URL(`../${file}`, import.meta.url), 'utf8');
/** The lines of one job in a workflow. */
const job = (workflow, name) => new RegExp(`^  ${name}:\\n((?:    .*\\n|\\n)*)`, 'm').exec(workflow)?.[1] ?? '';

test('a release is refused unless the structure checks pass', async () => {
  const { scripts } = JSON.parse(await read('package.json'));
  assert.match(scripts.check, /^node scripts\/structure\.mjs && /);
  assert.match(scripts['release:prepare'], /^node scripts\/structure\.mjs && /);

  const unit = job(await read('.github/workflows/ci.yml'), 'unit');
  assert.match(unit, /^      - run: npm test$/m);
  assert.match(unit, /^      - run: npm run check$/m);
  assert.doesNotMatch(unit, /continue-on-error|^    if:/m);

  const release = await read('.github/workflows/release.yml');
  assert.match(job(release, 'test'), /^    uses: \.\/\.github\/workflows\/ci\.yml$/m);
  assert.match(job(release, 'release'), /^    needs: test$/m);
  assert.doesNotMatch(job(release, 'release'), /^    if:/m, 'an `if:` could run the job after a failed test job');
});
