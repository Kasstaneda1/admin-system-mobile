// «Call the office» (backend #153: GET /api/my/office → { success, phone, company_name }; OFFICE-BE
// be#326 adds offices: [{ company_id, company_name, phone }] — the phones of the tenant's
// companies from their profiles, one row a number): the phone of the technician's own company;
// null until the office fills it in, and then the app says «Ask the office to add the phone».
// From a visit the app calls the visit's company (visit.company_id; not among offices — phone);
// elsewhere one office is called straight away and two or more give a short choice. The phone
// keeps the last answer per technician (officeStore.js), so the button works offline too, as
// Call and Directions do; an answer kept by an older build (no offices) reads as before.
// Without React Native (office.test.mjs).
import { telLink } from './model.js';

export const OFFICE_V = 1;

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

// The companies of the answer that can be dialled: [{ companyId, name, phone }]
function officesFrom(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((o) => o && typeof o === 'object' && telLink(text(o.phone)))
    .map((o) => ({ companyId: o.company_id ?? null, name: text(o.company_name), phone: text(o.phone) }));
}

// The server's answer → what the phone keeps: { v, userId, phone, name, offices, at }; null for
// an answer of another shape (an old server, an error page)
export function officeFrom(answer, userId, at) {
  if (userId == null || !answer || typeof answer !== 'object' || !('phone' in answer)) return null;
  return { v: OFFICE_V, userId, phone: text(answer.phone), name: text(answer.company_name), offices: officesFrom(answer.offices), at };
}

// What the phone keeps, if it is this technician's
export function officeOf(kept, userId) {
  return kept && kept.v === OFFICE_V && userId != null && kept.userId === userId ? kept : null;
}

const dial = (phone) => {
  const url = telLink(phone);
  return url ? { call: url } : { missing: true };
};

// What a tap does: { call: 'tel:…' }, { choose: [{ text, call }] } (two or more offices, not
// from a visit), { missing: true } (the office has no phone in its settings, or one that cannot
// be dialled) or null (nothing known yet: ask the server).
// visit: the visit the tap is on (its company_id), or null — My day's empty day and the like
export function officeCall(office, visit = null) {
  if (!office) return null;
  // kept by an older build: no offices
  const offices = Array.isArray(office.offices) ? office.offices.filter((o) => o && telLink(o.phone)) : [];
  if (visit) {
    const companyId = visit.company_id ?? null;
    const own = companyId == null ? null : offices.find((o) => o.companyId === companyId);
    return dial(own ? own.phone : office.phone);
  }
  if (offices.length >= 2) {
    return { choose: offices.map((o) => ({ text: o.name ? `${o.name} · ${o.phone}` : o.phone, call: telLink(o.phone) })) };
  }
  return dial(office.phone);
}
