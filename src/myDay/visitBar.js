// The bottom of the visit (design A3 final-visit-onway / sched / closed) and its sheets
// (final-finish, final-noaccess). What shows comes from actions.js barOf; nothing here
// decides what may be pressed. Sizes in pt, colours only tokens.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { colors } from '../constants/colors';
import Icon from './Icon';
import { FinishDiagnosisField } from '../diagnosis/field';
import { PART_NAME_MAX, PART_NUMBER_MAX, finishTitle, notFixedAt } from './actions';
import { SkipButton, ThreeButtons, ThreeTiles } from '../bill/ThreeParts';
import { WORDS, fitSize } from '../utils/fitSize';
import { keyboardFirst } from './keyboardTap';

// A field of the screen has the focus now (myDay/keyboardTap.js keyboardFirst)
export const fieldFocused = () => {
  const state = TextInput.State;
  return !!(state && typeof state.currentlyFocusedInput === 'function' && state.currentlyFocusedInput());
};

// bar: barOf(); pending: { action } while a press waits for the server; failure: { text }
// when it got no answer (Try again sends the same request); blocked: why nothing can be
// pressed now ('Needs connection'), or null; onNote: «Add a note for the office» under a
// closed visit (design final-visit-closed), when notes may be added.
// steps: steps.js stepsOf() — the big button is the visit's next step (usability п. 1, design
// usab-u1-next-step) and the step after it, when this one may be passed, a plain button beside
// On my way; onStep(key) opens it. Without steps (a helper, an old task, no money permission) or
// with no step to press now, the server's bar as before.
// bill: «Open the bill» as the big amber button of a closed visit without steps (no money
// permission: the office issues the bill); billLink: the same as an underlined link under the
// step (design usab-u1), not while Undo shows: { label, onPress } or null
// three: bill/three.js threeOf() — the bill's three buttons (T3, design-mockups/tech-bill-plain):
// a column under On my way / Finish, before Finish too; then the steps' big button is gone, and the
// only one left of them is «Next: …» once all three are done (threeNext) and «Customer approves»
// plain beside Finish. threeBusy / threeFailure / onThree: bill/ThreeParts.js ThreeButtons.
export function ActionBar({ bar, pending, failure, blocked, bottom, onPress, onRetry, onCancel, onNote = null, bill = null, steps = null, onStep = null, billLink = null,
  three = null, threeNext = null, threeBusy = null, threeFailure = null, onThree = null, onSkip = null, hint = null, takeMain = null }) {
  const main = three ? threeNext : steps && steps.main ? steps.main : null;
  if (bar.empty && !failure && !main && !three) return null;
  const waiting = !!pending && !failure;
  const off = waiting || !!failure || !!blocked;
  const spinner = (action) => waiting && pending.action === action;
  // a server's press (Finish, On my way) waits for the connection; a step that opens a screen
  // only for a press in flight — the screen it opens says what works without the connection
  const buttonOf = (b, isStep) => {
    const action = isStep ? b.key : b.action;
    const server = !isStep || !!b.server;
    return { ...b, action, off: server ? off : waiting || !!failure, press: isStep ? () => onStep(b.key) : () => onPress(b.action) };
  };
  // d0 (design-mockups/tech-bill-plain): one lit button, what to do now — On my way while the
  // visit is planned (Finish plain under it), then the steps' own (Finish, later the bill's)
  const omwFirst = !!(bar.primary && bar.primary.action === 'omw');
  const base = omwFirst ? buttonOf(bar.primary, false)
    : main ? buttonOf(main, true) : bar.primary ? buttonOf(bar.primary, false) : null;
  // DP-APP1 (design-mockups/deposit a1): while a deposit waits «Take deposit $X» stands in Finish's
  // place — it opens Get paid (off as Finish would be: a draft is made final on the way)
  const primary = takeMain && base && base.action === 'finish'
    ? { ...takeMain, action: 'take_deposit', off: off || !!takeMain.busy, press: takeMain.onPress } : base;
  // with the three: «Customer approves» (a repair, before Finish) stays a plain step beside Finish
  const approve = three && !omwFirst && steps ? [steps.main, steps.second].find((b) => b && b.key === 'approve') || null : null;
  // with the three under it On my way stands alone (README d0: «On my way», then «Finish …»): the
  // foot would take half the screen with a plain Finish too
  // On my way Optional with Finish (design app-dock m5): the two side by side, no plain Finish under
  const pair = !!bar.pair && omwFirst && !!bar.secondary;
  const finishBeside = pair ? buttonOf(bar.secondary, false) : null;
  const plains = (omwFirst ? [bar.secondary && !three && !pair ? buttonOf(bar.secondary, false) : null] : three ? [
    approve ? buttonOf(approve, true) : null,
    bar.secondary ? buttonOf(bar.secondary, false) : null,
  ] : [
    main && steps.second ? buttonOf(steps.second, true) : null,
    bar.secondary ? buttonOf(bar.secondary, false) : null,
  ]).filter(Boolean);
  const isNext = !omwFirst && !!main && main.tone === 'brand';
  // finished with no bill on this visit (Deposit taken, a recall): the green line first, then
  // «Next: …» a quiet outlined button under it (design-mockups/finish-choice f5)
  const nobill = !!three && three.kind === 'nobill';
  const quietNext = nobill && isNext;
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(bottom, 10) }]}>
      {failure ? (
        <View style={styles.fail} accessibilityRole="alert">
          <Icon name="wifioff" size={16} color={colors.warningFg} />
          <Text style={styles.failText}>{failure.text}</Text>
          <TouchableOpacity style={styles.failBtn} onPress={onRetry} accessibilityRole="button">
            <Text style={styles.failBtnText}>Try again</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.failCancel} onPress={onCancel} accessibilityRole="button" accessibilityLabel="Cancel">
            <Text style={styles.failCancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* with the three (design app-dock) Undo is a link by the tag and No access a link at the end
          of the visit's body (UndoLink, NoAccessLink): the foot keeps one big button and the row */}
      {bar.undo && !three ? (
        <View style={styles.undo}>
          <Text style={styles.undoText} numberOfLines={2}>
            <Text style={styles.undoStrong}>{bar.undo.text}</Text>{` · ${bar.undo.left}`}
          </Text>
          <TouchableOpacity style={[styles.undoBtn, off && styles.off]} disabled={off} onPress={() => onPress(bar.undo.action)} accessibilityRole="button"
            accessibilityLabel={`Undo: ${bar.undo.text}`} accessibilityState={{ disabled: off, busy: spinner(bar.undo.action) }}>
            {spinner(bar.undo.action) ? <ActivityIndicator color={colors.fgOnFill} /> : (
              <>
                <Icon name="undo" size={16} color={colors.fgOnFill} />
                <Text style={styles.undoBtnText}>Undo</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      ) : null}

      {bar.closed && !three ? (
        <View style={styles.closed}>
          <Text style={styles.closedText}>
            <Text style={styles.undoStrong}>{bar.closed.text}</Text>{bar.closed.note ? ` · ${bar.closed.note}` : ''}
          </Text>
        </View>
      ) : null}

      {nobill ? <ThreeButtons three={three} /> : null}

      {/* «what to do now» (steps.js nowWordsOf) over the lit button, in the foot (calm p2) */}
      {hint && primary && !quietNext ? <Text style={styles.hint}>{hint}</Text> : null}

      {pair && primary ? (
        <View style={styles.pairRow}>
          <TouchableOpacity style={[styles.main, styles.pairMain, primary.off && styles.off]} disabled={primary.off} onPress={primary.press} accessibilityRole="button"
            accessibilityLabel="On my way, optional. Tells the office you’re driving." accessibilityState={{ disabled: primary.off, busy: spinner(primary.action) }}>
            {spinner(primary.action) ? <ActivityIndicator color={colors.onAccent} /> : (
              <>
                <Icon name={primary.icon} size={24} color={colors.onAccent} />
                <View style={styles.pairText}>
                  <Text style={styles.mainText} numberOfLines={1}>{primary.label}</Text>
                  <Text style={styles.pairSubLit} numberOfLines={1}>{primary.sub}</Text>
                </View>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={[styles.pairFinish, finishBeside.off && styles.off]} disabled={finishBeside.off} onPress={finishBeside.press} accessibilityRole="button"
            accessibilityLabel="Finish without On my way" accessibilityState={{ disabled: finishBeside.off, busy: spinner(finishBeside.action) }}>
            {spinner(finishBeside.action) ? <ActivityIndicator color={colors.brandPressed} /> : (
              <>
                <Icon name="check" size={24} color={colors.brandPressed} />
                <View style={styles.pairText}>
                  <Text style={styles.pairFinishText} numberOfLines={1}>Finish</Text>
                  <Text style={styles.pairSub} numberOfLines={1}>without it</Text>
                </View>
              </>
            )}
          </TouchableOpacity>
        </View>
      ) : primary && quietNext ? (
        <TouchableOpacity style={[styles.nextQuiet, primary.off && styles.off]} disabled={primary.off} onPress={primary.press} accessibilityRole="button"
          accessibilityState={{ disabled: primary.off }}>
          <Text style={styles.nextQuietText} numberOfLines={1}>{primary.label}</Text>
        </TouchableOpacity>
      ) : primary ? (
        <TouchableOpacity style={[styles.main, isNext && styles.mainNext, primary.off && styles.off]} disabled={primary.off} onPress={primary.press} accessibilityRole="button"
          accessibilityState={{ disabled: primary.off, busy: spinner(primary.action) }}>
          {spinner(primary.action) || primary.busy ? <ActivityIndicator color={isNext ? colors.fgOnFill : colors.onAccent} /> : (
            <>
              <Icon name={primary.icon} size={24} color={isNext ? colors.fgOnFill : colors.onAccent} />
              <Text style={[styles.mainText, isNext && styles.mainTextNext]} numberOfLines={1}>{primary.label}</Text>
            </>
          )}
        </TouchableOpacity>
      ) : null}

      {/* «Skip On my way» under the lit On my way (VS-APP, design app-skip k1) */}
      {omwFirst && bar.skip && onSkip ? <SkipButton words={bar.skip.words} off={off} onPress={() => onSkip(bar.skip.key)} /> : null}

      {plains.length ? (
        <View style={styles.plains}>
          {plains.map((b) => (
            <TouchableOpacity key={b.action} style={[styles.second, styles.secondHalf, b.off && styles.off]} disabled={b.off} onPress={b.press} accessibilityRole="button"
              accessibilityState={{ disabled: b.off, busy: spinner(b.action) }}>
              {spinner(b.action) ? <ActivityIndicator color={colors.fgDefault} /> : (
                <>
                  <Icon name={b.icon} size={20} color={colors.brandPressed} />
                  <Text style={[styles.secondText, { fontSize: fitSize(b.label, 16, 117, WORDS) }]} numberOfLines={1}>{b.label}</Text>
                </>
              )}
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {three && !nobill ? <ThreeTiles three={three} busy={threeBusy} failure={threeFailure} onPress={onThree} onSkip={onSkip} /> : null}

      {bar.noAccess && !three ? (
        <TouchableOpacity style={styles.link} disabled={off} onPress={() => onPress('no_access')} accessibilityRole="button" accessibilityState={{ disabled: off }}>
          {spinner('no_access') ? <ActivityIndicator color={colors.fgDefault} /> : (
            <>
              <Icon name="door" size={18} color={off ? colors.fgMutedField : colors.fgDefault} />
              <Text style={[styles.linkText, off && styles.linkOff]}>No access</Text>
            </>
          )}
        </TouchableOpacity>
      ) : null}

      {bill ? (
        <TouchableOpacity style={styles.main} onPress={bill.onPress} accessibilityRole="button">
          <Icon name="doc" size={24} color={colors.onAccent} />
          <Text style={styles.mainText}>{bill.label}</Text>
        </TouchableOpacity>
      ) : null}
      {/* while Undo shows, the Bill tile is right over the bar: no link, the bar 44 pt lower (Дизайнер, #84) */}
      {billLink && !bar.undo ? (
        <TouchableOpacity style={styles.link} onPress={billLink.onPress} accessibilityRole="button">
          <Text style={styles.billLinkText}>{billLink.label}</Text>
        </TouchableOpacity>
      ) : null}
      {bar.closed && onNote && !three ? (
        <TouchableOpacity style={[styles.noteBtn, !!blocked && styles.off]} disabled={!!blocked} onPress={onNote} accessibilityRole="button"
          accessibilityState={{ disabled: !!blocked }}>
          <Icon name="note" size={20} color={colors.brandPressed} />
          <Text style={styles.ghostText}>Add a note for the office</Text>
        </TouchableOpacity>
      ) : null}
      {bar.closed && onNote && !three && blocked ? <Text style={styles.blocked}>{blocked}</Text> : null}

      {blocked && (bar.primary || bar.secondary || bar.noAccess || bar.undo) ? <Text style={styles.blocked}>{blocked}</Text> : null}
      {bar.line ? <Text style={styles.line}>{bar.line}</Text> : null}
    </View>
  );
}

// Undo by the visit's tag (design app-dock: «Undo · 15 min», 15 pt 700, underlined, 44 pt): undo —
// actions.js undoLinkOf; busy — its press in flight
export function UndoLink({ undo, off, busy, onPress }) {
  if (!undo) return null;
  return (
    <TouchableOpacity style={styles.undoLink} disabled={off} onPress={onPress} accessibilityRole="button" accessibilityLabel={undo.label}
      accessibilityState={{ disabled: off, busy }}>
      {busy ? <ActivityIndicator color={colors.brandPressed} /> : <Text style={[styles.undoLinkText, off && styles.linkOff]}>{undo.text}</Text>}
    </TouchableOpacity>
  );
}

// No access at the end of the visit's body (design app-dock: the door 20, 16 pt 600, underlined, left)
export function NoAccessLink({ off, busy, onPress }) {
  return (
    <TouchableOpacity style={styles.noAccessLink} disabled={off} onPress={onPress} accessibilityRole="button" accessibilityState={{ disabled: off, busy }}>
      {busy ? <ActivityIndicator color={colors.fgDefault} /> : (
        <>
          <Icon name="door" size={20} color={off ? colors.fgMutedField : colors.fgDefault} />
          <Text style={[styles.noAccessText, off && styles.linkOff]}>No access</Text>
        </>
      )}
    </TouchableOpacity>
  );
}

// The strip of the visit's steps over its tiles (usability п. 1, design usab-u1-next-step):
// strip — steps.js stepsOf().strip; done — a tick, the next one — its number on amber, the rest —
// a grey number in a ring; the line between two steps is filled once the first is done
export function StepStrip({ strip, label }) {
  if (!strip || !strip.length) return null;
  return (
    <View style={styles.strip} accessible accessibilityLabel={label}>
      {strip.map((s, i) => (
        <View key={s.key} style={styles.stripItem}>
          {i > 0 ? <View style={[styles.stripLine, styles.stripLineLeft, strip[i - 1].mark === 'done' && styles.stripLineDone]} /> : null}
          {i < strip.length - 1 ? <View style={[styles.stripLine, styles.stripLineRight, s.mark === 'done' && styles.stripLineDone]} /> : null}
          <View style={[styles.stripDot, s.mark === 'done' && styles.stripDotDone, s.mark === 'now' && styles.stripDotNow]}>
            {s.mark === 'done' ? <Icon name="check" size={16} color={colors.fgOnFill} />
              : <Text style={[styles.stripNum, s.mark === 'now' && styles.stripNumNow]}>{s.n}</Text>}
          </View>
          <Text style={[styles.stripLabel, s.mark === 'now' && styles.stripLabelNow]} numberOfLines={1}>{s.label}</Text>
        </View>
      ))}
    </View>
  );
}

// A sheet from the bottom over a dimmed screen (the dim under the sheet too, so its round
// corners show). keyboard: the sheet rises above the keyboard (a field in it); onDismiss: after
// it has gone (iOS), e.g. to open the camera, which cannot open over a closing sheet
export function Sheet({ visible, onClose, children, bottom, keyboard = false, onDismiss }) {
  const Wrap = keyboard ? KeyboardAvoidingView : View;
  const wrapProps = keyboard && Platform.OS === 'ios' ? { behavior: 'padding' } : {};
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} onDismiss={onDismiss} statusBarTranslucent>
      <Wrap style={styles.sheetWrap} {...wrapProps}>
        {/* the keyboard up: a tap on the dim part only puts it away (myDay/keyboardTap.js) */}
        <Pressable style={styles.scrim} onPress={keyboardFirst(Keyboard, onClose, fieldFocused)} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: Math.max(bottom, 16) }]} accessibilityViewIsModal>
          <View style={styles.grab} />
          {children}
        </View>
      </Wrap>
    </Modal>
  );
}

// An outcome's icon, name and hint (design finish-choice .fc-ic .fc-tx); wrap: the hint may take
// two lines (the plain line of one outcome), else one line at 390 pt
function ChoiceBody({ choice, wrap = false }) {
  // the calm look: a grey icon, no coloured tile (the outcome's kind lives in its words)
  return (
    <>
      <View style={styles.choiceIcon}>
        <Icon name={choice.icon} size={22} color={colors.fgSecondary} />
      </View>
      <View style={styles.choiceText}>
        <Text style={styles.choiceTitle}>{choice.title}</Text>
        <Text style={styles.choiceHint} numberOfLines={wrap ? 0 : 1}>{choice.hint}</Text>
      </View>
    </>
  );
}

// «How did it end?»: choices (actions.js finishChoices), one marked, then Finish visit.
// diagnosis (D1-APP, design visit-diagnosis app-finish): the visit's diagnosis under the choices
// where the outcome asks for it — { asks(outcome), needs(outcome), text, failure, sending,
// onChangeText } — or null; «required» where needs (Д-2): empty, Finish waits. The screen saves a
// changed text before the finish (onFinish waits for it). Estimate needed (D3) adds Part needed
// and Part #, both optional: onFinish(outcome, field, part)
// Variant B (design-mockups/finish-choice): fixed on top, NOT FIXED TODAY over the rest (actions.js
// finishChoices, notFixedAt); one outcome only — «Finish as Installation done?», the outcome a
// plain grey line (f4). noDeposit(outcome) → null | { text, take } (deposit/model.js
// noDepositYet): the yellow line under Deposit taken (f3); its «Take a deposit» calls
// onTakeDeposit(outcome) — the screen opens the Deposit screen and this sheet again after it
export function FinishSheet({ visible, choices, initial, subtitle, bottom, onFinish, onClose, diagnosis = null, noDeposit = null, onTakeDeposit = null }) {
  const [chosen, setChosen] = useState(initial);
  const [partName, setPartName] = useState('');
  const [partNumber, setPartNumber] = useState('');
  // Finish pressed with a required diagnosis empty: the hint turns red (until then grey)
  const [tried, setTried] = useState(false);
  useEffect(() => { if (visible) { setChosen(initial); setPartName(''); setPartNumber(''); setTried(false); } }, [visible, initial]);
  useEffect(() => { setTried(false); }, [chosen]);
  const field = !!diagnosis && diagnosis.asks(chosen);
  const required = field && !!diagnosis.needs && diagnosis.needs(chosen);
  const waits = required && !String(diagnosis.text || '').trim();
  const saving = !!diagnosis && diagnosis.sending;
  const askPart = chosen === 'estimate_needed';
  // the field is under the choices: once the keyboard is up, bring it into view (simulator check)
  const scroll = useRef(null);
  // the diagnosis became higher with the text: its last line stays above the keyboard
  const grew = () => { if (Keyboard.isVisible() && scroll.current) scroll.current.scrollToEnd({ animated: false }); };
  const toField = () => setTimeout(() => scroll.current && scroll.current.scrollToEnd({ animated: true }), 300);
  // the keyboard up (diagnosis, Part needed): the first tap on a choice or a button only puts it
  // away — nothing is chosen and the visit is not finished by a stray tap (myDay/keyboardTap.js)
  const tap = (fn) => keyboardFirst(Keyboard, fn, fieldFocused);
  return (
    <Sheet visible={visible} onClose={saving ? () => {} : onClose} bottom={bottom} keyboard={!!diagnosis}>
      <ScrollView ref={scroll} style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollBody} keyboardShouldPersistTaps="handled">
      <Text style={styles.finishTitle} accessibilityRole="header">{finishTitle(choices)}</Text>
      <Text style={styles.finishSub}>{subtitle}</Text>
      {choices.length === 1 ? (
        // nothing to choose: the outcome as a plain line, no radio, no press (design f4)
        <View style={[styles.choice, styles.choiceOne]} accessible accessibilityLabel={`${choices[0].title}. ${choices[0].hint}`}>
          <ChoiceBody choice={choices[0]} wrap />
        </View>
      ) : (
        <View style={styles.choices} accessibilityRole="radiogroup">
          {choices.map((c, i) => {
            const on = c.outcome === chosen;
            const warn = on && noDeposit ? noDeposit(c.outcome) : null;
            return (
              <React.Fragment key={c.outcome}>
                {i === notFixedAt(choices) ? (
                  <View style={styles.divider} accessibilityRole="header">
                    <Text style={styles.dividerText}>NOT FIXED TODAY</Text>
                    <View style={styles.dividerLine} />
                  </View>
                ) : null}
                <TouchableOpacity style={[styles.choice, on && styles.choiceOn]} onPress={tap(() => setChosen(c.outcome))}
                  accessibilityRole="radio" accessibilityState={{ checked: on }}>
                  <ChoiceBody choice={c} />
                  <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
                </TouchableOpacity>
                {warn ? (
                  <View style={styles.noDeposit} accessibilityLiveRegion="polite">
                    <Icon name="warn" size={18} color={colors.warningFg} />
                    <Text style={styles.noDepositText} accessibilityRole="alert">{warn.text}</Text>
                    {warn.take && onTakeDeposit ? (
                      <TouchableOpacity style={styles.noDepositLink} onPress={tap(() => onTakeDeposit(c.outcome))} disabled={saving} accessibilityRole="button">
                        <Text style={styles.noDepositLinkText}>Take a deposit</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ) : null}
              </React.Fragment>
            );
          })}
        </View>
      )}
      {field ? <FinishDiagnosisField text={diagnosis.text} failure={diagnosis.failure} sending={saving} required={required} tried={tried} onChangeText={diagnosis.onChangeText} onFocus={toField} onGrow={grew} /> : null}
      {askPart ? (
        <View style={styles.partRow}>
          <View style={styles.partCell}>
            <Text style={styles.partLabel}>Part needed<Text style={styles.partOpt}> · optional</Text></Text>
            <TextInput style={styles.partField} value={partName} onChangeText={setPartName} onFocus={toField} editable={!saving}
              maxLength={PART_NAME_MAX} accessibilityLabel="Part needed, optional" />
          </View>
          <View style={styles.partCell}>
            <Text style={styles.partLabel}>Part #<Text style={styles.partOpt}> · optional</Text></Text>
            <TextInput style={styles.partField} value={partNumber} onChangeText={setPartNumber} onFocus={toField} editable={!saving}
              maxLength={PART_NUMBER_MAX} autoCapitalize="characters" autoCorrect={false}
              accessibilityLabel="Part number, optional" />
          </View>
        </View>
      ) : null}
      </ScrollView>
      {/* Grey while the diagnosis it needs is empty, and a press then answers in the field above
          (the hint turns red and the field comes into view) instead of doing nothing */}
      <TouchableOpacity style={[styles.main, saving && styles.off, waits && styles.mainWaits]} disabled={saving}
        onPress={tap(() => {
          if (waits) { setTried(true); toField(); return; }
          onFinish(chosen, field, askPart ? { name: partName, number: partNumber } : null);
        })} accessibilityRole="button"
        accessibilityHint={waits ? 'Write the diagnosis first' : undefined}
        accessibilityState={{ disabled: saving || waits, busy: saving }}>
        {saving ? <ActivityIndicator color={colors.onAccent} /> : (
          <>
            <Icon name="check" size={24} color={waits ? colors.fgDisabled : colors.onAccent} />
            <Text style={[styles.mainText, waits && styles.mainTextWaits]}>Finish visit</Text>
          </>
        )}
      </TouchableOpacity>
      <TouchableOpacity style={styles.plain} onPress={tap(onClose)} disabled={saving} accessibilityRole="button">
        <Text style={styles.plainText}>Back</Text>
      </TouchableOpacity>
    </Sheet>
  );
}

// No access in two steps (actions.js noAccessWords): call the customer first, then close
export function NoAccessSheet({ step, words, bottom, onCall, onNext, onClose, onConfirm }) {
  const w = step === 'close' ? words.close : words.call;
  return (
    <Sheet visible={!!step} onClose={onClose} bottom={bottom}>
      <Text style={styles.step}>{w.step.toUpperCase()}</Text>
      <Text style={styles.title} accessibilityRole="header">{w.title}</Text>
      <Text style={styles.sub}>{w.text}</Text>
      {step === 'close' ? (
        <TouchableOpacity style={styles.main} onPress={onConfirm} accessibilityRole="button">
          <Icon name="door" size={22} color={colors.onAccent} />
          <Text style={styles.mainText}>{w.button}</Text>
        </TouchableOpacity>
      ) : (
        <>
          <TouchableOpacity style={styles.main} onPress={onCall} accessibilityRole="button">
            <Icon name="phone" size={22} color={colors.onAccent} />
            <Text style={styles.mainText}>{w.button}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ghost} onPress={onNext} accessibilityRole="button">
            <Text style={styles.ghostText}>{w.skip}</Text>
          </TouchableOpacity>
        </>
      )}
      <TouchableOpacity style={styles.plain} onPress={onClose} accessibilityRole="button">
        <Text style={styles.plainText}>Back</Text>
      </TouchableOpacity>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // On my way Optional and Finish side by side (design app-dock m5: 1.35 : 1, 60 pt)
  pairRow: { flexDirection: 'row', gap: 8 },
  pairMain: { flex: 1.35, minWidth: 0, paddingHorizontal: 12 },
  pairText: { flexShrink: 1, minWidth: 0 },
  pairSubLit: { fontSize: 13, fontWeight: '600', color: colors.onAccent },
  pairFinish: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 54, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  pairFinishText: { fontSize: 17, fontWeight: '700', color: colors.brandPressed },
  pairSub: { fontSize: 13, color: colors.fgSecondary },
  undoLink: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  undoLinkText: { fontSize: 15, fontWeight: '700', color: colors.brandPressed, textDecorationLine: 'underline' },
  noAccessLink: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, alignSelf: 'flex-start', marginTop: 8, marginBottom: 12, marginHorizontal: 16 },
  noAccessText: { fontSize: 16, fontWeight: '600', color: colors.fgDefault, textDecorationLine: 'underline' },
  bar: { paddingHorizontal: 16, paddingTop: 10, gap: 8, borderTopWidth: 1, borderTopColor: colors.borderDefault, backgroundColor: colors.bgCard },
  off: { opacity: 0.45 },
  // Undo as a band (without the three): calm — white, a grey 1 pt frame, the button brand green
  undo: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 6, paddingLeft: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgCard },
  undoText: { flex: 1, fontSize: 15, lineHeight: 20, color: colors.fgDefault },
  undoStrong: { fontWeight: '700' },
  undoBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minWidth: 96, height: 44, paddingHorizontal: 14, borderRadius: 10, backgroundColor: colors.brand },
  undoBtnText: { fontSize: 16, fontWeight: '700', color: colors.fgOnFill },
  // the one orange of the screen (calm): 54 pt, 700, corners 12
  main: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 54, borderRadius: 12, backgroundColor: colors.accent },
  mainText: { fontSize: 18, fontWeight: '700', color: colors.onAccent, flexShrink: 1 },
  hint: { fontSize: 15, lineHeight: 21, color: colors.fgSecondary },
  // all done: «Next: Nguyen T. · 1:30» — the brand's dark button, not the amber one (design usab-u1)
  mainNext: { backgroundColor: colors.brandPressed },
  mainTextNext: { color: colors.fgOnFill },
  // the quiet link under the lit button (design app-skip .sk)
  skip: { alignSelf: 'center', minHeight: 44, marginTop: -8, marginBottom: -6, paddingHorizontal: 14, justifyContent: 'center' },
  skipText: { fontSize: 16, fontWeight: '600', color: colors.brandPressed, textDecorationLine: 'underline' },
  // «Next: …» under the green «Finished 12:53 · no bill» (finish-choice f5, the Designer on #98): outlined
  nextQuiet: { alignItems: 'center', justifyContent: 'center', height: 48, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  nextQuietText: { fontSize: 16, fontWeight: '600', color: colors.brandPressed },
  // the plain buttons under the big one, the full width; two side by side (Finish · On my way)
  plains: { flexDirection: 'row', gap: 8 },
  secondHalf: { flex: 1 },
  billLinkText: { fontSize: 16, fontWeight: '600', color: colors.brandPressed, textDecorationLine: 'underline' },
  // the strip of steps (design usab-u1 .steps)
  strip: { flexDirection: 'row', marginTop: 10, paddingTop: 12, paddingBottom: 10, paddingHorizontal: 4, borderRadius: 12, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgCard },
  stripItem: { flex: 1, minWidth: 0, alignItems: 'center', gap: 6 },
  stripLine: { position: 'absolute', top: 14, height: 2, backgroundColor: colors.borderDefault },
  stripLineLeft: { left: 0, right: '50%' },
  stripLineRight: { left: '50%', right: 0 },
  stripLineDone: { backgroundColor: colors.brand },
  stripDot: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.bgCard, alignItems: 'center', justifyContent: 'center' },
  stripDotDone: { borderColor: colors.brand, backgroundColor: colors.brand },
  stripDotNow: { borderColor: colors.accent, backgroundColor: colors.accent },
  stripNum: { fontSize: 14, fontWeight: '700', color: colors.fgSecondary },
  stripNumNow: { color: colors.onAccent },
  stripLabel: { fontSize: 13, fontWeight: '600', color: colors.fgSecondary },
  stripLabelNow: { fontWeight: '700', color: colors.fgDefault },
  // On my way under Finish: optional, so a plain button (SEMIX_STYLE «Secondary»)
  // calm: white, a grey 1 pt frame, brand words (pressed, like Call)
  second: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  secondText: { fontSize: 16, fontWeight: '600', color: colors.brandPressed, flexShrink: 1 },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 },
  linkText: { fontSize: 17, fontWeight: '600', color: colors.fgDefault, textDecorationLine: 'underline' },
  linkOff: { color: colors.fgMutedField },
  blocked: { fontSize: 14, fontWeight: '600', color: colors.fgSecondary, textAlign: 'center' },
  line: { fontSize: 15, color: colors.fgSecondary, textAlign: 'center', paddingVertical: 4 },
  // «Closed …» without the three: a line of text, no green box (calm)
  closed: { paddingVertical: 6 },
  closedText: { fontSize: 15, lineHeight: 20, color: colors.fgDefault },
  // a press that did not reach the server: dark amber words, a grey frame, no amber fill (calm)
  fail: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, paddingLeft: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgCard },
  failText: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.warningFg },
  failBtn: { height: 44, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand },
  failBtnText: { fontSize: 15, fontWeight: '700', color: colors.fgOnFill },
  failCancel: { height: 44, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  failCancelText: { fontSize: 15, fontWeight: '600', color: colors.warningFg, textDecorationLine: 'underline' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim },
  sheet: { maxHeight: '94%', paddingHorizontal: 16, paddingTop: 8, gap: 10, borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: colors.bgCard },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  // Part needed · Part # (design app-finish .vd-pr)
  partRow: { flexDirection: 'row', gap: 12, marginTop: 4 },
  partCell: { flex: 1, minWidth: 0, gap: 6 },
  partLabel: { fontSize: 14, fontWeight: '600', color: colors.fgSecondary },
  partOpt: { fontWeight: '500', color: colors.fgMutedField },
  partField: { minHeight: 52, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, fontSize: 16, color: colors.fgDefault, backgroundColor: colors.bgCard },
  mainWaits: { backgroundColor: colors.bgSunken },
  mainTextWaits: { color: colors.fgDisabled },
  // room under the last field: Part needed / Part # never end under Finish visit (QA Б13)
  sheetScrollBody: { gap: 10, paddingBottom: 16 },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginBottom: 6, backgroundColor: colors.borderStrong },
  step: { fontSize: 12, fontWeight: '600', letterSpacing: 0.8, color: colors.fgSecondary },
  title: { fontSize: 24, fontWeight: '700', color: colors.fgDefault },
  sub: { fontSize: 15, lineHeight: 20, color: colors.fgSecondary },
  // «How did it end?» (design finish-choice .fc-t .fc-s): 26 pt, the line under it 16 pt
  finishTitle: { fontSize: 26, fontWeight: '700', color: colors.fgDefault },
  finishSub: { fontSize: 16, lineHeight: 21, color: colors.fgSecondary, marginTop: -6 },
  choices: { gap: 8 },
  // as pay/parts Choice: a thin frame; the chosen one a green frame and the radio's green dot, no fill
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgCard },
  choiceOn: { borderColor: colors.brandPressed },
  // one outcome: a grey line, nothing to press (.fc-one)
  choiceOne: { paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.borderSubtle, backgroundColor: colors.bgCard },
  choiceIcon: { width: 28, height: 42, alignItems: 'center', justifyContent: 'center' },
  choiceText: { flex: 1, minWidth: 0 },
  choiceTitle: { fontSize: 17, fontWeight: '600', color: colors.fgDefault },
  choiceHint: { fontSize: 15, color: colors.fgSecondary },
  // NOT FIXED TODAY (.fc-div): 13 pt, 800, spaced, a line to the right
  divider: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4, marginBottom: -2 },
  dividerText: { fontSize: 12, fontWeight: '600', letterSpacing: 0.8, color: colors.fgSecondary },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.borderDefault },
  // Deposit taken with no deposit (.fc-warn)
  // dark amber words, no yellow box
  noDeposit: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingHorizontal: 2 },
  noDepositText: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: colors.warningFg, paddingVertical: 8 },
  noDepositLink: { minHeight: 44, marginLeft: 'auto', justifyContent: 'center' },
  noDepositLinkText: { fontSize: 15, fontWeight: '700', color: colors.brandPressed, textDecorationLine: 'underline' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.bgCard, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.brandPressed },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.brandPressed },
  ghost: { height: 48, borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, alignItems: 'center', justifyContent: 'center' },
  noteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  ghostText: { fontSize: 17, fontWeight: '600', color: colors.brandPressed },
  plain: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  plainText: { fontSize: 17, fontWeight: '600', color: colors.fgDefault, textDecorationLine: 'underline' },
});
