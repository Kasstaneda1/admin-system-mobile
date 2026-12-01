import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_V, officeCall, officeFrom, officeOf } from './office.js';

test('officeFrom keeps the phone and the name of the answer', () => {
  assert.deepEqual(officeFrom({ success: true, phone: ' (718) 555-0100 ', company_name: 'SEMIX Corp' }, 2, 1000),
    { v: OFFICE_V, userId: 2, phone: '(718) 555-0100', name: 'SEMIX Corp', offices: [], at: 1000 });
  // not filled in: null, blank counts as not filled
  assert.deepEqual(officeFrom({ success: true, phone: null, company_name: '  ' }, 2, 1000),
    { v: OFFICE_V, userId: 2, phone: null, name: null, offices: [], at: 1000 });
  // another shape or no technician: nothing to keep
  assert.equal(officeFrom({ success: true }, 2, 1000), null);
  assert.equal(officeFrom('<html>', 2, 1000), null);
  assert.equal(officeFrom(null, 2, 1000), null);
  assert.equal(officeFrom({ phone: '7185550100' }, null, 1000), null);
});

test('officeOf gives only this technician\'s office', () => {
  const kept = officeFrom({ phone: '7185550100', company_name: 'SEMIX Corp' }, 2, 1000);
  assert.equal(officeOf(kept, 2), kept);
  assert.equal(officeOf(kept, 3), null);      // another technician signed in on the phone
  assert.equal(officeOf(kept, null), null);
  assert.equal(officeOf({ ...kept, v: 0 }, 2), null);
  assert.equal(officeOf(null, 2), null);
});

test('officeCall: dial, say the phone is missing, or ask the server', () => {
  assert.deepEqual(officeCall({ phone: '(718) 555-0100' }), { call: 'tel:7185550100' });
  assert.deepEqual(officeCall({ phone: '+1 718 555 0100' }), { call: 'tel:+17185550100' });
  assert.deepEqual(officeCall({ phone: null }), { missing: true });
  assert.deepEqual(officeCall({ phone: 'ask Anna' }), { missing: true });
  assert.equal(officeCall(null), null);
});

// OFFICE-APP (be#326): offices of the company profiles
const TWO = {
  success: true, phone: '(718) 555-0100', company_name: 'SEMIX NY',
  offices: [
    { company_id: 1, company_name: 'SEMIX NY', phone: '(718) 555-0100' },
    { company_id: 2, company_name: ' SEMIX NJ ', phone: ' (201) 555-0177 ' },
  ],
};

test('officeFrom keeps the offices that can be dialled', () => {
  const kept = officeFrom(TWO, 2, 1000);
  assert.deepEqual(kept.offices, [
    { companyId: 1, name: 'SEMIX NY', phone: '(718) 555-0100' },
    { companyId: 2, name: 'SEMIX NJ', phone: '(201) 555-0177' },
  ]);
  // a row that cannot be dialled, a broken row, offices not a list
  assert.deepEqual(officeFrom({ phone: '1', offices: [{ company_id: 3, company_name: 'X', phone: 'ask Anna' }, null, 'x', { company_id: 4, phone: '  ' }] }, 2, 1).offices, []);
  assert.deepEqual(officeFrom({ phone: '1', offices: 'nope' }, 2, 1).offices, []);
  assert.deepEqual(officeFrom({ phone: '1', offices: [{ phone: '7185550100' }] }, 2, 1).offices, [{ companyId: null, name: null, phone: '7185550100' }]);
});

test('officeCall from a visit: the visit\'s company, else the phone', () => {
  const kept = officeFrom(TWO, 2, 1000);
  assert.deepEqual(officeCall(kept, { company_id: 2 }), { call: 'tel:2015550177' });
  assert.deepEqual(officeCall(kept, { company_id: 1 }), { call: 'tel:7185550100' });
  // a company with no phone of its own, an old task without a job, a visit kept by an older server
  assert.deepEqual(officeCall(kept, { company_id: 9 }), { call: 'tel:7185550100' });
  assert.deepEqual(officeCall(kept, { company_id: null }), { call: 'tel:7185550100' });
  assert.deepEqual(officeCall(kept, {}), { call: 'tel:7185550100' });
  // a visit without a company never takes a row without one (only the server's phone)
  const odd = officeFrom({ phone: '(212) 555-0111', offices: [{ company_id: null, phone: '(718) 555-0100' }, { company_id: 2, phone: '(201) 555-0177' }] }, 2, 1);
  assert.deepEqual(officeCall(odd, { company_id: null }), { call: 'tel:2125550111' });
  // from a visit there is never a choice
  assert.equal(officeCall(kept, { company_id: null }).choose, undefined);
  // the company id as the server sends it: a number; a string does not match
  assert.deepEqual(officeCall(kept, { company_id: '2' }), { call: 'tel:7185550100' });
  // nothing to dial from a visit: as before
  assert.deepEqual(officeCall({ phone: null, offices: [] }, { company_id: 1 }), { missing: true });
  assert.equal(officeCall(null, { company_id: 1 }), null);
});

test('officeCall elsewhere: one office or none — the phone; two or more — a choice', () => {
  const kept = officeFrom(TWO, 2, 1000);
  assert.deepEqual(officeCall(kept), { choose: [
    { text: 'SEMIX NY · (718) 555-0100', call: 'tel:7185550100' },
    { text: 'SEMIX NJ · (201) 555-0177', call: 'tel:2015550177' },
  ] });
  // a row without a name: the number alone
  assert.deepEqual(officeCall(officeFrom({ phone: '7185550100', offices: [{ company_id: 1, phone: '7185550100' }, { company_id: 2, company_name: 'NJ', phone: '2015550177' }] }, 2, 1)).choose.map((o) => o.text),
    ['7185550100', 'NJ · 2015550177']);
  const one = officeFrom({ ...TWO, offices: TWO.offices.slice(0, 1) }, 2, 1000);
  assert.deepEqual(officeCall(one), { call: 'tel:7185550100' });
  const none = officeFrom({ success: true, phone: '(212) 555-0111', company_name: 'SEMIX', offices: [] }, 2, 1000);
  assert.deepEqual(officeCall(none), { call: 'tel:2125550111' });
  assert.deepEqual(officeCall(officeFrom({ success: true, phone: null, company_name: null, offices: [] }, 2, 1)), { missing: true });
});

test('officeCall reads an answer kept by an older build (no offices) as before', () => {
  const old = { v: OFFICE_V, userId: 2, phone: '(718) 555-0100', name: 'SEMIX Corp', at: 1000 };
  assert.equal(officeOf(old, 2), old);
  assert.deepEqual(officeCall(old), { call: 'tel:7185550100' });
  assert.deepEqual(officeCall(old, { company_id: 2 }), { call: 'tel:7185550100' });
  assert.deepEqual(officeCall({ ...old, phone: null }), { missing: true });
  assert.deepEqual(officeCall({ ...old, offices: null }), { call: 'tel:7185550100' });
});
