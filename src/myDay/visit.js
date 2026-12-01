// The visit card, read only (TECH_APP_MY_DAY_SPEC.md §3 «Visit», design A3:
// design-mockups/tech-app/shots/final-visit-*.png): what VisitScreen shows, without React
// Native (visit.test.mjs runs it on node). The visit is GET /api/my/visits/:id
// ({ ...the list's fields, job_visits, notes, office_notes, office_messages }) or, before it answers or
// without the network, the list's visit or the card kept on the phone.
// Not here (APP-3): the actions bar, Finish, No access, Undo, adding a note or a photo.
import {
  OUTCOMES, clock, clockAmPm, closedMoment, dayLabel, daysBetween, durationText, kindVisitText, kindWord,
  momentWall, parseWall, planOf, resultWord, stateOf, tagOf, visitDay, windowAmPm, windowText,
} from './model.js';
import { accessUp } from './access.js';

export const MAX_CARDS_KEPT = 40;   // visit cards the phone keeps for offline
const OLD_CLOSED = { invoiced: 'Invoiced', awaiting_payment: 'Awaiting payment', paid: 'Paid' };

// ---------- words ----------
// A technician as the design writes them: 'Ivan Petrov' → 'Ivan P.'; one word as it is
export function techName(name) {
  const words = typeof name === 'string' ? name.trim().split(/\s+/).filter(Boolean) : [];
  if (!words.length) return '';
  if (words.length === 1) return words[0];
  const initial = [...words[words.length - 1]].find((ch) => ch.toLowerCase() !== ch.toUpperCase());
  return initial ? `${words[0]} ${initial.toUpperCase()}.` : words[0];
}

// 'Nov 6'
export const monthDay = (date) => dayLabel(date).replace(/^[A-Za-z]+, /, '');

// A day next to now: 'Today', 'Tomorrow', 'Yesterday', in the coming week 'Thu', else 'Nov 6'
// (a past weekday would read as the coming one)
export function dayWord(date, now) {
  if (!date) return '';
  const diff = daysBetween(now.date, date);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return dayLabel(date).slice(0, 3);
  return monthDay(date);
}

// The service call fee: 9500 → '$95', 12550 → '$125.50', 125000 → '$1,250'
export function money(cents) {
  if (!Number.isFinite(cents)) return null;
  const whole = Math.floor(Math.abs(cents) / 100);
  const rest = Math.abs(cents) % 100;
  const sign = cents < 0 ? '-' : '';
  const dollars = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}$${dollars}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

// 'Apt 3C'; a unit that already says what it is ('Unit 4', '#12', 'Suite 200') as it is
export function unitText(unit) {
  const text = typeof unit === 'string' ? unit.trim() : '';
  if (!text) return '';
  return /^(apt|apartment|unit|#|suite|ste|fl|floor|rm|room)\b/i.test(text) || text.startsWith('#') ? text : `Apt ${text}`;
}

// The address in two lines: '41-22 Bell Blvd, Apt 3C' / 'Bayside, NY 11361'. An old task
// has it in one line.
export function addressLines(visit) {
  const line1 = [visit.address_line, unitText(visit.address_unit)].filter(Boolean).join(', ');
  const stateZip = [visit.state, visit.zip].filter(Boolean).join(' ');
  const line2 = [visit.city, stateZip].filter(Boolean).join(', ');
  return { line1, line2 };
}

// ---------- the card ----------
// The tag over the name: as the list's, longer; a planned visit of one's own says where it
// is in the day ('Stop 5 · today'), a closed one when it closed ('Closed · Repaired 10:52')
export function cardTag(visit, { n = null, now }) {
  const state = stateOf(visit);
  const date = visitDay(visit);
  if (state === 'closed') {
    const tag = tagOf(visit, { long: true });
    const at = closedMoment(visit);
    const when = at ? ` ${at.date === date ? '' : `${monthDay(at.date)} `}${clock(at.minutes)}` : '';
    return { ...tag, text: tag.text === 'Closed' ? `Closed${when}` : `Closed · ${tag.text}${when}` };
  }
  const tag = tagOf(visit, { long: true });
  if (tag) return tag;
  const day = dayWord(date, now);
  // after «Stop 2 ·» only the relative words go small ('today'); a weekday and a date keep their
  // capital: 'Stop 1 · Thu', 'Stop 2 · Nov 26' (not 'nov 26')
  const small = ['Today', 'Tomorrow', 'Yesterday'].includes(day) ? day.toLowerCase() : day;
  const words = n ? `Stop ${n} · ${small}` : day;
  return { kind: 'neutral', icon: 'cal', text: words || 'Planned' };
}

// 'Repair · visit 2 of 2'; an old task: nothing (its tag says «Old task»)
export function kindLine(visit) {
  if (visit.legacy) return '';
  const kind = kindWord(visit);
  return visit.visit_number && visit.visit_count ? `${kind} · visit ${visit.visit_number} of ${visit.visit_count}` : kind;
}

// The three tiles under the buttons: window, plan (a closed visit: done), fee (an old task
// has no fee). struck: the visit was called off, its times no longer hold.
// prices: false — this technician sees no prices (takes_payments off, src/perms): no Fee tile
export function tilesOf(visit, now, { prices = true } = {}) {
  const state = stateOf(visit);
  const date = visitDay(visit);
  const plan = planOf(visit);
  const ws = parseWall(visit.scheduled_start);
  const we = parseWall(visit.scheduled_end);
  const struck = state === 'cancelled' || state === 'moved';
  const tiles = [{ key: 'window', label: 'Window', big: ws ? windowText(ws, we) : '—', small: date && date !== now.date ? dayWord(date, now) : '', struck }];
  if (state === 'closed') {
    const at = closedMoment(visit);
    tiles.push({ key: 'done', label: 'Done', big: at ? clock(at.minutes) : '—', small: plan ? `plan ${clock(plan.start.minutes)}` : '', struck: false });
  } else {
    tiles.push({ key: 'plan', label: 'Plan', big: plan ? clock(plan.start.minutes) : '—', small: plan ? durationText(plan.duration) : '', struck });
  }
  if (!visit.legacy && prices) {
    if (visit.visit_kind === 'recall') tiles.push({ key: 'fee', label: 'Fee', big: 'No charge', small: 'recall', struck });
    else {
      const fee = money(visit.service_call_fee_quoted_cents);
      tiles.push({ key: 'fee', label: 'Fee', big: fee || '—', small: fee ? 'told' : 'not set', struck });
    }
  }
  return tiles;
}

// ---------- the calm look (design-mockups/app-calm p2, p3, the owner 2026-11-25) ----------
// The state over the name as one line of text with a small icon, no pill: 'On the way since
// 12:46', 'Diagnosed at 1:40 PM' (a closed one says its result, not «Closed»), 'Stop 5 · today'.
// { icon, text }
export function stateLineOf(visit, { n = null, now }) {
  if (stateOf(visit) === 'closed') {
    const at = closedMoment(visit);
    const date = visitDay(visit);
    const when = at ? ` at ${at.date === date ? '' : `${monthDay(at.date)}, `}${clockAmPm(at.minutes)}` : '';
    return { icon: 'check', text: `${resultWord(visit)}${when}` };
  }
  const tag = cardTag(visit, { n, now });
  return { icon: tag.icon, text: tag.text };
}

// The facts of the visit as a plain list in place of the three tiles (Window · Plan · Fee):
// [{ key, label, value, struck }]
//   Window — '12–3 PM · arrive ~1:00, 1h' (the plan beside the window, not a second big number);
//            another day first ('Tomorrow · …'); a closed one — the window alone (its time is in
//            the state line)
//   Visit  — 'Diagnostics · $95 fee, told', 'Repair, visit 2 of 2 · fee not set', a recall
//            'No charge'; without prices (src/perms) — the kind alone
// «Get in» (the access notes) is the screen's: its codes are drawn large.
// struck: the visit was called off, its times no longer hold.
export function factsOf(visit, now, { prices = true } = {}) {
  const state = stateOf(visit);
  const date = visitDay(visit);
  const plan = planOf(visit);
  const ws = parseWall(visit.scheduled_start);
  const we = parseWall(visit.scheduled_end);
  const struck = state === 'cancelled' || state === 'moved';
  const day = date && date !== now.date ? dayWord(date, now) : '';
  const arrive = state !== 'closed' && plan ? `arrive ~${clock(plan.start.minutes)}, ${durationText(plan.duration)}` : '';
  const window = [day, ws ? windowAmPm(ws, we) : '—', arrive].filter(Boolean).join(' · ');
  let fee = '';
  if (!visit.legacy && prices) {
    if (visit.visit_kind === 'recall') fee = 'No charge';
    else {
      const told = money(visit.service_call_fee_quoted_cents);
      fee = told ? `${told} fee, told` : 'fee not set';
    }
  }
  return [
    { key: 'window', label: 'Window', value: window, struck },
    { key: 'visit', label: 'Visit', value: [kindVisitText(visit), fee].filter(Boolean).join(' · '), struck },
  ];
}

// The appliances: [{ key, type: 'Washer', model: 'Samsung WF45R6100AW', serial: 'S/N …' }]
export function appliancesOf(visit) {
  return (Array.isArray(visit.appliances) ? visit.appliances : []).map((a, i) => ({
    key: `${i}`,
    type: (a && a.appliance_type) || 'Appliance',
    model: [a && a.brand, a && a.model].filter(Boolean).join(' '),
    serial: a && a.serial_number ? `S/N ${a.serial_number}` : '',
  }));
}

// Who else is on the visit: the main technician sees the helper. The helper's own card says
// whom they help in its tag («Helping Alex»); the company is for the bill, not here.
export function teamOf(visit) {
  return visit.role !== 'helper' && visit.helper_name ? [{ label: 'Helper', value: visit.helper_name }] : [];
}

// When a note was written, as the card says it: today the time ('10:32 PM'), another day the
// date ('Nov 6'); '' when unknown
export function noteWhen(createdAt, now) {
  const at = momentWall(createdAt);
  if (!at) return '';
  return at.date === now.date ? clockAmPm(at.minutes) : monthDay(at.date);
}

// The office's words for the technician, under «How to get in» (backend #141): its messages
// to this visit (office_messages { id, author_name, created_at, text, seen_at }: seen_at is
// when this technician saw it, null until then), the newest first, two shown and the rest
// behind «+N more»; then the job's common text (office_notes, one text, no author), always.
// Returns null when there is nothing, else {
//   messages: [{ key, id, head ('Anna · 9:12 AM'), text, unseen }], more,
//   job: { head ('Job notes' under messages, else ''), text } | null }
export const OFFICE_NOTES_SHOWN = 2;
export function officeNotesOf(visit, now, { open = false } = {}) {
  const list = Array.isArray(visit.office_messages) ? visit.office_messages : [];
  const all = list
    .filter((m) => m && Number.isInteger(m.id) && typeof m.text === 'string' && m.text.trim())
    .map((m) => ({ m, at: Date.parse(m.created_at) || 0 }))
    .sort((a, b) => b.at - a.at || b.m.id - a.m.id)
    .map(({ m }) => ({
      key: `m${m.id}`,
      id: m.id,
      head: [firstWord(m.author_name) || 'Office', noteWhen(m.created_at, now)].filter(Boolean).join(' · '),
      text: m.text.trim(),
      unseen: !m.seen_at,
    }));
  const jobText = typeof visit.office_notes === 'string' ? visit.office_notes.trim() : '';
  if (!all.length && !jobText) return null;
  const messages = open ? all : all.slice(0, OFFICE_NOTES_SHOWN);
  return {
    messages,
    more: all.length - messages.length,
    job: jobText ? { head: all.length ? 'Job notes' : '', text: jobText } : null,
  };
}
const firstWord = (name) => (typeof name === 'string' && name.trim() ? name.trim().split(/\s+/)[0] : '');

// This job's visits, this one among them, by window: [{ key, title, text, mark }]
// title 'Nov 6 · Diagnostics · Ivan P.' (this visit: 'Today · Repair'); mark: 'past' (closed
// or earlier), 'this', 'later'. An old task has no job: [].
export function historyOf(visit, now) {
  if (visit.legacy || !Array.isArray(visit.job_visits)) return [];
  const thisDate = visitDay(visit);
  // a visit's description is often the job's problem copied: said once, under Problem
  const said = typeof visit.description === 'string' ? visit.description.trim() : '';
  const own = (text) => (typeof text === 'string' && text.trim() && text.trim() !== said ? text.trim() : '');
  // the windows are 'YYYY-MM-DD HH:MM:SS' wall clock strings: as text they sort by time
  const byWindow = (a, b) => String(a.v.scheduled_start || '').localeCompare(String(b.v.scheduled_start || '')) || a.v.id - b.v.id;
  const all = [...visit.job_visits.map((v) => ({ v, mine: false })), { v: visit, mine: true }]
    .sort(byWindow)
    .map((x) => ({ ...x, start: parseWall(x.v.scheduled_start) }));
  return all.map(({ v, mine, start }) => {
    const date = start ? start.date : null;
    const state = stateOf(v);
    if (mine) return { key: `v${v.id}`, title: [dayWord(date, now), kindWord(v)].filter(Boolean).join(' · '), text: 'This visit', mark: 'this' };
    let result;
    if (state === 'closed') result = (OUTCOMES[v.outcome] || [])[0] || OLD_CLOSED[v.status] || 'Closed';
    else if (state === 'moved') result = 'Rescheduled';
    const text = [result, own(v.description)].filter(Boolean).join(' · ') || 'Planned';
    const mark = state === 'closed' || (date && thisDate && date < thisDate) ? 'past' : 'later';
    return { key: `v${v.id}`, title: [dayWord(date, now), kindWord(v), techName(v.main_technician_name)].filter(Boolean).join(' · '), text, mark };
  });
}

// The technicians' notes as the server gives them (oldest first): [{ key, head: 'Ivan P. · Nov 6', text }]
// A note of today says its time instead: 'Ivan P. · 10:42 AM'.
export function notesOf(visit, now) {
  return (Array.isArray(visit.notes) ? visit.notes : []).map((note) => ({
    key: `n${note.id}`,
    head: [techName(note.author_name) || 'Technician', noteWhen(note.created_at, now)].filter(Boolean).join(' · '),
    text: typeof note.text === 'string' ? note.text : '',
  }));
}

// Everything the card shows. visit: the card from the server, or the list's visit (no
// job_visits, notes: full false, the screen says those need the connection).
// officeOpen: every office note shows, not two
// nextToday: the visit is marked NEXT on today's My day (access.js accessUp)
export function visitCard(visit, { n = null, now, officeOpen = false, prices = true, nextToday = false }) {
  const history = historyOf(visit, now);
  const notes = notesOf(visit, now);
  return {
    id: visit.id,
    full: Array.isArray(visit.job_visits) && Array.isArray(visit.notes),
    state: stateOf(visit),
    tag: cardTag(visit, { n, now }),
    kindLine: kindLine(visit),
    name: (typeof visit.client_name === 'string' && visit.client_name.trim()) || 'Customer',
    address: addressLines(visit),
    tiles: tilesOf(visit, now, { prices }),
    stateLine: stateLineOf(visit, { n, now }),
    facts: factsOf(visit, now, { prices }),
    access: typeof visit.access_notes === 'string' && visit.access_notes.trim() ? visit.access_notes.trim() : null,
    // «How to get in» under the address while on the way, on site, inside the window or NEXT today (access.js)
    accessUp: accessUp(visit, now, { nextToday }),
    problem: typeof visit.description === 'string' && visit.description.trim() ? visit.description.trim() : null,
    appliances: appliancesOf(visit),
    team: teamOf(visit),
    office: officeNotesOf(visit, now, { open: officeOpen }),
    history,
    historyTitle: history.length ? `This job · ${history.length} visit${history.length === 1 ? '' : 's'}` : '',
    notes,
    notesTitle: `Notes · ${notes.length}`,
  };
}

// ---------- what the phone keeps ----------
// Cards opened, beside the weeks in the same cache (model.js keepWeek keeps them):
// { ...cache, cards: { [id]: { card, savedAt } } }, the latest MAX_CARDS_KEPT.
export function keepCard(cache, userId, card, savedAt) {
  const same = cache && cache.v === 1 && cache.userId === userId;
  const base = same ? cache : { v: 1, userId, weeks: {} };
  const cards = { ...(same && cache.cards ? cache.cards : {}), [card.id]: { card, savedAt } };
  const kept = Object.keys(cards).sort((a, b) => cards[b].savedAt - cards[a].savedAt).slice(0, MAX_CARDS_KEPT);
  return { ...base, cards: Object.fromEntries(kept.map((k) => [k, cards[k]])) };
}
export function keptCard(cache, userId, id) {
  if (!cache || cache.v !== 1 || cache.userId !== userId || !cache.cards) return null;
  return cache.cards[id] || null;
}
// A visit no longer the technician's (404): its card goes from the phone
export function dropCard(cache, userId, id) {
  if (!keptCard(cache, userId, id)) return cache;
  const cards = { ...cache.cards };
  delete cards[id];
  return { ...cache, cards };
}

// ---------- «Updated by the office» ----------
// The band over the card of a visit that was UPDATED in My day when it was opened (fresh.js;
// design notifications/app.html «visit-updated», README «Приложение техника» §4). It stays
// while the card is open. visit: the card as it is now; old: the card the phone kept from
// before (the raw server visit) with the moment of its data `oldAt` — only a copy older than
// the change can say what changed; without one the band asks to check. →
// { title: 'Updated by the office · 11:02 AM', line: 'The address changed. Check it before you go.',
//   was: { address?, access?, problem?, window?, plan?, diagnosis? } — under each field that changed:
//        'was 88-12 Queens Blvd, Apt 5A', 'was 11–2', 'was 1:30', or 'new' where there was
//        nothing before (the card shows NEW then) }
const CHANGE_NAMES = { address: 'the address', access: 'how to get in', problem: 'the problem', time: 'the time', diagnosis: 'the diagnosis' };
const words = (text) => (typeof text === 'string' ? text.trim() : '');
const listWords = (items) => (items.length < 2 ? items[0] : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
export function updatedOf(visit, old = null, oldAt = null) {
  const at = momentWall(visit && visit.content_changed_at);
  const title = at ? `Updated by the office · ${clockAmPm(at.minutes)}` : 'Updated by the office';
  const changedMs = Date.parse(visit && visit.content_changed_at);
  const usable = !!old && Number.isFinite(oldAt) && (!Number.isFinite(changedMs) || oldAt < changedMs);
  const was = {};
  const changed = [];
  if (usable) {
    const [a, b] = [addressLines(old), addressLines(visit)];
    if (a.line1 !== b.line1 || a.line2 !== b.line2) {
      changed.push('address');
      const before = a.line1 !== b.line1 && a.line2 !== b.line2 ? [a.line1, a.line2].filter(Boolean).join(', ') : (a.line1 !== b.line1 ? a.line1 : a.line2);
      was.address = before ? `was ${before}` : 'new';
    }
    if (words(old.access_notes) !== words(visit.access_notes)) {
      changed.push('access');
      was.access = words(old.access_notes) ? `was ${words(old.access_notes)}` : 'new';
    }
    if (words(old.description) !== words(visit.description)) {
      changed.push('problem');
      was.problem = words(old.description) ? `was ${words(old.description)}` : 'new';
    }
    // the time: the window and the plan tiles say what they were (the time matters most)
    const windowWas = (old.scheduled_start || null) !== (visit.scheduled_start || null) || (old.scheduled_end || null) !== (visit.scheduled_end || null);
    if (windowWas) {
      // with AM/PM, as the window beside it ('was 1–4 PM' by '2–5 PM', QA on #112)
      const before = parseWall(old.scheduled_start) ? windowAmPm(parseWall(old.scheduled_start), parseWall(old.scheduled_end)) : '';
      was.window = before ? `was ${before}` : 'new';
    }
    const [op, np] = [planOf(old), planOf(visit)];
    if (op && np && (op.start.minutes !== np.start.minutes || op.start.date !== np.start.date)) was.plan = `was ${clock(op.start.minutes)}`;
    if (windowWas || was.plan) changed.push('time');
    // the diagnosis the office edited (D1-APP): only between two cards that both have it
    const [od, nd] = [old.diagnosis, visit.diagnosis];
    if (od && nd && typeof od === 'object' && typeof nd === 'object' && words(od.text) !== words(nd.text)) {
      changed.push('diagnosis');
      was.diagnosis = words(od.text) ? `was ${words(od.text)}` : 'new';
    }
  }
  if (!changed.length) return { title, line: 'Check the address, problem and notes.', was };
  const named = listWords(changed.map((k) => CHANGE_NAMES[k]));
  return { title, line: `${named.charAt(0).toUpperCase()}${named.slice(1)} changed. Check ${changed.length === 1 ? 'it' : 'them'} before you go.`, was };
}
