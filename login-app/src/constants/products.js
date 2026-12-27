export const STANDARD_PRODUCTS = [
  {
    key: 'doodh',
    label: 'Doodh',
    subtitle: 'Milk',
    category: 'milk',
    defaultUnit: 'litre',
    allowedUnits: ['litre'],
    quickQuantities: [0.5, 1, 1.5, 2],
    icon: 'water-outline',
    isCustom: false,
    active: true,
  },
  {
    key: 'dahi',
    label: 'Dahi',
    subtitle: 'Curd',
    category: 'extra',
    defaultUnit: 'kg',
    allowedUnits: ['kg', 'litre', 'item'],
    quickQuantities: [0.25, 0.5, 1],
    icon: 'ellipse-outline',
    isCustom: false,
    active: true,
  },
  {
    key: 'chhaach',
    label: 'Chhaach',
    subtitle: 'Buttermilk',
    category: 'extra',
    defaultUnit: 'litre',
    allowedUnits: ['litre', 'item'],
    quickQuantities: [0.5, 1, 2],
    icon: 'cafe-outline',
    isCustom: false,
    active: true,
  },
  {
    key: 'ghee',
    label: 'Ghee',
    subtitle: 'Desi Ghee',
    category: 'extra',
    defaultUnit: 'kg',
    allowedUnits: ['kg', 'litre', 'item'],
    quickQuantities: [0.25, 0.5, 1],
    icon: 'flame-outline',
    isCustom: false,
    active: true,
  },
];

// Kept for backward compatibility across existing imports.
export const PRODUCTS = STANDARD_PRODUCTS;

export const PRODUCT_MAP = STANDARD_PRODUCTS.reduce((acc, product) => {
  acc[product.key] = product;
  return acc;
}, {});

export const UNIT_OPTIONS = [
  { key: 'litre', label: 'Litre', short: 'L', full: 'per litre' },
  { key: 'kg', label: 'Kilogram', short: 'kg', full: 'per kg' },
  { key: 'item', label: 'Item / Pack', short: 'item', full: 'per item' },
];

export const UNIT_LABELS = {
  litre: 'L',
  kg: 'kg',
  item: 'item',
};

export const UNIT_FULL_LABELS = {
  litre: 'per litre',
  kg: 'per kg',
  item: 'per item',
};

export const SHIFTS = [
  { key: 'subah', label: 'Subah', subtitle: 'Morning', icon: 'sunny-outline' },
  { key: 'shaam', label: 'Shaam', subtitle: 'Evening', icon: 'moon-outline' },
];

export const SHIFT_LABELS = {
  subah: 'Subah',
  shaam: 'Shaam',
};

export const PAYMENT_METHODS = [
  { key: 'cash', label: 'Cash', icon: 'cash-outline' },
  { key: 'upi', label: 'UPI / Online', icon: 'phone-portrait-outline' },
  { key: 'other', label: 'Other', icon: 'card-outline' },
];

export const PAYMENT_METHOD_LABELS = {
  cash: 'Cash',
  upi: 'UPI / Online',
  other: 'Other',
};

export function getQuickQuantitiesForUnit(unit) {
  if (unit === 'item') return [1, 2, 3, 5];
  if (unit === 'kg') return [0.25, 0.5, 1];
  return [0.5, 1, 1.5, 2];
}

/**
 * Generates a Firestore-safe product key matching ^[a-z0-9][a-z0-9_-]{1,49}$.
 */
export function buildCustomProductKey(label) {
  const slug = String(label || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  const suffix = Math.random().toString(36).slice(2, 7);
  return `cp_${slug || 'item'}_${suffix}`;
}

export function normalizeCustomProduct(docData) {
  const defaultUnit = docData?.defaultUnit || 'item';
  const allowedUnits =
    Array.isArray(docData?.allowedUnits) && docData.allowedUnits.length > 0
      ? docData.allowedUnits
      : ['litre', 'kg', 'item'];

  return {
    key: docData.key || docData.id,
    label: docData.label || docData.key || 'Custom Product',
    subtitle: docData.subtitle || 'Custom',
    category: docData.category || 'extra',
    defaultUnit,
    allowedUnits,
    quickQuantities:
      Array.isArray(docData?.quickQuantities) &&
      docData.quickQuantities.length > 0
        ? docData.quickQuantities
        : getQuickQuantitiesForUnit(defaultUnit),
    defaultRatePaise:
      Number.isInteger(docData?.defaultRatePaise) && docData.defaultRatePaise > 0
        ? docData.defaultRatePaise
        : null,
    icon: docData.icon || 'cube-outline',
    isCustom: true,
    active: docData.active !== false,
  };
}

export function mergeProductsCatalog(customProducts = [], { includeInactive = false } = {}) {
  const normalizedCustom = customProducts
    .map(normalizeCustomProduct)
    .filter((p) => (includeInactive ? true : p.active));

  const seen = new Set(STANDARD_PRODUCTS.map((p) => p.key));
  const uniqueCustom = normalizedCustom.filter((p) => {
    if (!p.key || seen.has(p.key)) return false;
    seen.add(p.key);
    return true;
  });

  return [...STANDARD_PRODUCTS, ...uniqueCustom];
}

export function getProductByKey(key, catalog = STANDARD_PRODUCTS) {
  if (key && PRODUCT_MAP[key]) {
    return PRODUCT_MAP[key];
  }
  const fromCatalog = Array.isArray(catalog)
    ? catalog.find((product) => product.key === key)
    : null;
  if (fromCatalog) {
    return fromCatalog;
  }
  return {
    key: key || 'custom',
    label: key ? String(key).replace(/[_-]+/g, ' ') : 'Product',
    subtitle: 'Custom',
    category: 'extra',
    defaultUnit: 'item',
    allowedUnits: ['litre', 'kg', 'item'],
    quickQuantities: [0.5, 1, 2],
    icon: 'cube-outline',
    isCustom: true,
    active: true,
  };
}

export function formatUnitShort(unit) {
  return UNIT_LABELS[unit] || unit || 'unit';
}

export function formatQuantityWithUnit(quantity, unit) {
  const num = Number(quantity);
  const formatted = Number.isInteger(num)
    ? String(num)
    : num.toFixed(2).replace(/\.?0+$/, '');
  return `${formatted} ${formatUnitShort(unit)}`;
}
