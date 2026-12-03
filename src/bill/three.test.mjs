import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billRow, issueFailText, linesLine, orderOf, pressOf, threeOf, threeOffersNext } from './three.js';
import { knownOf } from './model.js';

const NOW = { date: '2026-11-24', minutes: 10 * 60 + 40 };
const visit = (o = {}) => ({ id: 7, role: 'main', legacy: false, status: 'in_progress', outcome: null, visit_kind: 'diagnostics', actions: ['finish'], steps: null, ...o });
const closed = (o = {}) => visit({ status: 'completed', outcome: 'diagnostics_only', actions: [], ...o });
const draft = (o = {}) => ({ status: 'draft', total_cents: 13609, tax_cents: 1109, lines: [{ name: 'Diagnostics', amount_cents: 12500 }], ...o });
const issued = (o = {}) => ({ ...draft(), status: 'issued', label: 'NY-1053', bill_number: 1053, payment_status: 'unpaid', balance_cents: 13609, payments: [], ...o });
const ctx = (o = {}) => ({ visit: visit(), known: knownOf(draft()), ack: null, money: true, now: NOW, ...o });
const payOf = (t) => t.buttons.find((b) => b.key === 'pay');
const keys = (t) => t.buttons.map((b) => `${b.key}:${b.state}${b.lit ? '*' : ''}`).join(' ');

test('before Finish: the three are there, calm; the bill row with Change (d0)', () => {
  const t = threeOf(ctx());
  assert.equal(t.kind, 'three');
  assert.equal(keys(t), 'sign:todo pay:todo send:todo');
  assert.equal(t.lit, null);
  assert.deepEqual(t.row, { title: 'Bill · $136.09', line: 'Diagnostics $125.00 + tax', change: true, head: 'Bill', amount: '$136.09', text: 'Diagnostics $125.00 + tax' });
  assert.equal(t.buttons[1].line, '$136.09');
  assert.equal(t.buttons[2].line, 'Email, share, print or show');
});

test('after Finish: the first not done in the company\'s order is orange (d1, d3)', () => {
  assert.equal(keys(threeOf(ctx({ visit: closed() }))), 'sign:todo* pay:todo send:todo');
  const signed = threeOf(ctx({ visit: closed(), known: knownOf(issued()), ack: { status: 'ok', signed: true, name: 'Test Customer', at: '2026-11-24T15:27:00Z' } }));
  assert.equal(keys(signed), 'sign:done pay:todo* send:todo');
  assert.deepEqual([signed.buttons[0].title, signed.buttons[0].line], ['Signed 10:27', 'Test Customer']);
  assert.deepEqual(signed.row, { title: 'Bill NY-1053 · $136.09', line: 'Final · the office can correct it', change: false, head: 'Bill NY-1053', amount: '$136.09', text: 'Final · the office can correct it' });
});

test('all done: three green, the bill paid, allDone (d7)', () => {
  const bill = issued({ payment_status: 'paid', balance_cents: 0, delivered_at: '2026-11-24T15:30:00Z', delivered_via: 'email', delivered_to: 'test@example.com',
    payments: [{ kind: 'payment', method: 'cash', amount_cents: 13609, received_at: '2026-11-24T15:28:00Z' }] });
  const t = threeOf(ctx({ visit: closed(), known: knownOf(bill), ack: { status: 'ok', signed: true, name: 'Test Customer', at: '2026-11-24T15:27:00Z' } }));
  assert.equal(keys(t), 'sign:done pay:done send:done');
  assert.equal(t.allDone, true);
  assert.deepEqual([t.buttons[1].title, t.buttons[1].line], ['Paid $136.09 cash', '10:28 · with you, turn it in']);
  assert.deepEqual([t.buttons[2].title, t.buttons[2].line], ['Sent to test@example.com', '10:30 · PDF']);
  assert.deepEqual(t.row, { title: 'Bill NY-1053 · Paid', line: '$136.09 · final', change: false, head: 'Bill NY-1053', amount: '$136.09', text: 'Paid · final' });
});

test('a part paid stays orange: «Paid $50.00 · $86.09 left»', () => {
  const bill = issued({ payment_status: 'partly_paid', balance_cents: 8609, payments: [{ kind: 'payment', method: 'card', amount_cents: 5000, received_at: '2026-11-24T15:28:00Z' }] });
  const t = threeOf(ctx({ visit: closed(), known: knownOf(bill), ack: { status: 'ok', signed: true } }));
  assert.equal(keys(t), 'sign:done pay:part* send:todo');
  assert.deepEqual([t.buttons[1].title, t.buttons[1].line], ['Paid $50.00', '$86.09 left']);
});

test('the given bill: handed or shared', () => {
  const handed = threeOf(ctx({ known: knownOf(issued({ delivered_at: '2026-11-24T15:30:00Z', delivered_via: 'handed' })) }));
  assert.deepEqual([handed.buttons[2].title, handed.buttons[2].line], ['Printed copy handed', '10:30']);
  const shared = threeOf(ctx({ known: knownOf(issued({ delivered_at: '2026-11-24T15:30:00Z', delivered_via: 'shared' })) }));
  assert.equal(shared.buttons[2].title, 'Shared as PDF');
});

test('an empty draft: all calm, «Add the work first», every press opens Change', () => {
  const known = knownOf(draft({ lines: [], total_cents: 0, tax_cents: 0 }));
  const t = threeOf(ctx({ visit: closed(), known }));
  assert.equal(t.empty, true);
  assert.equal(t.buttons[1].line, 'Add the work first');
  assert.equal(t.row.line, 'Nothing to charge for yet');
  for (const k of ['sign', 'pay', 'send']) assert.equal(pressOf(t, k, known), 'change');
  // closed with nothing to charge for: the way on to the next visit is there (QA 25.11, Rita)
  assert.equal(threeOffersNext(t), true);
  assert.equal(threeOffersNext(threeOf(ctx({ visit: closed(), known: knownOf(issued()) }))), false);
  assert.equal(threeOffersNext(null), false);
  // no bill yet: Change too
  const none = threeOf(ctx({ known: knownOf(null) }));
  assert.equal(none.buttons[1].line, 'Add the work first');
  assert.equal(pressOf(none, 'pay', knownOf(null)), 'change');
});

test('a press: a draft is made final first; issued opens; done opens what was done', () => {
  const d = knownOf(draft());
  assert.equal(pressOf(threeOf(ctx({ known: d })), 'sign', d), 'issue');
  const i = knownOf(issued());
  assert.equal(pressOf(threeOf(ctx({ known: i })), 'pay', i), 'open');
  const paid = knownOf(issued({ payment_status: 'paid' }));
  assert.equal(pressOf(threeOf(ctx({ known: paid })), 'pay', paid), 'open');
});

test('the modes of visit.steps: signs/collect off are not there, required kept', () => {
  const steps = [{ key: 'omw', mode: 'optional' }, { key: 'finish', mode: 'required' }, { key: 'issue', mode: 'required' },
    { key: 'give', mode: 'required' }, { key: 'collect', mode: 'required' }, { key: 'signs', mode: 'off' }];
  assert.deepEqual(orderOf(visit({ steps })), { list: [{ key: 'pay', mode: 'required' }, { key: 'send', mode: 'required' }], issue: 'required', next: ['pay', 'send'] });
  const t = threeOf(ctx({ visit: closed({ steps }) }));
  assert.equal(keys(t), 'pay:todo* send:todo');
  assert.equal(t.buttons[1].line, 'Email, share or print');
});

test('Issue off: nothing until the office makes it final, then Get paid alone, calm', () => {
  const steps = [{ key: 'issue', mode: 'off' }, { key: 'give', mode: 'off' }, { key: 'collect', mode: 'optional' }, { key: 'signs', mode: 'off' }];
  const before = threeOf(ctx({ visit: closed({ steps }) }));
  assert.equal(keys(before), '');
  assert.deepEqual(before.row, { title: 'Bill', line: 'The office makes it final', change: false, head: 'Bill', amount: null, text: 'The office makes it final' });
  const after = threeOf(ctx({ visit: closed({ steps }), known: knownOf(issued()) }));
  assert.equal(keys(after), 'pay:todo');
});

test('no bill on the visit: a recall — nothing before Finish, the green line after; Deposit taken', () => {
  assert.equal(threeOf(ctx({ visit: visit({ visit_kind: 'recall' }) })), null);
  assert.deepEqual(threeOf(ctx({ visit: closed({ visit_kind: 'recall', outcome: 'recall' }) })), { kind: 'nobill', title: 'Finished · no bill', line: null });
  assert.deepEqual(threeOf(ctx({ visit: closed({ visit_kind: 'repair', outcome: 'deposit' }), deposits: 20000 })),
    { kind: 'nobill', title: 'Finished · no bill', line: 'Deposit $200.00 on the job' });
  // the time of the Finish in the line itself (the Designer on #98), New York's wall clock
  assert.equal(threeOf(ctx({ visit: closed({ visit_kind: 'repair', outcome: 'deposit', closed_at: '2026-11-10T15:52:00.000Z' }), deposits: 20000 })).title,
    'Finished 10:52 · no bill');
});

test('a recall or Deposit taken with a bill the office issued: the three as usual, not «no bill» (the Architect on #96)', () => {
  const office = knownOf(issued());
  for (const v of [closed({ visit_kind: 'recall', outcome: 'recall' }), closed({ visit_kind: 'repair', outcome: 'deposit' }), visit({ visit_kind: 'recall' })]) {
    const t = threeOf(ctx({ visit: v, known: office, deposits: 20000 }));
    assert.equal(t.kind, 'three', `${v.visit_kind} ${v.outcome}`);
    assert.ok(t.buttons.some((b) => b.key === 'pay' && b.state === 'todo'), 'Get paid is there');
    assert.equal(t.row.title, 'Bill NY-1053 · $136.09');
  }
  // without an issued bill (a draft, none) — still the green line
  assert.equal(threeOf(ctx({ visit: closed({ visit_kind: 'repair', outcome: 'deposit' }), known: knownOf(null) })).kind, 'nobill');
});

test('not here: a helper, an old task, no money permission, closed without work', () => {
  assert.equal(threeOf(ctx({ visit: visit({ role: 'helper' }) })), null);
  assert.equal(threeOf(ctx({ visit: visit({ legacy: true }) })), null);
  assert.equal(threeOf(ctx({ money: false })), null);
  assert.equal(threeOf(ctx({ visit: closed({ outcome: 'no_access' }) })), null);
});

test('a signature waiting on this phone; the bill row while loading or offline', () => {
  const t = threeOf(ctx({ known: knownOf(issued()), ack: { status: 'ok', signed: true, pending: true } }));
  assert.deepEqual([t.buttons[0].state, t.buttons[0].line, t.buttons[0].warn], ['done', 'Waiting for signal — it sends by itself', true]);
  assert.deepEqual(billRow({ status: 'loading' }), { title: 'Bill', line: 'Loading…', change: false, head: 'Bill', amount: null, text: 'Loading…' });
  assert.deepEqual(billRow({ status: 'unknown' }), { title: 'Bill', line: 'Needs connection', change: false, head: 'Bill', amount: null, text: 'Needs connection' });
  assert.equal(linesLine(draft({ lines: [{ name: 'Labor', amount_cents: 18000 }, { name: 'Part' }, { name: 'X' }], tax_cents: 0 })), 'Labor $180.00 + 2 more');
});

test('the words when making the bill final did not go through', () => {
  assert.equal(issueFailText({ kind: 'offline' }), 'No signal: the bill can’t be made final now. Try again when you have signal.');
  assert.equal(issueFailText({ kind: 'refused', text: 'Write the diagnosis first: it is printed on the bill.' }), 'The bill can’t be made final: Write the diagnosis first: it is printed on the bill.');
});

test('on the screen always sign · pay · send; the company\'s order picks the orange one; give required last (SO)', () => {
  const step = (key, mode) => ({ key, mode });
  // today's server default: give → collect → signs, all optional — the screen keeps sign · pay ·
  // send (the lead 25.11), Send the bill is orange: first in the company's order
  const old = [step('issue', 'optional'), step('give', 'optional'), step('collect', 'optional'), step('signs', 'optional')];
  assert.equal(keys(threeOf(ctx({ visit: closed({ steps: old }) }))), 'sign:todo pay:todo send:todo*');
  // the new default (SO-BE): give required, then signs, collect — give goes last: d1
  const ny = [step('issue', 'required'), step('give', 'required'), step('signs', 'optional'), step('collect', 'required')];
  const v = closed({ steps: ny });
  assert.equal(keys(threeOf(ctx({ visit: v }))), 'sign:todo* pay:todo send:todo');
  const signed = { status: 'ok', signed: true, name: 'X', at: '2026-11-24T15:27:00Z' };
  assert.equal(keys(threeOf(ctx({ visit: v, known: knownOf(issued()), ack: signed }))), 'sign:done pay:todo* send:todo');
  // paid before the copy («Take payment now, send the copy later»), not signed: the signature is lit
  const paid = issued({ payment_status: 'paid', balance_cents: 0, payments: [{ kind: 'payment', method: 'card', amount_cents: 13609, received_at: '2026-11-24T15:28:00Z' }] });
  assert.equal(keys(threeOf(ctx({ visit: v, known: knownOf(paid) }))), 'sign:todo* pay:done send:todo');
  // signed and paid, no copy yet: now Send the bill is lit
  assert.equal(keys(threeOf(ctx({ visit: v, known: knownOf(paid), ack: signed }))), 'sign:done pay:done send:todo*');
  // signs off: give required lights as soon as it is the first not done
  const noSign = [step('give', 'required'), step('signs', 'off'), step('collect', 'required')];
  assert.equal(keys(threeOf(ctx({ visit: closed({ steps: noSign }), known: knownOf(paid) }))), 'pay:done send:todo*');
});

test('give off: Send the bill stays, calm, never orange; the visit is done without it', () => {
  const steps = [{ key: 'give', mode: 'off' }, { key: 'signs', mode: 'optional' }, { key: 'collect', mode: 'required' }];
  const t = threeOf(ctx({ visit: closed({ steps }) }));
  assert.equal(keys(t), 'sign:todo* pay:todo send:todo');
  const paid = issued({ payment_status: 'paid', balance_cents: 0, payments: [{ kind: 'payment', method: 'cash', amount_cents: 13609, received_at: '2026-11-24T15:28:00Z' }] });
  const done = threeOf(ctx({ visit: closed({ steps }), known: knownOf(paid), ack: { status: 'ok', signed: true } }));
  assert.equal(keys(done), 'sign:done pay:done send:todo');
  assert.equal(done.lit, null);
  assert.equal(done.allDone, true);
});

// VS-APP (design-mockups/app-skip): a skipped step is grey and finished for the lit one and «all done»
test('skip: the link under the lit one only; skipped grey, the next lit; all finished → allDone; done wins', () => {
  const st = (o = {}) => ['omw', 'diagnosis', 'approve', 'finish', 'issue', 'give', 'signs', 'collect']
    .map((key) => ({ key, mode: key === 'finish' ? 'required' : key === 'give' ? 'optional' : 'optional', skipped: null, ...(o[key] || {}) }));
  const at = '2026-11-24T15:31:00Z';
  const base = (o = {}, known = knownOf(issued())) => ctx({ visit: closed({ steps: st(o) }), known });
  const t0 = threeOf(base());
  assert.equal(t0.lit, 'send', 'give Optional above signs: Send the bill first in the company\'s order');
  assert.deepEqual(t0.skip, { key: 'give', words: 'Skip sending the bill' });
  const t1 = threeOf(base({ give: { skipped: { at, reason: 'The office sends it' } } }));
  assert.equal(keys(t1), 'sign:todo* pay:todo send:skipped');
  const sent = t1.buttons.find((b) => b.key === 'send');
  assert.equal(sent.title, 'Bill not sent');
  assert.equal(sent.line, 'The office sends it · 10:31');
  assert.equal(sent.icon, 'skipc');
  assert.equal(sent.label, 'Bill not sent: the office sends it, at 10:31. Opens sending.');
  assert.deepEqual(t1.skip, { key: 'signs', words: 'Skip the signature' });
  assert.equal(pressOf(t1, 'send', knownOf(issued())), 'open', 'a skipped button still opens its action');
  const all = threeOf(base({ give: { skipped: { at, reason: 'x' } }, signs: { skipped: { at, reason: 'y' } }, collect: { skipped: { at, reason: 'z' } } }));
  assert.equal(all.lit, null);
  assert.equal(all.allDone, true);
  assert.equal(all.skip, null);
  // collect Required: «Customer didn't pay» still there (the server's rule)
  const req = threeOf(base({ give: { skipped: { at, reason: 'x' } }, signs: { skipped: { at, reason: 'y' } }, collect: { mode: 'required' } }));
  assert.deepEqual(req.skip, { key: 'collect', words: 'Customer didn’t pay' });
  // done wins over skipped: delivered since
  const done = threeOf(base({ give: { skipped: { at, reason: 'x' } } }, knownOf(issued({ delivered_at: at, delivered_via: 'handed' }))));
  assert.equal(done.buttons.find((b) => b.key === 'send').state, 'done');
  // signs Required: no link under it
  assert.equal(threeOf(base({ give: { skipped: { at, reason: 'x' } }, signs: { mode: 'required' } })).skip, null);
  // a helper never gets the link
  const helper = threeOf(ctx({ visit: closed({ role: 'helper', steps: st() }), known: knownOf(issued()) }));
  assert.ok(helper === null || helper.skip === null);
});

test('an empty bill (nothing to charge for): the three calm, none lit, no Skip link (the Designer on #102)', () => {
  const st = ['omw', 'diagnosis', 'approve', 'finish', 'issue', 'give', 'signs', 'collect']
    .map((key) => ({ key, mode: key === 'finish' ? 'required' : 'optional', skipped: null }));
  for (const known of [knownOf(draft({ lines: [], total_cents: 0, tax_cents: 0 })), { status: 'none', bill: null }]) {
    const t = threeOf(ctx({ visit: closed({ steps: st }), known }));
    assert.equal(t.empty, true);
    assert.equal(t.lit, null);
    assert.equal(t.skip, null);
    assert.ok(t.buttons.every((b) => !b.lit));
  }
});

test('skip: collect skipped, then part of the bill paid — the part shows, not the skip (the Architect on #102)', () => {
  const st = ['omw', 'diagnosis', 'approve', 'finish', 'issue', 'give', 'signs', 'collect']
    .map((key) => ({ key, mode: key === 'finish' ? 'required' : 'optional', skipped: key === 'collect' ? { at: '2026-11-24T15:33:00Z', reason: 'Pays the office later' } : null }));
  const part = issued({ payment_status: 'partly_paid', payments: [{ kind: 'payment', amount_cents: 5000, method: 'cash', received_at: '2026-11-24T15:40:00Z', voided_at: null }] });
  const t = threeOf(ctx({ visit: closed({ steps: st }), known: knownOf(part) }));
  const pay = t.buttons.find((b) => b.key === 'pay');
  assert.equal(pay.state, 'part');
  assert.equal(pay.title, 'Paid $50.00');
  assert.ok(/left$/.test(pay.line), pay.line);
  assert.notEqual(pay.icon, 'skipc');
  // and fully paid: done, not skipped
  const paid = threeOf(ctx({ visit: closed({ steps: st }), known: knownOf(issued({ payment_status: 'paid', payments: [{ kind: 'payment', amount_cents: 13609, method: 'cash', received_at: '2026-11-24T15:40:00Z', voided_at: null }] })) }));
  assert.equal(paid.buttons.find((b) => b.key === 'pay').state, 'done');
});

test('a tile of the row (design app-dock): two words, the time when done; skipped, waiting, busy', async () => {
  const { tileOf } = await import('./three.js');
  assert.deepEqual(tileOf({ key: 'sign', state: 'todo', lit: true }), { word: 'Signature', line: 'next' });
  assert.deepEqual(tileOf({ key: 'sign', state: 'todo', lit: false }), { word: 'Signature', line: null });
  assert.deepEqual(tileOf({ key: 'sign', state: 'done', at: '9:42' }), { word: 'Signed', line: '9:42' });
  assert.deepEqual(tileOf({ key: 'sign', state: 'done', warn: true, at: '9:42' }), { word: 'Signed', line: 'waiting' });
  assert.deepEqual(tileOf({ key: 'pay', state: 'todo', line: '$103.43', lit: true }), { word: 'Get paid', line: '$103.43' });
  assert.deepEqual(tileOf({ key: 'pay', state: 'part', line: '$50.00 left' }), { word: 'Get paid', line: '$50.00 left' });
  assert.deepEqual(tileOf({ key: 'pay', state: 'wait', line: 'Add the work first' }), { word: 'Get paid', line: 'Add work' });
  assert.deepEqual(tileOf({ key: 'pay', state: 'done', title: 'Paid $10.00 cash', at: '9:47' }), { word: 'Paid', line: '9:47' });
  assert.deepEqual(tileOf({ key: 'send', state: 'skipped' }), { word: 'Not sent', line: 'skipped' });
  assert.deepEqual(tileOf({ key: 'send', state: 'todo', lit: true }), { word: 'Send bill', line: 'next' });
  assert.deepEqual(tileOf({ key: 'pay', state: 'todo' }, true), { word: 'Recording…', line: null });
  // a real bill through threeOf: the done ones carry their time
  const signed = threeOf(ctx({ visit: closed(), known: knownOf(issued()), ack: { status: 'ok', signed: true, name: 'X', at: '2026-11-24T15:27:00Z' } }));
  assert.deepEqual(tileOf(signed.buttons.find((b) => b.key === 'sign')), { word: 'Signed', line: '10:27' });
});

test('a tile: nothing to pay is «No charge», not «Paid» (the Teamlead on #108)', async () => {
  const { tileOf } = await import('./three.js');
  assert.deepEqual(tileOf({ key: 'pay', state: 'done', title: 'Nothing to pay', at: '' }), { word: 'No charge', line: null });
  const free = threeOf(ctx({ visit: closed(), known: knownOf(issued({ payment_status: 'no_charge', total_cents: 0, balance_cents: 0 })) }));
  assert.deepEqual(tileOf(free.buttons.find((b) => b.key === 'pay')), { word: 'No charge', line: null });
});

test('DP-APP1: a deposit asked — «$200.00 now» under Get paid; paid — Get paid done with the amount (deposit a1, a4)', async () => {
  const { tileOf } = await import('./three.js');
  const asked = threeOf(ctx({ known: knownOf(draft({ total_cents: 45074, deposit_requested_cents: 20000, deposit_due_cents: 20000 })) }));
  assert.equal(payOf(asked).line, '$200.00 now');
  assert.deepEqual(tileOf(payOf(asked)), { word: 'Get paid', line: '$200.00 now' });
  const paid = issued({ total_cents: 45074, balance_cents: 25074, payment_status: 'partly_paid', deposit_requested_cents: 20000, deposit_due_cents: 0,
    payments: [{ kind: 'payment', amount_cents: 20000, method: 'cash', received_at: '2026-11-24T18:52:00.000Z', voided_at: null }] });
  const t = threeOf(ctx({ known: knownOf(paid) }));
  assert.equal(payOf(t).state, 'done');
  assert.deepEqual(tileOf(payOf(t)), { word: 'Paid', line: '$200.00' });
  assert.equal(payOf(t).label, 'Paid $200.00, deposit · $250.74 left at the install. Done');
  // part of the deposit paid: still to take, the rest of it «now»
  const part = threeOf(ctx({ known: knownOf({ ...paid, deposit_due_cents: 5000, deposit_requested_cents: 25000 }) }));
  assert.deepEqual([payOf(part).state, payOf(part).line], ['part', '$50.00 now']);
  // a part payment with no deposit asked: as before
  const plain = threeOf(ctx({ known: knownOf({ ...paid, deposit_requested_cents: null, deposit_due_cents: null }) }));
  assert.deepEqual([payOf(plain).state, payOf(plain).line], ['part', '$250.74 left']);
});

test('a carried bill (an installation of the sold job): Get paid on the whole balance, no deposit words (the Architect on #120)', async () => {
  const { tileOf } = await import('./three.js');
  const sold = issued({ visit_id: 5, total_cents: 80000, balance_cents: 60000, payment_status: 'partly_paid', deposit_requested_cents: 20000, deposit_due_cents: 0,
    payments: [{ kind: 'payment', amount_cents: 20000, method: 'cash', received_at: '2026-11-24T18:52:00.000Z', voided_at: null }] });
  const install = threeOf(ctx({ visit: visit({ id: 9, visit_kind: 'installation' }), known: knownOf(sold) }));
  assert.deepEqual([payOf(install).state, payOf(install).line], ['part', '$600.00 left']);
  const own = threeOf(ctx({ visit: visit({ id: 5 }), known: knownOf(sold) }));
  assert.deepEqual(tileOf(payOf(own)), { word: 'Paid', line: '$200.00' });
  // not paid at the sale: no «$200.00 now» on the install
  const unpaid = { ...sold, balance_cents: 80000, payment_status: 'unpaid', payments: [], deposit_due_cents: 20000 };
  assert.equal(payOf(threeOf(ctx({ visit: visit({ id: 9 }), known: knownOf(unpaid) }))).line, '$800.00');
});

test('the sale\'s draft an installation carries (be#353): no «Change», a press makes it final', () => {
  const carried = draft({ visit_id: 13, can_edit_lines: false, can_change_tax: false, can_request_deposit: false });
  const known = knownOf(carried);
  const three = threeOf(ctx({ visit: visit({ id: 24, visit_kind: 'installation' }), known }));
  assert.equal(three.row.change, false);
  assert.deepEqual(['sign', 'pay', 'send'].map((key) => pressOf(three, key, known)), ['issue', 'issue', 'issue']);
  // one thing to change is enough; an older server says nothing — as before
  for (const own of [{ can_edit_lines: true }, { can_edit_lines: false, can_change_tax: true }, { can_edit_lines: false, can_request_deposit: true }, {}]) {
    assert.equal(threeOf(ctx({ known: knownOf(draft(own)) })).row.change, true, JSON.stringify(own));
  }
});

test('Get paid on a draft: the total less the job\'s deposit its issue takes (DEP5)', () => {
  const line = (bill) => threeOf(ctx({ known: knownOf(bill) })).buttons.find((b) => b.key === 'pay').line;
  const sale = { total_cents: 60000, balance_cents: 60000 };
  assert.equal(line(draft({ ...sale, deposits_to_apply: [{ payment_id: 1, cents: 10000 }], deposits_to_apply_cents: 10000 })), '$500.00');
  // none, not said (an older server), the deposit covers all
  for (const cents of [0, null, undefined]) assert.equal(line(draft({ ...sale, deposits_to_apply_cents: cents })), '$600.00');
  assert.equal(line(draft({ ...sale, deposits_to_apply_cents: 60000 })), '$0.00');
  // «Add deposit» on the bill: what is asked now, as before
  assert.equal(line(draft({ ...sale, deposits_to_apply_cents: 10000, deposit_requested_cents: 20000, deposit_due_cents: 20000 })), '$200.00 now');
  // an issued bill has it in its balance: never twice
  assert.equal(line(issued({ total_cents: 60000, balance_cents: 50000, deposits_applied_cents: 10000, deposits_to_apply_cents: null })), '$500.00');
});

test('a visit with a deposit: no Get signature, the order goes on without it; one taken already stays (QA Q4)', () => {
  const ids = (t) => t.buttons.map((b) => b.key).join(' ');
  const asked = { visit_id: 7, deposit_requested_cents: 20000, deposit_due_cents: 20000 };
  assert.equal(ids(threeOf(ctx({ known: knownOf(draft(asked)) }))), 'pay send');
  const done = closed({ outcome: 'deposit' });
  const after = threeOf(ctx({ visit: done, known: knownOf(issued(asked)), ack: { status: 'ok', signed: false } }));
  assert.equal(ids(after), 'pay send');
  assert.equal(after.lit, 'pay', 'the next step, not a signature that is not there');
  // required: it does not hold the visit either
  const steps = [{ key: 'signs', mode: 'required' }, { key: 'collect', mode: 'optional' }, { key: 'give', mode: 'optional' }];
  assert.equal(ids(threeOf(ctx({ visit: { ...done, steps }, known: knownOf(issued(asked)) }))), 'pay send');
  const signed = { status: 'ok', signed: true, name: 'Test Customer', at: '2026-11-24T15:27:00Z' };
  assert.equal(ids(threeOf(ctx({ visit: done, known: knownOf(issued(asked)), ack: signed }))), 'sign pay send');
  // the installation takes it
  assert.equal(ids(threeOf(ctx({ visit: visit({ id: 9, visit_kind: 'installation' }), known: knownOf(issued(asked)) }))), 'sign pay send');
});
