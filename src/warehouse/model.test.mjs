import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aboutRows, applianceOf, checkText, checkTitle, checkUse, chipsOf, filterParts, groupsOf, inStockRows, metaLine, stockOf,
} from './model.js';

test('stockOf: out at 0, low at or under min stock, else in van', () => {
  assert.deepEqual(stockOf(0, 2), { n: 0, word: 'out', kind: 'out' });
  assert.deepEqual(stockOf(null, 2), { n: 0, word: 'out', kind: 'out' });
  assert.deepEqual(stockOf(1, 2), { n: 1, word: 'low', kind: 'low' });
  // at the min stock is low (quantity ≤ min_stock, as before)
  assert.deepEqual(stockOf(2, 2), { n: 2, word: 'low', kind: 'low' });
  assert.deepEqual(stockOf(3, 2), { n: 3, word: 'in van', kind: 'fine' });
  assert.equal(stockOf('2', '2').kind, 'low');
  // no min stock: never low
  assert.equal(stockOf(1, null).kind, 'fine');
  assert.equal(stockOf(1, undefined).kind, 'fine');
  assert.equal(stockOf(1, '').kind, 'fine');
  assert.equal(stockOf(1, 0).kind, 'fine');
  assert.equal(stockOf(-3, 2).kind, 'out');
});

test('metaLine: «SKU · brand», what there is', () => {
  assert.equal(metaLine({ sku: 'W10130913', brand_name: 'Whirlpool' }), 'W10130913 · Whirlpool');
  assert.equal(metaLine({ sku: 'W1', brand_name: null }), 'W1');
  assert.equal(metaLine({ sku: '', brand_name: ' Samsung ' }), 'Samsung');
  assert.equal(metaLine({}), '');
  assert.equal(metaLine(null), '');
});

test('applianceOf: the chip word, else the key with a capital', () => {
  assert.equal(applianceOf('refrigerator'), 'Fridge');
  assert.equal(applianceOf('hvac'), 'HVAC');
  assert.equal(applianceOf('microwave'), 'Microwave');
  assert.equal(applianceOf(null), '');
  assert.equal(applianceOf('all'), 'All');
});

const PARTS = [
  { id: 1, name: 'Drain pump', sku: 'W10130913', brand_name: 'Whirlpool', category: 'washer', quantity: 4 },
  { id: 2, name: 'Drain pump', sku: 'DC31-00178A', brand_name: 'Samsung', category: 'washer', quantity: 1 },
  { id: 3, name: 'Thermal fuse', sku: '3392519', brand_name: 'Whirlpool', category: 'dryer', description: 'Cuts the heat', quantity: 8 },
  { id: 4, name: 'Odd thing', category: null, quantity: 1 },
  { id: 5, name: 'Ice maker', category: 'refrigerator', quantity: 0 },
];

test('filterParts: the chip, then every word in name / sku / brand / description', () => {
  assert.deepEqual(filterParts(PARTS, 'all', '').map((p) => p.id), [1, 2, 3, 4, 5]);
  assert.deepEqual(filterParts(PARTS, 'washer', '').map((p) => p.id), [1, 2]);
  assert.deepEqual(filterParts(PARTS, 'all', ' PUMP  samsung ').map((p) => p.id), [2]);
  assert.deepEqual(filterParts(PARTS, 'all', 'heat').map((p) => p.id), [3]);
  assert.deepEqual(filterParts(PARTS, 'dryer', 'pump'), []);
  assert.deepEqual(filterParts(null, 'all', 'x'), []);
});

test('groupsOf: kinds in the chip order with «WASHER · 2», no kind left out', () => {
  const g = groupsOf(PARTS);
  assert.deepEqual(g.map((x) => x.title), ['WASHER · 2', 'DRYER · 1', 'FRIDGE · 1']);
  assert.deepEqual(g[0].data.map((p) => p.id), [1, 2]);
  assert.deepEqual(groupsOf([]), []);
});

test('chipsOf: All counts every part, a kind its own', () => {
  const c = chipsOf(PARTS);
  assert.equal(c.length, 8);
  assert.deepEqual(c.slice(0, 4).map((x) => `${x.label} ${x.count}`), ['All 5', 'Washer 2', 'Dryer 1', 'Fridge 1']);
  assert.equal(c.find((x) => x.key === 'hvac').count, 0);
});

test('inStockRows: own van first as «Your van», then the others; 0 · out on the van', () => {
  const inv = [
    { warehouse_id: 9, warehouse_name: 'Main office', quantity: 11 },
    { warehouse_id: 3, warehouse_name: 'Van — Ivan', quantity: 4 },
  ];
  const rows = inStockRows(inv, 3, 4);
  assert.deepEqual(rows.map((r) => [r.name, r.text, r.own, r.out]), [['Your van', '4', true, false], ['Main office', '11', false, false]]);
  const none = inStockRows([{ warehouse_id: 3, warehouse_name: 'Van', quantity: 0 }, { warehouse_id: 9, warehouse_name: 'Main office', quantity: 6 }], 3, 0);
  assert.deepEqual(none.map((r) => r.text), ['0 · out', '6']);
  assert.equal(none[0].out, true);
  // no row of the van in the inventory: the list's number
  assert.deepEqual(inStockRows([], 3, 2).map((r) => [r.name, r.text]), [['Your van', '2']]);
  assert.deepEqual(inStockRows(null, 3, null).map((r) => r.text), ['0 · out']);
  // another place with 0 is plain, not amber
  assert.equal(inStockRows([{ warehouse_id: 9, warehouse_name: 'Main office', quantity: 0 }], 3, 1)[1].out, false);
});

test('aboutRows: Appliance, Brands in a line, Part numbers one a line; none when empty', () => {
  const rows = aboutRows({ category: 'washer', brands: [{ id: 1, name: 'Whirlpool' }, { id: 2, name: 'Maytag' }], part_numbers: [{ id: 1, number: 'W1' }, { id: 2, number: '854' }] });
  assert.deepEqual(rows.map((r) => [r.label, r.value]), [['Appliance', 'Washer'], ['Brands', 'Whirlpool, Maytag'], ['Part numbers', 'W1\n854']]);
  assert.deepEqual(aboutRows({ category: null, brands: [], part_numbers: null }), []);
  assert.deepEqual(aboutRows(null), []);
});

test('checkUse: 1 … what is in the van; the words of the check', () => {
  assert.deepEqual(checkUse('2', 4), { qty: 2, button: 'Use 2', after: 2 });
  assert.deepEqual(checkUse('4', 4), { qty: 4, button: 'Use 4', after: 0 });
  assert.deepEqual(checkUse('5', 4), { error: 'You have only 4 in your van.' });
  assert.deepEqual(checkUse('7', 6), { error: 'You have only 6 in your van.' });
  assert.deepEqual(checkUse('0', 4), { error: 'Enter a valid quantity' });
  assert.deepEqual(checkUse('', 4), { error: 'Enter a valid quantity' });
  assert.deepEqual(checkUse('-1', 4), { error: 'Enter a valid quantity' });
  assert.equal(checkTitle(2, 'Drain pump'), 'Use 2 × Drain pump?');
  assert.equal(checkText(4, 2), 'Your van goes from 4 to 2.');
});

test('inStockRows: the van\'s number comes from the inventory, not from the list (Тимлид, #126)', () => {
  // the list said 4, the part's inventory (fresher, read on opening) says 2
  const rows = inStockRows([{ warehouse_id: 3, warehouse_name: 'Van — Ivan', quantity: 2 }], 3, 4);
  assert.deepEqual(rows.map((r) => [r.name, r.text, r.out]), [['Your van', '2', false]]);
  assert.deepEqual(inStockRows([{ warehouse_id: 3, warehouse_name: 'Van', quantity: 0 }], 3, 4)[0].text, '0 · out');
});
