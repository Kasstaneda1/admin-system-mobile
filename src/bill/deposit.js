// «Add deposit» on the visit's bill (DP-APP1; design-mockups/deposit a1–a5, README «Для
// Фулстека»; handoff/ES_CONTRACT.md «ПРОСТОЙ ВАРИАНТ», А п. 2). The bill carries the whole sale;
// the deposit is the part the customer pays now — a request on the bill, not money: the money is
// an ordinary payment of the same bill. The word «deposit» lives only on the screen. Without React
// Native (deposit.test.mjs runs it on node). The server (be#311, routes/scheduler/billDeposit.js):
//   GET …/bill → bill.deposit_requested_cents (the chain's last request, null for none),
//                bill.deposit_due_cents (requested − paid, ≤ the balance, ≥ 0; null for none),
//                bill.can_request_deposit (a draft or an issued bill, the company's deposits on,
//                prices seen);
//   PUT /api/my/visits/:id/bill/deposit { amount_cents | null } — the main technician with
//                takes_payments; 0 < amount ≤ total − deposits_applied; null takes it off;
//                200 { bill, changed }; 409 deposits_off / bill_void; 400 deposit_too_big { max_cents }.
// The request counts the payments in (the server's due = requested − paid): the sheet's field is
// «Due now», so the body is what is typed plus what is paid already.
import { balanceOf, usd } from './model.js';
import { clockAmPm, momentWall, parseWall, stateOf } from '../myDay/model.js';
import { monthDay } from '../myDay/visit.js';
import { methodWord } from '../pay/model.js';
import { moneyError, parseMoney } from '../utils/money.js';

const num = (v) => (Number.isFinite(v) ? v : null);
// The deposit is the business of the visit whose bill it is: an installation carrying the bill sold
// with a deposit (be#313) takes the rest as an ordinary payment — the Architect on #120. visitId:
// the visit on the screen (null: not known — as before)
export function ownBill(bill, visitId) {
  if (!bill || visitId === null || visitId === undefined || bill.visit_id === null || bill.visit_id === undefined) return true;
  return Number(bill.visit_id) === Number(visitId);
}
// The visit's own bill is final (known: what the visit screen knows of GET …/bill): no «No access»,
// no undo of the Finish — the server refuses them (myDay/actions.js barOf billFinal). An installation
// carrying the sold bill is not it: nobody home, the visit closes as no access and the sale stands
// (schedule check № 3, be#352)
export const ownFinal = (known, visitId) => !!known && known.status === 'issued' && ownBill(known.bill, visitId);
// The customer signs that «the work on this bill is done»: on a visit with a deposit it is still ahead,
// so the signature is taken at the installation and not offered here (the lead, QA Q4 2026-12-02).
// Before Finish — a deposit asked on the visit's own bill; after it — closed as «deposit».
export function signsLater(bill, visit) {
  if (!visit) return false;
  if (stateOf(visit) === 'closed') return visit.outcome === 'deposit';
  return !!bill && ownBill(bill, visit.id) && Number.isFinite(bill.deposit_requested_cents);
}
const livePayments = (bill) => (Array.isArray(bill.payments) ? bill.payments : []).filter((p) => p && p.kind === 'payment' && !p.voided_at);
// What came in on the bill: the server's paid_cents, else its live payments
export function paidOf(bill) {
  if (!bill) return 0;
  if (Number.isFinite(bill.paid_cents)) return bill.paid_cents;
  return livePayments(bill).reduce((s, p) => s + (Number(p.amount_cents) || 0), 0);
}
const PAID = ['paid', 'overpaid', 'no_charge'];

// The deposit of the bill as the visit and the bill screen show it, or null (nothing to show):
//   { mode: 'add', paid?, left? } — no request yet: the green «+ Add deposit» under Total (a1/a2);
//        with a part paid already, «Paid $X» and «Left $Y» over it;
//   { mode: 'due', due, rest, change } — «Deposit due now $X», «The rest, $Y, is paid when the
//        job is done.» (a1); change: Change opens the sheet again (Remove there);
//   { mode: 'paid', paid, paidLine, left } — «✓ Deposit paid · cash 1:52 PM $X», «Left · at the
//        install $Y» in plain black (a4, a5).
// bill: GET …/bill's bill; money: the technician takes payments (Add and Change only then).
export function depositOf(bill, { money = true, visitId = null } = {}) {
  if (!bill || bill.prices_visible === false || !['draft', 'issued'].includes(bill.status)) return null;
  if (!ownBill(bill, visitId)) return null;
  const requested = num(bill.deposit_requested_cents);
  const due = num(bill.deposit_due_cents);
  const can = bill.can_request_deposit === true && !!money;
  const balance = balanceOf(bill);
  const settled = bill.status === 'issued' && PAID.includes(bill.payment_status);
  if (requested !== null && due !== null) {
    if (due > 0) return { mode: 'due', due, rest: Math.max(0, balance - due), change: can, requested };
    const paid = paidOf(bill);
    if (paid > 0 && balance > 0 && !settled) return { mode: 'paid', paid, left: balance, paidLine: paidLineOf(bill), requested };
    return null;
  }
  // a part paid already, no deposit asked: what came in and what is left, plainly
  if (can && balance > 0 && !settled) {
    const paid = paidOf(bill);
    return paid > 0 ? { mode: 'add', paid, left: balance } : { mode: 'add' };
  }
  return null;
}
// 'Deposit paid · cash 1:52 PM' — the method and time of the last payment that counts
export function paidLineOf(bill) {
  const last = livePayments(bill).filter((p) => p.received_at).sort((a, b) => String(a.received_at).localeCompare(String(b.received_at))).pop();
  if (!last) return 'Deposit paid';
  const at = momentWall(last.received_at);
  const how = last.method === 'other' ? (last.method_note || 'other') : methodWord(last.method, last.method_note);
  return [`Deposit paid · ${how}`, at ? clockAmPm(at.minutes) : null].filter(Boolean).join(' ');
}

// ---------- the installation carrying the sold bill (DP-APP2) ----------
// An installation of a job sold on site with a deposit (be#313, jobBill.js) has no bill of its own:
// it shows the sold bill (bill.visit_id is the sale's visit) with what came in and what is left —
// the rest is taken now, by this visit's technician (the contract, А п. 2). Not a deposit any more:
// { mode: 'carried', paid, paidLine, left, soldLine } or null (the visit's own bill, a draft, prices
// hidden). The Designer's a4/a5 rows: «✓ Paid · cash Nov 26 $150.00», «Left to pay $45.98» in dark
// amber (money to take now), a grey line «Sold on Nov 26. Take the rest when the job is done.»
// The Architect on #127: paid = the bill's payments (paid_cents) — a job deposit the bill took has
// its own row «Deposits applied −$X» under Total, so Total − applied − paid = left; left = the
// server's balance_cents, never counted here (missing — no «Left» row); words: something came in
// (paid or a job deposit applied) — «Take the rest…»;
// «Sold on» — the New York day of the sale's visit (jobVisits: visit.job_visits, its wall-clock
// scheduled_start; not in the list — «Sold earlier»).
export function carriedOf(bill, visitId, jobVisits = []) {
  if (!bill || visitId === null || visitId === undefined || ownBill(bill, visitId)) return null;
  if (bill.status !== 'issued' || bill.prices_visible === false) return null;
  const applied = Number(bill.deposits_applied_cents) > 0;
  const paid = paidOf(bill);
  const left = Number.isFinite(bill.balance_cents) ? Math.max(0, bill.balance_cents) : null;
  const sale = (Array.isArray(jobVisits) ? jobVisits : []).find((v) => v && Number(v.id) === Number(bill.visit_id));
  const day = sale ? parseWall(sale.scheduled_start) : null;
  const sold = day ? `Sold on ${monthDay(day.date)}` : 'Sold earlier';
  const soldLine = left === 0 ? `${sold}, paid in full.`
    : paid > 0 || applied ? `${sold}. Take the rest when the job is done.` : `${sold}. Take the payment when the job is done.`;
  return { mode: 'carried', paid, paidLine: paid > 0 ? carriedPaidLine(bill) : null, left, soldLine };
}
// 'Paid · cash Nov 26' — one live payment: its method and New York day; more: 'Paid · 2 payments'
export function carriedPaidLine(bill) {
  const live = livePayments(bill);
  if (live.length !== 1) return live.length > 1 ? `Paid · ${live.length} payments` : 'Paid';
  const p = live[0];
  const how = p.method === 'other' ? (p.method_note || 'other') : methodWord(p.method, p.method_note);
  const at = p.received_at ? momentWall(p.received_at) : null;
  return [`Paid · ${how}`, at ? monthDay(at.date) : null].filter(Boolean).join(' ');
}

// ---------- the Deposit sheet (a2) ----------
// → { total, paid, max (cents the field may take), percents: [{ key, label, sub, cents, off }],
//     typed (the field's first text), again (opened by Change: Remove the deposit is there) }
export const PERCENTS = [25, 50];
export function sheetOf(bill) {
  const total = Number(bill && bill.total_cents) || 0;
  const paid = paidOf(bill);
  // what the bill asks for, less what is paid; never more than the balance
  const ask = total - (Number(bill && bill.deposits_applied_cents) || 0) - paid;
  const max = Math.max(0, Math.min(ask, balanceOf(bill || {})));
  const due = num(bill && bill.deposit_due_cents);
  const again = num(bill && bill.deposit_requested_cents) !== null;
  return {
    total,
    paid,
    max,
    again,
    typed: again && due !== null && due > 0 ? (due / 100).toFixed(2) : '',
    // a percent of the bill's total, half up — only fills the field (the server keeps cents)
    percents: PERCENTS.map((p) => {
      const cents = Math.round((total * p) / 100);
      return { key: `p${p}`, label: `${p}%`, sub: usd(cents), cents, off: cents <= 0 || cents > max };
    }),
  };
}
// The typed «Due now» → { cents, error } (error in words, null when it can go)
export function dueTyped(typed, sheet) {
  const cents = parseMoney(typed);
  if (cents === null || cents <= 0) return { cents: null, error: moneyError(typed, 'Type the amount: dollars and cents, like 200.00.') };
  if (cents > sheet.max) return { cents, error: `At most ${usd(sheet.max)}: what is left on the bill.` };
  return { cents, error: null };
}
// The line under the field: 'The customer pays this now. The rest, $250.74, is paid when the job is done.'
export function restLine(sheet, bill, cents) {
  const balance = balanceOf(bill || {});
  if (!Number.isFinite(cents) || cents <= 0 || cents > sheet.max) return { lead: 'The customer pays this now.', rest: null };
  const rest = balance - cents;
  return { lead: 'The customer pays this now.', rest: rest > 0 ? `The rest, ${usd(rest)},` : null, tail: rest > 0 ? 'is paid when the job is done.' : null };
}
// The body of PUT …/bill/deposit: the request counts what is paid already
export const requestBody = (cents, sheet) => ({ amount_cents: cents === null ? null : cents + (sheet ? sheet.paid : 0) });

// The server's refusals in words
// paid: what came in on the bill — the server's max_cents is the request's limit with it, the
// field is «now» (the Architect on #120)
export function requestError(error, { company = null, paid = 0 } = {}) {
  const res = error && error.response;
  if (!res) return { kind: 'offline', text: 'No signal. The deposit is not saved: try again when you have signal.' };
  const data = res.data || {};
  switch (data.code) {
    case 'deposit_too_big': return { kind: 'refused', text: Number.isFinite(data.max_cents) ? `At most ${usd(Math.max(0, data.max_cents - (Number(paid) || 0)))}: what is left on the bill.` : 'More than the bill asks for.' };
    case 'deposits_off': return { kind: 'refused', text: `Deposits are off for ${company || 'the company'}. An admin turns them on in Company profile.`, reload: true };
    case 'bill_void': return { kind: 'refused', text: 'This bill is void. The office makes a new one.', reload: true };
    case 'payments_off': return { kind: 'refused', text: 'Taking money is off for you. Ask the office.', reload: true };
    default: break;
  }
  if (res.status === 404) return { kind: 'gone', text: 'This visit is no longer yours.' };
  if (res.status >= 500 || typeof data.error !== 'string') return { kind: 'failed', text: 'Something went wrong. The deposit is not saved: try again.' };
  return { kind: 'refused', text: data.error };
}

// ---------- the visit (a1, a4) ----------
// The big orange button while the deposit waits: 'Take deposit $200.00'; the words over it
export const takeLabel = (dep) => `Take deposit ${usd(dep.due)}`;
export const TAKE_HINT = 'Take the deposit, then tap Finish.';
export const PAID_HINT = 'Deposit taken. Tap Finish — the office books the install when the parts are in.';
// a5: under the bill after Finish
export const nextWords = (dep) => `The office orders the parts and books the install. That visit takes the same bill and its ${usd(dep.left)}.`;

// ---------- Get paid (a3) ----------
// The deposit to take now, or null: due on the bill and not more than the balance
export function payDeposit(bill, due, visitId = null) {
  if (!ownBill(bill, visitId)) return null;
  const d = num(bill && bill.deposit_due_cents);
  if (d === null || d <= 0 || !Number.isFinite(due) || due <= 0) return null;
  return Math.min(d, due);
}
// The note the server asks of a part payment (note_required): said for the technician
export const DEPOSIT_NOTE = 'Deposit';
export const afterLine = (left) => `After this, ${usd(left)} is left on the bill.`;
// The visit's and the bill's screens read the visit and the bill again while open (the contract,
// А п. 2: as the estimate's screen) — the office's change shows by itself, no push, no toast
export const POLL_MS = 20 * 1000;
