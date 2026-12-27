import test from 'node:test';
import assert from 'node:assert/strict';
import { longFieldSize, offsetToField } from './longField.js';

test('4 lines at rest, 10 at most; 3 where the field asks for it', () => {
  assert.deepEqual(longFieldSize({ height: 844 }), { minHeight: 4 * 22 + 26, maxHeight: 10 * 22 + 26 });
  assert.equal(longFieldSize({ height: 844, lines: 3 }).minHeight, 3 * 22 + 26);
});

test('a large font: lines of its own height, but not more than 30 % of the phone', () => {
  const large = longFieldSize({ height: 844, fontScale: 1.786 });
  assert.deepEqual(large, { minHeight: 183, maxHeight: 253 });
  // a small phone with the largest font: the rest is not over the most
  const small = longFieldSize({ height: 667, fontScale: 3.1 });
  assert.deepEqual(small, { minHeight: 200, maxHeight: 200 });
});

test('the list of a sheet: the field in sight, the line being written first', () => {
  const field = { y: 300, height: 180 };
  // all of it is in sight already: the list stays
  assert.equal(offsetToField(field, 600, 0), 0);
  // the bottom is under the keyboard: up, no more than needed
  assert.equal(offsetToField(field, 400, 0), 84);
  // it has gone over the top: back down
  assert.equal(offsetToField(field, 400, 350), 296);
  // higher than its place: its bottom
  assert.equal(offsetToField(field, 120, 0), 364);
});
