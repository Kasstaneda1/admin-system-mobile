// node --test: the visit card without the screen (visit.js). The visits are the design's
// (design-mockups/tech-app/shots/final-visit-*.png: Ivan Petrov, Tuesday Nov 10 2026, 11:20).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  techName, monthDay, dayWord, money, unitText, addressLines, cardTag, kindLine, tilesOf, appliancesOf,
  teamOf, historyOf, notesOf, noteWhen, officeNotesOf, visitCard, keepCard, keptCard, dropCard, MAX_CARDS_KEPT,
  updatedOf, stateLineOf, factsOf,
} from './visit.js';
import { keepWeek, keptWeek } from './model.js';

const TUE = '2026-11-10';
const NOW = { date: TUE, minutes: 11 * 60 + 20 };

// A visit as GET /api/my/visits/:id gives it
function card(o = {}) {
  const date = o.date || TUE;
  return {
    id: o.id || 3, job_id: o.legacy ? null : 100, legacy: !!o.legacy, role: o.role || 'main',
    status: o.status || 'scheduled', outcome: o.outcome || null, visit_kind: o.kind || 'repair',
    visit_number: o.legacy ? null : (o.n ?? 1), visit_count: o.legacy ? null : (o.of ?? 1),
    scheduled_start: `${date} ${o.w0 || '11:00'}:00`, scheduled_end: `${date} ${o.w1 || '14:00'}:00`,
    planned_start: o.p === null ? null : `${date} ${o.p || '11:45'}:00`, duration_minutes: o.dur ?? 75,
    omw_at: o.omw_at || null, closed_at: 'closed_at' in o ? o.closed_at : null, updated_at: '2026-11-10T21:30:00.000Z',
    client_name: o.client || 'Sanjay Patel', phone: '(718) 555-0142', additional_phones: [],
    address_line: o.street || '41-22 Bell Blvd', address_unit: o.legacy ? null : ('unit' in o ? o.unit : '3C'),
    city: o.legacy ? null : 'Bayside', state: o.legacy ? null : 'NY', zip: o.legacy ? null : '11361', lat: null, lng: null,
    access_notes: o.legacy ? null : ('access' in o ? o.access : 'Buzz 3C, door code 4521. Park on 42nd Ave.'),
    description: 'problem' in o ? o.problem : 'Washer stops mid-cycle and shows 4C.',
    appliances: o.legacy ? [] : [{ appliance_type: 'Washer', brand: 'Samsung', model: 'WF45R6100AW', serial_number: null }],
    main_technician_name: o.main || 'Ivan Petrov', helper_name: o.helper || null, company_name: o.company || null,
    service_call_fee_quoted_cents: 'fee' in o ? o.fee : 9500, actions: [], undo_until: null,
    ...(o.list ? {} : {
      job_visits: o.jobVisits || [],
      notes: o.notes || [],
      office_notes: o.officeNotes || null,
      office_messages: o.officeMessages || [],
    }),
  };
}
const PATEL = () => card({
  status: 'omw', omw_at: '2026-11-10T16:08:00Z', n: 2, of: 2,
  jobVisits: [{ id: 1, visit_kind: 'diagnostics', visit_number: 1, status: 'completed', outcome: 'diagnostics_only', scheduled_start: '2026-11-06 09:00:00', scheduled_end: '2026-11-06 12:00:00', main_technician_name: 'Ivan Petrov', description: 'Drain pump DC31-00178A ordered' }],
  notes: [{ id: 41, visit_id: 1, author_name: 'Ivan Petrov', created_at: '2026-11-06T15:10:00.000Z', text: 'Pump is clogged and the motor hums. Customer agreed to the repair.' }],
});

test('words: technicians, days, money, units', () => {
  assert.equal(techName('Ivan Petrov'), 'Ivan P.');
  assert.equal(techName('Mary Ann Lee'), 'Mary L.');
  assert.equal(techName('Alex'), 'Alex');
  assert.equal(techName(null), '');
  assert.equal(monthDay('2026-11-06'), 'Nov 6');
  assert.deepEqual(['2026-11-10', '2026-11-11', '2026-11-09', '2026-11-12', '2026-11-16', '2026-11-06', '2026-11-03', '2026-11-20'].map((d) => dayWord(d, NOW)),
    ['Today', 'Tomorrow', 'Yesterday', 'Thu', 'Mon', 'Nov 6', 'Nov 3', 'Nov 20']);
  assert.deepEqual([9500, 12550, 125000, 5, 0, null, undefined].map(money), ['$95', '$125.50', '$1,250', '$0.05', '$0', null, null]);
  assert.deepEqual(['3C', 'Unit 4', '#12', 'apt 5', 'Suite 200', ' ', null].map(unitText), ['Apt 3C', 'Unit 4', '#12', 'apt 5', 'Suite 200', '', '']);
});

test('the design card: on the way to Patel, repair 2 of 2', () => {
  const c = visitCard(PATEL(), { n: 3, now: NOW });
  assert.equal(c.full, true);
  assert.equal(c.state, 'onway');
  assert.deepEqual(c.tag, { kind: 'onway', icon: 'car', text: 'On the way since 11:08' });
  assert.equal(c.kindLine, 'Repair · visit 2 of 2');
  assert.equal(c.name, 'Sanjay Patel');
  assert.deepEqual(c.address, { line1: '41-22 Bell Blvd, Apt 3C', line2: 'Bayside, NY 11361' });
  assert.deepEqual(c.tiles.map((t) => [t.label, t.big, t.small]), [['Window', '11–2', ''], ['Plan', '11:45', '1h 15m'], ['Fee', '$95', 'told']]);
  assert.equal(c.access, 'Buzz 3C, door code 4521. Park on 42nd Ave.');
  assert.equal(c.problem, 'Washer stops mid-cycle and shows 4C.');
  assert.deepEqual(c.appliances, [{ key: '0', type: 'Washer', model: 'Samsung WF45R6100AW', serial: '' }]);
  assert.equal(c.historyTitle, 'This job · 2 visits');
  assert.deepEqual(c.history.map((h) => [h.title, h.text, h.mark]), [
    ['Nov 6 · Diagnostics · Ivan P.', 'Diagnostics only · Drain pump DC31-00178A ordered', 'past'],
    ['Today · Repair', 'This visit', 'this'],
  ]);
  assert.equal(c.notesTitle, 'Notes · 1');
  assert.deepEqual(c.notes, [{ key: 'n41', head: 'Ivan P. · Nov 6', text: 'Pump is clogged and the motor hums. Customer agreed to the repair.' }]);
});

test('planned: the stop of the day, a recall costs nothing', () => {
  const chen = card({ id: 9, client: 'Wei Chen', kind: 'recall', n: 3, of: 3, w0: '15:00', w1: '18:00', p: '15:45', dur: 60 });
  assert.deepEqual(cardTag(chen, { n: 5, now: NOW }), { kind: 'neutral', icon: 'cal', text: 'Stop 5 · today' });
  assert.equal(kindLine(chen), 'Recall · visit 3 of 3');
  assert.deepEqual(tilesOf(chen, NOW).map((t) => [t.label, t.big, t.small]), [['Window', '3–6', ''], ['Plan', '3:45', '1h'], ['Fee', 'No charge', 'recall']]);
  // another day: the tag and the window say which
  const thu = card({ date: '2026-11-12', w0: '09:00', w1: '12:00', p: '09:30' });
  assert.equal(cardTag(thu, { n: 1, now: NOW }).text, 'Stop 1 · Thu');
  // a date further on keeps its capital (was 'Stop 2 · nov 26')
  assert.equal(cardTag(card({ date: '2026-11-26' }), { n: 2, now: NOW }).text, 'Stop 2 · Nov 26');
  assert.equal(cardTag(card({ date: '2026-11-09' }), { n: 3, now: NOW }).text, 'Stop 3 · yesterday');
  assert.equal(cardTag(card({ date: '2026-11-11' }), { n: 2, now: NOW }).text, 'Stop 2 · tomorrow');
  assert.equal(cardTag(thu, { now: NOW }).text, 'Thu');
  assert.deepEqual(tilesOf(thu, NOW)[0], { key: 'window', label: 'Window', big: '9–12', small: 'Thu', struck: false });
  // no fee told yet
  assert.deepEqual(tilesOf(card({ fee: null }), NOW)[2], { key: 'fee', label: 'Fee', big: '—', small: 'not set', struck: false });
});

test('closed: when, the outcome, the plan it had', () => {
  const kowalski = card({ client: 'Marta Kowalski', status: 'completed', outcome: 'done', w0: '09:00', w1: '11:00', p: '09:40', closed_at: '2026-11-10T15:52:00.000Z' });
  assert.deepEqual(cardTag(kowalski, { now: NOW }), { kind: 'done', icon: 'checkc', text: 'Closed · Repaired 10:52' });
  assert.deepEqual(tilesOf(kowalski, NOW)[1], { key: 'done', label: 'Done', big: '10:52', small: 'plan 9:40', struck: false });
  // the server does not know when: no time rather than a wrong one
  const unknown = card({ status: 'completed', outcome: 'diagnostics_only', closed_at: null });
  assert.equal(cardTag(unknown, { now: NOW }).text, 'Closed · Diagnostics only');
  assert.equal(tilesOf(unknown, NOW)[1].big, '—');
  // closed on another day
  assert.equal(cardTag(card({ status: 'completed', outcome: 'done', closed_at: '2026-11-11T14:00:00.000Z' }), { now: NOW }).text, 'Closed · Repaired Nov 11 9:00');
  // an old status after the work, no outcome
  assert.equal(cardTag(card({ legacy: true, status: 'paid', closed_at: null }), { now: NOW }).text, 'Closed · Paid');
});

test('the helper sees whom they help in the tag only; the main technician sees the helper; no company', () => {
  const helping = card({ role: 'helper', main: 'Alex Kim', kind: 'installation', company: 'SEMIX NY' });
  assert.deepEqual(cardTag(helping, { n: 4, now: NOW }), { kind: 'helper', icon: 'people', text: 'Helping Alex' });
  assert.deepEqual(teamOf(helping), [], 'the tag says it already');
  assert.deepEqual(teamOf(card({ helper: 'Nia Test', company: 'SEMIX NY' })), [{ label: 'Helper', value: 'Nia Test' }]);
  assert.deepEqual(teamOf(card({ company: 'SEMIX NY' })), [], 'the company is for the bill');
});

test('when a note was written: today the time, another day the date', () => {
  assert.equal(noteWhen('2026-11-10T15:40:00.000Z', NOW), '10:40 AM');
  assert.equal(noteWhen('2026-11-11T03:32:00.000Z', NOW), '10:32 PM', '10:32 PM in New York is still Tuesday');
  assert.equal(noteWhen('2026-11-10T04:30:00.000Z', NOW), 'Nov 9', '11:30 PM on Monday in New York');
  assert.equal(noteWhen('2026-11-06T15:10:00.000Z', NOW), 'Nov 6');
  assert.equal(noteWhen(null, NOW), '');
  assert.deepEqual(notesOf(card({ notes: [{ id: 1, author_name: 'Ivan Petrov', created_at: '2026-11-09T20:00:00.000Z', text: 'x' }] }), NOW)[0].head, 'Ivan P. · Nov 9');
});

test('the office: its messages newest first, two, then «+N more»; the job notes last, always', () => {
  // only the job's common text: as it is, no head
  assert.deepEqual(officeNotesOf(card({ officeNotes: '  Customer asks to call 10 min before.  ' }), NOW),
    { messages: [], more: 0, job: { head: '', text: 'Customer asks to call 10 min before.' } });
  // the office's messages (backend #141): the newest first, who and when, unseen until seen_at
  const messages = [
    { id: 11, author_name: 'Anna Lee', created_at: '2026-11-09T14:00:00.000Z', text: 'Gate code changed to 7788.', seen_at: '2026-11-09T15:00:00.000Z' },
    { id: 13, author_name: 'Anna Lee', created_at: '2026-11-10T14:12:00.000Z', text: '  Come after 4 PM.  ', seen_at: null },
    { id: 12, author_name: 'Mark', created_at: '2026-11-10T13:00:00.000Z', text: 'Customer prefers text messages.', seen_at: '2026-11-10T13:30:00.000Z' },
    { id: 14, author_name: 'Mark', created_at: '2026-11-10T12:00:00.000Z', text: '   ', seen_at: null },
    { id: 15, author_name: null, created_at: '2026-11-10T14:12:00.000Z', text: 'Same minute, newer id.', seen_at: null },
    { author_name: 'Mark', created_at: '2026-11-10T14:30:00.000Z', text: 'No id: not a message.' },
  ];
  const both = card({ officeNotes: 'Second floor, no elevator.', officeMessages: messages });
  assert.deepEqual(officeNotesOf(both, NOW), {
    messages: [
      { key: 'm15', id: 15, head: 'Office · 9:12 AM', text: 'Same minute, newer id.', unseen: true },
      { key: 'm13', id: 13, head: 'Anna · 9:12 AM', text: 'Come after 4 PM.', unseen: true },
    ],
    more: 2,
    job: { head: 'Job notes', text: 'Second floor, no elevator.' },
  });
  const open = officeNotesOf(both, NOW, { open: true });
  assert.deepEqual([open.messages.map((m) => [m.id, m.unseen]), open.more], [[[15, true], [13, true], [12, false], [11, false]], 0]);
  assert.equal(open.messages[3].head, 'Anna · Nov 9');
  assert.equal(visitCard(both, { now: NOW }).office.more, 2);
  assert.equal(visitCard(both, { now: NOW, officeOpen: true }).office.more, 0);
  // messages without the job's text
  assert.deepEqual(officeNotesOf(card({ officeMessages: messages.slice(0, 1) }), NOW),
    { messages: [{ key: 'm11', id: 11, head: 'Anna · Nov 9', text: 'Gate code changed to 7788.', unseen: false }], more: 0, job: null });
  // nothing to say: no block
  for (const empty of [null, '', '   ']) assert.equal(officeNotesOf(card({ officeNotes: empty }), NOW), null);
  assert.equal(officeNotesOf(card({ officeMessages: [{ id: 1, text: ' ' }] }), NOW), null);
  assert.equal(visitCard(card({ list: true }), { now: NOW }).office, null);
});

test('an old task: the address in one line, no fee, no job history', () => {
  const old = card({ legacy: true, street: '35-12 Union St, Flushing NY 11354', p: null });
  const c = visitCard(old, { n: 2, now: NOW });
  assert.deepEqual(c.tag, { kind: 'neutral', icon: 'history', text: 'Old task' });
  assert.equal(c.kindLine, '');
  assert.deepEqual(c.address, { line1: '35-12 Union St, Flushing NY 11354', line2: '' });
  assert.deepEqual(c.tiles.map((t) => t.label), ['Window', 'Plan']);
  assert.equal(c.tiles[1].big, '11:00', 'no plan: the window start');
  assert.deepEqual(c.history, []);
  assert.equal(c.historyTitle, '');
  assert.equal(c.access, null);
  assert.deepEqual(c.appliances, []);
});

test('history: by window, later visits after this one, the moved one says so', () => {
  const v = card({ id: 20, kind: 'diagnostics', n: 1, of: 2, jobVisits: [
    { id: 21, visit_kind: 'repair', visit_number: 2, status: 'scheduled', outcome: null, scheduled_start: '2026-11-13 10:00:00', scheduled_end: '2026-11-13 13:00:00', main_technician_name: 'Alex Kim', description: null },
    { id: 19, visit_kind: 'diagnostics', visit_number: 0, status: 'rescheduled', outcome: null, scheduled_start: '2026-11-03 10:00:00', scheduled_end: '2026-11-03 13:00:00', main_technician_name: 'Ivan Petrov', description: null },
  ] });
  assert.deepEqual(historyOf(v, NOW).map((h) => [h.key, h.title, h.text, h.mark]), [
    ['v19', 'Nov 3 · Diagnostics · Ivan P.', 'Rescheduled', 'past'],
    ['v20', 'Today · Diagnostics', 'This visit', 'this'],
    ['v21', 'Fri · Repair · Alex K.', 'Planned', 'later'],
  ]);
  // the problem copied into an earlier visit is not said twice
  const copied = card({ jobVisits: [{ id: 1, visit_kind: 'diagnostics', visit_number: 1, status: 'completed', outcome: 'diagnostics_only', scheduled_start: '2026-11-06 09:00:00', scheduled_end: '2026-11-06 12:00:00', main_technician_name: 'Ivan Petrov', description: ' Washer stops mid-cycle and shows 4C. ' }] });
  assert.equal(historyOf(copied, NOW)[0].text, 'Diagnostics only');
});

test('notes: today says the time; the office note; the list visit is not the full card', () => {
  const v = card({ notes: [{ id: 7, visit_id: 3, author_name: 'Alex Kim', created_at: '2026-11-10T15:40:00.000Z', text: 'Bring the long hose.' }], officeNotes: '  Customer asks to call 10 min before.  ' });
  assert.deepEqual(notesOf(v, NOW), [{ key: 'n7', head: 'Alex K. · 10:40 AM', text: 'Bring the long hose.' }]);
  assert.equal(visitCard(v, { now: NOW }).office.job.text, 'Customer asks to call 10 min before.');
  const fromList = visitCard(card({ list: true }), { now: NOW });
  assert.equal(fromList.full, false);
  assert.deepEqual([fromList.history, fromList.notes, fromList.notesTitle], [[], [], 'Notes · 0']);
  assert.equal(visitCard(card({ notes: [] }), { now: NOW }).notesTitle, 'Notes · 0');
});

test('a cancelled visit: its times are struck', () => {
  const tiles = tilesOf(card({ status: 'cancelled' }), NOW);
  assert.deepEqual(tiles.map((t) => t.struck), [true, true, true]);
  assert.deepEqual(addressLines(card({ unit: null })), { line1: '41-22 Bell Blvd', line2: 'Bayside, NY 11361' });
});

test('what the phone keeps: the cards beside the weeks, per technician, the latest 40', () => {
  const at = Date.parse('2026-11-10T16:20:00Z');
  let cache = keepWeek(null, 7, '2026-11-08', [card({ list: true })], at);
  cache = keepCard(cache, 7, PATEL(), at + 1);
  assert.equal(keptCard(cache, 7, 3).card.notes.length, 1);
  assert.equal(keptCard(cache, 8, 3), null, 'another technician sees nothing');
  // a new week kept keeps the cards
  cache = keepWeek(cache, 7, '2026-11-15', [], at + 2);
  assert.equal(keptCard(cache, 7, 3).savedAt, at + 1);
  assert.ok(keptWeek(cache, 7, '2026-11-08'));
  // another technician on the phone: their own, nothing of the first
  const other = keepCard(cache, 8, card({ id: 50 }), at + 3);
  assert.equal(keptCard(other, 7, 3), null);
  assert.deepEqual(Object.keys(other.cards), ['50']);
  // the 41st card pushes out the oldest
  let many = null;
  for (let i = 1; i <= MAX_CARDS_KEPT + 1; i += 1) many = keepCard(many, 7, card({ id: i }), at + i);
  assert.equal(Object.keys(many.cards).length, MAX_CARDS_KEPT);
  assert.equal(keptCard(many, 7, 1), null);
  assert.ok(keptCard(many, 7, MAX_CARDS_KEPT + 1));
  // a visit no longer the technician's goes
  const dropped = dropCard(cache, 7, 3);
  assert.equal(keptCard(dropped, 7, 3), null);
  assert.ok(keptWeek(dropped, 7, '2026-11-08'), 'the weeks stay');
  assert.equal(dropCard(cache, 7, 999), cache);
});

test('appliances: type, make and model, serial', () => {
  assert.deepEqual(appliancesOf({ appliances: [{ appliance_type: 'Dryer', brand: 'Whirlpool', model: null, serial_number: 'XY12' }, { appliance_type: null, brand: null, model: null, serial_number: null }] }),
    [{ key: '0', type: 'Dryer', model: 'Whirlpool', serial: 'S/N XY12' }, { key: '1', type: 'Appliance', model: '', serial: '' }]);
  assert.deepEqual(appliancesOf({}), []);
});

test('«Updated by the office»: when, what changed and what it was — only from a copy older than the change', () => {
  const before = { id: 7, address_line: '88-12 Queens Blvd', address_unit: '5A', city: 'Rego Park', state: 'NY', zip: '11374',
    access_notes: 'Ring 5A.', description: 'Install the new dishwasher.', scheduled_start: '2026-11-10 13:00:00', scheduled_end: '2026-11-10 16:00:00', planned_start: '2026-11-10 13:30:00' };
  const changedAt = '2026-11-10T16:02:00Z';                       // 11:02 AM in New York
  const oldAt = Date.parse('2026-11-10T13:00:00Z');
  const now = (patch) => ({ ...before, content_changed_at: changedAt, ...patch });
  // the address only
  assert.deepEqual(updatedOf(now({ address_unit: '5B' }), before, oldAt),
    { title: 'Updated by the office · 11:02 AM', line: 'The address changed. Check it before you go.', was: { address: 'was 88-12 Queens Blvd, Apt 5A' } });
  // the city and the street: both lines
  assert.equal(updatedOf(now({ address_line: '1 Main St', address_unit: null, city: 'Bayside', zip: '11361' }), before, oldAt).was.address, 'was 88-12 Queens Blvd, Apt 5A, Rego Park, NY 11374');
  // the city only: the second line
  assert.equal(updatedOf(now({ city: 'Forest Hills' }), before, oldAt).was.address, 'was Rego Park, NY 11374');
  // how to get in, the problem and the time
  assert.deepEqual(updatedOf(now({ access_notes: 'Ring 5B. Elevator to the 5th floor.', description: 'Install it. Take the old one away.', planned_start: '2026-11-10 14:15:00' }), before, oldAt),
    { title: 'Updated by the office · 11:02 AM', line: 'How to get in, the problem and the time changed. Check them before you go.',
      was: { access: 'was Ring 5A.', problem: 'was Install the new dishwasher.', plan: 'was 1:30' } });
  // nothing before: «new»
  assert.deepEqual(updatedOf(now({ access_notes: 'Gate code 12.' }), { ...before, access_notes: null }, oldAt).was, { access: 'new' });
  // the window only: the Window tile says what it was (the plan stays 1:30)
  assert.deepEqual(updatedOf(now({ scheduled_start: '2026-11-10 14:00:00', scheduled_end: '2026-11-10 17:00:00' }), before, oldAt),
    { title: 'Updated by the office · 11:02 AM', line: 'The time changed. Check it before you go.', was: { window: 'was 1–4 PM' } });
  // without a plan the plan follows the window: both tiles
  const noPlan = { ...before, planned_start: null };
  assert.deepEqual(updatedOf({ ...noPlan, content_changed_at: changedAt, scheduled_start: '2026-11-10 09:00:00', scheduled_end: '2026-11-10 12:00:00' }, noPlan, oldAt).was,
    { window: 'was 1–4 PM', plan: 'was 1:00' });
  // a window where there was none: new
  assert.deepEqual(updatedOf(now({}), { ...before, scheduled_start: null, scheduled_end: null }, oldAt).was.window, 'new');
  // no copy, a copy from after the change, or nothing the app compares changed: check it all
  const check = { title: 'Updated by the office · 11:02 AM', line: 'Check the address, problem and notes.', was: {} };
  assert.deepEqual(updatedOf(now({ address_unit: '5B' }), null, null), check);
  assert.deepEqual(updatedOf(now({ address_unit: '5B' }), before, Date.parse('2026-11-10T16:05:00Z')), check);
  assert.deepEqual(updatedOf(now({ address_unit: '5B' }), before, Date.parse(changedAt)), check);
  assert.deepEqual(updatedOf(now({ client_name: 'Someone else' }), before, oldAt), check);
  // no moment from the server: no time in the title, the copy still compares
  assert.deepEqual(updatedOf({ ...before, address_unit: '5B' }, before, oldAt).title, 'Updated by the office');
  // the diagnosis the office edited (D1-APP): only between two cards that both have it
  const diag = (text) => ({ text, version: 1, locked: false, addenda: [] });
  assert.deepEqual(updatedOf(now({ diagnosis: diag('Relay failed. Replace it.') }), { ...before, diagnosis: diag('Relay failed.') }, oldAt),
    { title: 'Updated by the office · 11:02 AM', line: 'The diagnosis changed. Check it before you go.', was: { diagnosis: 'was Relay failed.' } });
  assert.deepEqual(updatedOf(now({ diagnosis: diag('Relay failed.') }), { ...before, diagnosis: diag(null) }, oldAt).was, { diagnosis: 'new' });
  assert.deepEqual(updatedOf(now({ diagnosis: diag('Relay failed.') }), before, oldAt), check);
  assert.deepEqual(updatedOf(now({ diagnosis: diag('Same.') }), { ...before, diagnosis: diag(' Same. ') }, oldAt), check);
  assert.equal(updatedOf({ ...before, address_unit: '5B' }, before, oldAt).line, 'The address changed. Check it before you go.');
});

test('the calm look: the state as one line, the facts as a list (design-mockups/app-calm p2, p3)', () => {
  // on the way, today: the window with the plan beside it, the kind with the fee
  const onway = card({ status: 'omw', omw_at: '2026-11-10T15:46:00Z', kind: 'diagnostics', w0: '12:00', w1: '15:00', p: '13:00', dur: 60 });
  assert.deepEqual(stateLineOf(onway, { now: NOW }), { icon: 'car', text: 'On the way since 10:46' });
  assert.deepEqual(factsOf(onway, NOW).map((f) => [f.label, f.value]), [
    ['Window', '12–3 PM · arrive ~1:00, 1h'], ['Visit', 'Diagnostics · $95 fee, told'],
  ]);
  // closed: the result and when, not «Closed»; the window alone (the time is in the state line)
  const closed = card({ status: 'completed', outcome: 'diagnostics_only', kind: 'diagnostics', w0: '12:00', w1: '15:00', closed_at: '2026-11-10T18:40:00Z' });
  assert.deepEqual(stateLineOf(closed, { now: NOW }), { icon: 'check', text: 'Diagnosed at 1:40 PM' });
  assert.equal(factsOf(closed, NOW)[0].value, '12–3 PM');
  // closed on another day than its own: the date too
  assert.equal(stateLineOf({ ...closed, closed_at: '2026-11-11T14:05:00Z' }, { now: NOW }).text, 'Diagnosed at Nov 11, 9:05 AM');
  assert.equal(stateLineOf({ ...closed, closed_at: null }, { now: NOW }).text, 'Diagnosed');
  // planned, tomorrow; a repair 2 of 2 without a fee told; a recall costs nothing; no prices — the kind alone
  const later = card({ date: '2026-11-11', n: 2, of: 2, fee: null, w0: '09:00', w1: '12:00', p: '09:30', dur: 90 });
  assert.deepEqual(factsOf(later, NOW).map((f) => f.value), ['Tomorrow · 9–12 PM · arrive ~9:30, 1h 30m', 'Repair, visit 2 of 2 · fee not set']);
  assert.equal(stateLineOf(later, { n: 2, now: NOW }).text, 'Stop 2 · tomorrow');
  assert.equal(factsOf(card({ kind: 'recall' }), NOW)[1].value, 'Recall · No charge');
  assert.equal(factsOf(card(), NOW, { prices: false })[1].value, 'Repair');
  // an old task: no fee; a cancelled one: struck
  assert.equal(factsOf(card({ legacy: true }), NOW)[1].value, 'Old task');
  assert.equal(factsOf(card({ status: 'cancelled' }), NOW).every((f) => f.struck), true);
  // the card carries both
  const c = visitCard(onway, { now: NOW });
  assert.equal(c.stateLine.text, 'On the way since 10:46');
  assert.equal(c.facts.length, 2);
});

// Teamlead on #112: two holes the mutations went through
test('no prices: the facts carry no fee, told or not, on the card too; a moved visit is struck', () => {
  const told = card({ kind: 'diagnostics', fee: 9500 });
  assert.equal(factsOf(told, NOW)[1].value, 'Diagnostics · $95 fee, told');
  assert.equal(factsOf(told, NOW, { prices: false })[1].value, 'Diagnostics');
  assert.equal(factsOf(card({ kind: 'recall' }), NOW, { prices: false })[1].value, 'Recall');
  assert.equal(factsOf(card({ fee: null }), NOW, { prices: false })[1].value, 'Repair');
  const facts = visitCard(told, { now: NOW, prices: false }).facts;
  assert.equal(facts.some((f) => /\$|fee/.test(f.value)), false);
  assert.equal(visitCard(told, { now: NOW }).facts[1].value, 'Diagnostics · $95 fee, told');
  // moved to another day by the office: both facts struck; a planned one is not
  assert.deepEqual(factsOf(card({ status: 'rescheduled' }), NOW).map((f) => f.struck), [true, true]);
  assert.deepEqual(factsOf(card(), NOW).map((f) => f.struck), [false, false]);
});
