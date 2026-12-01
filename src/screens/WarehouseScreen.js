// Warehouse — the parts in the technician's van (design-mockups/app-warehouse, the calm look,
// w1-list and w2-part): More → Warehouse. The same data and actions as before: search by name /
// SKU / brand / description, the appliance chips with counts, groups by appliance under All,
// pull to refresh, a row opens the part's sheet (photo, SKU, where it is in stock, appliance,
// brands, part numbers, description) with «Use part» → how many → the check → deduct. Rows on
// white, not cards; the number on the right is the whole stock story (warehouse/model.js stockOf):
// grey «in van», dark amber «low» / «out». The one orange thing is «Use part» on the sheet.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, RefreshControl, ScrollView, SectionList, StyleSheet,
  Text, TextInput, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { warehouseAPI } from '../services/api';
import { colors } from '../constants/colors';
import LoadingScreen from '../components/LoadingScreen';
import { logError } from '../utils/logError';
import Icon from '../myDay/Icon';
import { Sheet } from '../myDay/visitBar';
import { MainButton, TopBar } from '../bill/parts';
import { SalaryFrame } from '../salary/parts';
import {
  aboutRows, checkText, checkTitle, chipsOf, filterParts, groupsOf, inStockRows, metaLine, stockOf, checkUse,
} from '../warehouse/model';

export default function WarehouseScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [warehouse, setWarehouse] = useState(null);
  const [parts, setParts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const [noWarehouse, setNoWarehouse] = useState(false);
  const [selectedPart, setSelectedPart] = useState(null);
  const [partDetail, setPartDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [deductMode, setDeductMode] = useState(false);
  const [deductQty, setDeductQty] = useState('1');
  const [deducting, setDeducting] = useState(false);

  useEffect(() => {
    loadWarehouse();
  }, []);

  const loadWarehouse = async () => {
    try {
      setLoading(true);
      setNoWarehouse(false);

      const userData = await AsyncStorage.getItem('user');
      if (!userData) return;
      const user = JSON.parse(userData);
      const userId = user.id;

      const warehouses = await warehouseAPI.getWarehouses();
      const techVan = warehouses.find(
        (w) => w.type === 'tech_van' && w.technician_id === userId
      );

      if (!techVan) {
        setNoWarehouse(true);
        setLoading(false);
        return;
      }

      setWarehouse(techVan);
      await loadParts(techVan.id);
    } catch (error) {
      logError('Failed to load warehouse:', error);
      const message = error.response?.data?.error || 'Failed to load warehouse. Please check your connection.';
      Alert.alert('Error', message);
    } finally {
      setLoading(false);
    }
  };

  const loadParts = async (warehouseId) => {
    try {
      const partsData = await warehouseAPI.getParts(warehouseId);
      setParts(partsData);
    } catch (error) {
      logError('Failed to load parts:', error);
      Alert.alert('Error', 'Failed to load parts list.');
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    if (warehouse) {
      await loadParts(warehouse.id);
    }
    setRefreshing(false);
  }, [warehouse]);

  const openPartDetail = async (part) => {
    setSelectedPart(part);
    setDetailLoading(true);
    try {
      const detail = await warehouseAPI.getPartById(part.id);
      setPartDetail(detail);
    } catch (error) {
      logError('Failed to load part detail:', error);
      Alert.alert('Error', 'Failed to load part details.');
      setPartDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const closePartDetail = () => {
    setSelectedPart(null);
    setPartDetail(null);
    setDeductMode(false);
    setDeductQty('1');
  };

  const handleDeduct = () => {
    const inVan = selectedPart?.quantity || 0;
    const check = checkUse(deductQty, inVan);
    if (check.error) {
      Alert.alert('Error', check.error);
      return;
    }
    const { qty } = check;

    // the check stays (it guards a mistake), but in the default style: taking a part out is
    // normal work, not a deletion
    Alert.alert(
      checkTitle(qty, selectedPart.name),
      checkText(inVan, check.after),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: check.button,
          onPress: async () => {
            setDeducting(true);
            try {
              await warehouseAPI.deductPart(selectedPart.id, warehouse.id, qty);
              closePartDetail();
              await loadParts(warehouse.id);
            } catch (error) {
              const msg = error.response?.data?.error || 'Failed to deduct part';
              Alert.alert('Error', msg);
            } finally {
              setDeducting(false);
            }
          },
        },
      ]
    );
  };

  const filteredParts = useMemo(() => filterParts(parts, activeCategory, searchQuery), [parts, activeCategory, searchQuery]);
  const chips = useMemo(() => chipsOf(parts), [parts]);
  const sections = useMemo(() => (activeCategory === 'all' ? groupsOf(filteredParts) : []), [filteredParts, activeCategory]);

  const top = <TopBar back="More" title="Warehouse" onBack={() => navigation.goBack()} />;

  if (loading) {
    return (
      <SalaryFrame navigation={navigation} tab="More" top={top}>
        <LoadingScreen message="Loading warehouse..." />
      </SalaryFrame>
    );
  }

  if (noWarehouse) {
    return (
      <SalaryFrame navigation={navigation} tab="More" top={top}>
        <Middle icon="truck" title="No van set up yet" text="The office sets up the parts in your van. Ask the office if you carry parts." />
      </SalaryFrame>
    );
  }

  const searched = searchQuery.trim().length > 0;
  const empty = parts.length === 0 && !searched
    ? <Middle icon="box" title="No parts in your van yet" text="The office sets up the parts in your van." />
    : <Middle icon="search" title="No parts match" text="Try a shorter word or pick All." />;
  const refresh = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />;
  const renderRow = ({ item }) => <PartRow part={item} onPress={() => openPartDetail(item)} />;

  return (
    <SalaryFrame navigation={navigation} tab="More" top={top}>
      <View style={styles.bar}>
        <View style={styles.search}>
          <Icon name="search" size={20} color={colors.fgSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search parts, SKU, brand"
            placeholderTextColor={colors.fgMutedField}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            accessibilityLabel="Search parts, SKU, brand"
          />
          {searchQuery.length > 0 ? (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear the search">
              <Icon name="x" size={20} color={colors.fgSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityRole="tablist">
          {chips.map((c) => {
            const on = c.key === activeCategory;
            return (
              <TouchableOpacity key={c.key} style={[styles.chip, on && styles.chipOn]} onPress={() => setActiveCategory(c.key)}
                accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${c.label}, ${c.count}`}>
                {on ? <Icon name="check" size={18} color={colors.brandPressed} /> : null}
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{c.label}</Text>
                <Text style={[styles.count, on && styles.countOn]}>{String(c.count)}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {activeCategory === 'all' ? (
        <SectionList
          sections={sections}
          renderItem={renderRow}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={sections.length ? styles.list : styles.listEmpty}
          renderSectionHeader={({ section }) => (
            <Text style={styles.groupTitle} accessibilityRole="header">{section.title}</Text>
          )}
          refreshControl={refresh}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={empty}
          stickySectionHeadersEnabled={false}
        />
      ) : (
        <FlatList
          data={filteredParts}
          renderItem={renderRow}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={filteredParts.length ? styles.listFlat : styles.listEmpty}
          ListHeaderComponent={filteredParts.length ? <View style={styles.listFlatTop} /> : null}
          refreshControl={refresh}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={<Middle icon="search" title="No parts match" text="Try a shorter word or pick All." />}
        />
      )}

      <Sheet visible={!!selectedPart} onClose={deducting ? () => {} : closePartDetail} bottom={insets.bottom} keyboard>
        {selectedPart ? (
          <PartSheet
            part={selectedPart}
            detail={partDetail}
            loading={detailLoading}
            vanId={warehouse ? warehouse.id : null}
            bodyHeight={Math.round(height * 0.78)}
            deductMode={deductMode}
            deductQty={deductQty}
            deducting={deducting}
            onClose={closePartDetail}
            onUse={() => setDeductMode(true)}
            onQty={setDeductQty}
            onCancel={() => { setDeductMode(false); setDeductQty('1'); }}
            onConfirm={handleDeduct}
          />
        ) : null}
      </Sheet>
    </SalaryFrame>
  );
}

// A part of the list: picture 44, name, «SKU · brand», the number and its word on the right
function PartRow({ part, onPress }) {
  const stock = stockOf(part.quantity, part.min_stock);
  const meta = metaLine(part);
  return (
    <TouchableOpacity style={styles.row} onPress={onPress} activeOpacity={0.7} accessibilityRole="button"
      accessibilityLabel={[part.name, meta, `${stock.n} ${stock.word}`].filter(Boolean).join(', ')}>
      {part.photo_url ? (
        <Image source={{ uri: part.photo_url }} style={styles.pic} />
      ) : (
        <View style={[styles.pic, styles.picNone]}><Icon name="box" size={20} color={colors.fgSecondary} /></View>
      )}
      <View style={styles.rowText}>
        <Text style={styles.name} numberOfLines={2}>{part.name}</Text>
        {meta ? <Text style={styles.meta} numberOfLines={1}>{meta}</Text> : null}
      </View>
      <View style={styles.qty}>
        <Text style={[styles.qtyN, stock.kind === 'low' && styles.warn]}>{String(stock.n)}</Text>
        <Text style={[styles.qtyWord, stock.kind !== 'fine' && styles.warn, stock.kind === 'out' && styles.qtyOut]}>{stock.word}</Text>
      </View>
    </TouchableOpacity>
  );
}

// No van, nothing found, nothing in the van: one icon, one line, one grey hint, in the middle
function Middle({ icon, title, text }) {
  return (
    <View style={styles.middle} accessible accessibilityLabel={`${title}. ${text}`}>
      <Icon name={icon} size={40} color={colors.fgSecondary} />
      <Text style={styles.middleTitle}>{title}</Text>
      <Text style={styles.middleText}>{text}</Text>
    </View>
  );
}

// The part's sheet (w2-part): name and SKU, the photo, IN STOCK first, ABOUT, the description;
// at the bottom «Use part» or «How many did you use?»
function PartSheet({ part, detail, loading, vanId, bodyHeight, deductMode, deductQty, deducting, onClose, onUse, onQty, onCancel, onConfirm }) {
  const inVan = part.quantity || 0;
  const name = (detail && detail.name) || part.name;
  const sku = (detail && detail.sku) || part.sku;
  const stockRows = detail ? inStockRows(detail.inventory, vanId, inVan) : [];
  const about = aboutRows(detail);
  const typed = parseInt(deductQty, 10);
  const useWord = typed > 0 ? `Use ${typed}` : 'Use';
  const max = inVan || 1;

  return (
    <View style={[styles.sheetBody, { height: bodyHeight }]}>
      <View style={styles.sheetHead}>
        <View style={styles.sheetHeadText}>
          <Text style={styles.sheetTitle} accessibilityRole="header">{name}</Text>
          {sku ? <Text style={styles.sheetSku}>{`SKU ${sku}`}</Text> : null}
        </View>
        <TouchableOpacity style={styles.close} onPress={onClose} disabled={deducting} hitSlop={8}
          accessibilityRole="button" accessibilityLabel="Close" accessibilityState={{ disabled: deducting }}>
          <Icon name="x" size={22} color={colors.fgSecondary} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.sheetMiddle}><ActivityIndicator size="large" color={colors.brand} /></View>
      ) : detail ? (
        <>
          <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollIn} keyboardShouldPersistTaps="handled">
            {detail.photo_url ? (
              <Image source={{ uri: detail.photo_url }} style={styles.photo} resizeMode="contain" />
            ) : null}
            <Text style={styles.label} accessibilityRole="header">IN STOCK</Text>
            {stockRows.map((r) => (
              <View key={r.key} style={styles.fact} accessible accessibilityLabel={`${r.name}, ${r.text}`}>
                <Text style={[styles.factLabel, r.own && styles.factOwn]}>{r.name}</Text>
                <Text style={[styles.factValue, styles.num, r.out && styles.outValue]}>{r.text}</Text>
              </View>
            ))}
            {about.length || detail.description ? <Text style={[styles.label, styles.labelNext]} accessibilityRole="header">ABOUT</Text> : null}
            {about.map((r) => (
              <View key={r.key} style={styles.fact}>
                <Text style={styles.factLabel}>{r.label}</Text>
                <Text style={[styles.factValue, styles.factWide]}>{r.value}</Text>
              </View>
            ))}
            {detail.description ? <Text style={styles.description}>{detail.description}</Text> : null}
          </ScrollView>

          <View style={styles.foot}>
            {!deductMode ? (
              <>
                <MainButton text="Use part" onPress={onUse} off={inVan === 0} />
                {inVan === 0 ? <Text style={styles.footNote}>None left in your van.</Text> : null}
              </>
            ) : (
              <View style={styles.deduct}>
                <View style={styles.deductHead}>
                  <Text style={styles.deductTitle}>How many did you use?</Text>
                  <Text style={styles.deductHave}>{`${inVan} in your van`}</Text>
                </View>
                <View style={styles.stepper}>
                  <TouchableOpacity style={styles.step} disabled={deducting}
                    onPress={() => onQty(String(Math.max(1, parseInt(deductQty, 10) - 1 || 0)))}
                    accessibilityRole="button" accessibilityLabel="One less">
                    <Icon name="minus" size={22} color={colors.brandPressed} />
                  </TouchableOpacity>
                  <TextInput
                    style={styles.qtyField}
                    value={deductQty}
                    onChangeText={onQty}
                    keyboardType="number-pad"
                    textAlign="center"
                    editable={!deducting}
                    accessibilityLabel="How many did you use"
                  />
                  <TouchableOpacity style={styles.step} disabled={deducting}
                    onPress={() => onQty(String(Math.min(max, (parseInt(deductQty, 10) || 0) + 1)))}
                    accessibilityRole="button" accessibilityLabel="One more">
                    <Icon name="plus" size={22} color={colors.brandPressed} />
                  </TouchableOpacity>
                </View>
                <View style={styles.deductActions}>
                  <TouchableOpacity style={styles.cancel} onPress={onCancel} disabled={deducting} accessibilityRole="button">
                    <Text style={styles.cancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <View style={styles.confirm}>
                    <MainButton text={useWord} onPress={onConfirm} waiting={deducting} />
                  </View>
                </View>
              </View>
            )}
          </View>
        </>
      ) : (
        <View style={styles.sheetMiddle}>
          <Text style={styles.failure} accessibilityRole="alert">Failed to load part details</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // search and chips on white over the list
  bar: { backgroundColor: colors.bgCard, borderBottomWidth: 1, borderBottomColor: colors.borderDefault },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 44, marginTop: 10, marginHorizontal: 16, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  searchInput: { flex: 1, height: 44, fontSize: 16, color: colors.fgDefault },
  chips: { gap: 8, paddingVertical: 10, paddingHorizontal: 16 },
  // the chips of Parts: a thin frame; the chosen one a green frame, green words and a check — no fill
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  chipOn: { borderColor: colors.brandPressed },
  chipText: { fontSize: 15, fontWeight: '600', color: colors.fgDefault },
  chipTextOn: { fontWeight: '700', color: colors.brandPressed },
  count: { fontSize: 15, fontWeight: '400', color: colors.fgSecondary, fontVariant: ['tabular-nums'] },
  countOn: { color: colors.brandPressed },

  list: { paddingBottom: 24 },
  listFlat: { paddingBottom: 24 },
  // one appliance: a flat list, no group title — the first row's line on top after a gap
  listFlatTop: { height: 14, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  listEmpty: { flexGrow: 1 },
  groupTitle: { paddingTop: 18, paddingBottom: 8, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle, fontSize: 13, fontWeight: '700', letterSpacing: 0.8, color: colors.fgSecondary },
  // a row on white with thin lines between, no card
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: colors.bgCard, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  pic: { width: 44, height: 44, borderRadius: 8 },
  picNone: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgSunken },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: colors.fgDefault },
  meta: { fontSize: 13, color: colors.fgSecondary },
  qty: { alignItems: 'flex-end', minWidth: 48 },
  qtyN: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: colors.fgDefault, fontVariant: ['tabular-nums'] },
  qtyWord: { fontSize: 13, color: colors.fgSecondary },
  qtyOut: { fontWeight: '600' },
  warn: { color: colors.warningFg },

  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 32, paddingVertical: 40 },
  middleTitle: { marginTop: 6, fontSize: 18, fontWeight: '600', color: colors.fgDefault, textAlign: 'center' },
  middleText: { fontSize: 15, lineHeight: 21, color: colors.fgSecondary, textAlign: 'center' },

  // the sheet
  // tall as in w2 (the button at the bottom); shrinks over the keyboard (Sheet maxHeight)
  sheetBody: { gap: 8, flexShrink: 1, minHeight: 0 },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  sheetHeadText: { flexShrink: 1, gap: 2 },
  sheetTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.fgDefault },
  sheetSku: { fontSize: 15, color: colors.fgSecondary },
  close: { width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'flex-start', marginTop: 2, marginRight: -4 },
  sheetMiddle: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sheetScroll: { flex: 1 },
  sheetScrollIn: { paddingBottom: 16 },
  photo: { width: '100%', height: 180, borderRadius: 12, marginTop: 4, marginBottom: 8 },
  label: { marginTop: 10, marginBottom: 2, fontSize: 13, fontWeight: '700', letterSpacing: 0.8, color: colors.fgSecondary },
  labelNext: { marginTop: 22 },
  fact: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  factLabel: { fontSize: 16, color: colors.fgSecondary },
  factOwn: { fontWeight: '600', color: colors.fgDefault },
  factValue: { fontSize: 16, color: colors.fgDefault, textAlign: 'right' },
  factWide: { flexShrink: 1 },
  num: { fontVariant: ['tabular-nums'] },
  outValue: { fontWeight: '600', color: colors.warningFg },
  description: { marginTop: 16, fontSize: 15, lineHeight: 21, color: colors.fgDefault },
  failure: { fontSize: 15, color: colors.dangerFg, textAlign: 'center' },

  foot: { gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.borderSubtle },
  footNote: { fontSize: 13, color: colors.fgSecondary, textAlign: 'center' },
  deduct: { gap: 12 },
  deductHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  deductTitle: { fontSize: 16, fontWeight: '600', color: colors.fgDefault },
  deductHave: { fontSize: 13, color: colors.fgSecondary },
  stepper: { flexDirection: 'row', gap: 10 },
  step: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  qtyField: { flex: 1, height: 54, borderRadius: 10, borderWidth: 2, borderColor: colors.focusRing, fontSize: 22, fontWeight: '600', color: colors.fgDefault, backgroundColor: colors.bgCard },
  deductActions: { flexDirection: 'row', gap: 10 },
  cancel: { flex: 2, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.borderControl, backgroundColor: colors.bgCard },
  cancelText: { fontSize: 18, fontWeight: '600', color: colors.brandPressed },
  confirm: { flex: 3 },
});
