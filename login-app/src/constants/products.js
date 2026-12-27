export const PRODUCTS = [
  {
    key: 'doodh',
    label: 'Doodh',
    subtitle: 'Milk',
    category: 'milk',
    defaultUnit: 'litre',
    allowedUnits: ['litre'],
    quickQuantities: [0.5, 1, 1.5, 2],
    icon: 'water-outline',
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
  },
];

export const PRODUCT_MAP = PRODUCTS.reduce((acc, product) => {
  acc[product.key] = product;
  return acc;
}, {});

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

export function getProductByKey(key) {
  return PRODUCT_MAP[key] || PRODUCTS[0];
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
