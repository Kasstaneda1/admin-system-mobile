// Warehouse — the parts in the technician's van (design-mockups/app-warehouse, the calm look):
// the words of the screen, no React. The number on the right of a row is the whole stock story:
// «in van» grey when fine, «low» (quantity ≤ min stock) and «out» (0) in dark amber.

export const CATEGORIES = [
  { key: 'all', label: 'All' },
  { key: 'washer', label: 'Washer' },
  { key: 'dryer', label: 'Dryer' },
  { key: 'refrigerator', label: 'Fridge' },
  { key: 'oven', label: 'Oven' },
  { key: 'dishwasher', label: 'Dishwasher' },
  { key: 'hvac', label: 'HVAC' },
  { key: 'commercial', label: 'Commercial' },
];

const count = (n) => {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
};

// { n, word, kind }: kind 'out' (none), 'low' (at or under the part's min stock), 'fine'
export function stockOf(quantity, minStock) {
  const n = count(quantity);
  if (n === 0) return { n, word: 'out', kind: 'out' };
  const min = Number(minStock);
  if (minStock !== null && minStock !== undefined && minStock !== '' && Number.isFinite(min) && n <= min) {
    return { n, word: 'low', kind: 'low' };
  }
  return { n, word: 'in van', kind: 'fine' };
}

// «W10130913 · Whirlpool» under the name
export function metaLine(part) {
  return [part && part.sku, part && part.brand_name].map((s) => (s ? String(s).trim() : '')).filter(Boolean).join(' · ');
}

// The appliance's word: the chip's label (Fridge), else the key with a capital
export function applianceOf(category) {
  if (!category) return '';
  const found = CATEGORIES.find((c) => c.key === category && c.key !== 'all');
  return found ? found.label : category.charAt(0).toUpperCase() + category.slice(1);
}

// The search and the chip, as before: every word of the search in name / sku / brand / description
export function filterParts(parts, category, query) {
  let list = Array.isArray(parts) ? parts : [];
  if (category !== 'all') list = list.filter((p) => p.category === category);
  const terms = String(query || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return list;
  return list.filter((part) => {
    const text = [part.name, part.sku, part.brand_name, part.description].filter(Boolean).join(' ').toLowerCase();
    return terms.every((t) => text.includes(t));
  });
}

// All: groups in the order of the chips, «WASHER · 12»; parts of no known kind are left out (as before)
export function groupsOf(parts) {
  const by = {};
  parts.forEach((p) => { const k = p.category || 'other'; (by[k] = by[k] || []).push(p); });
  return CATEGORIES.filter((c) => c.key !== 'all' && by[c.key] && by[c.key].length)
    .map((c) => ({ key: c.key, title: `${c.label.toUpperCase()} · ${by[c.key].length}`, data: by[c.key] }));
}

// The chips' numbers: All = every part, a kind = its parts
export function chipsOf(parts) {
  const list = Array.isArray(parts) ? parts : [];
  return CATEGORIES.map((c) => ({
    key: c.key, label: c.label,
    count: c.key === 'all' ? list.length : list.filter((p) => p.category === c.key).length,
  }));
}

// IN STOCK of the sheet: the technician's own van first, «Your van» (from the list when the
// part's inventory has no row of it), then the other places as the server gives them.
// { key, name, own, n, text, out }
export function inStockRows(inventory, vanId, vanQuantity) {
  const rows = (Array.isArray(inventory) ? inventory : []).map((inv) => ({ id: inv.warehouse_id, name: inv.warehouse_name, n: count(inv.quantity) }));
  const ownAt = rows.findIndex((r) => r.id === vanId);
  const own = ownAt >= 0 ? rows[ownAt] : { id: vanId, n: count(vanQuantity) };
  const others = rows.filter((_, i) => i !== ownAt);
  return [
    { key: `van-${own.id}`, name: 'Your van', own: true, n: own.n, text: own.n === 0 ? '0 · out' : String(own.n), out: own.n === 0 },
    ...others.map((r) => ({ key: `w-${r.id}`, name: r.name || 'Warehouse', own: false, n: r.n, text: String(r.n), out: false })),
  ];
}

// ABOUT of the sheet: Appliance, Brands (a line), Part numbers (one a line) — the rows there are
export function aboutRows(detail) {
  if (!detail) return [];
  const rows = [];
  const appliance = applianceOf(detail.category);
  if (appliance) rows.push({ key: 'appliance', label: 'Appliance', value: appliance });
  const brands = (detail.brands || []).map((b) => b && b.name).filter(Boolean);
  if (brands.length) rows.push({ key: 'brands', label: 'Brands', value: brands.join(', ') });
  const numbers = (detail.part_numbers || []).map((p) => p && p.number).filter(Boolean);
  if (numbers.length) rows.push({ key: 'numbers', label: 'Part numbers', value: numbers.join('\n') });
  return rows;
}

// «Use part»: how many may be used (1 … what is in the van) and the words of the check
export function checkUse(typed, inVan) {
  const have = count(inVan);
  const qty = parseInt(typed, 10);
  if (!qty || qty <= 0) return { error: 'Enter a valid quantity' };
  if (qty > have) return { error: `You have only ${have} in your van.` };
  return { qty, button: `Use ${qty}`, after: have - qty };
}

export const checkTitle = (qty, name) => `Use ${qty} × ${name}?`;
export const checkText = (from, to) => `Your van goes from ${from} to ${to}.`;
