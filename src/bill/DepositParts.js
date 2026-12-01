// «Add deposit» on the visit (DP-APP1; design-mockups/deposit a1, a2, a4, a5; the states come from
// bill/deposit.js depositOf). DepositBill — the bill in the visit's body when the company takes
// deposits: its lines and Total (after Finish — Total alone), then the deposit's rows; Sheet —
// «Deposit»: one field in dollars, 25 % / 50 % only fill it, the rest in words, green «Ask for $X»
// (it saves; the orange one stays the visit's), Remove the deposit when opened again by Change.
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors } from '../constants/colors';
import Icon from '../myDay/Icon';
import { Sheet } from '../myDay/visitBar';
import { Field } from '../pay/parts';
import { taxOf, usd } from './model';
import { dueTyped, nextWords, restLine, sheetOf } from './deposit';

// The lines as one row each: the name and the amount (discounts and the credit as they come)
const lineRows = (bill) => (Array.isArray(bill.lines) ? bill.lines : []).map((l) => ({
  key: `l${l.id}`, name: l.name || 'Line', amount: Number.isFinite(l.amount_cents) ? usd(l.amount_cents) : '',
}));

// bill: the visit's bill (GET …/bill); dep: depositOf(bill); closed: the visit is finished (a5:
// Total, what came in, what is left, «What happens next»); onChange — the lines (a draft);
// onDeposit — the sheet (Add deposit, Change)
export function DepositBill({ bill, dep, closed = false, onChange = null, onDeposit = null, onOpen = null }) {
  const draft = bill.status === 'draft';
  const head = draft ? 'BILL · NOT FINAL YET' : `BILL ${bill.label || `#${bill.bill_number}`}`;
  const tax = taxOf(bill);
  const short = closed && !draft;
  return (
    <View style={s.wrap}>
      {/* the head opens the bill (the calm row did); a draft has «Change» on the right */}
      <TouchableOpacity style={s.headRow} onPress={!draft ? onOpen : null} disabled={draft || !onOpen}
        accessibilityRole={!draft && onOpen ? 'button' : 'header'} accessibilityLabel={!draft && onOpen ? `${head}, open the bill` : head}>
        <Text style={s.head}>{head}</Text>
        {draft && onChange ? (
          <TouchableOpacity style={s.headLink} onPress={onChange} accessibilityRole="button" accessibilityLabel="Change the bill lines">
            <Text style={s.linkText}>Change</Text>
          </TouchableOpacity>
        ) : null}
      </TouchableOpacity>
      <View style={s.rule} />
      {short ? null : (
        <>
          {lineRows(bill).map((r) => (
            <View key={r.key} style={s.row}>
              <Text style={s.name} numberOfLines={2}>{r.name}</Text>
              <Text style={s.amount}>{r.amount}</Text>
            </View>
          ))}
          {Number(bill.credit_cents) > 0 && !(bill.lines || []).some((l) => l.kind === 'diagnostics_credit') ? (
            <View style={s.row}><Text style={s.name}>Diagnostics credit</Text><Text style={s.amount}>{usd(-bill.credit_cents)}</Text></View>
          ) : null}
          <View style={s.row}>
            <Text style={s.quiet}>{tax.label}</Text>
            <Text style={s.quiet}>{usd(bill.tax_cents || 0)}</Text>
          </View>
          <View style={s.rule} />
        </>
      )}
      <View style={s.row} accessible accessibilityLabel={`Total ${usd(bill.total_cents)}`}>
        <Text style={s.total}>Total</Text>
        <Text style={s.total}>{usd(bill.total_cents)}</Text>
      </View>
      {/* the installation's sold bill counts a job deposit it took as paid (carried rows): not twice */}
      {Number(bill.deposits_applied_cents) > 0 && dep.mode !== 'carried' ? (
        <View style={s.row}><Text style={s.name}>Deposits applied</Text><Text style={s.amount}>{usd(-bill.deposits_applied_cents)}</Text></View>
      ) : null}

      <DepositRows dep={dep} closed={closed} onDeposit={onDeposit} />
    </View>
  );
}

// The deposit's rows under Total (a1 due, a2 add, a4 paid, a5 «What happens next»; DP-APP2 carried:
// the installation's sold bill — paid, left to pay, sold when), also on the bill's own screen under
// its totals
// onBill: on the bill's own screen — its totals say «Balance due», so no «Left» row there
export function DepositRows({ dep, closed = false, onDeposit = null, onBill = false }) {
  if (!dep) return null;
  return (
    <>
      {dep.mode === 'add' && dep.paid > 0 && !onBill ? (
        <>
          <View style={s.row} accessible accessibilityLabel={`Paid ${usd(dep.paid)}`}>
            <Text style={s.name}>Paid</Text>
            <Text style={s.amount}>{usd(dep.paid)}</Text>
          </View>
          <View style={s.row} accessible accessibilityLabel={`Left ${usd(dep.left)}`}>
            <Text style={s.name}>Left</Text>
            <Text style={s.amount}>{usd(dep.left)}</Text>
          </View>
        </>
      ) : null}
      {dep.mode === 'add' && onDeposit ? (
        <TouchableOpacity style={s.add} onPress={onDeposit} accessibilityRole="button" accessibilityLabel="Add deposit">
          <Icon name="plus" size={20} color={colors.brandPressed} />
          <Text style={s.linkText}>Add deposit</Text>
        </TouchableOpacity>
      ) : null}
      {dep.mode === 'due' ? (
        <>
          <View style={s.row} accessible={!dep.change} accessibilityLabel={`Deposit due now ${usd(dep.due)}`}>
            <Text style={s.due}>Deposit due now</Text>
            <View style={s.dueRight}>
              {dep.change && onDeposit ? (
                <TouchableOpacity style={s.link} onPress={onDeposit} accessibilityRole="button" accessibilityLabel="Change the deposit">
                  <Text style={s.linkText}>Change</Text>
                </TouchableOpacity>
              ) : null}
              <Text style={s.dueAmount}>{usd(dep.due)}</Text>
            </View>
          </View>
          {dep.rest > 0 ? <Text style={s.restLine}>{`The rest, ${usd(dep.rest)}, is paid when the job is done.`}</Text> : null}
        </>
      ) : null}
      {dep.mode === 'carried' ? (
        <>
          {dep.paid > 0 ? (
            <View style={s.row} accessible accessibilityLabel={`${dep.paidLine}, ${usd(dep.paid)}`}>
              <View style={s.paidLeft}>
                <Icon name="checkc" size={18} color={colors.fgSecondary} />
                <Text style={s.name}>{dep.paidLine}</Text>
              </View>
              <Text style={s.amount}>{usd(dep.paid)}</Text>
            </View>
          ) : null}
          {dep.left !== null && dep.left > 0 && !onBill ? (
            <View style={s.row} accessible accessibilityLabel={`Left to pay ${usd(dep.left)}`}>
              <Text style={s.due}>Left to pay</Text>
              <Text style={s.dueAmount}>{usd(dep.left)}</Text>
            </View>
          ) : null}
          <Text style={s.restLine}>{dep.soldLine}</Text>
        </>
      ) : null}
      {dep.mode === 'paid' ? (
        <>
          <View style={s.row} accessible accessibilityLabel={`${dep.paidLine}, ${usd(dep.paid)}`}>
            <View style={s.paidLeft}>
              <Icon name="checkc" size={18} color={colors.fgSecondary} />
              <Text style={s.name}>{dep.paidLine}</Text>
            </View>
            <Text style={s.amount}>{usd(dep.paid)}</Text>
          </View>
          {onBill ? null : (
            <View style={s.row} accessible accessibilityLabel={`Left at the install, ${usd(dep.left)}`}>
              <Text style={s.name}>Left · at the install</Text>
              <Text style={s.amount}>{usd(dep.left)}</Text>
            </View>
          )}
          {closed ? (
            <View style={s.next}>
              <Text style={s.head} accessibilityRole="header">WHAT HAPPENS NEXT</Text>
              <Text style={s.nextText}>{nextWords(dep)}</Text>
            </View>
          ) : null}
        </>
      ) : null}
    </>
  );
}

// The «Deposit» sheet (a2). bill: the visit's bill; sending; failure: words under the button;
// onAsk(cents) — Ask for $X; onRemove() — Remove the deposit (opened again only)
export function DepositSheet({ visible, bill, sending = false, failure = null, bottom, onAsk, onRemove, onClose }) {
  const sheet = useMemo(() => (bill ? sheetOf(bill) : null), [bill]);
  const [typed, setTyped] = useState('');
  const [tried, setTried] = useState(false);
  // a fresh sheet each time it opens: the due in the field when opened again (Change)
  useEffect(() => {
    if (visible && sheet) { setTyped(sheet.typed); setTried(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  if (!bill || !sheet) return null;
  const amount = dueTyped(typed, sheet);
  const rest = restLine(sheet, bill, amount.cents);
  const ask = () => { setTried(true); if (!amount.error && !sending) onAsk(amount.cents); };
  return (
    <Sheet visible={visible} onClose={sending ? () => {} : onClose} bottom={bottom} keyboard>
      <View style={s.sheet}>
        {/* the cross on the right of the title (a2): a gloved hand does not always swipe a sheet down */}
        <View style={s.sheetHead}>
          <View style={s.sheetHeadText}>
            <Text style={s.sheetTitle} accessibilityRole="header">Deposit</Text>
            <Text style={s.sheetSub}>{`Bill total ${usd(sheet.total)}`}</Text>
          </View>
          <TouchableOpacity style={s.close} onPress={onClose} disabled={sending} hitSlop={8}
            accessibilityRole="button" accessibilityLabel="Close" accessibilityState={{ disabled: sending }}>
            <Icon name="x" size={22} color={colors.fgSecondary} />
          </TouchableOpacity>
        </View>
        <Text style={s.fieldLabel}>Due now</Text>
        <Field big prefix="$" value={typed} onChange={(t) => { setTyped(t); setTried(false); }} keyboard="decimal-pad" max={12} placeholder="0.00"
          label={null} a11y="Deposit due now" autoFocus={!sheet.again} off={sending} />
        <View style={s.percents}>
          {sheet.percents.map((p) => (
            <TouchableOpacity key={p.key} style={[s.percent, (p.off || sending) && s.off]} disabled={p.off || sending}
              onPress={() => { setTyped((p.cents / 100).toFixed(2)); setTried(false); }}
              accessibilityRole="button" accessibilityLabel={`${p.label}, ${p.sub}`} accessibilityState={{ disabled: p.off || sending }}>
              <Text style={s.percentWord}>{p.label}</Text>
              <Text style={s.percentSub}>{p.sub}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {tried && amount.error ? (
          <Text style={s.failure} accessibilityRole="alert">{amount.error}</Text>
        ) : (
          <Text style={s.sheetText}>
            {rest.lead}
            {rest.rest ? <Text style={s.strong}>{` ${rest.rest}`}</Text> : null}
            {rest.tail ? ` ${rest.tail}` : ''}
          </Text>
        )}
        {failure ? <Text style={s.failure} accessibilityRole="alert">{failure}</Text> : null}
        <TouchableOpacity style={[s.askBtn, (sending || !amount.cents) && s.off]} onPress={ask} disabled={sending}
          accessibilityRole="button" accessibilityState={{ disabled: sending, busy: sending }}>
          {sending ? <ActivityIndicator color={colors.fgOnFill} /> : (
            <Text style={s.askText} numberOfLines={1} adjustsFontSizeToFit>{amount.cents && !amount.error ? `Ask for ${usd(amount.cents)}` : 'Ask for the deposit'}</Text>
          )}
        </TouchableOpacity>
        {sheet.again && onRemove ? (
          <TouchableOpacity style={s.remove} onPress={onRemove} disabled={sending} accessibilityRole="button">
            <Text style={s.removeText}>Remove the deposit</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 6 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 },
  // 44 pt to press, without pushing the rule down
  headLink: { minHeight: 44, justifyContent: 'center', marginVertical: -6 },
  head: { fontSize: 12, fontWeight: '600', letterSpacing: 0.8, color: colors.fgSecondary },
  rule: { height: 1, backgroundColor: colors.borderDefault, marginVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 28 },
  name: { flexShrink: 1, fontSize: 16, lineHeight: 22, color: colors.fgDefault },
  amount: { fontSize: 16, color: colors.fgDefault, fontVariant: ['tabular-nums'] },
  quiet: { fontSize: 15, color: colors.fgSecondary, fontVariant: ['tabular-nums'] },
  total: { fontSize: 18, fontWeight: '700', color: colors.fgDefault, fontVariant: ['tabular-nums'] },
  // «Deposit due now»: dark amber — money due now (README «Цвета»)
  due: { fontSize: 16, fontWeight: '600', color: colors.warningFg },
  dueRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dueAmount: { fontSize: 16, fontWeight: '700', color: colors.warningFg, fontVariant: ['tabular-nums'] },
  restLine: { fontSize: 15, lineHeight: 20, color: colors.fgSecondary },
  paidLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontSize: 16, fontWeight: '600', color: colors.brandPressed, textDecorationLine: 'underline' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' },
  next: { gap: 6, marginTop: 14 },
  nextText: { fontSize: 16, lineHeight: 22, color: colors.fgDefault },
  // the sheet
  sheet: { gap: 12 },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  sheetHeadText: { flexShrink: 1 },
  // 44 pt to press; the cross itself sits at the title's top right
  close: { width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'flex-start', marginTop: 2, marginRight: -4 },
  sheetTitle: { fontSize: 24, fontWeight: '700', color: colors.fgDefault },
  sheetSub: { fontSize: 16, lineHeight: 21, color: colors.fgSecondary },
  fieldLabel: { fontSize: 15, fontWeight: '600', color: colors.fgSecondary, marginBottom: -6 },
  percents: { flexDirection: 'row', gap: 10 },
  percent: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgCard },
  percentWord: { fontSize: 16, fontWeight: '700', color: colors.brandPressed },
  percentSub: { fontSize: 14, color: colors.fgSecondary, fontVariant: ['tabular-nums'] },
  sheetText: { fontSize: 16, lineHeight: 22, color: colors.fgSecondary },
  strong: { fontWeight: '700', color: colors.fgDefault },
  failure: { fontSize: 15, lineHeight: 20, color: colors.dangerFg },
  // green, not orange: it saves; the orange «now» stays the visit's (a2)
  askBtn: { minHeight: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand, paddingHorizontal: 16 },
  askText: { fontSize: 18, fontWeight: '700', color: colors.fgOnFill },
  remove: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },
  removeText: { fontSize: 16, fontWeight: '600', color: colors.fgSecondary, textDecorationLine: 'underline' },
  off: { opacity: 0.5 },
});
