// node --test: a window that comes when the technician may be on another visit already — whose it
// is, and what its button does — on the screens' own code (../pay/screenStand.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeStand, later, refuse } from '../pay/screenStand.mjs';
import { GONE_TITLE, goneText } from '../pay/gone.js';

const VISIT = { id: 21, job_id: 5, client_name: 'Lena Haddad', status: 'scheduled', role: 'main', can_edit_lines: true };
const LINE = { id: 4, kind: 'labor', description: 'Labor', name: 'Labor', quantity: 1, unit_price_cents: 9500, amount_cents: 9500, taxable: false };
const DRAFT = {
  id: 77, visit_id: 21, status: 'draft', bill_number: null, total_cents: 9500, subtotal_cents: 9500, tax_cents: 0, balance_cents: 9500, paid_cents: 0,
  payments: [], deposits: [], lines: [LINE], company: { name: 'SEMIX' }, technician: { name: 'Ivan P.' },
};
const FINAL = { ...DRAFT, status: 'issued', label: '1042-1', bill_number: 1 };
const OTHER = 31;

// Preview of the draft over its bill; «Make final» is pressed, the server has not answered yet
async function making() {
  const s = makeStand();
  const answer = later();
  s.api['billAPI.get'] = async () => ({ bill: DRAFT });
  s.api['billAPI.issue'] = answer.call;
  await s.open('Visit', { id: 21 });
  await s.open('Bill', { id: 21, visit: VISIT }, { real: false });
  const screen = await s.open('BillPreview', { id: 21, visit: VISIT });
  screen.find((p) => p.icon === 'doc' && p.onPress).onPress();
  await s.ok('Make final');
  s.alerts.length = 0;
  return { s, answer, final: async () => { answer.yes({ bill: FINAL, label: '1042-1' }); await s.rest(); } };
}
const isFinal = (s) => {
  assert.equal(s.alerts.length, 1);
  assert.equal(s.alerts[0].title, 'Bill 1042-1 is final');
  assert.match(s.alerts[0].text, /^Lena Haddad\. It is frozen/);
};

test('the bill is final, its preview on the screen: OK opens Send in its place, back is the bill', async () => {
  const { s, final } = await making();
  await final();
  isFinal(s);
  assert.deepEqual(s.stack, ['MyDay', 'Visit 21', 'Bill 21', 'BillPreview 21']);
  await s.ok();
  assert.deepEqual(s.stack, ['MyDay', 'Visit 21', 'Bill 21', 'BillSend 21']);
  assert.equal(s.paramsOf('BillSend').visit, VISIT);
});

test('a push opened another visit meanwhile: it stays, Send of the first waits under it', async () => {
  const { s, final } = await making();
  await s.open('Visit', { id: OTHER }, { over: true });
  await final();
  isFinal(s);
  await s.ok();
  assert.deepEqual(s.stack, ['MyDay', 'Visit 21', 'Bill 21', 'BillSend 21', 'Visit 31']);
});

test('the first visit was left, another one is on the screen: OK opens and closes nothing', async () => {
  for (const more of [[], ['Bill'], ['Bill', 'BillLine']]) {
    const { s, final } = await making();
    while (s.stack.length > 1) await s.back();
    await s.open('Visit', { id: OTHER });
    for (const name of more) await s.open(name, { id: OTHER }, { real: false });
    const was = s.stack;
    await final();
    isFinal(s);
    await s.ok();
    assert.deepEqual(s.stack, was);
  }
});

test('Back while it was made final: Send opens over the visit’s own screen, which stays with its text', async () => {
  for (const [backs, stack, word] of [[1, ['MyDay', 'Visit 21', 'Bill 21', 'BillSend 21'], 'Bill'], [2, ['MyDay', 'Visit 21', 'BillSend 21'], 'Visit']]) {
    const { s, final } = await making();
    for (let i = 0; i < backs; i += 1) await s.back();
    await final();
    await s.ok();
    assert.deepEqual(s.stack, stack);
    assert.equal(s.paramsOf('BillSend').back, word);
  }
});

test('the customer approves again: from the preview only; over another visit the window only says it', async () => {
  const over = refuse(409, { code: 'authorization_exceeded', approved_cents: 5000, current_cents: 9500 });
  const one = await making();
  one.answer.no(over);
  await one.s.rest();
  assert.equal(one.s.alerts[0].title, 'The bill is not final yet');
  assert.match(one.s.alerts[0].text, /^Lena Haddad\. /);
  assert.deepEqual(one.s.alerts[0].buttons, ['Not now', 'Approve again']);

  const two = await making();
  await two.s.open('Visit', { id: OTHER }, { over: true });
  await two.s.open('Approve', { id: OTHER }, { real: false });
  two.answer.no(over);
  await two.s.rest();
  assert.match(two.s.alerts[0].text, /^Lena Haddad\. /);
  assert.deepEqual(two.s.alerts[0].buttons, ['OK']);
  assert.equal(two.s.paramsOf('Approve').id, OTHER);

  // the push was tapped while the window was open
  const three = await making();
  three.answer.no(over);
  await three.s.rest();
  await three.s.open('Visit', { id: OTHER }, { over: true });
  await three.s.open('Approve', { id: OTHER }, { real: false });
  await three.s.ok('Approve again');
  assert.equal(three.s.paramsOf('Approve').id, OTHER);
});

// ---------- «This visit was changed by the office» ----------
const named = (s) => {
  assert.deepEqual(s.alerts.map((a) => [a.title, a.text]), [[GONE_TITLE, goneText(VISIT)]]);
  assert.match(s.alerts[0].text, /^Lena Haddad\. It is no longer on your day\.$/);
};

test('the preview: the visit is taken while the bill is made final — the window names the client', async () => {
  const { s, answer } = await making();
  await s.open('Visit', { id: OTHER }, { over: true });
  answer.no(refuse(404));
  await s.rest();
  named(s);
  await s.ok();
  assert.deepEqual(s.stack, ['MyDay', 'Visit 21', 'Bill 21', 'BillPreview 21', 'Visit 31']);
});

test('the bill and its line: the window names the client', async () => {
  const s = makeStand();
  s.api['billAPI.get'] = async () => ({ bill: DRAFT });
  const saved = later();
  s.api['billAPI.addLine'] = saved.call;
  await s.open('Visit', { id: 21 });
  const bill = await s.open('Bill', { id: 21, visit: VISIT });
  // the bill opens its line with the visit
  bill.find((p) => p.row && p.row.line.id === 4).onPress(LINE);
  assert.equal(s.paramsOf('BillLine').visit, VISIT);
  await s.back();
  const line = await s.open('BillLine', { id: 21, visit: VISIT, mode: 'new', kind: 'labor' });
  await line.set((p) => p.accessibilityLabel === 'Name on the bill', 'onChangeText', 'Drain cleaning');
  await line.set((p) => p.onChangeText && p.keyboardType === 'decimal-pad', 'onChangeText', '95');
  line.find((p) => p.right === 'Done').onRight();
  await s.rest();
  saved.no(refuse(404));
  await s.rest();
  named(s);

  const b = makeStand();
  b.api['billAPI.get'] = async () => { throw refuse(404); };
  await b.open('Visit', { id: 21 });
  await b.open('Bill', { id: 21, visit: VISIT });
  named(b);
});

test('the visit itself: the window names the client', async () => {
  const s = makeStand();
  s.api['myDayAPI.visit'] = async () => { throw refuse(404); };
  await s.open('Visit', { id: 21, visit: VISIT }, { real: true });
  named(s);
  await s.ok();
  assert.deepEqual(s.stack, ['MyDay']);
});

test('every window of a visit that was taken has the client: no screen writes its own words', () => {
  const dir = new URL('../screens/', import.meta.url);
  const using = {};
  for (const file of fs.readdirSync(dir)) {
    const code = fs.readFileSync(new URL(file, dir), 'utf8');
    assert.doesNotMatch(code, /Alert\.alert\([^\n]*(changed by the office'|The visit changed|no longer on your day)/, file);
    assert.doesNotMatch(code, /onPress: \(\) => navigation\.replace\('BillSend'/, file);
    const said = code.match(/Alert\.alert\(GONE_TITLE, goneText\((.*?)\)[,)]/);
    if (said) using[file.replace('Screen.js', '')] = said[1];
    // the bill's line is opened with the visit: its window needs the client
    for (const [, params] of code.matchAll(/navigate\('BillLine', \{([^}]*)/g)) assert.match(params, /\bvisit\b/, file);
  }
  assert.deepEqual(using, {
    Ack: 'visit', Approve: 'visit', Bill: 'visit', BillLine: 'visit', BillPreview: 'visit', Route: '{ client_name: tellClient }', Visit: 'whose.current',
  });
});
