// The three buttons of a visit's bill (T3, design-mockups/tech-bill-plain README «Для Фулстека»,
// shots d0, d1, d3, d7): Get signature · Get paid · Send the bill, in any order, before Finish
// too. The first of them makes the bill final (POST …/bill/issue — the word «issue» is not on the
// screen); until then the lines change by «Change» on the bill's row. Without React Native
// (three.test.mjs runs it on node).
//
// On the screen always one order: Get signature · Get paid · Send the bill (the lead 25.11, after
// QA: NY and NJ showed them in different orders, against the Visit steps page). The modes and the
// company's order come with the visit (visit.steps, VS-BE2: [{ key, mode }], mode required |
// optional | off): signs → Get signature, collect → Get paid, give → Send the bill; the company's
// order decides only which one is orange next (the Architect, QUEUE «SO»). Give required comes last
// there: the signature's and the payment's screens give the copy first (d2-ny, d5). Signs or collect off — no button; give off — Send the bill stays, calm. No
// steps (an older server) — signature, payment, sending, all optional.
// Issue off (the office makes the bill final): the three are not there until the office has
// issued it, then only Get paid, plain (the Architect, QUEUE «T3-СЕРВЕР» п. 4).
//
// threeOf(ctx) → null (nothing of the bill here: a helper, an old task, no money permission,
// cancelled, closed without work) |
//   { kind: 'nobill', title, line } — closed with no bill on this visit (a recall, Deposit taken) |
//   { kind: 'three', row, buttons, lit, allDone, empty }
//     row: the bill's row { title, line, change } (change: «Change» opens the lines) or null;
//     buttons: [{ key: 'sign' | 'pay' | 'send', title, line, state: 'todo' | 'done' | 'part' |
//                 'wait' | 'unknown', lit, icon, required, label (VoiceOver) }] sign · pay · send;
//     lit: the key of the orange one — after Finish litOf(), before Finish none (the orange
//          button then is On my way / Finish);
//     allDone: every button there is done (the visit's foot offers the next visit);
//     empty: a draft with nothing to charge for — every press opens «Change».
//
// ctx: { visit, known (bill/model knownOf, or { status: 'loading' | 'unknown' }), ack ({ status:
//   'loading' | 'unknown' | 'ok', signed, name, at, parts } — GET …/acknowledgment, or a signature
//   still on this phone: { status: 'ok', signed: true, pending: true }), money (takes_payments),
//   deposits (the job's open deposits in cents, for Deposit taken), now ({ date, minutes }) }
import { canBill, toApplyOf, usd } from './model.js';
import { clock, closedMoment, momentWall, stateOf } from '../myDay/model.js';
import { dueOf } from '../pay/model.js';
import { signsLater } from './deposit.js';
import { SKIPS, canSkip, skippedLabel, skippedLine, skippedOf } from '../steps/skip.js';

export const THREE_KEYS = { sign: 'signs', pay: 'collect', send: 'give' };
const DEFAULT_ORDER = ['sign', 'pay', 'send'];
const PAID = ['paid', 'overpaid', 'no_charge'];
const ICONS = { sign: 'pen', pay: 'money', send: 'mail' };

// The three with their modes, always sign · pay · send: { list: [{ key, mode }], issue: its mode,
// next: the keys in the company's order — which one is orange next (litOf) }
export function orderOf(visit) {
  const steps = visit && Array.isArray(visit.steps) ? visit.steps : null;
  if (!steps) return { list: DEFAULT_ORDER.map((key) => ({ key, mode: 'optional' })), issue: 'optional', next: DEFAULT_ORDER.slice() };
  const modeOf = (k) => { const s = steps.find((x) => x && x.key === k); return s && s.mode ? s.mode : 'optional'; };
  const at = (key) => {
    const i = steps.findIndex((x) => x && x.key === THREE_KEYS[key]);
    // give required last, whatever its place (its copy goes with the signature or the payment)
    if (key === 'send' && modeOf('give') === 'required') return 1000;
    return i < 0 ? 100 + DEFAULT_ORDER.indexOf(key) : i;
  };
  const list = DEFAULT_ORDER.map((key) => ({ key, mode: modeOf(THREE_KEYS[key]) }))
    .filter((s) => s.key === 'send' || s.mode !== 'off');
  const next = list.map((x) => x.key).sort((a, b) => at(a) - at(b));
  return { list, issue: modeOf('issue'), next };
}

// The orange one: the first not done in the company's order (next: keys, orderOf). Send the bill: never when give is off; when
// give is required only once the signature is done or not there (until then the signature's or the
// payment's screen gives the copy) — the Architect, «SO»
// A skipped step counts as finished here (VS-APP, design app-skip): not lit, «all done» with it
const finished = (b) => b.state === 'done' || b.state === 'skipped';
function litOf(buttons, next) {
  const sign = buttons.find((b) => b.key === 'sign');
  const signOpen = !!sign && !finished(sign);
  const rank = (b) => { const i = next.indexOf(b.key); return i < 0 ? 99 : i; };
  return buttons.slice().sort((a, b) => rank(a) - rank(b)).find((b) => {
    if (finished(b)) return false;
    if (b.key !== 'send') return true;
    if (b.mode === 'off') return false;
    return !(b.mode === 'required' && signOpen);
  }) || null;
}

const whenOf = (value, now) => {
  const at = momentWall(value);
  if (!at) return '';
  return now && at.date !== now.date ? '' : clock(at.minutes);
};
const linesOf = (bill) => (bill && Array.isArray(bill.lines) ? bill.lines : []);
const KIND = { diagnostics: 'Diagnostics', repair: 'Repair', installation: 'Installation', recall: 'Recall' };

// The draft's lines in a few words: 'Diagnostics $125.00 + tax', 'Labor $180.00 + 2 more + tax'
export function linesLine(bill) {
  const lines = linesOf(bill);
  if (!lines.length) return 'Nothing to charge for yet';
  const first = lines[0];
  const amount = Number.isFinite(first.amount_cents) ? ` ${usd(first.amount_cents)}` : '';
  const more = lines.length > 1 ? ` + ${lines.length - 1} more` : '';
  const tax = Number(bill.tax_cents) > 0 ? ' + tax' : '';
  return `${first.name || 'Line'}${amount}${more}${tax}`;
}

// After Finish, the way on to the next visit («Next: …» / «Back to My day», steps.js nextButtonOf)
// under the three: no bill here, every one done — or nothing to charge for (QA 25.11: a repair with
// nothing on the bill closed with neither an orange button nor Next; «Change» still adds the work)
export const threeOffersNext = (three) => !!three && (three.kind === 'nobill' || !!three.allDone || !!three.empty);

// The bill's row over the three (d0, d1, d3, d7): title and line (VoiceOver, older screens), and
// the calm row's parts (design-mockups/app-calm p2): head — the small caps over it ('Bill',
// 'Bill NY-1048'), amount — the sum in bold or null, text — the grey words beside it
// «Change» on a draft only when there is something to change: the server says no to all three on a
// draft an installation only carries (the sale's bill nobody made final, be#353) — the row opens it then
const changes = (bill) => bill.can_edit_lines !== false || bill.can_change_tax === true || bill.can_request_deposit === true;
export function billRow(known, { issueOff = false } = {}) {
  const status = known ? known.status : 'loading';
  const bill = known ? known.bill : null;
  const row = (title, line, change, head = 'Bill', amount = null, text = line) => ({ title, line, change, head, amount, text });
  if (status === 'loading') return row('Bill', 'Loading…', false);
  if (status === 'unknown') return row('Bill', 'Needs connection', false);
  if (status === 'issued' && bill) {
    const label = bill.label || `#${bill.bill_number}`;
    if (PAID.includes(bill.payment_status)) return row(`Bill ${label} · Paid`, `${usd(bill.total_cents)} · final`, false, `Bill ${label}`, usd(bill.total_cents), 'Paid · final');
    return row(`Bill ${label} · ${usd(bill.total_cents)}`, 'Final · the office can correct it', false, `Bill ${label}`, usd(bill.total_cents));
  }
  if (issueOff) return row('Bill', 'The office makes it final', false);
  if (status === 'draft' && bill) return row(`Bill · ${usd(bill.total_cents)}`, linesLine(bill), changes(bill), 'Bill', usd(bill.total_cents));
  return row('Bill', 'Nothing to charge for yet', true);
}

function signButton(ack, issued, now) {
  if (ack && ack.status === 'ok' && ack.signed) {
    const at = ack.at ? whenOf(ack.at, now) : '';
    const parts = ack.parts === 'returned' ? ' · parts returned' : ack.parts === 'waived' ? ' · parts given up' : '';
    if (ack.pending) return { state: 'done', title: at ? `Signed ${at}` : 'Signed', line: 'Waiting for signal — it sends by itself', warn: true, at };
    return { state: 'done', title: at ? `Signed ${at}` : 'Signed', line: `${ack.name || ''}${parts}` || null, at };
  }
  if (issued && ack && ack.status === 'unknown') return { state: 'unknown', title: 'Get signature', line: 'Needs connection' };
  return { state: 'todo', title: 'Get signature', line: null };
}

// DP-APP1 (design-mockups/deposit a1, a4): a deposit asked on the bill — «$200.00 now» under Get
// paid while it waits; paid — Get paid is done for this visit («✓ Paid $200.00»), the rest is
// taken at the install
// — only on the visit whose bill it is (an installation carrying the sold bill: the whole rest)
const depositDue = (bill) => (bill && Number.isFinite(bill.deposit_due_cents) ? bill.deposit_due_cents : null);
const depositAsked = (bill) => !!bill && Number.isFinite(bill.deposit_requested_cents);
const ownOf = (bill, visit) => !bill || bill.visit_id === null || bill.visit_id === undefined || !visit || visit.id === undefined
  || Number(bill.visit_id) === Number(visit.id);

function payButton(raw, issuedRaw, empty, own = true) {
  // a carried bill: no deposit words — Get paid on the whole balance, as any bill
  const strip = (b) => (b && !own ? { ...b, deposit_requested_cents: null, deposit_due_cents: null } : b);
  const bill = strip(raw);
  const issued = strip(issuedRaw);
  if (empty) return { state: 'wait', title: 'Get paid', line: 'Add the work first' };
  if (!bill) return { state: 'todo', title: 'Get paid', line: null };
  const now = depositDue(bill) > 0 ? `${usd(depositDue(bill))} now` : null;
  if (!issued) return { state: 'todo', title: 'Get paid', line: now || (Number.isFinite(bill.total_cents) ? usd(Math.max(0, bill.total_cents - toApplyOf(bill))) : null) };
  if (PAID.includes(bill.payment_status)) {
    const paid = (Array.isArray(bill.payments) ? bill.payments : []).filter((p) => p && p.kind === 'payment' && !p.voided_at);
    const last = paid[paid.length - 1];
    if (bill.payment_status === 'no_charge') return { state: 'done', title: 'Nothing to pay', line: null };
    const sum = paid.reduce((s, p) => s + (Number(p.amount_cents) || 0), 0);
    const method = last && last.method ? ` ${last.method}` : '';
    const at = last ? momentWall(last.received_at) : null;
    const where = last && ['cash', 'check'].includes(last.method) ? 'with you, turn it in' : 'with the office';
    return { state: 'done', title: `Paid ${usd(sum || bill.total_cents)}${paid.length === 1 ? method : ''}`, line: [at ? clock(at.minutes) : null, where].filter(Boolean).join(' · '), at: at ? clock(at.minutes) : '' };
  }
  if (bill.payment_status === 'partly_paid') {
    const paidSum = (Array.isArray(bill.payments) ? bill.payments : []).filter((p) => p && p.kind === 'payment' && !p.voided_at)
      .reduce((s, p) => s + (Number(p.amount_cents) || 0), 0);
    if (depositAsked(bill) && depositDue(bill) === 0) {
      return { state: 'done', title: `Paid ${usd(paidSum)}`, line: `deposit · ${usd(dueOf(bill))} left at the install`, deposit: true, amount: usd(paidSum) };
    }
    return { state: 'part', title: `Paid ${usd(paidSum)}`, line: now || `${usd(dueOf(bill))} left` };
  }
  return { state: 'todo', title: 'Get paid', line: now || usd(dueOf(bill)) };
}

function sendButton(issued, giveRequired, now) {
  if (issued && issued.delivered_at) {
    const at = whenOf(issued.delivered_at, now);
    if (issued.delivered_via === 'email' && issued.delivered_to) return { state: 'done', title: `Sent to ${issued.delivered_to}`, line: [at, 'PDF'].filter(Boolean).join(' · '), at };
    if (issued.delivered_via === 'handed') return { state: 'done', title: 'Printed copy handed', line: at || null, at };
    return { state: 'done', title: 'Shared as PDF', line: at || null, at };
  }
  return { state: 'todo', title: 'Send the bill', line: giveRequired ? 'Email, share or print' : 'Email, share, print or show' };
}

const LABELS = {
  sign: (b) => (b.state === 'done' ? `${b.title}${b.line ? ` by ${b.line}` : ''}. Done. Opens the signature` : 'Get signature'),
  pay: (b) => (b.state === 'done' ? `${b.title}${b.line ? `${b.deposit ? ',' : ' at'} ${b.line}` : ''}. Done` : `${b.title}${b.line ? `, ${b.line}` : ''}`),
  send: (b) => (b.state === 'done' ? `${b.title}${b.line ? `, ${b.line}` : ''}. Done` : 'Send the bill, by email, share or print'),
};

export function threeOf(ctx) {
  if (!ctx || !ctx.visit || !ctx.money || !canBill(ctx.visit)) return null;
  const { visit, known, ack, now } = ctx;
  const closed = stateOf(visit) === 'closed';
  // no bill on this visit: a recall (always free) — nothing before Finish, a green line after;
  // closed as Deposit taken — the green line with the job's deposit. Only while no bill is issued:
  // a bill the office issued there (the Architect on #96) has the three as usual — the money can
  // be taken, as the Pay tile on main lets it
  const kind = visit.visit_kind;
  const issuedHere = !!known && known.status === 'issued' && !!known.bill;
  if (!issuedHere && (kind === 'recall' || (closed && visit.outcome === 'deposit'))) {
    if (!closed) return null;
    const deposit = visit.outcome === 'deposit' && Number(ctx.deposits) > 0 ? `Deposit ${usd(ctx.deposits)} on the job` : null;
    // the time in the line itself (the Designer on #98): the bar's own «Finished at …» box is gone then
    const at = closedMoment(visit);
    return { kind: 'nobill', title: `Finished${at ? ` ${clock(at.minutes)}` : ''} · no bill`, line: deposit };
  }
  const bill = known && known.bill ? known.bill : null;
  const { list: all, issue, next } = orderOf(visit);
  const issueOff = issue === 'off';
  // a visit with a deposit: the signature waits for the installation — one taken already stays
  const signed = !!ack && ack.status === 'ok' && !!ack.signed;
  const list = signsLater(bill, visit) && !signed ? all.filter((s) => s.key !== 'sign') : all;
  const issued = bill && known.status === 'issued' ? bill : null;
  const row = billRow(known, { issueOff });
  // Issue off: nothing before the office makes the bill final; then Get paid alone, plain
  const shown = issueOff ? (issued ? list.filter((s) => s.key === 'pay') : []) : list;
  // nothing to charge for: no bill yet (none), or a draft without lines
  const empty = !issued && !!known && (known.status === 'none' || (!!bill && bill.status === 'draft' && linesOf(bill).length === 0));
  const give = list.find((s) => s.key === 'send');
  const buttons = shown.map((s) => {
    const b = s.key === 'sign' ? signButton(ack, issued, now)
      : s.key === 'pay' ? payButton(bill, issued, empty, ownOf(bill, visit))
        : sendButton(issued, !!give && give.mode === 'required', now);
    // skipped (visit.steps[].skipped) and not done since: grey, still opens its action — done wins
    const skipped = b.state !== 'done' && b.state !== 'part' ? skippedOf(visit, THREE_KEYS[s.key]) : null;
    const shownAs = skipped ? { state: 'skipped', title: SKIPS[THREE_KEYS[s.key]].skipped, line: skippedLine(skipped), skipped } : b;
    return { key: s.key, icon: skipped ? 'skipc' : ICONS[s.key], mode: s.mode, required: s.mode === 'required', lit: false, ...shownAs };
  });
  const open = (b) => !finished(b);
  // nothing to charge for yet (an empty bill): the three are calm, none lit — so no Skip under one
  // either; «Change» on the bill's row is what to do (the Designer on #102)
  const litOne = closed && !issueOff && !empty ? litOf(buttons, next) : null;
  if (litOne) litOne.lit = true;
  for (const b of buttons) b.label = b.state === 'skipped' ? skippedLabel(THREE_KEYS[b.key], b.skipped) : LABELS[b.key](b);
  // the quiet link under the orange one, when its step may be skipped (only one on the screen)
  const skipKey = litOne ? THREE_KEYS[litOne.key] : null;
  return {
    kind: 'three',
    row,
    buttons,
    lit: litOne ? litOne.key : null,
    skip: skipKey && canSkip(visit, skipKey) ? { key: skipKey, words: SKIPS[skipKey].link } : null,
    // done: every one there — Send the bill with give off is a service, not a step
    allDone: buttons.length > 0 && buttons.every((b) => !open(b) || (b.key === 'send' && b.mode === 'off')),
    empty,
    issueOff,
    kindWord: KIND[kind] || 'Visit',
  };
}

// What a press does first (VisitScreen): 'change' — the lines (an empty draft, no bill yet);
// 'issue' — make the bill final, then open the button's screen; 'open' — the screen straight away
export function pressOf(three, key, known) {
  if (!three || three.kind !== 'three') return null;
  const button = three.buttons.find((b) => b.key === key);
  if (!button) return null;
  if (button.state === 'done') return 'open';
  const status = known ? known.status : 'loading';
  if (three.empty || status === 'none') return 'change';
  if (status === 'draft') return 'issue';
  return 'open';
}

// The words under the three when a press did not go through (README «Тексты всех состояний»):
// failed: bill/model billError() of the issue; offline — its own words
export function issueFailText(failed) {
  if (!failed) return null;
  if (failed.kind === 'offline') return 'No signal: the bill can’t be made final now. Try again when you have signal.';
  return `The bill can’t be made final: ${String(failed.text || '').replace(/[.\s]*$/, '')}.`;
}
// Busy words on the pressed button
export const BUSY_WORDS = { sign: 'Saving…', pay: 'Recording…', send: 'Sending…' };

// A tile of the row in the visit's foot (design-mockups/app-dock README «Плитка»: the word 15 pt and
// a line 13 pt, both one line in 114 pt): { word, line } of a button of threeOf; busy — its press in
// flight. Who signed, how it was paid, where it went, why skipped — on the press, not here.
const TILE_WORDS = { sign: ['Signature', 'Signed', 'Not signed'], pay: ['Get paid', 'Paid', 'Not paid'], send: ['Send bill', 'Sent', 'Not sent'] };
export function tileOf(b, busy = false) {
  const [todo, done, skipped] = TILE_WORDS[b.key];
  if (busy) return { word: BUSY_WORDS[b.key], line: null };
  if (b.state === 'skipped') return { word: skipped, line: 'skipped' };
  if (b.state === 'done') {
    if (b.key === 'pay' && b.title === 'Nothing to pay') return { word: 'No charge', line: null };
    if (b.key === 'pay' && b.deposit) return { word: done, line: b.amount };
    if (b.warn) return { word: done, line: 'waiting' };
    return { word: done, line: b.at || null };
  }
  if (b.state === 'unknown') return { word: todo, line: 'No signal' };
  if (b.key === 'pay') return { word: todo, line: b.state === 'wait' ? 'Add work' : b.line || null };
  // the orange one of an Optional step says so on the tile (design app-dock m6)
  return { word: todo, line: b.lit ? (b.mode === 'optional' ? 'next · optional' : 'next') : null };
}
