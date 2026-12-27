// Where the part is, in words (design-mockups/parts-status, variant A — the owner 2026-12-03: seven
// dots with a line were not clear at once): the status of an estimate as the technician reads it on
// the estimate's card (EstimateScreen), in the Parts list and on the visit's «Estimate requested».
// In order: where the part is, since when, whether something is needed from the technician, what
// comes next. The words of a status live only here; the site has the same names of the statuses.
//   From the server (be#387, routes/estimates/statusPath.js), to a technician only:
//   status_since — when the status now began; null for an older estimate — no «Since…»;
//   status_dates — [{ status, at }], the steps passed, in the order of the path, not of time;
//   part_where — not_arrived | at_office | on_board | installed | unknown; null — no parts.
// Without React Native (place.test.mjs).
import { daysBetween, momentWall } from '../myDay/model.js';

export const PATH = ['diagnostics', 'sold', 'in_transit', 'arrived', 'on_board', 'scheduled', 'installed'];

const NOTHING = 'Nothing to do now';
const PICK_UP = 'Pick it up at the office';
// word, icon; where — «about: 'part'» when the words speak of the part (an estimate without parts
// does not show them); next — what the step after this one means, about as above
const STATUS = {
  diagnostics: { word: 'Diagnostics', icon: 'search', where: 'The office prices it', next: 'the customer approves the estimate.' },
  sold: { word: 'Sold', icon: 'doc', where: 'The office orders the part', about: 'part', next: 'the part is on the way to the office.', nextAbout: 'part' },
  in_transit: { word: 'In Transit', icon: 'truck', where: 'On the way to the office', about: 'part', next: 'you get a notification and pick it up at the office.', nextAbout: 'part' },
  arrived: { word: 'Arrived', icon: 'store', where: 'At the office', about: 'part', next: 'the part is in your van.', nextAbout: 'part' },
  on_board: { word: 'On Board', icon: 'toolbox', where: 'In your van', about: 'part', next: 'the office sets the install date.' },
  scheduled: { word: 'Scheduled', icon: 'calok', where: 'Install date set' },
  installed: { word: 'Installed', icon: 'checkc' },
  thinking: { word: 'Thinking', icon: 'clock', where: 'The customer is thinking' },
  no_answer: { word: 'No Answer', icon: 'phone', where: 'The customer does not answer' },
  declined: { word: 'Declined', icon: 'xcal', where: 'The customer declined' },
};

// An estimate without a status says so: an empty line on the card tells nothing
export const statusWord = (status) => (STATUS[status] ? STATUS[status].word : String(status || '') || 'No status');
export const statusIcon = (status) => (STATUS[status] ? STATUS[status].icon : 'doc');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// 'Nov 2' (with the year when it is not this year)
export function shortDate(value, thisYear) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  if (!m) return null;
  const text = `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}`;
  return Number(m[1]) === thisYear ? text : `${text}, ${m[1]}`;
}
// A moment of the server as the day in New York
const dayOf = (at) => { const wall = momentWall(at); return wall ? wall.date : null; };
const yearOf = (today) => Number(String(today).slice(0, 4));

// «Since Nov 26 · 7 days», calendar days; the first day «Since today»; null — not known
export function sinceOf(at, today) {
  const day = dayOf(at);
  if (!day) return null;
  const days = daysBetween(day, today);
  return days <= 0 ? 'Since today' : `Since ${shortDate(day, yearOf(today))} · ${days} ${days === 1 ? 'day' : 'days'}`;
}

// The estimate has parts: part_where when the server gives it (null — none), else its own text
function hasParts(e) {
  if (e.part_where !== undefined) return e.part_where !== null;
  return /\S/.test(e.name_parts || '');
}

// What is needed from the technician: { act, need } — need: the orange bar. Scheduled says nothing of
// the part (the date may be set before it comes), so part_where decides; not known — no line at all
function actOf(e, parts) {
  if (e.status === 'arrived') return parts ? { act: PICK_UP, need: true } : { act: null, need: false };
  if (e.status === 'scheduled') {
    const act = { at_office: PICK_UP, on_board: NOTHING, not_arrived: 'The part is not at the office yet' }[e.part_where] || null;
    return { act, need: act === PICK_UP };
  }
  return { act: STATUS[e.status] && e.status !== 'installed' ? NOTHING : null, need: false };
}

// The part waits for the technician at the office: the orange bar, the marked count
export const waitsAtOffice = (estimate) => actOf(estimate || {}, hasParts(estimate || {})).need;

// { word, icon, where, since, act, need, next: { word, text } | null }; today — 'YYYY-MM-DD'
export function placeOf(estimate, today) {
  const e = estimate || {};
  const s = STATUS[e.status] || {};
  const parts = hasParts(e);
  const says = (text, about) => (text && (parts || about !== 'part') ? text : null);
  const after = PATH[PATH.indexOf(e.status) + 1];
  return {
    word: statusWord(e.status),
    icon: statusIcon(e.status),
    where: says(s.where, s.about),
    since: sinceOf(e.status_since, today),
    ...actOf(e, parts),
    next: PATH.includes(e.status) && after ? { word: statusWord(after), text: says(s.next, s.nextAbout) } : null,
  };
}

// «All 7 steps»: [{ key, word, icon, state: 'done' | 'now' | 'todo', date }]; the day of Diagnostics
// is the estimate's own when the server has no moment for it. Off the path (Thinking, No Answer,
// Declined, a status the app does not know) — []. The office may set the install date before the
// technician has the part: a step the part has not made (part_where) is not «done». Not arrived —
// it may not be ordered yet (the visit booked right from Sold): In Transit is «done» only when the
// server has its moment
const NOT_MADE = { at_office: ['on_board'], not_arrived: ['in_transit', 'arrived', 'on_board'] };
export function stepsOf(estimate, today) {
  const e = estimate || {};
  const at = PATH.indexOf(e.status);
  if (at < 0) return [];
  const moments = new Map((Array.isArray(e.status_dates) ? e.status_dates : []).filter(Boolean).map((d) => [d.status, d.at]));
  const notMade = ((e.status === 'scheduled' && NOT_MADE[e.part_where]) || []).filter((s) => s !== 'in_transit' || !moments.has(s));
  return PATH.map((s, i) => {
    const state = i > at || notMade.includes(s) ? 'todo' : i === at ? 'now' : 'done';
    const moment = state === 'now' ? e.status_since || moments.get(s) : moments.get(s);
    const day = state === 'todo' ? null : dayOf(moment);
    const own = state !== 'todo' && s === 'diagnostics' ? shortDate(e.date, yearOf(today)) : null;
    const date = day ? shortDate(day, yearOf(today)) : own;
    return { key: s, word: statusWord(s), icon: state === 'done' ? 'check' : statusIcon(s), state, date: day && state === 'now' ? `since ${date}` : date };
  });
}
