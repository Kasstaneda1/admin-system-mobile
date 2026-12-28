// The office took the visit while money was on its way: what the window says about the money
// (gone.test.mjs). Only words: what was sent and what the server answered is attempts.js and
// cardEntry.js. The technician may be on another visit by then, so the customer is named.
import { answeredCount } from './attempts.js';
import { entryLocked } from './cardEntry.js';
import { alreadyLine } from './model.js';

export const GONE_TITLE = 'This visit was changed by the office';
export const GONE_DAY = 'It is no longer on your day.';
export const MONEY_NONE = 'The money was not recorded. Tell the office about it.';
export const MONEY_MAYBE = 'The money sent before may be recorded. Ask the office before you take it again.';
export const CARD_NONE = 'The card was not charged.';
export const CARD_MAYBE = 'The card may be charged. Ask the office before you charge it again.';

export const clientOf = (visit) => (visit && typeof visit.client_name === 'string' ? visit.client_name.trim() : '');

// A record the server refused with 404. attempt: runAttempt's own (attempts.js)
export function attemptMoney(attempt) {
  if (answeredCount(attempt) > 0) {
    const went = Object.values(attempt.answered).map((a) => a.payment).filter(Boolean);
    return `${went.length ? alreadyLine(went) : 'A part is recorded'}. The rest is not confirmed: ask the office.`;
  }
  return attempt.uncertain ? MONEY_MAYBE : MONEY_NONE;
}
// The server refused the charge with 404. entry: the attempt of cardEntry.js; unclear — an earlier
// press of the same one may have charged
export const cardMoney = (entry) => (entry.uncertain || entry.unclear || entry.going ? CARD_MAYBE : CARD_NONE);
// Pay reads the bill: line — what was just recorded; attempts — this bill's sends; entry — its card
// charge. null: no money was on its way
export function payMoney({ line = null, attempts = [], entry = null }) {
  const words = [
    line ? `${line}.` : null,
    ...attempts.filter((a) => a && answeredCount(a) > 0).map(attemptMoney),
    attempts.some((a) => a && a.uncertain && answeredCount(a) === 0) ? MONEY_MAYBE : null,
    entryLocked(entry) ? CARD_MAYBE : null,
  ].filter(Boolean);
  return words.length ? words.join(' ') : null;
}
export function goneText(visit, money) {
  const client = clientOf(visit);
  return [client ? `${client}.` : null, money, GONE_DAY].filter(Boolean).join(' ');
}
