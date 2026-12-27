import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateRequestOf } from './estimateRequest.js';

const TODAY = '2026-12-03';
const R = (extra) => estimateRequestOf({ estimate_request: { id: 14, number: 'EST-202611-014', status: 'diagnostics', status_since: null, part_where: null, ...extra } }, TODAY);

test('estimateRequestOf: the row under the card, where the part is in the words of the estimate', () => {
  assert.deepEqual(R({}), { id: 14, title: 'Estimate requested · EST-202611-014', line: 'The office prices it', act: null });
  assert.equal(R({ status: 'in_transit', part_where: 'not_arrived', status_since: '2026-11-26T17:00:00.000Z' }).line, 'On the way to the office · since Nov 26 · 7 days');
  const at = R({ status: 'arrived', part_where: 'at_office', status_since: '2026-12-03T14:00:00.000Z' });
  assert.deepEqual([at.line, at.act], ['At the office · since today', 'Pick it up at the office']);
  // no parts, or no words of a place: the status itself
  assert.equal(R({ status: 'sold' }).line, 'Sold');
  assert.equal(R({ status: 'installed', part_where: 'installed' }).line, 'Installed');
  assert.equal(R({ number: '' }).title, 'Estimate requested · #14');
});

test('no estimate — no row', () => {
  for (const v of [null, {}, { estimate_request: null }, { estimate_request: { id: 'x' } }]) assert.equal(estimateRequestOf(v, TODAY), null);
});
