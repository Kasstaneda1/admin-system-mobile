// The pieces the Pay screens share (design-mockups/payments app.css, classes pp-* over the
// bill's iv-*): the chip and TOTAL / PAID / DUE at the top, the pill choices, a radio card,
// the six method tiles, a labelled field, the history of payments. Colours only tokens. The calm
// look (design-mockups/app-calm r-rules): no fills, 1 pt frames, weights up to 700; what is
// picked — a green frame and green words, no fill; money due — dark amber words.
import React from 'react';
import { Image, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { colors } from '../constants/colors';
import Icon from '../myDay/Icon';
import { METHODS, numbersFit } from './model';
import { PHOTO_ADDED, PHOTO_ASK, PHOTO_NOTE } from './checkPhoto';

// The state over the numbers, one line of words with a small grey icon (calm look: no pill):
// given, issued not given — dark amber words («look here»), draft or void
const CHIP = {
  done: [colors.fgDefault, 'check'],
  warn: [colors.warningFg, 'info'],
  neutral: [colors.fgDefault, 'doc'],
};
export function Chip({ chip }) {
  const [fg, icon] = CHIP[chip.kind] || CHIP.neutral;
  return (
    <View style={styles.chip} accessible accessibilityLabel={chip.text}>
      <Icon name={icon} size={16} color={chip.kind === 'warn' ? fg : colors.fgSecondary} />
      <Text style={[styles.chipText, { color: fg }]} numberOfLines={2}>{chip.text}</Text>
    </View>
  );
}

// TOTAL | PAID | DUE in one card; four amounts in two rows (model numbersFit).
// The labels grow with a large iPhone font no more than the amounts
export function Numbers({ rows }) {
  const { lines, size, scale } = numbersFit(rows);
  return (
    <View style={styles.numbers}>
      {lines.map((line, n) => (
        <View key={line[0].key} style={[styles.numberLine, n > 0 && styles.numberLineNext]}>
          {line.map((r, i) => (
            <View key={r.key} style={[styles.number, i > 0 && styles.numberNext]} accessible accessibilityLabel={`${r.label} ${r.value}`}>
              <Text style={styles.numberLabel} numberOfLines={1} maxFontSizeMultiplier={1.2}>{r.label.toUpperCase()}</Text>
              <Text style={[styles.numberValue, r.due && styles.numberDue, { fontSize: size }]} numberOfLines={1} maxFontSizeMultiplier={scale}>{r.value}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

// The head of a step: COLLECT FOR NY-1048 / $100.00 / Part of $175.29 · $75.29 left after this
export function BigHead({ label, big, sub }) {
  return (
    <View style={styles.bigHead} accessible accessibilityLabel={[label, big, sub].filter(Boolean).join(', ')}>
      <Text style={styles.label}>{label.toUpperCase()}</Text>
      <Text style={styles.big}>{big}</Text>
      {sub ? <Text style={styles.bigSub}>{sub}</Text> : null}
    </View>
  );
}

// A white section with its label (and «Required» on the right)
export function Section({ label, need = false, children, style }) {
  return (
    <View style={[styles.section, style]}>
      {label ? (
        <View style={styles.sectionHead}>
          <Text style={styles.label} accessibilityRole="header">{label.toUpperCase()}</Text>
          {need ? <Text style={styles.need}>Required</Text> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

// Pills in a row that wrap: «✓ Full balance $175.29» «Part of it»
export function Pills({ items, value, onPick, off = false }) {
  return (
    <View style={styles.pills} accessibilityRole="radiogroup">
      {items.map((it) => {
        const on = value === it.key;
        return (
          <TouchableOpacity key={it.key} style={[styles.pill, on && styles.pillOn]} onPress={() => onPick(on && it.toggle ? null : it.key)} disabled={off}
            accessibilityRole="radio" accessibilityState={{ checked: on, disabled: off }} accessibilityLabel={it.label}>
            {on ? <Icon name="check" size={18} color={colors.brandPressed} /> : null}
            <Text style={[styles.pillText, on && styles.pillTextOn]}>{it.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// A radio card (design .iv-opt): title and the words under it
export function Choice({ on, title, sub, onPress, off = false }) {
  return (
    <TouchableOpacity style={[styles.choice, on && styles.choiceOn]} onPress={onPress} disabled={off}
      accessibilityRole="radio" accessibilityState={{ checked: on, disabled: off }} accessibilityLabel={sub ? `${title}. ${sub}` : title}>
      <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
      <View style={styles.flex}>
        <Text style={styles.choiceText}>{title}</Text>
        {sub ? <Text style={styles.choiceSub}>{sub}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

// The mark of a picked tile: a 16 pt check in its top right corner (Дизайнер к #117: no fill,
// the frame alone is not enough)
export function PickedMark() {
  return <Icon name="check" size={16} color={colors.brandPressed} style={styles.picked} />;
}

// PAY WITH: Cash Check Card / Zelle Venmo Other (only: the methods to show); grey icons, the
// picked one — green frame, icon and word, a check in the corner
export function MethodTiles({ value, onPick, only = null, off = false }) {
  const list = only ? METHODS.filter((m) => only.includes(m.method)) : METHODS;
  return (
    <View style={styles.tiles} accessibilityRole="radiogroup">
      {list.map((m) => {
        const on = value === m.method;
        return (
          <TouchableOpacity key={m.method} style={[styles.tile, on && styles.tileOn]} onPress={() => onPick(m.method)} disabled={off}
            accessibilityRole="radio" accessibilityState={{ checked: on, disabled: off }} accessibilityLabel={m.word}>
            {on ? <PickedMark /> : null}
            <Icon name={m.icon} size={26} color={on ? colors.brandPressed : colors.fgSecondary} />
            <Text style={[styles.tileText, on && styles.tileTextOn]}>{m.word}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// NOTE · optional and its field
// off: shown, not editable (a payment sent without an answer keeps what it sent, pay/attempts.js)
export function Field({ label, optional = false, value, onChange, placeholder, hint = null, max = 500, keyboard = 'default', big = false, prefix = null, autoFocus = false, a11y = null, off = false }) {
  return (
    <View style={styles.field}>
      {label ? (
        <Text style={styles.label}>
          {label.toUpperCase()}
          {optional ? <Text style={styles.optional}> · optional</Text> : null}
        </Text>
      ) : null}
      <View style={[styles.inputWrap, big && styles.inputBig]}>
        {prefix ? <Text style={[styles.prefix, big && styles.prefixBig]}>{prefix}</Text> : null}
        <TextInput style={[styles.input, big && styles.inputBigText]} value={value} onChangeText={onChange} placeholder={placeholder}
          placeholderTextColor={colors.fgMutedField} maxLength={max} keyboardType={keyboard} autoCorrect={false} autoFocus={autoFocus}
          returnKeyType="done" accessibilityLabel={a11y || label || placeholder} editable={!off} />
      </View>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

// The photo of a check (design method-check, «pp-shot»): not taken — a row with the camera, the
// photo is optional; taken — a thumbnail of it, «Retake». photo: { uri } or null
export function CheckPhotoRow({ photo, onTake, off = false }) {
  if (!photo) {
    return (
      <TouchableOpacity style={styles.shotAsk} onPress={onTake} disabled={off} accessibilityRole="button"
        accessibilityLabel={`${PHOTO_ASK}, optional`} accessibilityState={{ disabled: off }}>
        <View style={styles.shotIcon}><Icon name="camera" size={24} color={colors.brandPressed} /></View>
        <View style={styles.flex}>
          <Text style={styles.shotAskTitle}>{PHOTO_ASK}</Text>
          <Text style={styles.shotSub}>{`Optional. ${PHOTO_NOTE}`}</Text>
        </View>
      </TouchableOpacity>
    );
  }
  return (
    <View style={styles.shot}>
      <Image source={{ uri: photo.uri }} style={styles.shotThumb} accessibilityIgnoresInvertColors accessible={false} />
      <View style={styles.flex}>
        <Text style={styles.shotTitle}>{PHOTO_ADDED}</Text>
        <Text style={styles.shotSub}>{PHOTO_NOTE}</Text>
      </View>
      <TouchableOpacity style={styles.shotLink} onPress={onTake} disabled={off} accessibilityRole="button" accessibilityLabel="Retake the photo of the check">
        <Text style={styles.shotLinkText}>Retake</Text>
      </TouchableOpacity>
    </View>
  );
}

// HISTORY · 2 PAYMENTS: the rows of model.historyOf; a void link on one's own fresh record
export function History({ rows, label, onVoid, off = false }) {
  return (
    <Section label={label}>
      {rows.length ? rows.map((r, i) => (
        <View key={r.key} style={[styles.payRow, i > 0 && styles.payRowNext, r.voided && styles.payRowVoid]} accessible
          accessibilityLabel={[r.title, r.sub, r.amount, r.voided ? r.voidLine : null].filter(Boolean).join(', ')}>
          <View style={styles.payTop}>
            <Text style={[styles.payTitle, r.voided && styles.struck]}>{r.title}</Text>
            <Text style={[styles.payAmount, r.voided && styles.struck, r.tip && styles.payTip]}>{r.amount}</Text>
          </View>
          {r.sub ? <Text style={styles.paySub}>{r.sub}</Text> : null}
          {r.voidLine ? <Text style={styles.voidLine}>{r.voidLine}</Text> : null}
          {r.voidLeft > 0 && onVoid ? (
            <TouchableOpacity style={styles.voidLink} onPress={() => onVoid(r)} disabled={off} accessibilityRole="button" accessibilityLabel={`Void ${r.amount}, ${r.voidLeft} minutes left`}>
              <Icon name="ban" size={18} color={colors.dangerFg} />
              <Text style={styles.voidText}>{`Void · ${r.voidLeft} min left`}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )) : <Text style={styles.quiet}>No payments yet</Text>}
    </Section>
  );
}

export const payStyles = StyleSheet.create({
  top: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14, gap: 10, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  gap: { marginHorizontal: 16, marginTop: 12 },
  body: { paddingBottom: 40 },
  sheetTitle: { fontSize: 24, fontWeight: '700', color: colors.fgDefault },
  sheetSub: { fontSize: 16, lineHeight: 21, color: colors.fgSecondary },
  sheetBody: { gap: 12 },
  sheetShrink: { flexShrink: 1 }, // a list in the sheet (utils/useFieldInSight.js) gives way to its buttons
  failed: { fontSize: 15, lineHeight: 20, color: colors.dangerFg },
  plainLink: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  plainLinkText: { fontSize: 17, fontWeight: '600', color: colors.brandPressed },
  danger: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 48, borderRadius: 10, borderWidth: 1, borderColor: colors.dangerBorder, backgroundColor: colors.bgCard },
  dangerOff: { opacity: 0.5 },
  dangerText: { fontSize: 16, fontWeight: '600', color: colors.dangerFg },
  hint: { paddingHorizontal: 16, paddingTop: 10, fontSize: 15, lineHeight: 20, color: colors.fgSecondary },
  text: { fontSize: 16, lineHeight: 22, color: colors.fgSecondary },
  input: { minHeight: 52, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard, fontSize: 17, color: colors.fgDefault },
  longInput: { paddingVertical: 12 }, // with utils/useLongField.js
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shotAsk: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  shotIcon: { width: 52, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 6, borderWidth: 1, borderColor: colors.borderDefault },
  shotAskTitle: { fontSize: 16, fontWeight: '600', color: colors.brandPressed },
  shot: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 8, paddingLeft: 10, paddingRight: 4, borderRadius: 10, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgCard },
  shotThumb: { width: 52, height: 40, borderRadius: 6, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgCard },
  shotTitle: { fontSize: 15, fontWeight: '600', color: colors.fgDefault },
  shotSub: { fontSize: 13, lineHeight: 17, color: colors.fgSecondary },
  shotLink: { minHeight: 44, minWidth: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  shotLinkText: { fontSize: 15, fontWeight: '600', color: colors.brandPressed },
  chip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, maxWidth: '100%' },
  chipText: { flexShrink: 1, fontSize: 15, fontWeight: '600' },
  numbers: { borderRadius: 12, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgCard },
  numberLine: { flexDirection: 'row' },
  numberLineNext: { borderTopWidth: 1, borderTopColor: colors.borderDefault },
  number: { flex: 1, paddingHorizontal: 12, paddingVertical: 10 },
  numberNext: { borderLeftWidth: 1, borderLeftColor: colors.borderDefault },
  numberLabel: { fontSize: 12, fontWeight: '600', letterSpacing: 0.8, color: colors.fgSecondary },
  numberValue: { fontSize: 20, fontWeight: '700', color: colors.fgDefault, fontVariant: ['tabular-nums'] },
  numberDue: { color: colors.warningFg },
  bigHead: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  big: { fontSize: 40, lineHeight: 48, fontWeight: '700', color: colors.fgDefault, fontVariant: ['tabular-nums'] },
  bigSub: { fontSize: 16, lineHeight: 21, color: colors.fgSecondary },
  section: { marginTop: 10, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14, gap: 10, backgroundColor: colors.bgCard, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.borderSubtle },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 12, fontWeight: '600', letterSpacing: 0.8, color: colors.fgSecondary },
  optional: { fontWeight: '600', letterSpacing: 0, color: colors.fgSecondary },
  need: { fontSize: 13, fontWeight: '600', color: colors.fgSecondary },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  pillOn: { borderColor: colors.brandPressed },
  pillText: { fontSize: 16, fontWeight: '600', color: colors.fgDefault },
  pillTextOn: { color: colors.brandPressed },
  choice: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: 56, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgCard },
  choiceOn: { borderColor: colors.brandPressed },
  radio: { width: 22, height: 22, marginTop: 1, borderRadius: 11, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.bgCard, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.brandPressed },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.brandPressed },
  choiceText: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: colors.fgDefault },
  choiceSub: { marginTop: 2, fontSize: 15, lineHeight: 20, color: colors.fgSecondary },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '31.6%', flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 68, borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  tileOn: { borderColor: colors.brandPressed },
  picked: { position: 'absolute', top: 6, right: 6 },
  tileText: { fontSize: 16, fontWeight: '600', color: colors.fgDefault },
  tileTextOn: { fontWeight: '700', color: colors.brandPressed },
  field: { gap: 8 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  inputBig: { minHeight: 64, borderColor: colors.brandPressed },
  prefix: { marginRight: 8, fontSize: 18, fontWeight: '700', color: colors.fgSecondary },
  prefixBig: { fontSize: 24 },
  input: { flex: 1, minHeight: 48, fontSize: 17, color: colors.fgDefault },
  inputBigText: { fontSize: 30, fontWeight: '700', fontVariant: ['tabular-nums'] },
  hint: { fontSize: 14, lineHeight: 19, color: colors.fgSecondary },
  quiet: { fontSize: 16, color: colors.fgSecondary },
  payRow: { paddingVertical: 10, gap: 2 },
  payRowNext: { borderTopWidth: 1, borderTopColor: colors.borderSubtle },
  payRowVoid: { backgroundColor: colors.bgSubtle },
  payTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  payTitle: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.fgDefault },
  payAmount: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.fgDefault, fontVariant: ['tabular-nums'] },
  payTip: { color: colors.fgSecondary },
  paySub: { fontSize: 15, lineHeight: 20, color: colors.fgSecondary },
  struck: { textDecorationLine: 'line-through', color: colors.fgSecondary },
  voidLine: { fontSize: 14, lineHeight: 19, color: colors.fgSecondary },
  // 44 pt to press, without an empty line under it: it takes the row's bottom padding
  voidLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 44, marginTop: -4, marginBottom: -10 },
  voidText: { fontSize: 16, fontWeight: '600', color: colors.dangerFg },
});
