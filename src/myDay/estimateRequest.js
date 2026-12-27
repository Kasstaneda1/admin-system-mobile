// «Estimate requested · EST-202611-014» under the visit card (D3, design-mockups/visit-diagnosis
// app-after): the visit closed as Estimate needed made or found the job's estimate, and the
// server names it (visit.estimate_request: { id, number, status, status_since, part_where } — only
// when this technician may open it, else null). The line — where the part is, in the words of the
// estimate's card (parts/place.js). A tap opens the estimate (EstimateScreen). No React Native:
// estimateRequest.test.mjs runs it on node.
import { placeOf } from '../parts/place.js';

// { id, title, line, act } or null; act — what the technician has to do, only when there is something
export function estimateRequestOf(visit, today) {
  const e = visit && visit.estimate_request;
  if (!e || !Number.isInteger(e.id)) return null;
  const number = typeof e.number === 'string' && e.number.trim() ? e.number.trim() : `#${e.id}`;
  const place = placeOf(e, today);
  return {
    id: e.id,
    title: `Estimate requested · ${number}`,
    line: [place.where || place.word, place.since ? place.since.replace('Since', 'since') : null].filter(Boolean).join(' · '),
    act: place.need ? place.act : null,
  };
}
