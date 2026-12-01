// What a technician presses on a visit (TECH_APP_MY_DAY_SPEC.md §2 POST /api/my/visits/:id/actions,
// §4; design A3: final-visit-onway, final-finish, final-noaccess), without React Native
// (actions.test.mjs). The server decides what may be pressed (visit.actions) and until when
// an undo holds (visit.undo_until); the app only draws it and says it in words.
//   main technician: omw, finish (an outcome), no_access, undo_omw, undo_finish;
//   helper: omw and undo_omw (their own «On my way», the visit's status does not change).
// No queue without the network: a button waits for the answer; with none, «No connection.
// Try again» sends the same request again (the same client_request_id, written once).
import { clock, clockAmPm, closedMoment, finishLabel, firstName, kindText, momentWall, shortName, stateOf } from './model.js';
import { keepCard } from './visit.js';
import { SKIPS, canSkip, modeOfStep, skippedOf, stepOff } from '../steps/skip.js';

export const UNDO_MINUTES = 15;

// client_request_id: 8 to 64 letters, digits, - or _ (the server's format), new for each press
export function newRequestId(nowMs = Date.now(), random = Math.random) {
  let tail = '';
  while (tail.length < 12) tail += Math.floor(random() * 36 ** 4).toString(36).padStart(4, '0');
  return `app-${Math.max(0, Math.floor(nowMs)).toString(36)}-${tail.slice(0, 12)}`;
}

// ---------- Finish ----------
// «How did it end?», variant B (design-mockups/finish-choice, the lead 2026-11-25): «fixed» on top,
// the rest under NOT FIXED TODAY. group: 'done' (fixed) or 'not' (not fixed today). The hints fit
// one line at 390 pt (≤ 31 characters). The names stay: they are the statuses on the board, the
// My day tags and Primary Data
const CHOICES = {
  done: { title: 'Repaired', hint: 'Fixed and working now', icon: 'checkc', kind: 'done', group: 'done' },
  diagnostics_only: { title: 'Diagnostics only', hint: 'Cause found · no repair planned', icon: 'search', kind: 'diagnostics', group: 'not' },
  deposit: { title: 'Deposit taken', hint: 'Part ordered · deposit paid', icon: 'money', kind: 'deposit', group: 'not' },
  installation: { title: 'Installation done', hint: 'New unit is in and working', icon: 'install', kind: 'installation', group: 'done' },
  recall: { title: 'Recall checked', hint: 'The earlier work was checked', icon: 'replay', kind: 'recall', group: 'done' },
  // D3 (VISIT_DIAGNOSIS_DESIGN.md §5): the technician could not price it on site, the office
  // will — the finish makes or finds the job's estimate (the server's), with the part if named
  estimate_needed: { title: 'Estimate needed', hint: 'The office will price it', icon: 'doc', kind: 'estimate', group: 'not' },
};
// The places on the sheet (variant B): fixed — Repaired, Installation done, Recall checked, the
// visit's own kind first (a recall: Recall checked, Repaired); not fixed today — always Deposit
// taken, Estimate needed, Diagnostics only. Only what the server allows (backend #145:
// visit.finish_outcomes); which one is marked stays the server's first (defaultOutcome).
const DONE_ORDER = ['done', 'installation', 'recall'];
const NOT_ORDER = ['deposit', 'estimate_needed', 'diagnostics_only'];
// An outcome the app has no words for is left out. A visit without the list (kept on the phone
// before the server had it) offers every outcome, the kind's own marked, and the server checks the
// press: a refused outcome comes back with the list (actionError kind 'outcome') and the sheet
// opens again with it.
// Estimate needed is not among them: it comes only when the server lists it (D3-BE), so the app
// does not offer it to a server that does not know it yet
const ALL_OUTCOMES = ['done', 'diagnostics_only', 'deposit', 'installation', 'recall'];
const KIND_OUTCOME = { repair: 'done', diagnostics: 'diagnostics_only', installation: 'installation', recall: 'recall' };
function allowedOutcomes(list) {
  return (Array.isArray(list) ? list : []).filter((o, i, all) => Object.prototype.hasOwnProperty.call(CHOICES, o) && all.indexOf(o) === i);
}
// billFinal: the visit's bill is already final (one of the three buttons went before Finish — the
// Architect, T3, README tech-bill-plain «Первое действие до Finish»): no Deposit taken (the visit
// has a bill), until the server says so itself (IB-BE: finish_outcomes without it)
// depositBill (DP-APP1, design-mockups/deposit a4): the final bill carries a deposit asked on it —
// Deposit taken stays, when the server lists it (its finish_outcomes say whether it may)
const NO_BILL_OUTCOMES = ['deposit'];
function outcomesOf(visit, billFinal, depositBill = false) {
  const allowed = allowedOutcomes(visit.finish_outcomes);
  const list = allowed.length ? allowed : ALL_OUTCOMES;
  if (billFinal && depositBill && allowed.includes('deposit')) return list;
  return billFinal ? list.filter((o) => !NO_BILL_OUTCOMES.includes(o)) : list;
}
// → [{ outcome, title, hint, icon, kind, group }] in the sheet's order
export function finishChoices(visit, { billFinal = false, depositBill = false } = {}) {
  const list = outcomesOf(visit, billFinal, depositBill);
  const own = KIND_OUTCOME[visit.visit_kind];
  const fixed = DONE_ORDER.filter((o) => list.includes(o));
  const done = [...fixed.filter((o) => o === own), ...fixed.filter((o) => o !== own)];
  const not = NOT_ORDER.filter((o) => list.includes(o));
  return [...done, ...not].map((outcome) => ({ outcome, ...CHOICES[outcome] }));
}
// The sheet's question: «How did it end?»; one outcome only (an installation) — nothing to choose:
// «Finish as Installation done?», the outcome a plain line without a radio (design f4)
export function finishTitle(choices) {
  return Array.isArray(choices) && choices.length === 1 ? `Finish as ${choices[0].title}?` : 'How did it end?';
}
// NOT FIXED TODAY over the first «not fixed» outcome, only when something is under it
export function notFixedAt(choices) {
  if (!Array.isArray(choices) || choices.length < 2) return -1;
  return choices.findIndex((c) => c.group === 'not');
}
// The choice marked when the sheet opens: the server's first, else what the visit was booked for
export function defaultOutcome(visit, { billFinal = false, depositBill = false } = {}) {
  const allowed = allowedOutcomes(visit.finish_outcomes);
  const booked = KIND_OUTCOME[visit.visit_kind] || 'done';
  if (!allowed.length) return billFinal && NO_BILL_OUTCOMES.includes(booked) ? 'done' : booked;
  const list = outcomesOf(visit, billFinal, depositBill);
  return list.length ? list[0] : allowed[0];
}
// The words under «The office changed this visit» when an outcome is refused: 'Finish it as:
// Repaired, Deposit taken or Diagnostics only.' (the server's answer names the outcomes, not the new kind)
export function outcomesText(list) {
  const titles = allowedOutcomes(list).map((o) => CHOICES[o].title);
  if (!titles.length) return 'Pull down to refresh.';
  const words = titles.length === 1 ? titles[0] : `${titles.slice(0, -1).join(', ')} or ${titles[titles.length - 1]}`;
  return `Finish it as: ${words}.`;
}
// 'Stop 3 · Patel S. · Repair 2/2'
export function finishSubtitle(visit, n = null) {
  return [n ? `Stop ${n}` : null, shortName(visit.client_name), kindText(visit)].filter(Boolean).join(' · ');
}

// ---------- No access ----------
// Step 1 «Call the customer first?», step 2 «Close as no access?»
// hidden: the customer's contacts are hidden from this technician (src/perms contactsHidden) —
// the first step calls the office instead
export function noAccessWords(visit, hidden = false) {
  const name = (typeof visit.client_name === 'string' && visit.client_name.trim()) || 'the customer';
  const first = firstName(visit.client_name) || 'the customer';
  return {
    call: hidden ? {
      step: 'No access · step 1 of 2',
      title: 'Call the office first?',
      text: `${name}. Customer contacts are hidden. Next step: close the visit as no access.`,
      button: 'Call the office',
      skip: 'Skip the call',
    } : {
      step: 'No access · step 1 of 2',
      title: 'Call the customer first?',
      text: [name, visit.phone].filter(Boolean).join(' · ') + '. Next step: close the visit as no access.',
      button: `Call ${first}`,
      skip: 'Skip the call',
    },
    close: {
      step: 'No access · step 2 of 2',
      title: 'Close as no access?',
      text: `${name} · the visit closes without work. The office sees it at once.`,
      button: 'Close as no access',
    },
  };
}

// ---------- the bar at the bottom of the visit ----------
// How a closed visit ended, in a few words
function closedWord(visit) {
  if (visit.outcome === 'no_access') return 'Closed as no access';
  if (visit.outcome === 'client_rescheduled') return 'Customer rescheduled';
  return 'Finished';
}

// Undo as a link by the visit's tag (design-mockups/app-dock): «Undo · 15 min», VoiceOver «Undo On
// my way, 15 minutes left» — from barOf's undo
export function undoLinkOf(undo) {
  if (!undo) return null;
  const n = parseInt(String(undo.left), 10);
  const what = String(undo.text || '').replace(/ at \d.*$/, '');
  return { text: Number.isFinite(n) ? `Undo · ${n} min` : 'Undo', label: `Undo ${what}${Number.isFinite(n) ? `, ${n} minute${n === 1 ? '' : 's'} left` : ''}` };
}

// What the bar shows, from the server's actions and undo_until (nowMs: this moment by the
// server's clock):
// { primary: { action, label, icon } | null, secondary: { … } | null, noAccess,
//   undo: { action, text, left } | null, closed: { text, note } | null, line, empty }
//   primary — the big amber button, what to do now (design-mockups/tech-bill-plain d0, 2026-11-24):
//             On my way while the visit is still planned, then Finish ('Finish diagnostics',
//             'Finish the repair'); a helper, who does not close the visit, has On my way only;
//   secondary — Finish under On my way while the visit is still planned: a plain button (the
//             owner's decision of 2026-11-11 stays: his technicians tell the office they are on
//             the way in Telegram, so On my way is optional; the server lets the main technician
//             finish an open visit of today, #140);
//   noAccess — the «No access» link under them;
//   undo — «On my way at 11:08 · 3 min to undo» while the server's undo_until holds;
//   closed — the green box of a closed visit once its undo is over: «Finished at 10:52 · undo
//            closed after 15 min» (a helper did not close it: no note);
//   line — a quiet line: why an old or cancelled visit has no buttons, and for a helper who
//          closes the visit.
// billFinal (see finishChoices): no «No access» before Finish, no undo of the Finish after it —
// the server refuses it for a final bill («ask the office»)
export function barOf(visit, nowMs, { billFinal = false } = {}) {
  const actions = Array.isArray(visit.actions) ? visit.actions : [];
  const state = stateOf(visit);
  const omw = { action: 'omw', label: 'On my way', icon: 'car' };
  let primary = null;
  let secondary = null;
  const finish = { action: 'finish', label: finishLabel(visit), icon: 'check' };
  // On my way skipped (VS-APP, design app-skip k2): Finish is the main one, a grey line under the tag
  const omwSkipped = visit.role !== 'helper' && state !== 'closed' ? skippedOf(visit, 'omw') : null;
  // On my way Off for the company (steps/skip.js stepOff): no button and no link, Finish is the
  // orange one at once — even while an older server still offers omw
  const omwOff = stepOff(visit, 'omw');
  // On my way Optional: the word on the button itself (design app-dock m5 — the owner on build 3
  // read the orange one as a must)
  const omwOptional = modeOfStep(visit, 'omw') === 'optional';
  if (actions.includes('omw') && !omwSkipped && !omwOff) {
    primary = omwOptional ? { ...omw, sub: 'Optional' } : omw;
    if (actions.includes('finish')) secondary = finish;
  } else if (actions.includes('finish')) primary = finish;
  // Optional with Finish there (the main technician): two big buttons in a row, «Finish · without
  // it» beside On my way is the skip — no link, no reason asked (m5); a helper (no Finish) keeps
  // «Skip On my way» (k1, now a button)
  const pair = !!primary && primary.action === 'omw' && omwOptional && !!secondary && visit.role !== 'helper';
  const skip = !!primary && primary.action === 'omw' && !pair && canSkip(visit, 'omw') ? { key: 'omw', words: SKIPS.omw.link } : null;
  const noAccess = actions.includes('no_access') && !billFinal;

  let undo = null;
  const undoAction = actions.find((a) => a === 'undo_omw' || (a === 'undo_finish' && !billFinal)) || null;
  const until = Date.parse(visit.undo_until);
  if (undoAction && Number.isFinite(until) && until > nowMs) {
    const at = momentWall(until - UNDO_MINUTES * 60 * 1000);
    const what = undoAction === 'undo_omw' ? 'On my way' : closedWord(visit);
    // whole minutes left, rounded up, never more than the window itself: right after a press
    // the phone's clock (corrected by the server's, which is off by the answer's way) may be a
    // moment before the server's, and 15 min and a few ms would read «16 min to undo»
    const left = Math.min(UNDO_MINUTES, Math.max(1, Math.ceil((until - nowMs) / 60000)));
    undo = { action: undoAction, text: at ? `${what} at ${clock(at.minutes)}` : what, left: `${left} min to undo` };
  }

  let line = null;
  let closed = null;
  if (visit.legacy) line = 'Old task: change it in the old technician portal';
  else if (state === 'cancelled') line = 'The office cancelled this visit';
  else if (state === 'closed') {
    if (!undo) {
      const at = closedMoment(visit);
      closed = {
        // with AM/PM, as the state line over the name ('Diagnosed at 8:41 AM', QA on #112)
        text: at ? `${closedWord(visit)} at ${clockAmPm(at.minutes)}` : closedWord(visit),
        note: visit.role === 'helper' || billFinal ? null : `undo closed after ${UNDO_MINUTES} min`,
      };
    }
  } else if (visit.role === 'helper') {
    line = `${firstName(visit.main_technician_name) || 'The main technician'} finishes the visit`;
  }
  // skip, omwSkipped — only when there (VS-APP): the bar of a company without the steps is as before
  return { primary, secondary, noAccess, undo, closed, line,
    ...(skip ? { skip } : {}),
    ...(pair ? { pair: true } : {}),
    ...(omwSkipped ? { omwSkipped: `${SKIPS.omw.skipped} · ${omwSkipped.reason}` } : {}),
    empty: !primary && !secondary && !noAccess && !undo && !closed && !line };
}

// What a press asks the server: { action, outcome } (outcome only with finish)
// part: { name, number } typed in «How did it end?» at Estimate needed — sent only with that
// outcome and only what is filled (the server takes part_name up to 500, part_number up to 100,
// and refuses them with another outcome)
export const PART_NAME_MAX = 500;
export const PART_NUMBER_MAX = 100;
export function actionBody(action, outcome, requestId, part = null) {
  if (action !== 'finish') return { action, client_request_id: requestId };
  const body = { action, outcome, client_request_id: requestId };
  if (outcome === 'estimate_needed' && part) {
    const name = typeof part.name === 'string' ? part.name.trim().slice(0, PART_NAME_MAX) : '';
    const number = typeof part.number === 'string' ? part.number.trim().slice(0, PART_NUMBER_MAX) : '';
    if (name) body.part_name = name;
    if (number) body.part_number = number;
  }
  return body;
}

// A failed press, as the screen handles it: { kind, text, visit, retry }
//   offline — no answer: «No connection. Try again.», the same request again;
//   gone — 404, not the technician's visit any more: back to the day;
//   outcome — 400 outcome_not_allowed (backend #145): the outcome is not one for this kind of
//             visit (the office changed it meanwhile); the app's words, the fresh visit and the
//             outcomes it allows (outcomes), the sheet opens again with them;
//   refused — 409/403 (the server's words and the fresh visit) or 400 (its words);
//   failed — the server broke (5xx and the rest): try again later, the same request.
export function actionError(error) {
  const response = error && error.response;
  const status = response ? response.status : 0;
  const data = (response && response.data) || {};
  if (!status) return { kind: 'offline', text: 'No connection. Try again.', visit: null, retry: true };
  if (status === 404) return { kind: 'gone', text: 'This visit was changed by the office', visit: null, retry: false };
  if (status === 400 && data.code === 'outcome_not_allowed') {
    const outcomes = allowedOutcomes(data.finish_outcomes);
    return { kind: 'outcome', text: outcomesText(outcomes), visit: data.visit || null, outcomes, retry: false };
  }
  if (status === 409 || status === 403 || status === 400) {
    return { kind: 'refused', text: typeof data.error === 'string' && data.error ? data.error : 'The visit could not be changed', visit: data.visit || null, retry: false };
  }
  return { kind: 'failed', text: 'Something went wrong. Try again.', visit: null, retry: true };
}

// After an answer: the card kept for offline, and the visit in the kept weeks, so the day
// shows it right before its own refresh
const CARD_ONLY = ['job_visits', 'notes', 'office_notes', 'office_messages', 'diagnosis', 'inherited_diagnosis'];
export function keepActed(cache, userId, visit, savedAt) {
  const kept = keepCard(cache, userId, visit, savedAt);
  if (!kept.weeks) return kept;
  const listVisit = Object.fromEntries(Object.entries(visit).filter(([k]) => !CARD_ONLY.includes(k)));
  const weeks = {};
  for (const [sunday, week] of Object.entries(kept.weeks)) {
    const visits = Array.isArray(week.visits) ? week.visits : [];
    weeks[sunday] = { ...week, visits: visits.map((v) => (v && v.id === visit.id && !v.office_change ? listVisit : v)) };
  }
  return { ...kept, weeks };
}
