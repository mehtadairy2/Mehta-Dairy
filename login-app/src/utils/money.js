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

/**
 * Groups monthly delivery entries by (productKey, unit, unitRatePaise) so
 * mid-month rate changes stay mathematically exact without hiding any rate.
 */
export function buildMonthlyProductBreakdown(deliveries = []) {
  const groups = new Map();

  for (const item of deliveries) {
    const productKey = item.productKey || 'custom';
    const productName = item.productName || productKey;
    const unit = item.unit || 'item';
    const unitRatePaise = Math.round(Number(item.unitRatePaise) || 0);
    const quantity = Number(item.quantity) || 0;
    const totalAmountPaise = Math.round(Number(item.totalAmountPaise) || 0);
    const isMilk = productKey === 'doodh';

    const key = `${productKey}|${unit}|${unitRatePaise}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        productKey,
        productName,
        unit,
        unitRatePaise,
        quantity: 0,
        totalAmountPaise: 0,
        entryCount: 0,
        isMilk,
      });
    }

    const bucket = groups.get(key);
    bucket.quantity = Math.round((bucket.quantity + quantity) * 1000) / 1000;
    bucket.totalAmountPaise += totalAmountPaise;
    bucket.entryCount += 1;
  }

  const allItems = Array.from(groups.values());
  const milkItems = allItems
    .filter((i) => i.isMilk)
    .sort((a, b) => a.unitRatePaise - b.unitRatePaise);
  const otherProductItems = allItems
    .filter((i) => !i.isMilk)
    .sort((a, b) => {
      const nameDiff = String(a.productName).localeCompare(String(b.productName));
      return nameDiff !== 0 ? nameDiff : a.unitRatePaise - b.unitRatePaise;
    });

  const milkTotalQty = Math.round(
    milkItems.reduce((sum, i) => sum + i.quantity, 0) * 1000
  ) / 1000;
  const milkTotalPaise = milkItems.reduce(
    (sum, i) => sum + i.totalAmountPaise,
    0
  );
  const otherTotalPaise = otherProductItems.reduce(
    (sum, i) => sum + i.totalAmountPaise,
    0
  );

  return {
    milkItems,
    otherProductItems,
    milkTotalQty,
    milkTotalPaise,
    otherTotalPaise,
    grandTotalPaise: milkTotalPaise + otherTotalPaise,
  };
}

/**
 * Groups delivery entries into one card object per date (newest first),
 * keeping Subah milk, Shaam milk, and extra/custom products separate.
 */
export function groupDeliveriesByDate(deliveries = []) {
  const byDate = new Map();

  for (const item of deliveries) {
    const dateKey = String(item.date || '');
    if (!dateKey) continue;

    if (!byDate.has(dateKey)) {
      byDate.set(dateKey, {
        date: dateKey,
        subahMilk: [],
        shaamMilk: [],
        otherProducts: [],
        dayTotalPaise: 0,
      });
    }

    const card = byDate.get(dateKey);
    card.dayTotalPaise += Math.round(Number(item.totalAmountPaise) || 0);

    if (item.productKey === 'doodh') {
      if (item.shift === 'shaam') {
        card.shaamMilk.push(item);
      } else {
        card.subahMilk.push(item);
      }
    } else {
      card.otherProducts.push(item);
    }
  }

  return Array.from(byDate.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );
}

/**
 * Computes previous unpaid carry-forward balance strictly without double counting.
 * Each payment is subtracted ONLY from its own `billingMonth`.
 * Fully paid previous months (balance <= 0) are excluded from carry-forward.
 *
 * Formula:
 *   totalDuePaise = previousUnpaidBalancePaise + currentMonthTotalPaise - currentMonthPaidPaise
 */
export function computeCarryForwardSummary(
  allDeliveries = [],
  allPayments = [],
  selectedMonth
) {
  const byMonth = new Map();

  const ensureBucket = (month) => {
    if (!byMonth.has(month)) {
      byMonth.set(month, {
        billingMonth: month,
        totalAmountPaise: 0,
        paidAmountPaise: 0,
        balanceAmountPaise: 0,
      });
    }
    return byMonth.get(month);
  };

  for (const item of allDeliveries) {
    const m = String(item.billingMonth || item.date?.slice(0, 7) || '');
    if (!m) continue;
    ensureBucket(m).totalAmountPaise += Math.round(
      Number(item.totalAmountPaise) || 0
    );
  }

  for (const pay of allPayments) {
    const m = String(pay.billingMonth || pay.date?.slice(0, 7) || '');
    if (!m) continue;
    ensureBucket(m).paidAmountPaise += Math.round(
      Number(pay.amountPaise) || 0
    );
  }

  const previousUnpaidMonths = [];
  const previousNonZeroMonths = [];
  let previousUnpaidBalancePaise = 0;
  let previousAdvancePaise = 0;

  for (const bucket of byMonth.values()) {
    bucket.balanceAmountPaise =
      bucket.totalAmountPaise - bucket.paidAmountPaise;
    if (bucket.billingMonth < selectedMonth && bucket.balanceAmountPaise !== 0) {
      previousNonZeroMonths.push(bucket);
      if (bucket.balanceAmountPaise > 0) {
        previousUnpaidMonths.push(bucket);
        previousUnpaidBalancePaise += bucket.balanceAmountPaise;
      } else {
        previousAdvancePaise += Math.abs(bucket.balanceAmountPaise);
      }
    }
  }

  previousUnpaidMonths.sort((a, b) =>
    b.billingMonth.localeCompare(a.billingMonth)
  );
  previousNonZeroMonths.sort((a, b) =>
    b.billingMonth.localeCompare(a.billingMonth)
  );

  // Positive = net unpaid baaki carried forward; negative = net advance credit subtracted from current bill.
  const previousNetBalancePaise =
    previousUnpaidBalancePaise - previousAdvancePaise;

  const currentBucket = byMonth.get(selectedMonth) || {
    billingMonth: selectedMonth,
    totalAmountPaise: 0,
    paidAmountPaise: 0,
    balanceAmountPaise: 0,
  };

  const totalDuePaise =
    previousNetBalancePaise +
    currentBucket.totalAmountPaise -
    currentBucket.paidAmountPaise;

  return {
    previousUnpaidMonths,
    previousNonZeroMonths,
    previousUnpaidBalancePaise,
    previousAdvancePaise,
    previousNetBalancePaise,
    currentMonthTotalPaise: currentBucket.totalAmountPaise,
    currentMonthPaidPaise: currentBucket.paidAmountPaise,
    currentMonthBalancePaise:
      currentBucket.totalAmountPaise - currentBucket.paidAmountPaise,
    totalDuePaise,
  };
}

/**
 * Allocates a single payment transparently across oldest unpaid months first,
 * applying any remaining balance to `currentBillingMonth` (never double-counted).
 */
export function computePaymentAllocation(
  amountPaise,
  previousUnpaidMonths = [],
  currentBillingMonth
) {
  let remaining = Math.max(0, Math.round(Number(amountPaise) || 0));
  if (remaining <= 0) {
    return [];
  }

  const oldestFirst = [...previousUnpaidMonths]
    .filter((m) => (Number(m.balanceAmountPaise) || 0) > 0 && m.billingMonth < currentBillingMonth)
    .sort((a, b) => a.billingMonth.localeCompare(b.billingMonth));

  const allocations = [];

  for (const monthItem of oldestFirst) {
    if (remaining <= 0) break;
    const due = Math.round(Number(monthItem.balanceAmountPaise) || 0);
    if (due <= 0) continue;
    const applied = Math.min(remaining, due);
    allocations.push({
      billingMonth: monthItem.billingMonth,
      amountPaise: applied,
      dueBeforePaise: due,
      clearsMonth: applied >= due,
    });
    remaining -= applied;
  }

  if (remaining > 0 && currentBillingMonth) {
    allocations.push({
      billingMonth: currentBillingMonth,
      amountPaise: remaining,
      dueBeforePaise: null,
      clearsMonth: false,
    });
  }

  return allocations;
}



