import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PATH, placeOf, shortDate, sinceOf, statusIcon, statusWord, stepsOf, waitsAtOffice } from './place.js';

const TODAY = '2026-12-03';
const P = (status, extra = {}) => placeOf({ status, part_where: 'not_arrived', ...extra }, TODAY);
const short = (p) => [p.word, p.where, p.act, p.need, p.next && [p.next.word, p.next.text]];

test('the words of every status with a part (design parts-status, the table)', () => {
  const NO = 'Nothing to do now';
  assert.deepEqual(short(P('diagnostics')), ['Diagnostics', 'The office prices it', NO, false, ['Sold', 'the customer approves the estimate.']]);
  assert.deepEqual(short(P('sold')), ['Sold', 'The office orders the part', NO, false, ['In Transit', 'the part is on the way to the office.']]);
  assert.deepEqual(short(P('in_transit')), ['In Transit', 'On the way to the office', NO, false, ['Arrived', 'you get a notification and pick it up at the office.']]);
  assert.deepEqual(short(P('arrived', { part_where: 'at_office' })), ['Arrived', 'At the office', 'Pick it up at the office', true, ['On Board', 'the part is in your van.']]);
  assert.deepEqual(short(P('on_board', { part_where: 'on_board' })), ['On Board', 'In your van', NO, false, ['Scheduled', 'the office sets the install date.']]);
  assert.deepEqual(short(P('installed', { part_where: 'installed' })), ['Installed', null, null, false, null]);
  assert.deepEqual(short(P('thinking')), ['Thinking', 'The customer is thinking', NO, false, null]);
  assert.deepEqual(short(P('no_answer')), ['No Answer', 'The customer does not answer', NO, false, null]);
  assert.deepEqual(short(P('declined', { part_where: 'unknown' })), ['Declined', 'The customer declined', NO, false, null]);
  assert.deepEqual(['in_transit', 'arrived', 'on_board', 'scheduled', 'weird'].map(statusIcon), ['truck', 'store', 'toolbox', 'calok', 'doc']);
});

test('Scheduled: what to do comes from where the part is; not known — no line', () => {
  const at = (part_where) => { const p = P('scheduled', { part_where }); return [p.where, p.act, p.need, p.next]; };
  const next = { word: 'Installed', text: null };
  assert.deepEqual(at('at_office'), ['Install date set', 'Pick it up at the office', true, next]);
  assert.deepEqual(at('on_board'), ['Install date set', 'Nothing to do now', false, next]);
  assert.deepEqual(at('not_arrived'), ['Install date set', 'The part is not at the office yet', false, next]);
  assert.deepEqual(at('unknown'), ['Install date set', null, false, next]);
  assert.deepEqual(at(null), ['Install date set', null, false, next]);
});

test('no parts: not a word of a part, nothing to pick up', () => {
  for (const status of [...PATH, 'thinking', 'no_answer', 'declined']) {
    const p = P(status, { part_where: null });
    assert.doesNotMatch([p.where, p.act, p.next && p.next.text].join(' '), /part|pick|van|way to the office|at the office/i, status);
    assert.equal(p.need, false, status);
  }
  assert.equal(P('diagnostics', { part_where: null }).where, 'The office prices it');
  assert.deepEqual(P('sold', { part_where: null }).next, { word: 'In Transit', text: null });
});

test('an answer without part_where (an older server, the office): by the estimate’s own parts', () => {
  assert.equal(placeOf({ status: 'arrived', name_parts: 'Pump' }, TODAY).need, true);
  assert.equal(placeOf({ status: 'arrived', name_parts: ' \n ' }, TODAY).need, false);
  assert.equal(placeOf({ status: 'scheduled', name_parts: 'Pump' }, TODAY).act, null);
});

test('since: calendar days in New York; the first day «today»; not known — nothing', () => {
  assert.equal(sinceOf('2026-11-26T17:00:00.000Z', TODAY), 'Since Nov 26 · 7 days');
  assert.equal(sinceOf('2026-12-02T17:00:00.000Z', TODAY), 'Since Dec 2 · 1 day');
  // 11:30 PM of Dec 2 in New York is Dec 3 in UTC
  assert.equal(sinceOf('2026-12-03T04:30:00.000Z', TODAY), 'Since Dec 2 · 1 day');
  assert.equal(sinceOf('2026-12-03T14:00:00.000Z', TODAY), 'Since today');
  assert.equal(sinceOf('2026-12-04T14:00:00.000Z', TODAY), 'Since today');
  assert.equal(sinceOf('2025-12-31T17:00:00.000Z', '2026-01-02'), 'Since Dec 31, 2025 · 2 days');
  for (const none of [null, undefined, '', 'x']) assert.equal(sinceOf(none, TODAY), null);
});

test('all 7 steps: the passed ones with their dates, the one now «since», the rest without', () => {
  const at = (day) => `2026-11-${day}T17:00:00.000Z`;
  const e = { status: 'in_transit', date: '2026-11-23', status_since: at(26), status_dates: [{ status: 'sold', at: at(24) }, { status: 'in_transit', at: at(26) }] };
  const steps = stepsOf(e, TODAY);
  assert.deepEqual(steps.map((s) => [s.word, s.icon, s.state, s.date]), [
    ['Diagnostics', 'check', 'done', 'Nov 23'], ['Sold', 'check', 'done', 'Nov 24'], ['In Transit', 'truck', 'now', 'since Nov 26'],
    ['Arrived', 'store', 'todo', null], ['On Board', 'toolbox', 'todo', null], ['Scheduled', 'calok', 'todo', null], ['Installed', 'checkc', 'todo', null],
  ]);
  // the dates belong to their steps, whatever their order in time (put back to Sold and sold again)
  const back = stepsOf({ ...e, status_dates: [{ status: 'diagnostics', at: at(28) }, { status: 'sold', at: at(24) }] }, TODAY);
  assert.deepEqual(back.slice(0, 2).map((s) => s.date), ['Nov 28', 'Nov 24']);
  // an older estimate: only its own date
  assert.deepEqual(stepsOf({ status: 'arrived', date: '2026-10-02', status_since: null, status_dates: [] }, TODAY).map((s) => s.date), ['Oct 2', null, null, null, null, null, null]);
  assert.equal(stepsOf({ status: 'diagnostics', date: '2026-12-01' }, TODAY)[0].date, 'Dec 1');
  for (const status of ['thinking', 'no_answer', 'declined', 'weird', null]) assert.deepEqual(stepsOf({ status }, TODAY), []);
});

test('an unknown status is its own word; nothing breaks on an empty estimate', () => {
  assert.equal(statusWord('no_answer'), 'No Answer');
  assert.deepEqual(short(placeOf({ status: 'weird', name_parts: 'x' }, TODAY)), ['weird', null, null, false, null]);
  // no status: a word, not an empty line
  for (const status of [null, undefined, '']) assert.deepEqual(short(placeOf({ status, name_parts: 'x' }, TODAY)), ['No status', null, null, false, null]);
  assert.equal(placeOf(null, TODAY).word, 'No status');
  assert.equal(waitsAtOffice(null), false);
});

test('dates: this year short, another year with it', () => {
  assert.equal(shortDate('2026-11-02', 2026), 'Nov 2');
  assert.equal(shortDate('2025-10-25T00:00:00.000Z', 2026), 'Oct 25, 2025');
  assert.equal(shortDate(null, 2026), null);
});

test('the office moved the status back: a step ahead shows no day, even if the server knows one', () => {
  const steps = stepsOf({ status: 'in_transit', date: '2026-12-18', status_since: '2026-12-22T15:00:00Z', status_dates: [{ status: 'in_transit', at: '2026-12-22T15:00:00Z' }, { status: 'arrived', at: '2026-12-21T15:00:00Z' }] }, '2026-12-27');
  assert.deepEqual(steps.find((s) => s.key === 'arrived'), { key: 'arrived', word: 'Arrived', icon: 'store', state: 'todo', date: null });
});

test('Scheduled before the technician has the part: the steps the part has not made are not done', () => {
  const states = (part_where, status_dates) => stepsOf({ status: 'scheduled', part_where, status_dates }, '2026-12-27').map((s) => s.state).join(' ');
  assert.equal(states('at_office'), 'done done done done todo now todo');
  // booked right from Sold: the part is not ordered yet
  const sold = { status: 'sold', at: '2026-12-20T15:00:00Z' };
  assert.equal(states('not_arrived'), 'done done todo todo todo now todo');
  assert.equal(states('not_arrived', [sold]), 'done done todo todo todo now todo');
  // on the way when the visit was booked; Arrived of an earlier round does not count
  const way = { status: 'in_transit', at: '2026-12-22T15:00:00Z' };
  assert.equal(states('not_arrived', [sold, way]), 'done done done todo todo now todo');
  assert.equal(states('not_arrived', [sold, way, { status: 'arrived', at: '2026-12-21T15:00:00Z' }]), 'done done done todo todo now todo');
  for (const where of ['on_board', 'unknown', null, undefined]) assert.equal(states(where), 'done done done done done now todo');
});
