// Parts (design-mockups/app-salary-parts parts-all, parts-onboard; site technician.html Parts):
// this technician's estimates with parts in the four stages of the portal — Arrived first and
// amber (only that stage waits for the technician), then In Transit, On Board, Scheduled. Chips
// filter by stage; a card says where the part is and since when (design-mockups/parts-status p2) and
// opens the estimate (EstimateScreen). A dot on a card: messages from
// the office not read yet; their count goes to the Parts tab (estimate/unread.js).
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { colors } from '../constants/colors';
import { partsAPI } from '../services/api';
import { logError } from '../utils/logError';
import { useAuth } from '../session/AuthContext';
import Icon from '../myDay/Icon';
import { nowWall } from '../myDay/model';
import { EMPTY, EMPTY_TEXT, cardOf, chipsOf, estimatesOf, groupsOf, partsError, partsQuery } from '../parts/model';
import { NoData, SalaryFrame, TabTitle } from '../salary/parts';
import { setUnreadFrom } from '../estimate/unread';

export function PartCard({ card, onPress }) {
  return (
    <TouchableOpacity style={[styles.card, card.need && styles.cardNeed]} onPress={onPress} accessibilityRole="button"
      accessibilityLabel={[card.client, card.unread ? 'new messages' : null, card.sub, card.where, card.since, card.act, ...card.parts.map((p) => [p.name, p.number].filter(Boolean).join(' ')), card.partNumber ? `Part number ${card.partNumber}` : null, card.note, card.total ? `Estimate total ${card.total}` : null].filter(Boolean).join(', ')}>
      <View>
        <View style={styles.clientRow}>
          {card.unread ? <View style={styles.unread} /> : null}
          <Text style={styles.client} numberOfLines={3}>{card.client}</Text>
        </View>
        {card.sub ? <Text style={styles.sub}>{card.sub}</Text> : null}
      </View>
      <View style={styles.place}>
        <Icon name={card.icon} size={20} color={colors.brand} style={styles.placeIcon} />
        <View style={styles.placeText}>
          <Text style={styles.where}>{card.where}</Text>
          {card.since ? <Text style={styles.since}>{card.since}</Text> : null}
          {card.act ? <Text style={[styles.act, card.need && styles.actNeed]}>{card.act}</Text> : null}
        </View>
      </View>
      <View>
        {card.parts.map((p) => (
          <Text key={p.key} style={styles.partText}>
            {p.name}
            {p.number ? <Text style={styles.partNumber}>{`  ${p.number}`}</Text> : null}
          </Text>
        ))}
        {card.partNumber ? <Text style={[styles.partText, styles.partNumber, styles.partNumberAll]}>{`Part # ${card.partNumber}`}</Text> : null}
      </View>
      {card.note ? (
        <View style={styles.note}>
          <Icon name="message" size={15} color={colors.fgSecondary} style={styles.noteIcon} />
          <Text style={styles.noteText}>{card.note}</Text>
        </View>
      ) : null}
      {card.total ? (
        <View style={styles.total}>
          <Text style={styles.totalLabel}>Estimate total</Text>
          <Text style={styles.totalValue}>{card.total}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

export default function PartsScreen({ navigation }) {
  const { user } = useAuth();
  const me = user?.fullName || null;
  const [rows, setRows] = useState(null);
  const [problem, setProblem] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('all');
  const seq = useRef(0);

  const load = useCallback(async ({ pull = false } = {}) => {
    const n = ++seq.current;
    if (pull) setRefreshing(true);
    try {
      const answer = await partsAPI.list(partsQuery(me));
      if (n !== seq.current) return;
      const list = estimatesOf(answer);
      setRows(list);
      setUnreadFrom(list);
      setProblem(null);
    } catch (error) {
      if (n !== seq.current) return;
      const failed = partsError(error);
      if (failed.kind === 'failed') logError('Error loading parts:', error);
      setProblem(failed);
    } finally {
      if (n === seq.current) setRefreshing(false);
    }
  }, [me]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const today = nowWall(Date.now()).date;
  const chips = useMemo(() => (rows ? chipsOf(rows) : []), [rows]);
  const groups = useMemo(() => (rows ? groupsOf(rows, filter) : []), [rows, filter]);

  return (
    <SalaryFrame navigation={navigation} tab="Parts" top={<TabTitle title="Parts" />}>
      {!rows ? <NoData problem={problem} onRetry={() => load()} /> : (
        <>
          <View style={styles.chipsBar}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityRole="tablist">
              {chips.map((c) => {
                const on = c.key === filter;
                return (
                  <TouchableOpacity key={c.key} style={[styles.chip, on && styles.chipOn]} onPress={() => setFilter(c.key)}
                    accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${c.label}, ${c.count}`}>
                    {on ? <Icon name="check" size={18} color={colors.brandPressed} /> : null}
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{c.label}</Text>
                    <Text style={[styles.count, on && styles.countOn, c.need && !on && styles.countNeed]}>{String(c.count)}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
          <ScrollView contentContainerStyle={styles.body}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ pull: true })} tintColor={colors.brand} />}>
            {groups.length ? groups.map((g) => (
              <View key={g.key}>
                <View style={styles.group}>
                  <Text style={styles.groupTitle} accessibilityRole="header">{g.title}</Text>
                  {g.line ? <Text style={styles.groupLine}>{g.line}</Text> : null}
                </View>
                <View style={styles.cards}>
                  {g.items.map((e) => {
                    const card = cardOf(e, { me, today });
                    return <PartCard key={card.key} card={card} onPress={() => navigation.navigate('Estimate', { id: e.id, estimate: e, from: 'Parts' })} />;
                  })}
                </View>
              </View>
            )) : (
              <View style={styles.empty}>
                <View style={styles.emptyCircle}><Icon name="box" size={28} color={colors.fgSecondary} /></View>
                <Text style={styles.emptyTitle}>{filter === 'all' ? EMPTY.all : EMPTY.stage}</Text>
                <Text style={styles.emptyText}>{EMPTY_TEXT}</Text>
              </View>
            )}
          </ScrollView>
        </>
      )}
    </SalaryFrame>
  );
}

const styles = StyleSheet.create({
  chipsBar: { borderBottomWidth: 1, borderBottomColor: colors.borderDefault, backgroundColor: colors.bgCard },
  chips: { gap: 8, paddingVertical: 10, paddingHorizontal: 16 },
  // the calm chips (as Unpaid and pay/parts Pills): a thin frame; the chosen one green words, a
  // green frame and a check before the word — no fill; the count is a plain number
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  chipOn: { borderColor: colors.brandPressed },
  chipText: { fontSize: 15, fontWeight: '600', color: colors.fgDefault },
  chipTextOn: { fontWeight: '700', color: colors.brandPressed },
  count: { fontSize: 15, fontWeight: '600', color: colors.fgSecondary, fontVariant: ['tabular-nums'] },
  countOn: { color: colors.brandPressed },
  // parts waiting on the technician: the count in dark amber, the one attention colour
  countNeed: { fontWeight: '700', color: colors.warningFg },
  body: { paddingBottom: 24 },
  group: { paddingTop: 16, paddingBottom: 8, paddingHorizontal: 16 },
  groupTitle: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: colors.fgDefault },
  groupLine: { fontSize: 15, lineHeight: 20, color: colors.fgSecondary },
  cards: { gap: 8, paddingHorizontal: 16 },
  card: { gap: 8, paddingVertical: 12, paddingRight: 12, paddingLeft: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgCard },
  // needs the technician: the orange bar on the left only (as My day's rows), the frame stays thin and grey
  cardNeed: { borderLeftWidth: 4, paddingLeft: 11, borderLeftColor: colors.warningSolid },
  clientRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  unread: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.warningSolid },
  client: { flexShrink: 1, fontSize: 17, fontWeight: '700', color: colors.fgDefault },
  sub: { fontSize: 14, lineHeight: 19, color: colors.fgSecondary },
  place: { flexDirection: 'row', gap: 8 },
  placeIcon: { marginTop: 1 },
  placeText: { flex: 1 },
  where: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.fgDefault },
  since: { fontSize: 15, lineHeight: 21, color: colors.fgSecondary },
  act: { fontSize: 15, lineHeight: 21, color: colors.fgSecondary },
  actNeed: { fontWeight: '600', color: colors.warningFg },
  partText: { fontSize: 16, lineHeight: 22, color: colors.fgDefault },
  partNumber: { fontSize: 15, color: colors.fgMutedField, fontVariant: ['tabular-nums'] },
  // one number for all the names: apart from the last name, or it reads as its own
  partNumberAll: { marginTop: 6 },
  // the office's note: grey words with an icon, no blue box
  note: { flexDirection: 'row', gap: 6 },
  noteIcon: { marginTop: 2 },
  noteText: { flex: 1, fontSize: 15, lineHeight: 20, color: colors.fgSecondary },
  // a large font of the iPhone: the sum goes under the words, not out of the card
  total: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, minHeight: 24 },
  totalLabel: { fontSize: 16, color: colors.fgSecondary },
  totalValue: { fontSize: 17, fontWeight: '700', color: colors.fgDefault, fontVariant: ['tabular-nums'] },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 48, paddingHorizontal: 24 },
  emptyCircle: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgSunken },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: colors.fgDefault, textAlign: 'center' },
  emptyText: { fontSize: 15, lineHeight: 21, color: colors.fgSecondary, textAlign: 'center' },
});
