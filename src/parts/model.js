// Parts of the technician app = Parts of the technician portal on the site (design-mockups/
// app-salary-parts parts-*; site js/technician-parts.js): the technician's estimates with parts in
// the four stages the portal shows — In Transit, Arrived, On Board, Scheduled — with the words of
// the site and, on a card, where the part is and since when (place.js). Arrived comes first and
// amber: that stage waits for the technician (at the office). Sold and Installed are a second step.
// Nothing here draws.
import { money } from '../salary/model.js';
import { placeOf, shortDate, statusWord, waitsAtOffice } from './place.js';

export const STAGES = ['in_transit', 'arrived', 'on_board', 'scheduled'];
// Groups of the All list: Arrived first (design parts-all)
export const GROUP_ORDER = ['arrived', 'in_transit', 'on_board', 'scheduled'];
// The line under a group's title: what is needed from the technician. Scheduled has none — it is
// decided by where each part is, on its card
const GROUP_LINE = { arrived: 'Pick up at the office', in_transit: 'Nothing to do now', on_board: 'Nothing to do now', scheduled: null };

// The query of the portal (site loadPartsData): this technician's estimates with parts in the
// four stages; the server keeps a technician to their own estimates anyway
export function partsQuery(fullName) {
  const q = { status_in: STAGES.join(','), has_parts: '1', limit: '1000' };
  if (fullName) q.technician = fullName;
  return q;
}

// The server answers { data: [...] } (or a plain array, as the site allows); keep the four
// stages and estimates that really have parts (site filter)
export function estimatesOf(answer) {
  const rows = Array.isArray(answer) ? answer : (answer && Array.isArray(answer.data) ? answer.data : []);
  return rows.filter((e) => e && STAGES.includes(e.status) && typeof e.name_parts === 'string' && e.name_parts.trim());
}

const lines = (text) => String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

// The parts of an estimate: one per line of name_parts, with the part number of the same line
// of part_number when there is one (a single number with a single part goes with it)
export function partsOf(estimate) {
  const names = lines(estimate.name_parts);
  const numbers = lines(estimate.part_number);
  return names.map((name, i) => ({ key: `${i}`, name, number: numbers[i] || null }));
}

// The names of the parts and their numbers (design parts-status p1): the names go one under another.
// One number for the whole estimate stands under all the names (last), several — each under its own
export function partLinesOf(parts) {
  const numbers = parts.map((p) => p.number).filter(Boolean);
  const one = numbers.length === 1 ? numbers[0] : null;
  return { lines: parts.map((p) => ({ key: p.key, name: p.name, number: one ? null : p.number })), number: one };
}

// The other technician of the estimate, from this technician's side
export function partnerOf(estimate, me) {
  const main = estimate.technician_name || null;
  const helper = estimate.technician2_name || null;
  if (me && helper && helper === me) return main;
  return helper && helper !== me ? helper : null;
}

// A card (design parts-status p2): the customer, «E-1176 · Dryer · with Alex K.», where the part is
// and since when, the parts with their numbers, the office's note, Estimate total. An estimate
// without «Since…» (older than the server's history) keeps its own date in the line. act — on the
// card only when the group's title does not say it: a Scheduled one whose part waits at the office
// (need — amber) or has not come there yet (plain words: nothing to do)
export function cardOf(estimate, { me = null, today } = {}) {
  const partner = partnerOf(estimate, me);
  const place = placeOf(estimate, today);
  const sub = [place.since ? null : shortDate(estimate.date, Number(String(today).slice(0, 4))), estimate.number || null, estimate.name ? String(estimate.name).trim() : null, partner ? `with ${partner}` : null]
    .filter(Boolean).join(' · ');
  // «Pump P-1» on one line; one number for several parts goes under them all, not to the first
  const parts = partsOf(estimate);
  const shown = parts.length > 1 ? partLinesOf(parts) : { lines: parts, number: null };
  const note = estimate.admin_notes && String(estimate.admin_notes).trim() ? String(estimate.admin_notes).trim() : null;
  return {
    key: String(estimate.id),
    id: estimate.id,
    client: estimate.client || 'N/A',
    sub,
    icon: place.icon,
    where: place.where || place.word,
    since: place.since,
    need: place.need,
    act: estimate.status === 'scheduled' && (place.need || estimate.part_where === 'not_arrived') ? place.act : null,
    parts: shown.lines,
    partNumber: shown.number,
    note,
    // no prices for this technician (takes_payments off: the server sends total null): no line,
    // not «$0.00» (contract «ЧЕТЫРЕ ПРАВА ТЕХНИКА»: no amount — no row)
    total: estimate.total === null || estimate.total === undefined || estimate.total === '' ? null : money(estimate.total),
    // messages from the office this technician has not read (TECH_APP_ESTIMATE_SCREEN_SPEC.md §5)
    unread: estimate.has_unread_comments === true,
  };
}

// The filter chips (design parts-all): All and the four stages with their counts; a stage is
// marked while a part of it waits for the technician at the office
export function chipsOf(estimates) {
  const count = (s) => estimates.filter((e) => e.status === s).length;
  return [
    { key: 'all', label: 'All', count: estimates.length, need: false },
    ...GROUP_ORDER.map((s) => ({ key: s, label: statusWord(s), count: count(s), need: estimates.some((e) => e.status === s && waitsAtOffice(e)) })),
  ];
}

// The list under a chip: All = groups in GROUP_ORDER with a title «Arrived · 1» and its line;
// one stage = that group only. Newest first inside a group, as the server sorts.
export function groupsOf(estimates, filter = 'all') {
  const stages = filter === 'all' ? GROUP_ORDER : [filter];
  return stages
    .map((s) => {
      const items = estimates.filter((e) => e.status === s);
      return { key: s, title: `${statusWord(s)} · ${items.length}`, line: GROUP_LINE[s], items };
    })
    .filter((g) => g.items.length);
}

export const EMPTY = { all: 'No parts right now', stage: 'No parts in this status' };
export const EMPTY_TEXT = 'Parts for your estimates show up here when the office orders them.';

export function partsError(error) {
  const status = error && error.response ? error.response.status : 0;
  if (!status) return { kind: 'offline', title: 'No connection', text: 'Parts come from the office’s server. Try again when you are back online.' };
  return { kind: 'failed', title: 'Could not load Parts', text: 'Something went wrong. Try again.' };
}
