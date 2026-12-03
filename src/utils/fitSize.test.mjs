import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NUMBERS, WORDS, fitSize } from './fitSize.js';

test('fitSize: the design\'s size while it fits, smaller for a long text, never unreadable', () => {
  assert.equal(fitSize('$424.61', 20, 90), 20);
  assert.equal(fitSize('$1,424.61', 20, 90), 16);
  assert.equal(fitSize('$12,424.61', 20, 90, NUMBERS), 15);
  assert.equal(fitSize('Finish diagnostics', 16, 117, WORDS), 13);
  assert.equal(fitSize('x'.repeat(200), 20, 90), 11);
  for (const empty of ['', null, undefined]) assert.equal(fitSize(empty, 20, 90), 20);
});

test('no adjustsFontSizeToFit in the app: on iOS it draws the text a few pixels high', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const files = [join(root, 'App.js')];
  const walk = (dir) => readdirSync(dir).forEach((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.jsx?$/.test(name)) files.push(path);
  });
  walk(join(root, 'src'));
  // the prop, not a comment about it
  const found = files.filter((f) => /<[A-Z][^]*?\sadjustsFontSizeToFit[\s>=]/.test(readFileSync(f, 'utf8').replace(/\/\*[^]*?\*\/|\/\/.*$/gm, ''))).map((f) => relative(root, f));
  assert.deepEqual(found, []);
});
