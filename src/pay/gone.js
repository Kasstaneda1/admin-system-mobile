// The office took the visit: the words of that window on every screen, and what it says about the
// money that was on its way (gone.test.mjs). Only words: what was sent and what the server answered is attempts.js and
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
// The charge may have gone through: sent and not settled (also «Back» while Stripe confirmed it),
// or an earlier card of the same payment was (earlier — PayCardEntryScreen, «Change»)
export const cardUnsure = (entry) => !!entry && !!(entryLocked(entry) || entry.unclear || entry.earlier);
// The server refused the charge with 404. entry: the attempt of cardEntry.js before that press
export const cardMoney = (entry) => (cardUnsure(entry) ? CARD_MAYBE : CARD_NONE);
// Pay reads the bill: line — what was just recorded; attempts — this bill's sends; entry — its card
// charge. null: no money was on its way
export function payMoney({ line = null, attempts = [], entry = null }) {
  const words = [
    line ? `${line}.` : null,
    ...attempts.filter((a) => a && answeredCount(a) > 0).map(attemptMoney),
    attempts.some((a) => a && a.uncertain && answeredCount(a) === 0) ? MONEY_MAYBE : null,
    cardUnsure(entry) ? CARD_MAYBE : null,
  ].filter(Boolean);
  return words.length ? words.join(' ') : null;
}
// Whose window it is, first: the technician may be on another visit by then
export function ofClient(visit, text) {
  const client = clientOf(visit);
  return client ? `${client}${client.endsWith('.') ? '' : '.'} ${text}` : text;
}
export const goneText = (visit, money = null) => ofClient(visit, money ? `${money} ${GONE_DAY}` : GONE_DAY);
