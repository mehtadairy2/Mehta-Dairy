/**
 * Money helpers storing all currency amounts as whole-number paise (₹1 = 100 paise).
 * Avoids floating-point rounding bugs in monthly billing and balance calculations.
 */

export function rupeesToPaise(input) {
  if (input === null || input === undefined) {
    return NaN;
  }

  const cleaned = String(input).replace(/[₹,\s]/g, '').trim();
  if (!cleaned || !/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return NaN;
  }

  const [wholePart, fracPart = ''] = cleaned.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const paise = Number(wholePart) * 100 + Number(paddedFrac);
  return Number.isSafeInteger(paise) ? paise : NaN;
}

export function paiseToRupeesInput(paise) {
  if (!Number.isFinite(paise)) {
    return '';
  }

  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;

  if (rem === 0) {
    return `${sign}${rupees}`;
  }

  return `${sign}${rupees}.${String(rem).padStart(2, '0').replace(/0$/, '')}`;
}

function formatIndianInteger(numStr) {
  if (numStr.length <= 3) {
    return numStr;
  }
  const lastThree = numStr.slice(-3);
  const rest = numStr.slice(0, -3);
  const grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${grouped},${lastThree}`;
}

export function formatINR(paise, { showZeroDecimals = false } = {}) {
  const safePaise = Number.isFinite(paise) ? Math.round(paise) : 0;
  const isNegative = safePaise < 0;
  const abs = Math.abs(safePaise);
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const formattedWhole = formatIndianInteger(String(rupees));

  const decimalPart =
    rem > 0 || showZeroDecimals ? `.${String(rem).padStart(2, '0')}` : '';

  return `${isNegative ? '-' : ''}₹${formattedWhole}${decimalPart}`;
}

export function parseQuantity(input) {
  if (input === null || input === undefined) {
    return NaN;
  }

  const cleaned = String(input).replace(/,/g, '').trim();
  if (!cleaned || !/^\d+(\.\d{1,3})?$/.test(cleaned)) {
    return NaN;
  }

  const value = Number(cleaned);
  return Number.isFinite(value) && value > 0 ? value : NaN;
}

export function calculateLineTotalPaise(quantity, unitRatePaise) {
  const qty = Number(quantity);
  const rate = Number(unitRatePaise);
  if (!Number.isFinite(qty) || !Number.isFinite(rate) || qty <= 0 || rate < 0) {
    return 0;
  }
  return Math.round(qty * rate);
}

export function computeBillSummary(deliveries = [], payments = []) {
  let totalAmountPaise = 0;
  let milkLitres = 0;

  for (const item of deliveries) {
    totalAmountPaise += Math.round(Number(item.totalAmountPaise) || 0);
    if (item.productKey === 'doodh' && item.unit === 'litre') {
      milkLitres += Number(item.quantity) || 0;
    }
  }

  let paidAmountPaise = 0;
  for (const payment of payments) {
    paidAmountPaise += Math.round(Number(payment.amountPaise) || 0);
  }

  const balanceAmountPaise = totalAmountPaise - paidAmountPaise;

  return {
    totalAmountPaise,
    paidAmountPaise,
    balanceAmountPaise,
    deliveryCount: deliveries.length,
    paymentCount: payments.length,
    milkLitres: Math.round(milkLitres * 1000) / 1000,
  };
}
