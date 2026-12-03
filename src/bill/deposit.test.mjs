import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carriedOf, carriedPaidLine, depositOf, dueTyped, ownFinal, paidLineOf, payDeposit, requestBody, requestError, restLine, sheetOf, signsLater, takeLabel } from './deposit.js';
import { barOf } from '../myDay/actions.js';

// The README's example: $450.74, a deposit of $200.00 cash at 1:52 PM, $250.74 left
const draft = (o = {}) => ({ status: 'draft', total_cents: 45074, deposits_applied_cents: 0, balance_cents: 45074, paid_cents: 0, payments: [],
  deposit_requested_cents: null, deposit_due_cents: null, can_request_deposit: true, prices_visible: true, ...o });
const cash = { kind: 'payment', amount_cents: 20000, method: 'cash', received_at: '2026-12-01T18:52:00.000Z', voided_at: null };
const issuedPaid = (o = {}) => draft({ status: 'issued', label: 'NY-1062', payment_status: 'partly_paid', paid_cents: 20000, balance_cents: 25074,
  payments: [cash], deposit_requested_cents: 20000, deposit_due_cents: 0, ...o });

test('no request: «+ Add deposit» only with the switch and takes_payments (a2)', () => {
  assert.deepEqual(depositOf(draft()), { mode: 'add' });
  assert.equal(depositOf(draft(), { money: false }), null);
  assert.equal(depositOf(draft({ can_request_deposit: false })), null);
  assert.equal(depositOf(draft({ can_request_deposit: undefined })), null, 'an older server: nothing');
  assert.equal(depositOf(draft({ prices_visible: false })), null);
  assert.equal(depositOf(draft({ status: 'void' })), null);
  assert.equal(depositOf(draft({ total_cents: 0, balance_cents: 0 })), null, 'nothing to charge for');
  assert.equal(depositOf(issuedPaid({ deposit_requested_cents: null, deposit_due_cents: null, payment_status: 'paid', balance_cents: 0 })), null);
  // a part paid, nothing asked: Add deposit with what came in and what is left
  assert.deepEqual(depositOf(issuedPaid({ deposit_requested_cents: null, deposit_due_cents: null })), { mode: 'add', paid: 20000, left: 25074 });
});

test('requested, not paid: «Deposit due now», the rest, Change (a1)', () => {
  const d = depositOf(draft({ deposit_requested_cents: 20000, deposit_due_cents: 20000 }));
  assert.deepEqual(d, { mode: 'due', due: 20000, rest: 25074, change: true, requested: 20000 });
  assert.equal(takeLabel(d), 'Take deposit $200.00');
  // the office set it: a technician without takes_payments sees it, no Change
  assert.equal(depositOf(draft({ deposit_requested_cents: 20000, deposit_due_cents: 20000 }), { money: false }).change, false);
  // the switch went off since: still shown (the server keeps the request), no Change
  assert.equal(depositOf(draft({ deposit_requested_cents: 20000, deposit_due_cents: 20000, can_request_deposit: false })).change, false);
});

test('paid: «Deposit paid · cash 1:52 PM», what is left; paid in full — nothing of the deposit (a4)', () => {
  const d = depositOf(issuedPaid());
  assert.equal(d.mode, 'paid');
  assert.deepEqual([d.paid, d.left, d.paidLine], [20000, 25074, 'Deposit paid · cash 1:52 PM']);
  assert.equal(depositOf(issuedPaid({ payment_status: 'paid', balance_cents: 0, paid_cents: 45074 })), null);
  // part of it paid: still due
  assert.equal(depositOf(issuedPaid({ paid_cents: 5000, deposit_due_cents: 15000, balance_cents: 40074 })).mode, 'due');
  // no paid_cents from the server: the live payments count
  assert.equal(depositOf(issuedPaid({ paid_cents: undefined })).paid, 20000);
  assert.equal(paidLineOf({ payments: [] }), 'Deposit paid');
});

test('the sheet: 25 % / 50 % of the total, half up; the max; the body counts what is paid (a2)', () => {
  const s = sheetOf(draft());
  assert.deepEqual(s.percents.map((p) => [p.label, p.sub, p.off]), [['25%', '$112.69', false], ['50%', '$225.37', false]]);
  assert.deepEqual([s.max, s.typed, s.again], [45074, '', false]);
  assert.deepEqual(dueTyped('200', s), { cents: 20000, error: null });
  assert.equal(dueTyped('0', s).error, 'Type the amount: dollars and cents, like 200.00.');
  assert.equal(dueTyped('500', s).error, 'At most $450.74: what is left on the bill.');
  assert.deepEqual(requestBody(20000, s), { amount_cents: 20000 });
  assert.deepEqual(requestBody(null, s), { amount_cents: null });
  const r = restLine(s, draft(), 20000);
  assert.equal(`${r.lead} ${r.rest} ${r.tail}`, 'The customer pays this now. The rest, $250.74, is paid when the job is done.');
  // again (Change): the due in the field; with $50 paid the request is typed + paid, the max less it
  const again = sheetOf(issuedPaid({ paid_cents: 5000, deposit_due_cents: 15000, balance_cents: 40074 }));
  assert.deepEqual([again.typed, again.again, again.max], ['150.00', true, 40074]);
  assert.deepEqual(requestBody(15000, again), { amount_cents: 20000 });
  assert.equal(sheetOf(draft({ deposits_applied_cents: 30000, balance_cents: 15074 })).percents[1].off, true, '50 % over what is left');
});

test('Get paid takes the deposit, never more than the balance (a3)', () => {
  assert.equal(payDeposit(draft({ deposit_due_cents: 20000 }), 45074), 20000);
  assert.equal(payDeposit(draft({ deposit_due_cents: 0 }), 45074), null);
  assert.equal(payDeposit(draft(), 45074), null);
  assert.equal(payDeposit(draft({ deposit_due_cents: 50000 }), 45074), 45074);
});

test('the refusals in words', () => {
  assert.equal(requestError({}).kind, 'offline');
  assert.equal(requestError({ response: { status: 400, data: { code: 'deposit_too_big', max_cents: 25074 } } }).text, 'At most $250.74: what is left on the bill.');
  assert.equal(requestError({ response: { status: 409, data: { code: 'deposits_off' } } }, { company: 'SEMIX CORP' }).text,
    'Deposits are off for SEMIX CORP. An admin turns them on in Company profile.');
  assert.equal(requestError({ response: { status: 404, data: {} } }).kind, 'gone');
  assert.equal(requestError({ response: { status: 500, data: {} } }).kind, 'failed');
});

test('an installation carrying the bill sold with a deposit (be#313): no deposit there, the whole rest (the Architect on #120)', () => {
  // $800 sold on visit 5 with $200 asked; the install is visit 9
  const sold = (o = {}) => draft({ status: 'issued', visit_id: 5, total_cents: 80000, balance_cents: 80000, payment_status: 'unpaid',
    deposit_requested_cents: 20000, deposit_due_cents: 20000, ...o });
  // not paid at the sale: on the install no «Take deposit», Get paid takes all $800
  assert.equal(depositOf(sold(), { visitId: 9 }), null);
  assert.equal(payDeposit(sold(), 80000, 9), null);
  // on its own visit as before
  assert.equal(depositOf(sold(), { visitId: 5 }).mode, 'due');
  assert.equal(payDeposit(sold(), 80000, '5'), 20000, 'a route id as text is the same visit');
  // paid at the sale: no «Deposit paid… Left at the install» on the install itself
  const paid = sold({ payment_status: 'partly_paid', paid_cents: 20000, balance_cents: 60000, deposit_due_cents: 0, payments: [cash] });
  assert.equal(depositOf(paid, { visitId: 9 }), null);
  assert.equal(depositOf(paid, { visitId: 5 }).mode, 'paid');
  // no visit known (an older caller) or no visit_id on the bill: as before
  assert.equal(depositOf(paid).mode, 'paid');
  assert.equal(depositOf({ ...paid, visit_id: undefined }, { visitId: 9 }).mode, 'paid');
});

test('deposit_too_big says the limit for «now»: max_cents less what is paid', () => {
  const e = { response: { status: 400, data: { code: 'deposit_too_big', max_cents: 45074 } } };
  assert.equal(requestError(e, { paid: 20000 }).text, 'At most $250.74: what is left on the bill.');
});

test('a draft paid down to nothing with a deposit asked: nothing of the deposit, no «Left $0.00» (the Teamlead on #120)', () => {
  // the request is there, the payments cover the whole draft: due 0, balance 0 — not «paid» with left 0
  const b = draft({ deposit_requested_cents: 20000, deposit_due_cents: 0, paid_cents: 45074, balance_cents: 0,
    payments: [{ ...cash, amount_cents: 45074 }] });
  assert.equal(depositOf(b), null);
  // one cent left: the paid rows, left 1 cent
  const d = depositOf({ ...b, balance_cents: 1, paid_cents: 45073 });
  assert.deepEqual([d.mode, d.paid, d.left], ['paid', 45073, 1]);
});

test('the sheet: a percent equal to the limit is on, one cent over it is off (the Teamlead on #120)', () => {
  // a total where 50 % is the limit to the cent: $400.00 total, $200.00 paid
  const at = sheetOf(draft({ total_cents: 40000, balance_cents: 20000, paid_cents: 20000, payments: [{ ...cash, amount_cents: 20000 }] }));
  assert.equal(at.max, 20000);
  const p50 = at.percents.find((p) => p.key === 'p50');
  assert.equal(p50.cents, 20000);
  assert.equal(p50.off, false, 'equal to the limit: on');
  const over = sheetOf(draft({ total_cents: 40000, balance_cents: 19999, paid_cents: 20001, payments: [{ ...cash, amount_cents: 20001 }] }));
  assert.equal(over.percents.find((p) => p.key === 'p50').off, true, 'a cent over the limit: off');
});

// DP-APP2: the installation (visit 24) carrying NY-1062 of the sale visit (13, Nov 26 in New York)
const sold = (o = {}) => issuedPaid({ visit_id: 13, ...o });
const JOB = [{ id: 12, scheduled_start: '2026-11-24 10:00:00' }, { id: 13, scheduled_start: '2026-11-26 21:30:00' }, { id: 24, scheduled_start: '2026-12-01 14:00:00' }];

test('carriedOf: the installation shows the sold bill — paid, left to pay, sold when (DP-APP2)', () => {
  assert.deepEqual(carriedOf(sold(), 24, JOB), {
    mode: 'carried', paid: 20000, paidLine: 'Paid · cash Dec 1', left: 25074,
    soldLine: 'Sold on Nov 26. Take the rest when the job is done.',
  });
  // the visit's own bill, no visit known, a draft, prices hidden, no bill: not carried
  assert.equal(carriedOf(sold(), 13, JOB), null);
  assert.equal(carriedOf(sold(), null, JOB), null);
  assert.equal(carriedOf(sold({ visit_id: null }), 24, JOB), null);
  assert.equal(carriedOf(sold({ status: 'draft' }), 24, JOB), null);
  assert.equal(carriedOf(sold({ status: 'void' }), 24, JOB), null);
  assert.equal(carriedOf(sold({ prices_visible: false }), 24, JOB), null);
  assert.equal(carriedOf(null, 24, JOB), null);
  // the ids as strings still match (ownBill compares numbers)
  assert.equal(carriedOf(sold({ visit_id: '24' }), 24, JOB), null);
});

test('carriedOf: the day of the sale — the sale visit\'s New York day, not the issue time; not known — «Sold earlier»', () => {
  // issued after midnight UTC of Nov 27 — still the Nov 26 visit
  assert.equal(carriedOf(sold({ issued_at: '2026-11-27T02:40:00.000Z' }), 24, JOB).soldLine, 'Sold on Nov 26. Take the rest when the job is done.');
  assert.equal(carriedOf(sold({ visit_id: '13' }), 24, JOB).soldLine, 'Sold on Nov 26. Take the rest when the job is done.');
  assert.equal(carriedOf(sold(), 24, []).soldLine, 'Sold earlier. Take the rest when the job is done.');
  assert.equal(carriedOf(sold(), 24, undefined).soldLine, 'Sold earlier. Take the rest when the job is done.');
  assert.equal(carriedOf(sold(), 24, [{ id: 13, scheduled_start: null }]).soldLine, 'Sold earlier. Take the rest when the job is done.');
});

test('carriedOf: a job deposit the bill took has its own row — paid is the payments alone; left is the server\'s balance (the Architect on #127)', () => {
  // DP-BE3b: $100 job deposit applied, $50 cash paid, $45.98 left
  const both = carriedOf(sold({ deposits_applied_cents: 10000, paid_cents: 5000, payments: [{ ...cash, amount_cents: 5000 }], balance_cents: 4598 }), 24, JOB);
  assert.deepEqual([both.paid, both.paidLine, both.left], [5000, 'Paid · cash Dec 1', 4598]);
  // the job deposit alone, no payment: nothing «paid» on the bill, but money came in — «Take the rest…»
  const dep = carriedOf(sold({ deposits_applied_cents: 15000, paid_cents: 0, payments: [], balance_cents: 30074 }), 24, JOB);
  assert.deepEqual([dep.paid, dep.paidLine, dep.left, dep.soldLine], [0, null, 30074, 'Sold on Nov 26. Take the rest when the job is done.']);
  // left is the server's number even when it disagrees with total − applied − paid
  assert.equal(carriedOf(sold({ balance_cents: 999 }), 24, JOB).left, 999);
  // no balance from the server: no «Left» (null), nothing computed
  assert.equal(carriedOf(sold({ balance_cents: undefined }), 24, JOB).left, null);
  assert.equal(carriedOf(sold({ balance_cents: null }), 24, JOB).left, null);
});

test('carriedOf: New York evening — a payment and a sale at 9:30 PM NY on the 26th say Nov 26 (the Architect on #127)', () => {
  const evening = carriedOf(sold({ issued_at: '2026-11-27T02:30:00Z', payments: [{ ...cash, received_at: '2026-11-27T02:30:00Z' }] }), 24,
    [{ id: 13, scheduled_start: '2026-11-26 21:30:00' }]);
  assert.equal(evening.paidLine, 'Paid · cash Nov 26');
  assert.equal(evening.soldLine, 'Sold on Nov 26. Take the rest when the job is done.');
});

test('carriedOf: nothing paid, paid in full, overpaid, one cent left', () => {
  const none = carriedOf(sold({ paid_cents: 0, payments: [], balance_cents: 45074, payment_status: 'unpaid' }), 24, JOB);
  assert.deepEqual([none.paid, none.paidLine, none.left, none.soldLine], [0, null, 45074, 'Sold on Nov 26. Take the payment when the job is done.']);
  const full = carriedOf(sold({ paid_cents: 45074, balance_cents: 0, payment_status: 'paid' }), 24, JOB);
  assert.deepEqual([full.left, full.soldLine], [0, 'Sold on Nov 26, paid in full.']);
  // one cent left is still money to take
  const cent = carriedOf(sold({ paid_cents: 45073, balance_cents: 1 }), 24, JOB);
  assert.deepEqual([cent.left, cent.soldLine], [1, 'Sold on Nov 26. Take the rest when the job is done.']);
  // overpaid: nothing left, never a negative amount
  assert.equal(carriedOf(sold({ balance_cents: -500 }), 24, JOB).left, 0);
  // a deposit still asked on the sold bill does not make it «Deposit due» on the installation
  assert.equal(carriedOf(sold({ deposit_requested_cents: 30000, deposit_due_cents: 10000 }), 24, JOB).mode, 'carried');
  assert.equal(depositOf(sold({ deposit_requested_cents: 30000, deposit_due_cents: 10000 }), { visitId: 24 }), null);
});

test('carriedPaidLine: one live payment — its method and day; more — how many; voided and tips not counted', () => {
  assert.equal(carriedPaidLine(sold()), 'Paid · cash Dec 1');
  assert.equal(carriedPaidLine(sold({ payments: [cash, { ...cash, method: 'check', received_at: '2026-12-02T15:00:00.000Z' }] })), 'Paid · 2 payments');
  assert.equal(carriedPaidLine(sold({ payments: [cash, { ...cash, voided_at: '2026-12-01T19:00:00.000Z' }] })), 'Paid · cash Dec 1');
  assert.equal(carriedPaidLine(sold({ payments: [cash, { ...cash, kind: 'tip' }] })), 'Paid · cash Dec 1');
  assert.equal(carriedPaidLine(sold({ payments: [{ ...cash, method: 'other', method_note: 'Zelle' }] })), 'Paid · Zelle Dec 1');
  assert.equal(carriedPaidLine(sold({ payments: [{ ...cash, received_at: null }] })), 'Paid · cash');
  assert.equal(carriedPaidLine(sold({ payments: [] })), 'Paid');
  // the day of a payment late in the New York evening is its New York day
  assert.equal(carriedPaidLine(sold({ payments: [{ ...cash, received_at: '2026-11-27T02:40:00.000Z' }] })), 'Paid · cash Nov 26');
});

test('ownFinal: only the visit\'s own final bill takes «No access» away (schedule check № 3)', () => {
  const issued = (visit_id) => ({ status: 'issued', bill: { id: 4, visit_id, status: 'issued' } });
  assert.equal(ownFinal(issued(13), 13), true, 'the visit of the sale');
  assert.equal(ownFinal(issued('13'), 13), true, 'the ids as strings still match');
  assert.equal(ownFinal(issued(13), 24), false, 'the installation carries the sale\'s bill');
  assert.equal(ownFinal(issued(null), 24), true, 'whose bill is not said: as before');
  assert.equal(ownFinal({ status: 'issued', bill: null }, 24), true);
  for (const known of [null, { status: 'draft', bill: { visit_id: 24 } }, { status: 'unknown', bill: null }]) assert.equal(ownFinal(known, 24), false);
  // the bar of the installation, nobody home: the server's actions decide
  const now = Date.parse('2026-12-02T16:20:00Z');
  const visit = { id: 24, job_id: 8, role: 'main', status: 'scheduled', visit_kind: 'installation', actions: ['omw', 'finish', 'no_access'], finish_outcomes: ['installation'] };
  assert.equal(barOf(visit, now, { billFinal: ownFinal(issued(13), 24) }).noAccess, true);
  assert.equal(barOf(visit, now, { billFinal: ownFinal(issued(24), 24) }).noAccess, false);
});

test('signsLater: with a deposit the customer signs at the installation (QA Q4)', () => {
  const asked = { visit_id: 13, deposit_requested_cents: 20000 };
  const open = { id: 13, status: 'in_progress', visit_kind: 'diagnostics' };
  assert.equal(signsLater(asked, open), true);
  assert.equal(signsLater({ ...asked, deposit_requested_cents: null }, open), false);
  assert.equal(signsLater(null, open), false);
  // the installation that carries the sold bill: the signature is taken there
  assert.equal(signsLater(asked, { id: 24, status: 'in_progress', visit_kind: 'installation' }), false);
  // closed: by its result — the deposit was asked but the work got done at once
  assert.equal(signsLater(asked, { ...open, status: 'completed', outcome: 'deposit' }), true);
  assert.equal(signsLater(asked, { ...open, status: 'completed', outcome: 'done' }), false);
  assert.equal(signsLater(asked, null), false);
});
