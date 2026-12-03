// «My day» without React Native (TECH_APP_MY_DAY_SPEC.md §3–4, design A3 of
// design-mockups/tech-app/final-a3.html): New York time, the day of a technician as the
// screen shows it (numbers, the strip, the list, «now», the free time, the summary), the
// week, the words, and what the phone keeps for offline. model.test.mjs tests it on node.
//
// The server (backend routes/scheduler/my.js, GET /api/my/visits?from&to):
//   windows and plans (scheduled_start, scheduled_end, planned_start) are New York wall clock
//   «as written», strings 'YYYY-MM-DD HH:MM:SS'; moments (omw_at, updated_at, server_time)
//   are UTC with Z. Statuses: scheduled, omw, in_progress, completed (with an outcome),
//   cancelled. The list leaves out cancelled visits and those the customer moved, except the
//   day log (office_change, backend #139): those stay as grey rows on the days they left.

export const DEFAULT_DURATION = 60;   // the server's default when a visit has no duration
export const DAY_START = 8 * 60;      // the strip and the free time: 8 AM ...
export const DAY_END = 19 * 60;       // ... to 7 PM
const GAP_MIN = 60;                   // free time shown from this long (an hour)
export const MAX_WEEKS_KEPT = 2;      // weeks the phone keeps for offline

// ---------- New York time ----------
// The phone may be in another zone and Hermes may not know time zones, so the New York
// offset comes from the US rule (since 2007): daylight time from the second Sunday of March,
// 2 AM, to the first Sunday of November, 2 AM.
function nthSunday(year, month, n) {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  return 1 + ((7 - first) % 7) + (n - 1) * 7;
}
export function nyOffsetMinutes(utcMs) {
  const year = new Date(utcMs).getUTCFullYear();
  const start = Date.UTC(year, 2, nthSunday(year, 2, 2), 7);   // 2:00 EST = 7:00 UTC
  const end = Date.UTC(year, 10, nthSunday(year, 10, 1), 6);   // 2:00 EDT = 6:00 UTC
  return utcMs >= start && utcMs < end ? -240 : -300;
}

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

// A moment (ms) as New York wall clock: { date 'YYYY-MM-DD', minutes from midnight }
export function nyWall(utcMs) {
  const d = new Date(utcMs + nyOffsetMinutes(utcMs) * 60000);
  return { date: isoDate(d), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

// A moment string with Z (or ms) as New York wall clock; null when it is not a moment
export function momentWall(value) {
  const ms = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(ms) ? nyWall(ms) : null;
}

// A wall clock string of the server ('YYYY-MM-DD HH:MM[:SS]', also with T) as
// { date, minutes }; null when it is not one
export function parseWall(value) {
  const m = typeof value === 'string' && value.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/);
  return m ? { date: m[1], minutes: Number(m[2]) * 60 + Number(m[3]) } : null;
}

const dayMs = (date) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
export function addDays(date, n) { return isoDate(new Date(dayMs(date) + n * 86400000)); }
export function daysBetween(a, b) { return Math.round((dayMs(b) - dayMs(a)) / 86400000); }
export function weekdayOf(date) { return new Date(dayMs(date)).getUTCDay(); }
// The week (Sunday to Saturday) a day is in, as 7 dates
export function weekOf(date) {
  const sunday = addDays(date, -weekdayOf(date));
  return Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const weekdayLetter = (date) => 'SMTWTFS'[weekdayOf(date)];
export const dayOfMonth = (date) => Number(date.slice(8, 10));
// 'Tue, Nov 10'
export function dayLabel(date) {
  return `${WEEKDAYS[weekdayOf(date)]}, ${MONTHS[Number(date.slice(5, 7)) - 1]} ${dayOfMonth(date)}`;
}
export const weekdayName = (date) => WEEKDAYS_LONG[weekdayOf(date)];

// ---------- clock words ----------
const hour12 = (minutes) => Math.floor(minutes / 60) % 12 || 12;
const ampm = (minutes) => (((minutes % 1440) + 1440) % 1440 >= 720 ? 'PM' : 'AM');
// '11:45' (no AM/PM)
export function clock(minutes) { return `${hour12(minutes)}:${pad(((minutes % 60) + 60) % 60)}`; }
// '11:45 AM'
export function clockAmPm(minutes) { return `${clock(minutes)} ${ampm(minutes)}`; }
// '11' on the hour, '9:30' otherwise
function short(minutes) { return minutes % 60 ? clock(minutes) : String(hour12(minutes)); }
// The window as in the design: '11–2', '9:30–12'. Across midnight or when both ends are on
// the same side of noon is still short; a window longer than 12 hours says AM/PM.
export function windowText(start, end) {
  if (!start || !end) return '';
  if (start.date !== end.date || end.minutes - start.minutes >= 720) {
    return `${short(start.minutes)} ${ampm(start.minutes)}–${short(end.minutes)} ${ampm(end.minutes)}`;
  }
  return `${short(start.minutes)}–${short(end.minutes)}`;
}
// The window of a row still ahead, as the calm design: '12–3 PM', '9–12 PM' (the end's AM/PM);
// a window that already says AM/PM stays ('10 PM–12 AM'). Closed rows keep the short '9–12'.
export function windowAmPm(start, end) {
  const text = windowText(start, end);
  if (!text || /[AP]M/.test(text)) return text;
  return `${text} ${ampm(end.minutes)}`;
}
// The window in the list's narrow time column: the short form in one line; one with AM/PM
// ('10 PM–12 AM') in two, the break after the dash — else it wrapped into three ('10 / PM–12 /
// AM', the owner 2026-11-24). [line] or [line1, line2]
export function windowLines(text) {
  const long = typeof text === 'string' && ((text.match(/[AP]M/g) || []).length > 1 || text.length > 8);
  const m = long ? text.match(/^(.+?–)(.+)$/) : null;
  return m ? [m[1], m[2]] : [text || ''];
}
// The size of such a line in the 74 pt column of the day's row. Not adjustsFontSizeToFit: on iOS it
// drew «12–2 PM» tiny, under its own minimumFontScale (as the amounts of Payments, b7ca003)
export const windowSize = (line) => (line.length > 8 ? 13 : line.length > 7 ? 14 : 15);
// '1h', '45m', '1h 15m'
export function durationText(minutes) {
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ''}`;
  return `${minutes}m`;
}
export function greeting(minutes) {
  if (minutes < 12 * 60) return 'Good morning';
  if (minutes < 17 * 60) return 'Good afternoon';
  return 'Good evening';
}
export const firstName = (name) => (typeof name === 'string' && name.trim() ? name.trim().split(/\s+/)[0] : '');

// The customer in the day's list, short as in the design: 'Sanjay Patel' → 'Patel S.' (the
// surname and the first initial; 'Patel, Sanjay' too). One word, a business ('… LLC'), or a name
// that is not made of name words ('Test (test)', 'Unit 4B', 'J.R.R. 2nd') stays as it is — the
// owner saw 'test) T.' (2026-11-24); the full name is on the visit card.
// A name word: a letter of any cased alphabet, then letters, ' ’ - . (O'Brien, Rodriguez-Villanueva)
const nameWord = (w) => {
  const chars = [...w];
  const letter = (ch) => ch.toLowerCase() !== ch.toUpperCase();
  return chars.length > 0 && letter(chars[0]) && chars.every((ch) => letter(ch) || "'’-.".includes(ch));
};
const TITLES = /^(mr|mrs|ms|miss|dr)\.?$/i;
const SUFFIXES = /^(jr|sr|ii|iii|iv)\.?,?$/i;
const BUSINESS = /^(llc|inc|corp|corporation|co|ltd|company|group|&)\.?,?$/i;
export function shortName(name) {
  const full = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  if (!full) return 'Customer';
  let surname;
  let first;
  const comma = full.match(/^([^,]+),\s*(.+)$/);
  if (comma && !BUSINESS.test(comma[2].split(' ')[0])) {
    const given = comma[2].split(' ').filter((w) => !TITLES.test(w) && !SUFFIXES.test(w));
    if (![...comma[1].split(' '), ...given].every(nameWord)) return full;
    surname = comma[1];
    first = given[0];
  } else {
    const words = full.split(' ');
    if (words.some((w) => BUSINESS.test(w))) return full;
    const parts = words.filter((w) => !TITLES.test(w));
    while (parts.length > 2 && SUFFIXES.test(parts[parts.length - 1])) parts.pop();
    if (parts.length < 2) return full;
    if (!parts.every((w) => nameWord(w.replace(/,$/, '')))) return full;
    // already short ('Rossi A.'): the last word is one initial
    if (parts[parts.length - 1].replace(/\.$/, '').length === 1) return full;
    surname = parts[parts.length - 1].replace(/,$/, '');
    first = parts[0];
  }
  // the first letter (any cased alphabet), not a bracket or a quote
  const initial = [...(first || '')].find((ch) => ch.toLowerCase() !== ch.toUpperCase());
  return initial ? `${surname} ${initial.toUpperCase()}.` : surname;
}

// ---------- a visit ----------
const KINDS = { diagnostics: 'Diagnostics', repair: 'Repair', installation: 'Installation', recall: 'Recall' };
// The outcome of a closed visit: [long word, short word in the list, icon, colour family]
export const OUTCOMES = {
  done: ['Repaired', 'Repaired', 'checkc', 'done'],
  diagnostics_only: ['Diagnostics only', 'Diagnostics', 'search', 'diagnostics'],
  deposit: ['Deposit taken', 'Deposit taken', 'money', 'deposit'],
  installation: ['Installed', 'Installed', 'install', 'installation'],
  recall: ['Recall checked', 'Recall checked', 'replay', 'recall'],
  estimate_needed: ['Estimate needed', 'Estimate', 'doc', 'estimate'],
  no_access: ['No access', 'No access', 'door', 'neutral'],
  client_rescheduled: ['Moved', 'Moved', 'moved', 'neutral'],
};

// When the visit's work is planned: { start, end } as wall clock; the plan, else the window start.
// A plan on another day than the customer's window and outside it goes by the window (the owner's
// test visit 2026-11-24: window today 10 PM–12 AM, the booking form put the work at 12–1 AM
// tomorrow over the technician's time off — the visit is the customer's today, not tomorrow).
// A plan outside the window on the window's own day stays: the office may plan it so.
const wallKey = (w) => `${w.date} ${String(w.minutes).padStart(4, '0')}`;
function offWindowDay(planned, ws, we) {
  if (!planned || !ws || planned.date === ws.date) return false;
  return wallKey(planned) < wallKey(ws) || (!!we && wallKey(planned) >= wallKey(we));
}
export function planOf(visit) {
  const planned = parseWall(visit.planned_start);
  const ws = parseWall(visit.scheduled_start);
  const start = (offWindowDay(planned, ws, parseWall(visit.scheduled_end)) ? ws : planned) || ws;
  if (!start) return null;
  const duration = Number.isFinite(visit.duration_minutes) && visit.duration_minutes > 0 ? visit.duration_minutes : DEFAULT_DURATION;
  return { start, duration, endMinutes: start.minutes + duration };
}
// The day a visit is listed on: the day of its planned start (else of its window; planOf)
export function visitDay(visit) {
  const plan = planOf(visit);
  return plan ? plan.start.date : null;
}
// The state the screen draws: closed, onway, onsite, sched, cancelled
// Old tasks (legacy) may still hold the old scheduler's statuses: after the work
// (invoiced, awaiting_payment, paid) they are closed; rescheduled is moved (no number).
const OLD_CLOSED = { invoiced: 'Invoiced', awaiting_payment: 'Awaiting payment', paid: 'Paid' };
export function stateOf(visit) {
  if (visit.status === 'completed' || OLD_CLOSED[visit.status]) return 'closed';
  if (visit.status === 'omw') return 'onway';
  if (visit.status === 'in_progress') return 'onsite';
  if (visit.status === 'cancelled') return 'cancelled';
  if (visit.status === 'rescheduled') return 'moved';
  return 'sched';
}
const isCurrentState = (state) => state === 'onway' || state === 'onsite';

// 'Repair', 'Diagnostics' … ('Visit' for a kind the app does not know)
export const kindWord = (visit) => KINDS[visit && visit.visit_kind] || 'Visit';
// The one lit button before Finish (design-mockups/tech-bill-plain d0): 'Finish diagnostics',
// 'Finish the repair'; other kinds — 'Finish'
const FINISH_WORDS = { diagnostics: 'Finish diagnostics', repair: 'Finish the repair' };
export const finishLabel = (visit) => FINISH_WORDS[visit && visit.visit_kind] || 'Finish';
// 'Repair 2/2'; an old task (legacy) has no kind and no number (its tag says «Old task»)
export function kindText(visit) {
  if (visit.legacy) return '';
  const kind = kindWord(visit);
  return visit.visit_number && visit.visit_count ? `${kind} ${visit.visit_number}/${visit.visit_count}` : kind;
}
// When a closed visit was closed, as New York wall clock { date, minutes }, or null:
// closed_at (backend #138), null when the server does not know it (then no time); only a
// server without the field (or a week kept from one) gives the last change instead.
export function closedMoment(visit) {
  return 'closed_at' in visit ? momentWall(visit.closed_at) : momentWall(visit.updated_at);
}
// Where, in a few words: the city; an old task has its address in one line
export function areaOf(visit) {
  if (visit.city) return visit.city;
  return typeof visit.address_line === 'string' ? visit.address_line : '';
}

// The tag of a visit in the list: { kind, icon, text } or null. kind is the colour family.
export function tagOf(visit, { long = false } = {}) {
  const state = stateOf(visit);
  if (state === 'closed') {
    const out = OUTCOMES[visit.outcome];
    if (out) return { kind: out[3], icon: out[2], text: long ? out[0] : out[1] };
    if (OLD_CLOSED[visit.status]) return { kind: 'done', icon: 'checkc', text: OLD_CLOSED[visit.status] };
    return { kind: 'neutral', icon: 'checkc', text: 'Closed' };
  }
  if (state === 'moved') return { kind: 'neutral', icon: 'moved', text: 'Rescheduled' };
  if (state === 'onway') {
    const at = momentWall(visit.omw_at);
    const time = at ? ` ${clock(at.minutes)}` : '';
    return { kind: 'onway', icon: 'car', text: at ? (long ? `On the way since${time}` : `On the way${time}`) : 'On the way' };
  }
  if (state === 'onsite') return { kind: 'onway', icon: 'pin', text: 'On site' };
  if (state === 'cancelled') return { kind: 'neutral', icon: 'moved', text: 'Cancelled' };
  if (visit.role === 'helper') {
    const main = firstName(visit.main_technician_name);
    return { kind: 'helper', icon: 'people', text: main ? `Helping ${main}` : 'Helping' };
  }
  if (visit.legacy) return { kind: 'neutral', icon: 'history', text: 'Old task' };
  return null;
}

// ---------- the row in calm words (design-mockups/app-calm, the owner 2026-11-25) ----------
// A row answers where, what is broken and the money in three lines of text: the name; the
// appliance and the problem; a visit ahead — its town and kind (the next one — its kind, when to
// arrive and the fee; the full address is under it), a closed one — its result and paid or due.

// The result of a closed visit in plain words (not the kind: one «Diagnostics» on the screen)
const RESULT_WORDS = {
  done: 'Repaired', diagnostics_only: 'Diagnosed', deposit: 'Deposit taken', installation: 'Installed',
  recall: 'Recall checked', estimate_needed: 'Estimate needed', no_access: 'No access', client_rescheduled: 'Moved',
};
export function resultWord(visit) {
  return RESULT_WORDS[visit && visit.outcome] || OLD_CLOSED[visit && visit.status] || 'Closed';
}
// 'Repair', 'Repair, visit 2 of 2' — the number only when the job has more than one visit
// (no «1/1», the owner); an old task: 'Old task'
export function kindVisitText(visit) {
  if (visit.legacy) return 'Old task';
  const kind = kindWord(visit);
  if (!(visit.visit_count > 1 && visit.visit_number)) return kind;
  const nth = `${visit.visit_number} of ${visit.visit_count}`;
  // a kind the app does not know: 'Visit 3 of 3', not 'Visit, visit 3 of 3' (the Designer on #111)
  return KINDS[visit.visit_kind] ? `${kind}, visit ${nth}` : `Visit ${nth}`;
}
// What is broken: 'Washer · stops mid-cycle, code 4C' (the first appliance, '+1' for more; the
// problem's first line); '' when the office wrote neither
export function whatOf(visit) {
  const list = Array.isArray(visit.appliances) ? visit.appliances.filter(Boolean) : [];
  const first = list.length ? String(list[0].appliance_type || '').trim() || 'Appliance' : '';
  const type = first ? `${first}${list.length > 1 ? ` +${list.length - 1}` : ''}` : '';
  const lines = typeof visit.description === 'string' ? visit.description.split('\n') : [];
  // one last full stop goes ('Freezer does not freeze.' → '… freeze', the Designer on #111); '...' stays
  const problem = (lines.find((l) => l.trim()) || '').trim().replace(/([^.])\.$/, '$1');
  return [type, problem].filter(Boolean).join(' · ');
}
const thousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
// Dollars with cents: 9500 → '$95.00', 125050 → '$1,250.50'
export function dollars(cents) {
  if (!Number.isFinite(cents)) return null;
  const abs = Math.abs(Math.round(cents));
  return `${cents < 0 ? '-' : ''}$${thousands(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, '0')}`;
}
// A visit without work (nobody home, the customer moved it) has no money in its line: on a sold job the
// server answers the sale's bill, and its rest is for the next installation, not a debt of this visit.
const NO_WORK = ['no_access', 'client_rescheduled'];
// The money of a closed visit (bill_money of the day's answer: the last issued bill, only to the
// main technician who takes payments; null — nothing): { text: 'Paid $95.00' } or
// { text: '$95.00 due', due: true }; null when there is nothing to say
export function moneyOf(visit) {
  if (visit && NO_WORK.includes(visit.outcome)) return null;
  const m = visit && visit.bill_money;
  if (!m || typeof m !== 'object') return null;
  if (Number.isFinite(m.balance_cents) && m.balance_cents > 0) return { text: `${dollars(m.balance_cents)} due`, due: true };
  const settled = m.payment_status === 'paid' || (Number.isFinite(m.balance_cents) && m.balance_cents <= 0);
  if (settled && Number.isFinite(m.total_cents) && m.total_cents > 0) return { text: `Paid ${dollars(m.total_cents)}` };
  return null;
}
// A visit closed as «deposit» (sold on site, the rest is paid at the installation): its whole line,
// in the board's words (board/model.js depositMoneyOf) — the rest is expected, not a debt, so never
// «$400.00 due» in amber: 'Deposit paid $200.00' · '$400.00 left'. Amber only when someone has to ask
// for the money: asked and not paid, or nothing paid at all. Paid is total − balance (a job deposit the
// bill took counts in). null — another result, paid in full or no money in the answer: the usual words.
export function soldOf(visit) {
  const m = visit && visit.outcome === 'deposit' ? visit.bill_money : null;
  if (!m || !Number.isFinite(m.total_cents) || !Number.isFinite(m.balance_cents) || m.balance_cents <= 0) return null;
  const paid = m.total_cents - m.balance_cents;
  if (paid > 0) return [{ text: `Deposit paid ${dollars(paid)}` }, { text: `${dollars(m.balance_cents)} left` }];
  if (m.deposit_due_cents > 0) return [{ text: `Deposit ${dollars(m.deposit_due_cents)} waiting`, due: true }];
  return [{ text: `Sold ${dollars(m.total_cents)}` }, { text: 'nothing paid', due: true }];
}
// The quoted fee of a visit ahead: '$95 fee' (the server leaves it null to whoever does not take
// payments); a recall has none
function feeText(visit) {
  const cents = visit.service_call_fee_quoted_cents;
  if (visit.legacy || visit.visit_kind === 'recall' || !Number.isFinite(cents)) return null;
  return `${cents % 100 ? dollars(cents) : `$${thousands(cents / 100)}`} fee`;
}
// The third line of a row: [{ text, due? }]
export function metaOf(row, plan) {
  const v = row.visit;
  const main = firstName(v.main_technician_name);
  const helping = v.role === 'helper' ? (main ? `Helping ${main}` : 'Helping') : null;
  const plain = (t) => (t ? { text: t } : null);
  let parts;
  if (row.logged) parts = [plain(kindVisitText(v)), plain(row.tag && row.tag.text)];
  else if (row.state === 'moved') parts = [plain(kindVisitText(v)), plain('Rescheduled')];
  else if (row.state === 'closed') parts = soldOf(v) || [plain(resultWord(v)), moneyOf(v)];
  else if (row.current || row.next) {
    let when = null;
    if (row.state === 'onway') {
      const at = momentWall(v.omw_at);
      when = at ? `On the way since ${clock(at.minutes)}` : 'On the way';
    } else if (row.state === 'onsite') when = 'On site';
    else if (plan) when = `arrive ~${clock(plan.start.minutes)}`;
    parts = [plain(kindVisitText(v)), plain(when), plain(helping || feeText(v))];
  } else parts = [plain(areaOf(v)), plain(kindVisitText(v)), plain(helping)];
  return parts.filter(Boolean);
}

// ---------- the day log (backend #139) ----------
// A visit that was this technician's on a day and that the office then took off that day
// (moved to another day, gave to another technician, cancelled, or closed as «the customer
// moved it») stays in the list of that day for good, past days too, as it was there:
// office_change { kind, changed_at, to_date, to_window: { start, end } } (to_* only when
// moved and still theirs: where it is now). Its status is the visit's now (a moved one may be
// closed on its new day), so the row is grey whatever the status says: no number, no
// actions, not counted, not in the strip; it opens only read only (moved.js, MovedScreen).
export const isLogged = (visit) => !!(visit && visit.office_change);
// The list's key of a row: one visit may come twice in a range (moved by the office: a grey
// row on the old day, a live one on the new), so the id and the window it has on that day
export const rowKey = (visit) => `${visit.id}@${visit.scheduled_start || ''}`;

// Where a moved visit is now, from the day `date`: 'Thu 9–12' (a day more than six days
// away says its date: 'Dec 3 9–12'); long: 'Thu, Nov 12 · 9–12'. '' when unknown.
export function movedToText(change, date, { long = false } = {}) {
  const win = change && change.to_window;
  const start = parseWall(win && win.start);
  const end = parseWall(win && win.end);
  const to = typeof change?.to_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(change.to_date) ? change.to_date : start?.date;
  if (!to) return '';
  const near = Math.abs(daysBetween(date, to)) <= 6;
  const day = long ? dayLabel(to) : near ? WEEKDAYS[weekdayOf(to)] : `${MONTHS[Number(to.slice(5, 7)) - 1]} ${dayOfMonth(to)}`;
  const window = start && end ? windowText(start, end) : '';
  return window ? `${day}${long ? ' · ' : ' '}${window}` : day;
}

// What the office did, as the row's tag: one dashed grey tag in short words, as the design's
// «Moved · Thu 9–12», «Rescheduled», «Cancelled», «Reassigned» (who did it is on the card,
// moved.js): { kind: 'logged', icon, text }; long for VoiceOver: 'Moved to Thu, Nov 12 · 9–12',
// 'Cancelled by the office'
const LOGGED = {
  reassigned: ['people', 'Reassigned', 'Reassigned by the office'],
  cancelled: ['xcal', 'Cancelled', 'Cancelled by the office'],
  client_rescheduled: ['moved', 'Rescheduled', 'Customer rescheduled'],
};
export function loggedTag(change, date, { long = false } = {}) {
  if (change && change.kind === 'moved') {
    const to = movedToText(change, date, { long });
    if (to) return { kind: 'logged', icon: 'moved', text: long ? `Moved to ${to}` : `Moved · ${to}` };
    return { kind: 'logged', icon: 'moved', text: long ? 'Moved by the office' : 'Moved' };
  }
  const [icon, short, full] = LOGGED[change && change.kind] || ['moved', 'Changed', 'Changed by the office'];
  return { kind: 'logged', icon, text: long ? full : short };
}

// ---------- the day ----------
// The day as the screen draws it. visits: the server's list (any days); date: the day
// shown; now: New York wall clock { date, minutes } of this moment.
// Returns {
//   date, isToday, isPast, rows: [row], current: row|null, next: row|null,
//   summary: { big, small }, gaps: [{ afterId, from, to, text }], count, done
// }
// row: { id, key, n, visit, state, logged, current, next, helper, legacy, client (short), clientFull, contactsHidden, area,
//        kind, window, timeText, tag, label (VoiceOver, logged rows), start, end (minutes of the
//        plan), winStart, winEnd (minutes on this day, clamped to it) }
// Numbers go by planned time, 1..n, the same in the strip and in the list; only live visits
// get one (a moved one shows «–», is not counted and is not in the strip, as in the design).
// A row of the day log (office_change) is such a moved row, in its place by its old time.
export function buildDay(visits, date, now) {
  const isToday = date === now.date;
  const isPast = date < now.date;
  const day = (visits || [])
    .filter((v) => v && (isLogged(v) || stateOf(v) !== 'cancelled') && visitDay(v) === date)
    .map((v) => ({ v, plan: planOf(v) }))
    .sort((a, b) => a.plan.start.minutes - b.plan.start.minutes || a.v.id - b.v.id);

  let number = 0;
  const all = day.map(({ v, plan }) => {
    const logged = isLogged(v);
    const state = logged ? 'moved' : stateOf(v);
    const ws = parseWall(v.scheduled_start);
    const we = parseWall(v.scheduled_end);
    const onDay = (w, fallback) => (!w ? fallback : w.date < date ? 0 : w.date > date ? 1440 : w.minutes);
    // under the window: 'Done 9:52' on a closed row; NEXT / NOW are the screen's (row.next,
    // row.current); a row still ahead has nothing there (its plan is «arrive ~1:00» on the next one)
    let under = '';
    if (state === 'closed') {
      const at = closedMoment(v);
      under = at && at.date === date ? `Done ${clock(at.minutes)}` : 'Done';
    }
    // the design's «was today»; another day: 'Was Mon'
    if (logged) under = isToday ? 'Was today' : `Was ${WEEKDAYS[weekdayOf(date)]}`;
    else if (state === 'moved') under = 'Moved';
    const tag = logged ? loggedTag(v.office_change, date) : tagOf(v);
    const ahead = !logged && state !== 'closed' && state !== 'moved';
    const window = ahead ? windowAmPm(ws, we) : windowText(ws, we);
    const clientFull = (typeof v.client_name === 'string' && v.client_name.trim()) || 'Customer';
    return {
      id: v.id,
      key: rowKey(v),
      n: state === 'moved' ? null : ++number,
      visit: v,
      state,
      logged,
      current: false,
      next: false,
      helper: v.role === 'helper',
      legacy: !!v.legacy,
      client: shortName(v.client_name),
      clientFull,
      // the server hides the customer's phone from this technician (src/perms): Office, not Call
      contactsHidden: v.contacts_hidden === true,
      area: areaOf(v),
      kind: kindText(v),
      duration: state === 'sched' && v.role !== 'helper' ? durationText(plan.duration) : null,
      window,
      under,
      what: whatOf(v),
      meta: null,                       // metaOf, below: it needs current / next
      plan,
      tag,
      label: logged
        ? [clientFull, kindVisitText(v), `${window} ${under}`.trim(), loggedTag(v.office_change, date, { long: true }).text].filter(Boolean).join(', ')
        : null,
      start: plan.start.minutes,
      end: plan.endMinutes,
      winStart: onDay(ws, plan.start.minutes),
      winEnd: onDay(we, plan.endMinutes),
    };
  });
  const rows = all.filter((r) => r.state !== 'moved');

  // Now: the visit on the way or on site; else, today, the next one to go to
  const current = isToday ? rows.find((r) => isCurrentState(r.state)) || null : null;
  const nextRow = rows.find((r) => r.state === 'sched' && r !== current) || null;
  if (current) current.current = true;
  else if (isToday && nextRow) nextRow.next = true;
  for (const row of all) row.meta = metaOf(row, row.plan);

  const done = rows.filter((r) => r.state === 'closed').length;
  const count = rows.length;
  const visitsWord = `${count} visit${count === 1 ? '' : 's'}`;
  // «next 10:00 AM», not «next at»: it was cut beside Route; ten visits and more — without AM (QA Q8)
  const nextAt = nextRow ? `next ${(count > 9 || done > 9 ? clock(nextRow.start) : clockAmPm(nextRow.start))}` : null;
  let summary;
  if (!count) summary = { big: 'No visits', small: '' };
  else if (isToday) {
    summary = { big: visitsWord, small: [done ? `${done} done` : null, nextAt].filter(Boolean).join(' · ') };
  } else if (isPast) {
    summary = { big: visitsWord, small: done ? `${done} done` : '' };
  } else {
    const last = rows.reduce((m, r) => Math.max(m, r.end), 0);
    summary = { big: visitsWord, small: `${clockAmPm(rows[0].start)} – ${clockAmPm(last)}` };
  }

  // rows: every visit of the list, moved ones too; the counts and free time are of live ones
  return { date, isToday, isPast, rows: all, live: rows, current, next: nextRow, summary, gaps: freeTime(rows, { isToday, isPast, now }), count, done };
}

// Free time on the day (the calm design, the owner 2026-11-25): only time outside EVERY window
// of a customer still to be seen — a customer whose window is open may still be waiting (5–7 PM
// was not free while the 4–7 customer waited). A visit's plan outside its window counts as busy
// too; a closed visit holds nothing. Only between the visits, an hour or more: not at the end of
// the day, not above the first row; today from now on (a visit on the way or on site holds until
// now at least). [{ afterId (the row it follows), from, to, text }]
export function freeTime(rows, { isToday, isPast, now }) {
  if (isPast || !rows.length) return [];
  const nowMin = isToday ? now.minutes : -Infinity;
  // a visit on the way or on site holds from now (he is not free on his way to it) until now at least
  const busy = rows.filter((r) => r.state !== 'closed').map((r) => {
    const going = isToday && isCurrentState(r.state);
    return {
      from: Math.min(r.winStart, r.start, going ? nowMin : Infinity),
      to: Math.max(r.winEnd, r.end, going ? nowMin : -Infinity),
    };
  }).sort((a, b) => a.from - b.from);
  const gaps = [];
  let cursor = isToday ? nowMin : null;   // the end of the busy time so far (today: now at least)
  for (const b of busy) {
    if (cursor !== null) {
      const from = Math.max(cursor, nowMin);
      const before = rows.filter((r) => r.start < b.from);
      if (b.from - from >= GAP_MIN && before.length) gaps.push(gap(before[before.length - 1].id, from, b.from));
    }
    cursor = cursor === null ? b.to : Math.max(cursor, b.to);
  }
  return gaps;
}
// 'Free 3–4 PM · 1h', 'Free 11 AM–1 PM · 2h', 'Free 12:28–2 PM · 1h 32m'
function gap(afterId, from, to) {
  const sameHalf = ampm(from) === ampm(to) && to - from < 720;
  const text = `${short(from)}${sameHalf ? '' : ` ${ampm(from)}`}–${short(to)} ${ampm(to)}`;
  return { afterId, from, to, text: `Free ${text} · ${durationText(to - from)}` };
}

// The list in order: [{ type: 'row', row } | { type: 'gap', gap }]; a gap follows the row
// it comes after (afterId), one before the first row comes first
export function listItems(day) {
  const items = day.gaps.filter((g) => g.afterId === null).map((g) => ({ type: 'gap', gap: g }));
  for (const row of day.rows) {
    items.push({ type: 'row', row });
    for (const g of day.gaps) if (g.afterId === row.id) items.push({ type: 'gap', gap: g });
  }
  return items;
}

// The strip of the day (the calm design): one plain block per visit at its planned time, no
// numbers, no window lines (they overlapped). kind: 'done' (closed, grey), 'here' (the visit on
// the way, on site or next — orange), 'later' (white with a grey frame). The scale runs from 8 AM
// (earlier when a window or plan starts earlier) to the end of the last window or plan, whole
// hours: a 4–7 window no longer runs into the edge. Labels every 2 hours: the first and the last
// with AM/PM ('8 AM', '7 PM'), between them the hour alone; none closer than 1½ h to the last.
// Fractions 0..1. Known limit: plans that overlap give blocks that overlap.
export function stripOf(day, now) {
  const live = day.live;
  const lo = Math.min(DAY_START, ...live.map((r) => Math.min(r.winStart, r.start)));
  const hi = Math.max(...live.map((r) => Math.max(r.winEnd, r.end)));
  const startH = Math.max(0, Math.floor(lo / 60));
  const endH = Math.min(24, Math.max(startH + 2, Math.ceil(hi / 60)));
  const from = startH * 60;
  const span = (endH - startH) * 60;
  const x = (m) => Math.min(1, Math.max(0, (m - from) / span));
  const hourWord = (h) => `${h % 12 || 12}`;
  const ticks = [{ at: 0, text: `${hourWord(startH)} ${startH % 24 < 12 ? 'AM' : 'PM'}`, align: 'left' }];
  for (let h = startH + 2; h * 60 <= endH * 60 - 90; h += 2) ticks.push({ at: x(h * 60), text: hourWord(h), align: 'center' });
  ticks.push({ at: 1, text: `${hourWord(endH)} ${endH % 24 < 12 ? 'AM' : 'PM'}`, align: 'right' });
  return {
    items: live.map((r) => ({
      id: r.id, key: r.key,
      kind: r.state === 'closed' ? 'done' : r.current || r.next ? 'here' : 'later',
      from: x(r.start), to: x(r.end),
    })),
    now: day.isToday && now.minutes >= from && now.minutes <= endH * 60 ? x(now.minutes) : null,
    ticks,
    label: `Day at a glance, ${ticks[0].text} to ${ticks[ticks.length - 1].text}`,
  };
}

// The header's first line: 'Good morning, Ivan · Tue, Nov 10', 'Tomorrow · Wed, Nov 11'
// The grey line over the summary. The date itself is in the date bar under it (datePick.js):
// 'Good morning, Ivan' on today, 'Tomorrow', 'Yesterday', 'In 3 days', '5 days ago'
export function headerLine(date, now, name) {
  if (date === now.date) {
    const who = firstName(name);
    return `${greeting(now.minutes)}${who ? `, ${who}` : ''}`;
  }
  const n = daysBetween(now.date, date);
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return n > 0 ? `In ${n} days` : `${-n} days ago`;
}

// Visits per day of the week: { 'YYYY-MM-DD': n }, the same rows the day shows
export function weekCounts(visits, week, now) {
  const counts = {};
  for (const date of week) counts[date] = buildDay(visits, date, now).count;
  return counts;
}

// The empty day's offer: the next day of the loaded week with visits, after `date`
export function nextBusyDay(counts, date) {
  const later = Object.keys(counts).filter((d) => d > date && counts[d] > 0).sort();
  return later.length ? { date: later[0], count: counts[later[0]] } : null;
}

// The empty day's offer in words: the button (long) and the line under the header (short)
// design final-empty: «See Wednesday · 3 visits», «No visits · Next: Wed · 3 visits»
export function offerText(offer, { long = false } = {}) {
  if (!offer) return '';
  const visits = `${offer.count} visit${offer.count === 1 ? '' : 's'}`;
  return long ? `See ${weekdayName(offer.date)} · ${visits}` : `Next: ${WEEKDAYS[weekdayOf(offer.date)]} · ${visits}`;
}

// The empty day's words
export function emptyText(date, now) {
  if (date === now.date) return 'No visits today';
  if (date === addDays(now.date, 1)) return 'No visits tomorrow';
  return `No visits on ${dayLabel(date)}`;
}

// ---------- what the phone keeps (offline) ----------
// The cache: { v: 1, userId, weeks: { sunday: { visits, savedAt } } }, at most MAX_WEEKS_KEPT
// weeks, the latest saved. The screen reads its week from it when the server cannot be reached.
export function keepWeek(cache, userId, sunday, visits, savedAt) {
  const same = cache && cache.v === 1 && cache.userId === userId ? cache.weeks : {};
  const weeks = { ...same, [sunday]: { visits, savedAt } };
  const kept = Object.keys(weeks).sort((a, b) => weeks[b].savedAt - weeks[a].savedAt).slice(0, MAX_WEEKS_KEPT);
  // the visit cards kept (visit.js keepCard) stay with the weeks
  const cards = cache && cache.v === 1 && cache.userId === userId && cache.cards ? { cards: cache.cards } : {};
  return { v: 1, userId, weeks: Object.fromEntries(kept.map((k) => [k, weeks[k]])), ...cards };
}
export function keptWeek(cache, userId, sunday) {
  if (!cache || cache.v !== 1 || cache.userId !== userId || !cache.weeks) return null;
  return cache.weeks[sunday] || null;
}
// The offline line: 'Offline · from 9:41 AM · Call and Directions work' (another day: 'from Mon 9:41 AM')
function savedWhen(savedAt, now) {
  const at = momentWall(savedAt);
  if (!at) return null;
  return at.date === now.date ? clockAmPm(at.minutes) : `${WEEKDAYS[weekdayOf(at.date)]} ${clockAmPm(at.minutes)}`;
}
export function offlineText(savedAt, now) {
  const when = savedWhen(savedAt, now);
  return when ? `Offline · from ${when} · Call and Directions work` : 'Offline · Call and Directions work';
}
// The server answered with a failure (not offline): 'Could not update · showing 9:41 AM'
export function failedText(savedAt, now) {
  const when = savedWhen(savedAt, now);
  return when ? `Could not update · showing ${when}` : 'Could not update';
}
// '3 visits · updated 2:41 PM' is the spec's words; the design shows the summary instead.
export function updatedText(savedAt) {
  const at = momentWall(savedAt);
  return at ? `updated ${clockAmPm(at.minutes)}` : '';
}

// ---------- the clock of the phone against the server ----------
// The phone's clock may be off; the server's moment of the last answer corrects it.
// skew = server - phone at that answer (ms); now = phone + skew, as New York wall clock.
export function skewOf(serverTime, phoneMs) {
  const server = Date.parse(serverTime);
  return Number.isFinite(server) && Number.isFinite(phoneMs) ? server - phoneMs : 0;
}
export function nowWall(phoneMs, skew = 0) { return nyWall(phoneMs + skew); }

// ---------- the phone's links ----------
// The address in one line for the maps: street, unit, city, state, ZIP
export function addressLine(visit) {
  const street = [visit.address_line, visit.address_unit ? `Apt ${visit.address_unit}`.replace(/^Apt (apt|unit|#)/i, '$1') : null].filter(Boolean).join(', ');
  const cityLine = [visit.city, [visit.state, visit.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return [street, cityLine].filter(Boolean).join(', ');
}
// Directions: Apple Maps and Google Maps by web link (they open the app when it is there)
export function directionsLinks(visit) {
  const line = addressLine(visit);
  const hasPoint = Number.isFinite(visit.lat) && Number.isFinite(visit.lng);
  if (!line && !hasPoint) return null;
  const q = encodeURIComponent(line || `${visit.lat},${visit.lng}`);
  return {
    apple: `https://maps.apple.com/?daddr=${q}`,
    google: `https://www.google.com/maps/dir/?api=1&destination=${q}`,
  };
}
// tel: link of a phone number as typed by the office ('(718) 555-0142' -> 'tel:7185550142')
export function telLink(number) {
  if (typeof number !== 'string') return null;
  const digits = number.replace(/[^\d+]/g, '');
  return digits.replace(/\+/g, '').length >= 3 ? `tel:${digits}` : null;
}
