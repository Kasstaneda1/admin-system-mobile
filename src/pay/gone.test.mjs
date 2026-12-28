// node --test: the office takes the visit while money is on its way (gone.js, useGone.js), on the
// screens' own code (screenStand.mjs): what the technician reads, what closes, what stays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeStand, later, refuse, lost } from './screenStand.mjs';
import { CARD_MAYBE, CARD_NONE, GONE_DAY, GONE_TITLE, MONEY_MAYBE, MONEY_NONE, attemptMoney, cardMoney, goneText, payMoney } from './gone.js';

const BILL = {
  id: 77, status: 'issued', label: '1042-1', bill_number: 1, total_cents: 9500, balance_cents: 9500, paid_cents: 0,
  payment_status: 'unpaid', payments: [], delivered_at: '2026-12-27T10:00:00Z', company: { name: 'SEMIX' },
  technician: { name: 'Ivan P.' },
};
const VISIT = { id: 21, job_id: 5, client_name: 'Lena Haddad', status: 'scheduled', role: 'main' };
const ROW = { id: 900, kind: 'payment', method: 'cash', amount_cents: 9500, mine: true, voided_at: null, received_at: '2026-12-27T16:31:00Z' };
const DEP = { id: 901, method: 'cash', amount_cents: 5000, received_at: '2026-12-27T16:31:00Z' };
const gone = () => refuse(404);

// The screen over its visit; the visit's own reads answer until the test says otherwise
async function on(name, params = {}, setup = () => {}) {
  const s = makeStand();
  s.api['billAPI.get'] = async () => ({ bill: BILL });
  s.api['myDayAPI.visit'] = async () => ({ visit: VISIT });
  s.api['ackAPI.get'] = async () => null;
  setup(s);
  await s.open('Visit', { id: 21 });
  const screen = await s.open(name, { id: 21, visit: VISIT, bill: BILL, ...params });
  return { s, screen };
}
const said = (s) => s.alerts.map((a) => a.text);
const only = (s, money) => {
  assert.deepEqual(s.alerts.map((a) => a.title), [GONE_TITLE]);
  assert.equal(s.alerts[0].text, goneText(VISIT, money));
};
const tile = (method) => (p) => typeof p.onPick === 'function' && p.off !== undefined && !p.items && method;

// Each screen: how its money is sent, which request waits, what the window says
const SCREENS = [
  { name: 'CashTip', request: 'payAPI.record', send: (h) => h.press('Record'), none: MONEY_NONE },
  { name: 'PayCard', params: { cents: 9500, tipCents: 0 }, request: 'payAPI.record', send: (h) => h.press('Charged'), none: MONEY_NONE },
  { name: 'Pay', request: 'payAPI.record', none: MONEY_NONE, send: async (h) => { h.find((p) => p.form && p.bill).form.pickTile('cash'); await h.rest(); await h.press('Record $95.00'); } },
  { name: 'Deposit', params: { bill: null }, request: 'depositAPI.record', none: MONEY_NONE,
    send: async (h) => { await h.set((p) => p.a11y === 'Deposit amount', 'onChange', '50'); await h.set(tile('cash'), 'onPick', 'cash'); await h.press('Record'); } },
];
const start = async (c) => {
  const answer = later();
  const { s, screen } = await on(c.name, c.params, (st) => { st.api[c.request] = answer.call; });
  screen.rest = s.rest;
  await c.send(screen);
  return { s, screen, answer };
};

for (const c of SCREENS) {
  test(`${c.name}: the visit is taken while the money is sent — a window, and OK goes to the day`, async () => {
    const { s, answer } = await start(c);
    assert.deepEqual(s.alerts, []);
    answer.no(gone());
    await s.rest();
    assert.deepEqual(s.stack, ['MyDay', 'Visit 21', `${c.name} 21`]);   // nothing closes before OK
    only(s, c.none);
    await s.ok();
    assert.deepEqual(s.stack, ['MyDay']);
  });

  test(`${c.name}: left for another visit meanwhile — the window comes, the other visit stays`, async () => {
    const { s, answer } = await start(c);
    await s.back();
    await s.back();
    await s.open('Visit', { id: 31 });
    answer.no(gone());
    await s.rest();
    only(s, c.none);
    await s.ok();
    assert.deepEqual(s.stack, ['MyDay', 'Visit 31']);
  });

  test(`${c.name}: a push opened another visit over it — OK closes neither`, async () => {
    const { s, answer } = await start(c);
    await s.open('Visit', { id: 31 }, { over: true });
    answer.no(gone());
    await s.rest();
    only(s, c.none);
    await s.ok();
    assert.deepEqual(s.stack, ['MyDay', 'Visit 21', `${c.name} 21`, 'Visit 31']);
  });

  test(`${c.name}: opened over another visit — OK leaves that one`, async () => {
    const answer = later();
    const s = makeStand();
    s.api['billAPI.get'] = async () => ({ bill: BILL });
    s.api['myDayAPI.visit'] = async () => ({ visit: VISIT });
    s.api[c.request] = answer.call;
    await s.open('Visit', { id: 31 });
    await s.open('Visit', { id: 21 }, { over: true });
    const screen = await s.open(c.name, { id: 21, visit: VISIT, bill: BILL, ...c.params });
    screen.rest = s.rest;
    await c.send(screen);
    answer.no(gone());
    await s.rest();
    await s.ok();
    assert.deepEqual(s.stack, ['MyDay', 'Visit 31']);
  });

  test(`${c.name}: no answer first, then the visit is gone — the money may be recorded, and the window says so`, async () => {
    const answers = [lost(), gone()];
    const { s, screen } = await on(c.name, c.params, (st) => { st.api[c.request] = async () => { throw answers.shift(); }; });
    screen.rest = s.rest;
    await c.send(screen);
    assert.deepEqual(s.alerts, []);
    await screen.press(c.name === 'PayCard' ? 'Charged' : 'Record');
    only(s, MONEY_MAYBE);
  });
}

for (const c of SCREENS.slice(0, 2)) {
  test(`${c.name}: recorded, and the visit is taken at the same moment — the window says it is recorded`, async () => {
    const pay = await on('Pay');                         // under it, as in the app
    const over = await pay.s.open(c.name, { id: 21, visit: VISIT, bill: BILL, ...c.params });
    pay.s.api[c.request] = async () => { pay.s.api['billAPI.get'] = async () => { throw gone(); }; return { payment: ROW, bill: BILL, created: true }; };
    await c.send(over);
    assert.deepEqual(pay.s.stack, ['MyDay', 'Visit 21', 'Pay 21']);
    assert.equal(pay.s.alerts.length, 1);
    assert.match(pay.s.alerts[0].text, /^Lena Haddad\. \$\d+\.\d\d (card|tip) recorded\. It is no longer/);
    await pay.s.ok();
    assert.deepEqual(pay.s.stack, ['MyDay']);
  });

  test(`${c.name}: recorded while another visit is over it — that one stays, a window says so, and Pay opens on return`, async () => {
    const s = makeStand();
    const answer = later();
    s.api['billAPI.get'] = async () => ({ bill: BILL });
    s.api['payAPI.record'] = answer.call;
    await s.open('Visit', { id: 21 });
    await s.open('Pay', { id: 21, visit: VISIT, bill: BILL });
    const screen = await s.open(c.name, { id: 21, visit: VISIT, bill: BILL, ...c.params });
    await c.send(screen);
    await s.open('Visit', { id: 31 }, { over: true });
    answer.yes({ payment: ROW, bill: BILL, created: true });
    await s.rest();
    assert.equal(s.stack.at(-1), 'Visit 31');
    assert.equal(s.alerts.length, 1);
    assert.match(s.alerts[0].title, /recorded$/);
    assert.equal(s.alerts[0].text, 'Lena Haddad');
    await s.back();
    assert.deepEqual(s.stack, ['MyDay', 'Visit 21', 'Pay 21']);
    assert.match(s.paramsOf('Pay').recorded.line, /recorded$/);
  });

  test(`${c.name}: recorded on the screen — Pay with its line, no window, as before`, async () => {
    const { s, screen } = await on(c.name, c.params, (st) => { st.api['payAPI.record'] = async () => ({ payment: ROW, bill: BILL, created: true }); });
    await c.send(screen);
    assert.deepEqual(s.alerts, []);
    assert.equal(s.stack.at(-1), 'Pay 21');
    assert.match(s.paramsOf('Pay').recorded.line, /recorded$/);
  });
}

test('PayCard: the payment went, the tip met the 404 — the window says what is recorded', async () => {
  const answers = [async () => ({ payment: { ...ROW, method: 'card' }, bill: BILL, created: true }), async () => { throw gone(); }];
  const { s, screen } = await on('PayCard', { cents: 9500, tipCents: 1000 }, (st) => { st.api['payAPI.record'] = () => answers.shift()(); });
  await screen.press('Charged');
  assert.equal(s.alerts.length, 1);
  assert.match(s.alerts[0].text, /^Lena Haddad\. Already recorded: \$95\.00 card.*The rest is not confirmed: ask the office\. It is no longer/);
});

test('Pay: recorded, then the reading of the bill meets the 404 — one window, with the money in it', async () => {
  const { s, screen } = await on('Pay');
  s.api['payAPI.record'] = async () => { s.api['billAPI.get'] = async () => { throw gone(); }; return { payment: ROW, bill: BILL, created: true }; };
  screen.rest = s.rest;
  await SCREENS[2].send(screen);
  assert.equal(s.alerts.length, 1);
  assert.match(s.alerts[0].text, /^Lena Haddad\. \$95\.00 cash recorded.*It is no longer on your day\.$/);
  await s.ok();
  assert.deepEqual(s.stack, ['MyDay']);
});

test('Pay: the payment and the reading of the bill both meet the 404 — one window, the one about the money', async () => {
  const answer = later();
  const { s, screen } = await on('Pay', {}, (st) => { st.api['payAPI.record'] = answer.call; });
  screen.rest = s.rest;
  await SCREENS[2].send(screen);
  const read = later();
  s.api['billAPI.get'] = read.call;
  await s.open('Visit', { id: 31 }, { over: true });
  await s.back();                                        // shown again: the bill is read again
  answer.no(gone());
  await s.rest();
  read.no(gone());
  await s.rest();
  only(s, MONEY_NONE);
});

test('Pay: the reading of the bill meets the 404 first, then the payment — the news of the money is told too', async () => {
  const answer = later();
  const { s, screen } = await on('Pay', {}, (st) => { st.api['payAPI.record'] = answer.call; });
  screen.rest = s.rest;
  await SCREENS[2].send(screen);
  s.api['billAPI.get'] = async () => { throw gone(); };
  await s.open('Visit', { id: 31 }, { over: true });
  await s.back();                                        // shown again: the bill is read again
  assert.deepEqual(said(s), [goneText(VISIT, null)]);
  answer.no(gone());
  await s.rest();
  assert.deepEqual(said(s), [goneText(VISIT, null), goneText(VISIT, MONEY_NONE)]);
});

test('Pay: recorded on Pay itself — the bill is read again once, the old one does not come back', async () => {
  const { s, screen } = await on('Pay');
  screen.rest = s.rest;
  let reads = 0;
  s.api['billAPI.get'] = async () => { reads += 1; return { bill: { ...BILL, payments: [ROW], paid_cents: 9500, balance_cents: 0, payment_status: 'paid' } }; };
  s.api['payAPI.record'] = async () => ({ payment: ROW, bill: BILL, created: true });
  await SCREENS[2].send(screen);
  assert.equal(reads, 1);
  assert.equal(screen.has('Collect'), false);
});

// ---------- the Architect on #146 (1cfc2d1) ----------
const PAID = { ...BILL, payments: [ROW], paid_cents: 9500, balance_cents: 0, payment_status: 'paid' };
const dueOn = (screen) => screen.find((p) => p.rows && p.rows[0] && p.rows[0].key === 'total').rows.find((r) => r.key === 'due').value;
for (const created of [true, false]) {
  test(`Pay: Back to the visit, then ${created ? 'recorded' : 'already recorded'}, and the visit is taken — the window has the money in it`, async () => {
    const answer = later();
    const { s, screen } = await on('Pay', {}, (st) => { st.api['payAPI.record'] = answer.call; });
    screen.rest = s.rest;
    await SCREENS[2].send(screen);
    await s.back();
    let reads = 0;
    s.api['billAPI.get'] = async () => { reads += 1; throw gone(); };
    answer.yes({ payment: ROW, bill: PAID, created });
    await s.rest();
    assert.equal(reads, 1);
    assert.equal(s.alerts.length, 1);
    assert.equal(s.alerts[0].title, GONE_TITLE);
    assert.match(s.alerts[0].text, /^Lena Haddad\. .*\$95\.00.*It is no longer on your day\.$/);
    await s.ok();
    assert.deepEqual(s.stack, ['MyDay']);
  });
  for (const [how, read] of [['is on its way', () => new Promise(() => {})], ['has no connection', async () => { throw lost(); }]]) {
    test(`Pay: ${created ? 'recorded' : 'already recorded'} on Pay itself, the reading ${how} — nothing is due any more`, async () => {
      const { s, screen } = await on('Pay');
      screen.rest = s.rest;
      assert.equal(dueOn(screen), '$95.00');
      s.api['billAPI.get'] = read;
      s.api['payAPI.record'] = async () => ({ payment: ROW, bill: PAID, created });
      await SCREENS[2].send(screen);
      assert.equal(dueOn(screen), '$0.00');
      for (const words of ['Collect', 'Record $']) assert.equal(screen.has(words), false);
    });
  }
}

test('Pay: opened on a visit already taken — the window, no words of money', async () => {
  const { s } = await on('Pay', {}, (st) => { st.api['billAPI.get'] = async () => { throw gone(); }; });
  only(s, null);
  await s.ok();
  assert.deepEqual(s.stack, ['MyDay']);
});

test('Deposit: recorded, then the reading of the visit meets the 404 — the window says it is recorded', async () => {
  const { s, screen } = await on('Deposit', { bill: null });
  s.api['depositAPI.record'] = async () => { s.api['myDayAPI.visit'] = async () => { throw gone(); }; return { deposit: DEP }; };
  await SCREENS[3].send(screen);
  assert.equal(s.alerts.length, 1);
  assert.match(s.alerts[0].text, /^Lena Haddad\. Deposit recorded: Job #5 · \$50\.00.*It is no longer on your day\.$/);
});

test('Pay online: the visit is taken while the code is made — the window; another visit stays', async () => {
  const answer = later();
  const { s } = await on('PayOnline', { cents: 9500 }, (st) => { st.api['payAPI.payLink'] = answer.call; });
  await s.open('Visit', { id: 31 }, { over: true });
  answer.no(gone());
  await s.rest();
  only(s, null);
  await s.ok();
  assert.equal(s.stack.at(-1), 'Visit 31');
});

// ---------- Card payment in the app ----------
// The card form as the SDK gives it: the card is there, Charge runs our confirm handler
function stripeOf(s, { confirm }) {
  let handler = null;
  s.stripe.current = {
    initStripe: async () => {},
    initPaymentSheet: async (o) => { handler = o.intentConfiguration.confirmHandler; return {}; },
    presentPaymentSheet: async () => ({ paymentOption: { label: '•••• 4242' } }),
    confirmPaymentSheetPayment: () => confirm(() => new Promise((resolve) => { handler({ id: 'pm_1' }, false, resolve); })),
  };
}
const cardScreen = async (confirm, setup = () => {}) => {
  const r = await on('PayCardEntry', { cents: 9500, tipCents: 0 }, (st) => {
    stripeOf(st, { confirm });
    st.api['cardAPI.setup'] = async () => ({ publishable_key: 'pk', stripe_account: 'acct', merchant_display_name: 'SEMIX', balance_cents: 9500 });
    setup(st);
  });
  const { startEntry, entryOf } = r.s.load('pay/cardEntry.js');
  const attempt = entryOf(77) || startEntry(77, { requestId: 'r1', amountCents: 9500, tipCents: 0, forKey: 'me' });
  return { ...r, attempt };
};
const readyToCharge = async (screen, s, attempt) => {
  await screen.press('Card details');
  await screen.set((p) => p.label === 'Name' && p.onChange, 'onChange', 'Lena Haddad');
  attempt.signatureFileId = 5;                           // signed: the pad itself is not here
  await screen.set((p) => p.onDrawn, 'onDrawn', true).catch(() => {});
};

test('Card details: the visit is taken before the form opens — the card was not charged', async () => {
  const { s, screen } = await cardScreen(async () => ({}), (st) => { st.api['cardAPI.setup'] = async () => { throw gone(); }; });
  await screen.press('Card details');
  only(s, CARD_NONE);
  await s.ok();
  assert.deepEqual(s.stack, ['MyDay']);
});

test('Charge: the visit is taken — the window, the card was not charged; another visit stays', async () => {
  const answer = later();
  const { s, screen, attempt } = await cardScreen(async (ask) => ({ error: await ask() }), (st) => { st.api['cardAPI.intent'] = answer.call; });
  await readyToCharge(screen, s, attempt);
  await screen.press('Charge $95.00');
  await s.open('Visit', { id: 31 }, { over: true });
  answer.no(gone());
  await s.rest();
  only(s, CARD_NONE);
  await s.ok();
  assert.equal(s.stack.at(-1), 'Visit 31');
});

test('Charge: no answer first, then the 404 — the card may be charged', async () => {
  const answers = [lost(), gone()];
  const { s, screen, attempt } = await cardScreen(async (ask) => ({ error: await ask() }), (st) => { st.api['cardAPI.intent'] = async () => { throw answers.shift(); }; });
  await readyToCharge(screen, s, attempt);
  await screen.press('Charge $95.00');
  assert.deepEqual(s.alerts, []);
  await screen.press('Charge $95.00');
  only(s, CARD_MAYBE);
});

test('Pay after a card charge that still waits for Stripe: the window says the card may be charged', async () => {
  const s = makeStand();
  s.api['billAPI.get'] = async () => { throw gone(); };
  const { startEntry } = s.load('pay/cardEntry.js');
  Object.assign(startEntry(77, { requestId: 'r1', amountCents: 9500, tipCents: 0, forKey: 'me' }), { sent: true, going: true });
  await s.open('Pay', { id: 21, visit: VISIT, bill: BILL });
  assert.deepEqual(said(s), [goneText(VISIT, CARD_MAYBE)]);
});

// ---------- the Architect on #146 ----------
// sent: the client_secret went to Stripe, then Back, and the card screen again
for (const [how, cardApi] of [['Charge again', 'again'], ['Change, before the form opens', 'cardAPI.setup'], ['Change, then Charge', 'cardAPI.intent']]) {
  test(`${how}, with a card already sent: the 404 says the card may be charged`, async () => {
    const s = makeStand();
    s.api['billAPI.get'] = async () => ({ bill: BILL });
    s.api['ackAPI.get'] = async () => null;
    stripeOf(s, { confirm: async (ask) => ({ error: await ask() }) });
    s.api['cardAPI.setup'] = async () => ({ publishable_key: 'pk', stripe_account: 'acct', merchant_display_name: 'SEMIX', balance_cents: 9500 });
    s.api[cardApi === 'again' ? 'cardAPI.intent' : cardApi] = async () => { throw gone(); };
    const { startEntry } = s.load('pay/cardEntry.js');
    const attempt = startEntry(77, { requestId: 'r1', amountCents: 9500, tipCents: 0, forKey: 'me' });
    Object.assign(attempt, { sent: true, card: '•••• 4242', signer: 'Lena Haddad', signatureFileId: 5 });
    await s.open('Visit', { id: 21 });
    const screen = await s.open('PayCardEntry', { id: 21, visit: VISIT, bill: BILL, cents: 9500, tipCents: 0 });
    if (cardApi === 'again') {
      // the form of this attempt is still in the SDK
      s.stripe.current.confirmPaymentSheetPayment = async () => {
        const handler = s.load('pay/cardEntry.js').makeConfirmHandler({ getAttempt: () => attempt, sendIntent: async () => { throw gone(); } });
        return { error: await new Promise((resolve) => { handler({ id: 'pm_1' }, false, resolve); }) };
      };
      await screen.press('Charge $95.00');
      only(s, CARD_MAYBE);
      return;
    }
    screen.find((p) => p.children && p.children.props && p.children.props.children === 'Change').onPress();
    await s.rest();
    if (cardApi === 'cardAPI.intent') {
      attempt.signatureFileId = 6;
      await screen.set((p) => p.label === 'Name' && p.onChange, 'onChange', 'Lena H');
      await screen.press('Charge $95.00');
    }
    only(s, CARD_MAYBE);
  });
}

for (const c of SCREENS.slice(0, 2)) {
  const opened = async () => {
    const s = makeStand();
    const answer = later();
    s.api['billAPI.get'] = async () => ({ bill: BILL });
    s.api['payAPI.record'] = answer.call;
    await s.open('Visit', { id: 21 });
    const pay = await s.open('Pay', { id: 21, visit: VISIT, bill: BILL });
    if (c.name === 'PayCard') await s.open('PayTip', { id: 21, visit: VISIT, bill: BILL });
    const screen = await s.open(c.name, { id: 21, visit: VISIT, bill: BILL, ...c.params });
    await c.send(screen);
    return { s, answer, pay };
  };
  test(`${c.name}: Back while it is sent, then recorded — Pay with its line, no old amount left to send`, async () => {
    const { s, answer } = await opened();
    await s.back();
    answer.yes({ payment: ROW, bill: BILL, created: true });
    await s.rest();
    assert.deepEqual(s.stack, ['MyDay', 'Visit 21', 'Pay 21']);
    assert.match(s.paramsOf('Pay').recorded.line, /recorded$/);
    assert.deepEqual(s.alerts, []);
  });
  // QA on #146: Pay is shown already when the answer comes — no focus, so nothing read the bill again
  const row = c.name === 'CashTip' ? { ...ROW, kind: 'tip', amount_cents: 1900 } : ROW;
  const after = c.name === 'CashTip' ? { ...BILL, payments: [row] }
    : { ...BILL, payments: [row], paid_cents: 9500, balance_cents: 0, payment_status: 'paid' };
  for (const [how, read] of [['the reading is on its way', () => new Promise(() => {})], ['no connection to read it', async () => { throw lost(); }]]) {
    test(`${c.name}: Back to Pay, then recorded — Pay has the server's bill at once, ${how}`, async () => {
      const { s, answer, pay } = await opened();
      while (s.stack.length > 3) await s.back();
      const due = () => pay.find((p) => p.rows && p.rows[0] && p.rows[0].key === 'total').rows.find((r) => r.key === 'due').value;
      assert.equal(due(), '$95.00');
      let reads = 0;
      s.api['billAPI.get'] = () => { reads += 1; return read(); };
      answer.yes({ payment: row, bill: after, created: true });
      await s.rest();
      assert.equal(reads, 1);
      assert.equal(due(), c.name === 'CashTip' ? '$95.00' : '$0.00');
      assert.equal(pay.find((p) => p.rows && p.onVoid !== undefined).rows.length, 1);   // the record is in History
      if (c.name === 'PayCard') for (const words of ['Collect', 'Record $']) assert.equal(pay.has(words), false);
    });
  }
  test(`${c.name}: Back to Pay, then recorded — an older reading of the bill does not bring the old balance back`, async () => {
    const { s, answer, pay } = await opened();
    const old = later();
    s.api['billAPI.get'] = old.call;
    while (s.stack.length > 3) await s.back();           // Pay is shown: it reads the bill
    s.api['billAPI.get'] = async () => ({ bill: after });
    answer.yes({ payment: row, bill: after, created: true });
    await s.rest();
    old.yes({ bill: BILL });
    await s.rest();
    assert.equal(pay.find((p) => p.rows && p.onVoid !== undefined).rows.length, 1);
  });
  test(`${c.name}: Back, then a push opens another visit, then recorded — that visit stays, Pay is right under it`, async () => {
    const { s, answer } = await opened();
    await s.back();
    await s.open('Visit', { id: 31 }, { over: true });
    answer.yes({ payment: ROW, bill: BILL, created: true });
    await s.rest();
    assert.deepEqual(s.stack, ['MyDay', 'Visit 21', 'Pay 21', 'Visit 31']);
    assert.match(s.paramsOf('Pay').recorded.line, /recorded$/);
    assert.match(s.alerts[0].title, /recorded$/);
  });
  // the Architect on #146: Pay is on top, but it is the other visit's
  test(`${c.name}: Back, then Pay of another visit, then recorded — the line goes to its own Pay`, async () => {
    const { s, answer } = await opened();
    await s.back();
    const other = { ...VISIT, id: 31, client_name: 'Omar Reyes' };
    await s.open('Visit', { id: 31 }, { over: true });
    await s.open('Pay', { id: 31, visit: other, bill: BILL }, { over: true, real: false });
    answer.yes({ payment: ROW, bill: BILL, created: true });
    await s.rest();
    assert.deepEqual(s.stack, ['MyDay', 'Visit 21', 'Pay 21', 'Visit 31', 'Pay 31']);
    assert.match(s.paramsOf('Pay', 21).recorded.line, /recorded$/);
    assert.equal(s.paramsOf('Pay', 31).recorded, undefined);
    assert.equal(s.alerts.length, 1);
    assert.match(s.alerts[0].title, /recorded$/);
    assert.equal(s.alerts[0].text, 'Lena Haddad');
  });
  test(`${c.name}: left the visit altogether, then recorded — a window, the other visit stays`, async () => {
    const { s, answer } = await opened();
    while (s.stack.length > 1) await s.back();
    await s.open('Visit', { id: 31 });
    answer.yes({ payment: ROW, bill: BILL, created: true });
    await s.rest();
    assert.deepEqual(s.stack, ['MyDay', 'Visit 31']);
    assert.match(s.alerts[0].title, /recorded$/);
  });
}

const voidIt = async (s, screen, words) => {
  const history = words === 'Void payment';
  if (history) { const h = screen.find((p) => p.onVoid && p.rows); h.onVoid(h.rows[0]); }
  else screen.find((p) => typeof p.accessibilityLabel === 'string' && p.accessibilityLabel.startsWith('Void ') && p.onPress).onPress();
  await s.rest();
  await screen.set((p) => p.accessibilityLabel === 'Why it is voided', 'onChangeText', 'Wrong amount');
  const button = screen.find((p) => p.onPress && p.accessibilityState && 'busy' in p.accessibilityState && JSON.stringify(p.children || '').includes(words));
  button.onPress();
  await s.rest();
};
const soon = () => new Date().toISOString();
test('Pay: recorded, voided, then the 404 — no «recorded» in the window', async () => {
  const row = { ...ROW, received_at: soon(), can_void: true, void_until: new Date(Date.now() + 8e5).toISOString() };
  const bill = { ...BILL, payments: [row], balance_cents: 4500, paid_cents: 5000, payment_status: 'partial' };
  const { s, screen } = await on('Pay', { bill, recorded: { key: 'k1', line: '$50.00 cash recorded' } }, (st) => { st.api['billAPI.get'] = async () => ({ bill }); });
  s.api['payAPI.void'] = async () => ({ bill: BILL });
  await voidIt(s, screen, 'Void payment');
  s.api['billAPI.get'] = async () => { throw gone(); };
  await s.open('Visit', { id: 31 }, { over: true });
  await s.back();
  only(s, null);
});

// the bill in the answer of a record or a void has no online_payments (backend bills.js sendPayment)
test('Pay: a part recorded, then voided — «Pay online» stays without another reading', async () => {
  const online = { link: true, card: true };
  const row = { ...ROW, amount_cents: 5000, received_at: soon(), can_void: true, void_until: new Date(Date.now() + 8e5).toISOString() };
  const part = { ...BILL, payments: [row], balance_cents: 4500, paid_cents: 5000, payment_status: 'partial' };
  const { s, screen } = await on('Pay', {}, (st) => { st.api['billAPI.get'] = async () => ({ bill: { ...BILL, online_payments: online } }); });
  screen.rest = s.rest;
  assert.equal(screen.has('Pay online'), true);
  s.api['billAPI.get'] = () => new Promise(() => {});    // no reading answers from here on
  s.api['payAPI.record'] = async () => ({ payment: row, bill: part, created: true });
  await SCREENS[2].send(screen);
  assert.equal(dueOn(screen), '$45.00');
  await screen.press('Collect');
  assert.equal(screen.has('Pay online'), true);
  s.api['payAPI.void'] = async () => ({ bill: BILL });
  await voidIt(s, screen, 'Void payment');
  assert.equal(dueOn(screen), '$95.00');
  assert.equal(screen.has('Pay online'), true);
  // a bill that says it itself is taken as it is
  s.api['billAPI.get'] = async () => ({ bill: { ...BILL, online_payments: { link: false, card: false } } });
  await s.open('Visit', { id: 31 }, { over: true });
  await s.back();
  assert.equal(screen.has('Pay online'), false);
});

test('Deposit: recorded, voided, and the reading meets the 404 — no «recorded» in the window', async () => {
  const row = { ...DEP, received_at: soon(), mine: true, voided_at: null, can_void: true, void_until: new Date(Date.now() + 8e5).toISOString() };
  const { s, screen } = await on('Deposit', { bill: null });
  s.api['depositAPI.record'] = async () => {
    s.api['myDayAPI.visit'] = async () => ({ visit: { ...VISIT, deposits: { enabled: true, can_take: true, open_cents: 5000, items: [row] } } });
    return { deposit: row };
  };
  await SCREENS[3].send(screen);
  assert.deepEqual(s.alerts, []);
  s.api['payAPI.void'] = async () => { s.api['myDayAPI.visit'] = async () => { throw gone(); }; return {}; };
  await voidIt(s, screen, 'Void deposit');
  only(s, null);
});

for (const [after, error, words] of [
  ['no answer', null, MONEY_MAYBE],
  ['no answer and a refusal before the server looked for the first send', refuse(409, { code: 'deposits_off' }), MONEY_MAYBE],
  ['no answer and a refusal after it', refuse(409, { code: 'job_closed' }), null],
]) {
  test(`Deposit: ${after}, then the reading of the visit meets the 404`, async () => {
    const answers = [lost(), error];
    const { s, screen } = await on('Deposit', { bill: null }, (st) => { st.api['depositAPI.record'] = async () => { throw answers.shift(); }; });
    await SCREENS[3].send(screen);
    if (error) await screen.press('Record');
    s.api['myDayAPI.visit'] = async () => { throw gone(); };
    await s.open('Visit', { id: 31 }, { over: true });
    await s.back();
    only(s, words);
  });
}

test('Pay: the photo of the check meets the 404 — the window, nothing was recorded', async () => {
  const { s, screen } = await on('Pay');
  s.load('pay/takeCheckPhoto.js').takeCheckPhoto = async () => ({ uri: 'x', bytes: new Uint8Array(1) });
  s.api['payAPI.checkPhoto'] = async () => { throw gone(); };
  const form = () => screen.find((p) => p.form && p.bill).form;
  form().pickTile('check');
  await s.rest();
  form().setCheckNumber('1042');
  await s.rest();
  await form().takePhoto();
  await s.rest();
  await screen.press('Record $95.00');
  only(s, MONEY_NONE);
});

// ---------- the words ----------
test('the words: nothing sent, sent without an answer, a part recorded', () => {
  assert.equal(attemptMoney({ answered: {}, uncertain: false }), MONEY_NONE);
  assert.equal(attemptMoney({ answered: {}, uncertain: true }), MONEY_MAYBE);
  assert.match(attemptMoney({ answered: { a: { payment: null } }, uncertain: false }), /^A part is recorded\. The rest/);
  assert.equal(cardMoney({}), CARD_NONE);
  assert.equal(cardMoney({ unclear: true }), CARD_MAYBE);
  assert.equal(payMoney({}), null);
  assert.equal(payMoney({ attempts: [null, { answered: {}, uncertain: false }], entry: { requestId: 'r' } }), null);
  assert.equal(payMoney({ line: '$95.00 cash recorded', attempts: [{ answered: {}, uncertain: true }] }), `$95.00 cash recorded. ${MONEY_MAYBE}`);
  assert.equal(goneText({ client_name: ' ' }, null), GONE_DAY);
  assert.equal(goneText({ client_name: 'Ivan P.' }), `Ivan P. ${GONE_DAY}`);
});
