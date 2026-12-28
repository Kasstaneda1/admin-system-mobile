// «Pay» of the visit (design-mockups/payments: pay, pay-part, recorded, paid, void, offline,
// not-given, later). The visit's issued bill and its money come from the server (GET …/bill:
// paid_cents, balance_cents, payment_status, payments); this screen shows them, how much is taken
// now and how it is paid — on one screen (USABILITY_2026-11-24 §5, design tech-app usab-u4-pay:
// a full payment in two taps, Cash → «Record $332.07 cash»; the methods are pay/MethodForm.js).
// What it does:
//   - no issued bill: says so and opens the bill;
//   - issued, not given: the customer gets a copy first (NYC §2-255; T3 d5, design-mockups/
//     tech-bill-plain): «First, the customer gets a copy of the bill.», the bill in one row and
//     the copy's choice (bill/CopyParts.js) — «Email the copy · Get paid» gives it, then the
//     payment; the quiet «Take payment now, send the copy later» takes it at once, the payment
//     goes with before_delivery and «The customer gets the copy later» (the office sends the
//     bill). Only for a company with «Bill before payment» (bill_before_payment, BILLS_MV_DESIGN
//     §3.2а) — without it the customer pays the issued bill at once, nothing about the copy;
//   - the amount: the full balance at once; «Change» opens the amount and «Why only part?» (the
//     server: note_required);
//   - after a record: the green line, «Collect $X now» for a second method, or Later;
//   - one's own record in its first 15 minutes: Void with a reason (the row stays crossed out);
//   - paid in full: the payments, «Add a cash tip», Done;
//   - no connection: the last known numbers, nothing is recorded (the server counts the balance);
//   - a deposit asked on the bill (DP-APP1, design-mockups/deposit a3): the amount is the deposit,
//     «$200.00 · Deposit», «After this, $250.74 is left on the bill.»; Change takes another amount
//     as before; taken — «Done · back to the visit», the rest is for the install.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { colors } from '../constants/colors';
import useLongField from '../utils/useLongField';
import useFieldInSight from '../utils/useFieldInSight';
import { billAPI, payAPI } from '../services/api';
import { attemptOf, forgetBill } from '../pay/attempts';
import { entryOf, forgetEntry } from '../pay/cardEntry';
import { canPayOnline } from '../pay/online';
import { logError } from '../utils/logError';
import { keptWords } from '../session/typed';
import useTyped from '../session/useTyped';
import Icon from '../myDay/Icon';
import { clockAmPm, nowWall } from '../myDay/model';
import { Sheet } from '../myDay/visitBar';
import { usd } from '../bill/model';
import { LATER_REASON, billCardOf, buttonOf } from '../bill/copy';
import { BillCard, CopyChoice, useCopy } from '../bill/CopyParts';
import {
  PART_REASONS, VOID_REASONS, amountOf, chipOf, countWord, dueOf, historyOf, laterOf, laterReasonGiven, moneyText, noBillText, numbersOf, paidAt, payError, stageOf, voidBody,
} from '../pay/model';
import { balanceWord, collectSub } from '../pay/method';
import { MethodFields, useMethodForm } from '../pay/MethodForm';
import { Chip, Field, History, Numbers, Pills, Section, payStyles } from '../pay/parts';
import { depositPayRows, historyLabel } from '../deposit/model';
import { Box, Foot, MainButton, PlainButton, TopBar, billStyles } from '../bill/parts';
import { DEPOSIT_NOTE, afterLine, ownBill, payDeposit } from '../bill/deposit';
import { payMoney } from '../pay/gone';
import { useGone } from '../pay/useGone';


export default function PayScreen({ route, navigation }) {
  const { id, visit, bill: lastBill = null, recorded = null } = route.params || {};
  const insets = useSafeAreaInsets();
  const [bill, setBill] = useState(lastBill);
  const [problem, setProblem] = useState(null);         // { kind, text } of the last read
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(Date.now());
  const seq = useRef(0);
  const gone = useGone(navigation, id, visit);
  // what this screen knows of the money, should the visit be gone (pay/gone.js)
  const paidLine = useRef(null);
  const voided = useRef(null);                          // its key: a payment was voided after it, no «recorded» any more
  if (recorded && recorded.key !== voided.current) paidLine.current = recorded.line;
  const moneyNow = useRef(null);
  moneyNow.current = () => payMoney({
    line: paidLine.current,
    attempts: bill ? ['method', 'card', 'tip'].map((flow) => attemptOf(bill.id, flow)) : [],
    entry: bill ? entryOf(bill.id) : null,
  });

  const load = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    try {
      const data = await billAPI.get(id);
      if (n !== seq.current) return;
      // the bill as it is now shows what went through: the methods start anew (pay/attempts.js)
      if (data.bill) { forgetBill(data.bill.id); forgetEntry(data.bill.id); }
      setBill(data.bill);
      setProblem(null);
    } catch (error) {
      if (n !== seq.current) return;
      const failed = payError(error);
      if (failed.code === 'no_bill') { setBill(null); setProblem(null); return; }
      if (failed.kind === 'failed') logError('Error loading the bill to pay:', error);
      if (failed.kind === 'gone') { gone(moneyNow.current()); return; }
      setProblem(failed);
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [id, gone]);
  useFocusEffect(useCallback(() => { setTick(Date.now()); load(); }, [load]));
  // The bill in the answer of a record or a void: as GET …/bill, only without online_payments
  // (Pay online, the card in this app) — what was read before stays until the next reading
  const showAnswer = useCallback((next) => setBill((b) => (b && b.id === next.id && !next.online_payments
    ? { ...next, online_payments: b.online_payments } : next)), []);
  // back with a record: the server's bill comes with it. This screen may be shown already (Back while
  // it was sent), then no focus comes: the old balance must not stay by «recorded»
  useEffect(() => { if (lastBill) showAnswer(lastBill); }, [lastBill, showAnswer]);
  // the void links count their minutes down
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  // ---------- the amount ----------
  const [collectingFor, setCollectingFor] = useState(null); // after a record: «Collect now» opens the amount again
  const [pick, setPick] = useState('full');
  const [typed, setTyped] = useState('');
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [later, setLater] = useState(null);             // { reason } — the bill is sent later
  const [changing, setChanging] = useState(false);       // «Change»: the amount field and the part
  const recordKey = recorded ? recorded.key : null;
  const scroll = useRef(null);
  const collectY = useRef(0);                            // where «Collect now» starts in the page
  const toCollect = useRef(false);                       // «Collect $X now»: go there once it is drawn
  const scrollToCollect = () => { if (scroll.current) scroll.current.scrollTo({ y: Math.max(0, collectY.current - 8), animated: true }); };
  // a new record (here, or back from the card or tip screens): the amount starts over at the full
  // balance, the choice waits; the page goes up to the green line; the bill is read again, once
  // for a record (its own record reads it by itself, below: this screen may be closed by then)
  const readFor = useRef(null);
  useEffect(() => {
    if (recordKey) {
      if (readFor.current !== recordKey) load();
      readFor.current = recordKey;
      setPick('full');
      setTyped('');
      setReason(null);
      setNote('');
      setChanging(false);
      if (scroll.current) scroll.current.scrollTo({ y: 0, animated: false });
    }
  }, [recordKey, load]);

  const due = bill ? dueOf(bill) : 0;
  // the deposit asked on the bill: the amount at first (a3), until Change
  const depositCents = bill && !changing && pick === 'full' ? payDeposit(bill, due, id) : null;
  const amount = depositCents ? { cents: depositCents, part: depositCents < due, left: due - depositCents, error: null }
    : amountOf({ full: pick === 'full', typed, note }, due);
  const choosePart = (key) => {
    setPick(key);
    if (key === 'part' && !typed) setTyped('');
  };
  const pickReason = (key) => {
    setReason(key);
    // a quick answer is the note's words; the technician may change them
    if (key && (!note.trim() || PART_REASONS.includes(note.trim()))) setNote(key);
    if (!key && PART_REASONS.includes(note.trim())) setNote('');
  };
  // «Change»: the amount field opens with the keyboard — the page goes to it, not under the keys
  const change = () => {
    setChanging(true);
    setPick('part');
    setTyped('');
    requestAnimationFrame(scrollToCollect);
  };
  // the bill is still not given: every payment says why (the server asks each one); the
  // reason of the first payment is the office's, the technician's words go again; a company
  // without «Bill before payment» asks none
  const sentLater = bill ? laterOf(bill, later) : null;
  const form = useMethodForm({
    id, visit, bill, amount, partNote: depositCents ? DEPOSIT_NOTE : note, later: sentLater, navigation,
    // the record went: the green line and «Collect $X now» or Later, over the server's bill; the bill
    // is read again also when the technician left meanwhile (a visit taken: the window says it)
    onRecorded: (r, after) => {
      paidLine.current = r.line;
      readFor.current = r.key;
      if (after) showAnswer(after);
      navigation.setParams({ recorded: r });
      load();
    },
    onGone: gone,
  });
  // back from the card or tip screens with a record: the next payment starts from no method
  const resetForm = form.reset;
  useEffect(() => {
    if (recordKey) resetForm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordKey]);

  // «Pay online» (ONL-APP1): the customer pays the same amount on their own phone, by the QR code;
  // only when the server's flag says the bill may be paid online
  const payOnline = () => {
    if (amount.error) return;
    navigation.navigate('PayOnline', { id, visit, bill, cents: amount.cents, part: amount.part });
  };

  // ---------- the customer's copy first (d5) ----------
  // nothing chosen ahead but Email with an address (copy.js firstWay quiet); a stop scrolls to the choice
  const copy = useCopy({ id, bill, required: true, quiet: true });
  const copyY = useRef(0);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyFail, setCopyFail] = useState(null);
  const giveCopy = async () => {
    if (copyBusy) return;
    setCopyBusy(true);
    setCopyFail(null);
    const r = await copy.give();
    setCopyBusy(false);
    if (!r.ok) {
      if (r.text) { setCopyFail(r.text); if (scroll.current) scroll.current.scrollTo({ y: Math.max(0, copyY.current - 8), animated: true }); }
      return;
    }
    // given: the payment comes next on this screen (the bill read again says delivered)
    if (r.bill) setBill(r.bill); else load();
  };
  // «Take payment now, send the copy later»: the reason goes by itself, the office sends the copy
  const takeLater = () => { setCopyFail(null); setLater({ reason: LATER_REASON }); };

  // ---------- voiding one's own record ----------
  const [voiding, setVoiding] = useState(null);         // the history row
  const [voidChip, setVoidChip] = useState(null);
  const voidField = useLongField({ lines: 3 });
  const voidSight = useFieldInSight();
  const [voidText, setVoidText] = useState('');
  const [voidBusy, setVoidBusy] = useState(false);
  const [voidFailed, setVoidFailed] = useState(null);
  const openVoid = (row) => {
    const back = keptWords.take(`void:${row.payment.id}`);
    setVoiding(row);
    setVoidChip(back ? back.chip : null);
    setVoidText(back ? back.text : '');
    setVoidFailed(null);
  };
  const voidId = voiding ? voiding.payment.id : null;
  useTyped(`void:${voidId}`, () => (voidId !== null && voidText.trim() ? { chip: voidChip, text: voidText } : null));
  const doVoid = async () => {
    if (voidBusy || !voiding) return;
    const { body, error } = voidBody(voidChip, voidText);
    if (error) { setVoidFailed(error); return; }
    setVoidBusy(true);
    setVoidFailed(null);
    try {
      const data = await payAPI.void(id, voiding.payment.id, body.reason);
      if (data && data.bill) showAnswer(data.bill);
      voided.current = recorded ? recorded.key : null;
      paidLine.current = null;
      setVoiding(null);
    } catch (e) {
      const failed = payError(e);
      if (failed.kind === 'failed') logError('Error voiding a payment:', e);
      setVoidFailed(failed.text);
      if (failed.kind === 'refused') load();
    } finally {
      setVoidBusy(false);
    }
  };

  const now = nowWall(Date.now());
  // the deposits this bill took (DEP-APP, design app-repair-pay): first in History, no void
  const rows = useMemo(() => (bill ? [...depositPayRows(visit, bill.label), ...historyOf(bill, tick)] : []), [bill, tick, visit]);
  const offline = problem && problem.kind === 'offline';
  const back = <TopBar back="Visit" title={bill && stageOf(bill) === 'show' && !later ? 'Get paid' : 'Payment'} onBack={() => navigation.goBack()} />;

  if (!bill) {
    return (
      <SafeAreaView edges={['top']} style={billStyles.screen}>
        <StatusBar style="dark" />
        {back}
        <View style={billStyles.noData}>
          {loading && !problem ? <ActivityIndicator color={colors.brand} /> : problem ? (
            <>
              <Text style={billStyles.noDataTitle}>{offline ? 'No connection' : 'Could not load the bill'}</Text>
              <Text style={billStyles.noDataText}>{offline ? 'A payment needs the internet: the server counts the balance. Try again when you are back online.' : problem.text}</Text>
              <View style={styles.stretch}><PlainButton text="Try again" icon="refresh" onPress={load} /></View>
            </>
          ) : (
            <>
              <Text style={billStyles.noDataTitle}>The bill is not final yet</Text>
              <Text style={billStyles.noDataText}>{noBillText(bill)}</Text>
              <View style={styles.stretch}><MainButton text="Open the bill" icon="doc" onPress={() => navigation.navigate('Bill', { id, visit, create: true })} /></View>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  let stage = stageOf(bill);
  if (stage === 'show' && later) stage = 'collect';
  const label = bill.label || `#${bill.bill_number}`;
  const showRecorded = !!recorded && stage !== 'paid';
  const collecting = showRecorded && collectingFor === recordKey;
  const askAmount = stage === 'collect' && !offline && (!showRecorded || collecting);
  const choice = stage === 'collect' && !offline && showRecorded && !collecting;
  // a payment sent without an answer shows what it sent: the amount is not changed
  const shownCents = form.locked ? form.cents : amount.cents;
  const shownPart = form.locked ? form.part : amount.part;
  const open = changing && !form.locked;
  const paid = stage === 'paid' ? paidAt(bill) : null;
  // the words under the amount: «Deposit» while it is the deposit (a3), else as before
  const subOf = () => (depositCents && !form.locked ? 'Deposit' : collectSub(shownPart, shownCents, due, balanceWord(bill)));
  // the deposit just taken (a4): the rest waits for the install — Done first, «Collect the rest» quiet
  const depositTaken = choice && ownBill(bill, id) && Number.isFinite(bill.deposit_requested_cents) && bill.deposit_due_cents === 0;

  return (
    <SafeAreaView edges={['top']} style={billStyles.screen}>
      <StatusBar style="dark" />
      {back}
      <KeyboardAvoidingView style={billStyles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} contentContainerStyle={payStyles.body} keyboardShouldPersistTaps="handled">
          {stage === 'show' && !offline ? (
            <View style={styles.copyFirst} onLayout={(e) => { copyY.current = e.nativeEvent.layout.y; }}>
              <Box kind="warn" icon="doc" title="First, the customer gets a copy of the bill." text="Then you take the payment." />
              <BillCard card={billCardOf(bill, now.date)} compact />
              <CopyChoice copy={copy} label="THE CUSTOMER’S COPY" off={copyBusy} onChange={() => setCopyFail(null)} />
            </View>
          ) : null}
          {stage === 'show' && !offline ? null : <View style={payStyles.top}>
            {stage === 'paid' ? (
              <View style={styles.paidBox} accessible accessibilityLabel={`Paid in full. Bill ${label}, ${usd(bill.total_cents)}`}>
                <Icon name="checkc" size={28} color={colors.fgSecondary} />
                <View style={styles.flex}>
                  <Text style={styles.paidTitle}>{bill.payment_status === 'overpaid' ? 'Paid' : 'Paid in full'}</Text>
                  <Text style={styles.paidSub}>{[`Bill ${label}`, usd(bill.total_cents), paid ? clockAmPm(paid.minutes) : null].filter(Boolean).join(' · ')}</Text>
                </View>
              </View>
            ) : showRecorded ? (
              <Box kind="done" icon="checkc" title={recorded.line} text="Saved on the server. The office sees it now." />
            ) : (
              <Chip chip={chipOf(bill, now)} />
            )}
            <Numbers rows={numbersOf(bill)} />
          </View>}

          {stage === 'paid' && bill.payment_status === 'overpaid' ? (
            <Box kind="info" icon="info" style={payStyles.gap} text={`Paid ${usd(-bill.balance_cents)} more than the bill. The office refunds it.`} />
          ) : null}
          {stage === 'void' ? (
            <Box kind="warn" icon="warn" style={payStyles.gap} title="This bill is void"
              text={bill.replaced_by ? `Take the money on the bill that replaced it${bill.replaced_by.label ? ` (${bill.replaced_by.label})` : ''}.` : 'The office makes a new one. Take the money on the new bill.'} />
          ) : null}
          {stage === 'none' ? (
            <Box kind="info" icon="doc" style={payStyles.gap} title="The bill is not final yet"
              text={noBillText(bill)} />
          ) : null}
          {stage === 'free' ? <Box kind="plain" icon="info" style={payStyles.gap} title="Nothing to pay" text="This bill is $0.00." /> : null}
          {offline ? (
            <Box kind="warn" icon="wifioff" style={payStyles.gap} title="No connection · a payment needs the internet"
              text="The server checks the balance so two phones never count the same money twice. Take the money, then record it when you are back online." />
          ) : problem ? <Box kind="danger" icon="warn" style={payStyles.gap} text={problem.text} /> : null}

          {later && stage === 'collect' && !laterReasonGiven(bill) ? (
            <Box kind="info" icon="info" style={payStyles.gap} title="The bill is sent later" text={`${later.reason}. The office sends ${label} to the customer.`} />
          ) : null}

          {/* no payments yet: no empty History over the methods (the Designer on #92) */}
          {rows.length ? (
            <History rows={rows} label={historyLabel(rows, countWord)} onVoid={offline ? null : openVoid} />
          ) : null}
          {rows.some((r) => r.voidLeft > 0) ? (
            <Text style={payStyles.hint}>Wrong amount or method? Void it in the first 15 minutes. After that, ask the office: an admin voids it.</Text>
          ) : null}

          {askAmount ? (
            <>
              <View onLayout={(e) => {
                collectY.current = e.nativeEvent.layout.y;
                if (toCollect.current) { toCollect.current = false; scrollToCollect(); }
              }}>
                <Section label="Collect now">
                  {open ? (
                    <>
                      <Field big prefix="$" value={pick === 'full' ? moneyText(due) : typed} onChange={(t) => { setPick('part'); setTyped(t); }}
                        keyboard="decimal-pad" max={12} placeholder="0.00" label={null} a11y="Amount to collect now" autoFocus off={form.sending} />
                      <Pills items={[{ key: 'full', label: `${balanceWord(bill)} ${usd(due)}` }, { key: 'part', label: 'Part of it' }]} value={pick} onPick={(k) => k && choosePart(k)} off={form.sending} />
                      {pick === 'part' && amount.cents !== null && amount.cents <= due ? (
                        <View style={styles.leftRow}>
                          <Text style={styles.leftLabel}>Left after this</Text>
                          <Text style={styles.leftValue}>{usd(amount.left)}</Text>
                        </View>
                      ) : pick === 'full' ? <Text style={payStyles.text}>Paying with two methods? Take part now, the rest right after.</Text> : null}
                    </>
                  ) : (
                    <View style={styles.collect}>
                      <View style={styles.flex} accessible accessibilityLabel={`Collect now ${usd(shownCents)}, ${subOf()}`}>
                        <Text style={styles.collectBig}>{usd(shownCents)}</Text>
                        <Text style={styles.collectSub}>{subOf()}</Text>
                      </View>
                      {form.locked ? null : (
                        <TouchableOpacity style={styles.change} onPress={change} disabled={form.sending} accessibilityRole="button" accessibilityLabel="Change the amount">
                          <Text style={styles.changeText}>Change</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                  {depositCents && !open && amount.left > 0 ? <Text style={payStyles.text}>{afterLine(amount.left)}</Text> : null}
                </Section>
              </View>
              {(open && pick === 'part' && amount.part) || (form.locked && shownPart && !String(form.shown.note || '').startsWith(DEPOSIT_NOTE)) ? (
                <Section label="Why only part?" need>
                  {form.locked ? <Text style={payStyles.text}>{form.shown.note}</Text> : (
                    <>
                      <Pills items={PART_REASONS.map((r) => ({ key: r, label: r, toggle: true }))} value={reason} onPick={pickReason} off={form.sending} />
                      <Field label="Note" value={note} onChange={setNote} placeholder="Has $100 cash, rest by check" max={500} off={form.sending}
                        hint={`The office sees it with the payment. ${note.length} of 500`} />
                    </>
                  )}
                </Section>
              ) : null}
              <MethodFields form={form} bill={bill} part={shownPart} />
            </>
          ) : null}

          {stage === 'paid' ? (
            <Section label="Tip">
              <TouchableOpacity style={styles.addRow} onPress={() => navigation.navigate('CashTip', { id, visit, bill })} accessibilityRole="button">
                <Icon name="plus" size={22} color={colors.brandPressed} />
                <Text style={styles.addText}>Add a cash tip</Text>
              </TouchableOpacity>
              <Text style={payStyles.text}>Card tips are taken inside the card payment. Here: cash, or a tip given later. Not part of the bill.</Text>
            </Section>
          ) : null}
        </ScrollView>

        <Foot bottom={insets.bottom} failure={askAmount ? form.failure : stage === 'show' ? copyFail : null}
          note={offline ? `The visit keeps «${usd(due)} due» until it is recorded.` : depositTaken ? `The rest, ${usd(due)}, is paid when the job is done.`
            : choice ? `Later: the visit shows «${usd(due)} left» and the office follows up.`
              : askAmount && !form.locked && amount.error && pick === 'part' ? amount.error
                : askAmount ? (form.shown.tile === 'card' ? 'Hand the phone to the customer for the tip.' : form.holder) : null}>
          {offline ? (
            <>
              <MainButton text="Record · needs internet" off onPress={() => {}} />
              <PlainButton text="Try again" icon="refresh" waiting={loading} onPress={load} />
            </>
          ) : stage === 'show' ? (
            <>
              <MainButton text={copyBusy ? 'Sending the copy…' : buttonOf('pay', copy.way).text} icon={buttonOf('pay', copy.way).icon} waiting={copyBusy} onPress={giveCopy} />
              <TouchableOpacity style={styles.later} onPress={takeLater} disabled={copyBusy} accessibilityRole="button">
                <Text style={styles.laterText}>Take payment now, send the copy later</Text>
              </TouchableOpacity>
            </>
          ) : depositTaken ? (
            <>
              <MainButton text="Done · back to the visit" onPress={() => navigation.goBack()} />
              <PlainButton text={`Collect the rest now · ${usd(due)}`} onPress={() => { toCollect.current = true; setCollectingFor(recordKey); }} />
            </>
          ) : choice ? (
            <>
              <MainButton text={`Collect ${usd(due)} now`} icon="chev" onPress={() => { toCollect.current = true; setCollectingFor(recordKey); }} />
              <PlainButton text={`Later · leave ${usd(due)} due`} onPress={() => navigation.goBack()} />
            </>
          ) : stage === 'none' ? (
            <MainButton text="Open the bill" icon="doc" onPress={() => navigation.navigate('Bill', { id, visit, create: false })} />
          ) : askAmount ? (
            <>
              {form.shown.tile === 'card' ? (
                <MainButton text="Next · add tip" icon="chev" off={!!amount.error} onPress={form.toTip} />
              ) : (
                <MainButton text={form.word ? `Record ${usd(shownCents)} ${form.word}` : 'Choose how they pay'} icon={form.word ? 'check' : null}
                  off={!form.method || form.otherNeed || (!form.locked && !!amount.error)} waiting={form.sending} onPress={form.record} />
              )}
              {canPayOnline(bill) && !form.locked ? <PlainButton text="Pay online · show QR code" off={!!amount.error} onPress={payOnline} /> : null}
            </>
          ) : (
            <MainButton text="Done · back to the visit" onPress={() => navigation.goBack()} />
          )}
        </Foot>
      </KeyboardAvoidingView>


      <Sheet visible={!!voiding} onClose={() => setVoiding(null)} bottom={insets.bottom} keyboard>
        {voiding ? (
          <View style={[payStyles.sheetBody, payStyles.sheetShrink]}>
            <ScrollView {...voidSight.list} contentContainerStyle={payStyles.sheetBody}>
              <Text style={payStyles.sheetTitle} accessibilityRole="header">{`Void ${voiding.amount} ${voiding.tip ? 'tip' : voiding.title.split(' · ').pop().toLowerCase()}?`}</Text>
              <Text style={payStyles.sheetSub}>{`${voiding.title.split(' · ')[0]} · ${voiding.voidLeft} min left to do it yourself`}</Text>
              <Pills items={VOID_REASONS.map((r) => ({ key: r, label: r, toggle: true }))} value={voidChip} onPick={setVoidChip} off={voidBusy} />
              <TextInput style={[payStyles.input, payStyles.longInput, voidField]} onLayout={voidSight.field} value={voidText} onChangeText={setVoidText} multiline maxLength={400} placeholder="What happened"
                placeholderTextColor={colors.fgMutedField} accessibilityLabel="Why it is voided" />
              <Text style={payStyles.sheetSub}>Stays crossed out. The office sees who and why.</Text>
            </ScrollView>
            {voidFailed ? <Text style={payStyles.failed} accessibilityRole="alert">{voidFailed}</Text> : null}
            <TouchableOpacity style={[payStyles.danger, (!voidChip && !voidText.trim()) && payStyles.dangerOff]} onPress={doVoid}
              disabled={voidBusy || (!voidChip && !voidText.trim())} accessibilityRole="button" accessibilityState={{ disabled: voidBusy || (!voidChip && !voidText.trim()), busy: voidBusy }}>
              {voidBusy ? <ActivityIndicator color={colors.dangerFg} /> : (
                <>
                  <Icon name="ban" size={22} color={colors.dangerFg} />
                  <Text style={payStyles.dangerText}>{voiding.tip ? 'Void tip' : 'Void payment'}</Text>
                </>
              )}
            </TouchableOpacity>
            <TouchableOpacity style={payStyles.plainLink} onPress={() => setVoiding(null)} accessibilityRole="button">
              <Text style={payStyles.plainLinkText}>Keep it</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // d5: the copy first — the box, the bill in one row, the choice
  copyFirst: { gap: 14, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  later: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  laterText: { fontSize: 17, fontWeight: '600', color: colors.fgSecondary },
  stretch: { alignSelf: 'stretch', gap: 10 },
  paidBox: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgCard },
  paidTitle: { fontSize: 22, fontWeight: '700', color: colors.fgDefault },
  paidSub: { fontSize: 15, lineHeight: 20, color: colors.fgSecondary },
  leftRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  leftLabel: { fontSize: 16, color: colors.fgSecondary },
  leftValue: { fontSize: 18, fontWeight: '700', color: colors.warningFg, fontVariant: ['tabular-nums'] },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  addText: { fontSize: 17, fontWeight: '600', color: colors.brandPressed },
  // «Collect now»: the full balance in a white box, «Change» on the right (design usab-u4-pay,
  // calm look: no brand fill)
  collect: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgCard },
  collectBig: { fontSize: 32, lineHeight: 38, fontWeight: '700', color: colors.fgDefault, fontVariant: ['tabular-nums'] },
  collectSub: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.fgSecondary },
  change: { minHeight: 44, minWidth: 48, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  changeText: { fontSize: 16, fontWeight: '600', color: colors.brandPressed },
});
