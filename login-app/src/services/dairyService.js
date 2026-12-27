import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { requireFirebase } from '../config/firebase';
import { getProductByKey } from '../constants/products';
import { getBillingMonthFromDate, getTodayISODate } from '../utils/date';
import { createOperationId } from '../utils/id';
import { calculateLineTotalPaise, computeBillSummary } from '../utils/money';

export function getFriendlyFirestoreError(error) {
  const code = error?.code || '';
  switch (code) {
    case 'permission-denied':
      return 'Access denied. Please check your account role or Firestore Security Rules.';
    case 'unavailable':
      return 'Network unavailable. Please check your internet connection and retry.';
    case 'not-found':
      return 'Requested record was not found.';
    case 'deadline-exceeded':
      return 'Request timed out on a weak network. Please retry.';
    default:
      return error?.message || 'Unable to complete request. Please try again.';
  }
}

export function getMonthlyBillDocId(customerId, billingMonth) {
  return `${customerId}_${billingMonth}`;
}

function sortByDateDesc(items) {
  return [...items].sort((a, b) => {
    const dateDiff = String(b.date || '').localeCompare(String(a.date || ''));
    if (dateDiff !== 0) {
      return dateDiff;
    }
    const aMs = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
    const bMs = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
    return bMs - aMs;
  });
}

// ---------------------------------------------------------------------------
// CUSTOMERS
// ---------------------------------------------------------------------------

export async function listCustomers({ includeInactive = true } = {}) {
  const { db } = requireFirebase();
  const snap = await getDocs(collection(db, 'customers'));
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const filtered = includeInactive ? items : items.filter((c) => c.active);
  return filtered.sort((a, b) =>
    String(a.name || '').localeCompare(String(b.name || ''))
  );
}

export async function getCustomerById(customerId) {
  const { db } = requireFirebase();
  const snap = await getDoc(doc(db, 'customers', customerId));
  if (!snap.exists()) {
    return null;
  }
  return { id: snap.id, ...snap.data() };
}

export async function createCustomer({ name, phone, address }) {
  const { db } = requireFirebase();
  const cleanName = String(name || '').trim();
  const cleanPhone = String(phone || '').trim();
  const cleanAddress = String(address || '').trim();

  const ref = await addDoc(collection(db, 'customers'), {
    name: cleanName,
    phone: cleanPhone,
    address: cleanAddress,
    active: true,
    authUid: null,
    loginEmail: null,
    currentRates: {},
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return ref.id;
}

export async function updateCustomer(customerId, { name, phone, address }) {
  const { db } = requireFirebase();
  await updateDoc(doc(db, 'customers', customerId), {
    name: String(name || '').trim(),
    phone: String(phone || '').trim(),
    address: String(address || '').trim(),
    updatedAt: serverTimestamp(),
  });
}

export async function setCustomerActiveStatus(customerId, active) {
  const { db } = requireFirebase();
  const customerRef = doc(db, 'customers', customerId);
  const snap = await getDoc(customerRef);
  if (!snap.exists()) {
    throw new Error('Customer not found.');
  }

  await updateDoc(customerRef, {
    active: Boolean(active),
    updatedAt: serverTimestamp(),
  });

  const authUid = snap.data().authUid;
  if (authUid) {
    try {
      await updateDoc(doc(db, 'users', authUid), {
        active: Boolean(active),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Customer doc is already updated.
    }
  }
}

// ---------------------------------------------------------------------------
// CUSTOMER-SPECIFIC RATES & IMMUTABLE RATE HISTORY
// ---------------------------------------------------------------------------

export async function getCustomerRateHistory(customerId) {
  const { db } = requireFirebase();
  const snap = await getDocs(
    collection(db, 'customers', customerId, 'rateHistory')
  );
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return items.sort((a, b) => {
    const effDiff = String(b.effectiveFrom || '').localeCompare(
      String(a.effectiveFrom || '')
    );
    if (effDiff !== 0) {
      return effDiff;
    }
    const aMs = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
    const bMs = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
    return bMs - aMs;
  });
}

export async function setCustomerProductRate({
  customerId,
  productKey,
  unit,
  ratePaise,
  effectiveFrom,
  adminUid,
}) {
  const { db } = requireFirebase();
  const product = getProductByKey(productKey);
  const roundedRatePaise = Math.round(Number(ratePaise));
  const effDate = String(effectiveFrom || getTodayISODate()).trim();

  if (!Number.isInteger(roundedRatePaise) || roundedRatePaise < 0) {
    throw new Error('Rate must be a valid non-negative amount.');
  }

  const rateRecord = {
    customerId,
    productKey: product.key,
    productLabel: product.label,
    unit: unit || product.defaultUnit,
    ratePaise: roundedRatePaise,
    effectiveFrom: effDate,
    createdBy: adminUid || '',
    createdAt: serverTimestamp(),
  };

  // Append-only history entry (rules forbid update/delete).
  await addDoc(
    collection(db, 'customers', customerId, 'rateHistory'),
    rateRecord
  );

  // Update the latest convenience snapshot inside customers/{id}.currentRates
  // ONLY if this rate is effective on or after the existing current rate's date.
  const customerRef = doc(db, 'customers', customerId);
  const customerSnap = await getDoc(customerRef);
  if (customerSnap.exists()) {
    const currentRates = customerSnap.data().currentRates || {};
    const existing = currentRates[product.key];
    const shouldReplaceCurrent =
      !existing || effDate >= String(existing.effectiveFrom || '');

    if (shouldReplaceCurrent) {
      await updateDoc(customerRef, {
        [`currentRates.${product.key}`]: {
          productKey: product.key,
          label: product.label,
          unit: unit || product.defaultUnit,
          ratePaise: roundedRatePaise,
          effectiveFrom: effDate,
        },
        updatedAt: serverTimestamp(),
      });
    }
  }

  return rateRecord;
}

/**
 * Picks the exact rate effective on `deliveryDate` from immutable rateHistory.
 * Changing a future rate never alters earlier deliveries or dates.
 */
export function resolveEffectiveRate({
  rateHistory = [],
  currentRates = {},
  productKey,
  deliveryDate,
}) {
  const candidates = rateHistory
    .filter(
      (item) =>
        item.productKey === productKey &&
        String(item.effectiveFrom || '') <= String(deliveryDate || '')
    )
    .sort((a, b) => {
      const effDiff = String(b.effectiveFrom || '').localeCompare(
        String(a.effectiveFrom || '')
      );
      if (effDiff !== 0) {
        return effDiff;
      }
      const aMs = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
      const bMs = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
      return bMs - aMs;
    });

  if (candidates.length > 0) {
    return candidates[0];
  }

  const fallback = currentRates?.[productKey];
  if (
    fallback &&
    (!fallback.effectiveFrom || fallback.effectiveFrom <= deliveryDate)
  ) {
    return fallback;
  }

  return null;
}

// ---------------------------------------------------------------------------
// DELIVERIES & EXTRA SALES (Idempotent operationId + atomic monthlyBills)
// ---------------------------------------------------------------------------

function buildBillUpdateFromState(existingBill, customerId, customerName, billingMonth, deltas) {
  const prevTotal = Math.round(Number(existingBill?.totalAmountPaise) || 0);
  const prevPaid = Math.round(Number(existingBill?.paidAmountPaise) || 0);
  const prevDeliveryCount = Math.round(Number(existingBill?.deliveryCount) || 0);
  const prevPaymentCount = Math.round(Number(existingBill?.paymentCount) || 0);
  const prevMilkLitres = Number(existingBill?.milkLitres) || 0;

  const totalAmountPaise = Math.max(0, prevTotal + (deltas.totalDelta || 0));
  const paidAmountPaise = Math.max(0, prevPaid + (deltas.paidDelta || 0));
  const deliveryCount = Math.max(0, prevDeliveryCount + (deltas.deliveryCountDelta || 0));
  const paymentCount = Math.max(0, prevPaymentCount + (deltas.paymentCountDelta || 0));
  const milkLitres = Math.max(
    0,
    Math.round((prevMilkLitres + (deltas.milkLitresDelta || 0)) * 1000) / 1000
  );

  return {
    customerId,
    customerName: customerName || existingBill?.customerName || '',
    billingMonth,
    totalAmountPaise,
    paidAmountPaise,
    balanceAmountPaise: totalAmountPaise - paidAmountPaise,
    deliveryCount,
    paymentCount,
    milkLitres,
    updatedAt: serverTimestamp(),
  };
}

export async function recordDelivery({
  operationId,
  customerId,
  customerName,
  date,
  shift,
  productKey,
  quantity,
  unit,
  unitRatePaise,
  note = '',
  adminUid = '',
}) {
  const { db } = requireFirebase();
  const product = getProductByKey(productKey);
  const billingMonth = getBillingMonthFromDate(date);
  const opId = operationId || createOperationId('del');
  const qty = Number(quantity);
  const ratePaise = Math.round(Number(unitRatePaise));
  const totalAmountPaise = calculateLineTotalPaise(qty, ratePaise);
  const milkLitresAdd = product.key === 'doodh' && unit === 'litre' ? qty : 0;

  const entryRef = doc(db, 'deliveries', opId);
  const billRef = doc(db, 'monthlyBills', getMonthlyBillDocId(customerId, billingMonth));

  return runTransaction(db, async (tx) => {
    const existingEntry = await tx.get(entryRef);
    if (existingEntry.exists()) {
      // Idempotent retry: already saved, do not double-count!
      return { id: existingEntry.id, ...existingEntry.data(), duplicate: true };
    }

    const billSnap = await tx.get(billRef);
    const entryData = {
      operationId: opId,
      customerId,
      customerName: customerName || '',
      date,
      billingMonth,
      shift,
      productKey: product.key,
      productName: product.label,
      category: product.category,
      quantity: qty,
      unit,
      unitRatePaise: ratePaise,
      totalAmountPaise,
      note: String(note || '').trim(),
      createdBy: adminUid,
      updatedBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    tx.set(entryRef, entryData);
    tx.set(
      billRef,
      buildBillUpdateFromState(
        billSnap.exists() ? billSnap.data() : null,
        customerId,
        customerName,
        billingMonth,
        {
          totalDelta: totalAmountPaise,
          deliveryCountDelta: 1,
          milkLitresDelta: milkLitresAdd,
        }
      )
    );

    return { id: opId, ...entryData, duplicate: false };
  });
}

export async function updateDelivery(
  operationId,
  { date, shift, productKey, quantity, unit, unitRatePaise, note = '', adminUid = '' }
) {
  const { db } = requireFirebase();
  const product = getProductByKey(productKey);
  const newBillingMonth = getBillingMonthFromDate(date);
  const qty = Number(quantity);
  const ratePaise = Math.round(Number(unitRatePaise));
  const newTotalPaise = calculateLineTotalPaise(qty, ratePaise);
  const newMilkLitres = product.key === 'doodh' && unit === 'litre' ? qty : 0;

  const entryRef = doc(db, 'deliveries', operationId);

  return runTransaction(db, async (tx) => {
    const entrySnap = await tx.get(entryRef);
    if (!entrySnap.exists()) {
      throw new Error('Delivery entry no longer exists.');
    }

    const old = entrySnap.data();
    const oldMilkLitres =
      old.productKey === 'doodh' && old.unit === 'litre'
        ? Number(old.quantity) || 0
        : 0;
    const oldBillRef = doc(
      db,
      'monthlyBills',
      getMonthlyBillDocId(old.customerId, old.billingMonth)
    );
    const newBillRef = doc(
      db,
      'monthlyBills',
      getMonthlyBillDocId(old.customerId, newBillingMonth)
    );

    const oldBillSnap = await tx.get(oldBillRef);
    const newBillSnap =
      old.billingMonth === newBillingMonth
        ? oldBillSnap
        : await tx.get(newBillRef);

    const updatedData = {
      date,
      billingMonth: newBillingMonth,
      shift,
      productKey: product.key,
      productName: product.label,
      category: product.category,
      quantity: qty,
      unit,
      unitRatePaise: ratePaise,
      totalAmountPaise: newTotalPaise,
      note: String(note || '').trim(),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    };

    tx.update(entryRef, updatedData);

    if (old.billingMonth === newBillingMonth) {
      tx.set(
        oldBillRef,
        buildBillUpdateFromState(
          oldBillSnap.exists() ? oldBillSnap.data() : null,
          old.customerId,
          old.customerName,
          old.billingMonth,
          {
            totalDelta: newTotalPaise - (Number(old.totalAmountPaise) || 0),
            deliveryCountDelta: 0,
            milkLitresDelta: newMilkLitres - oldMilkLitres,
          }
        )
      );
    } else {
      tx.set(
        oldBillRef,
        buildBillUpdateFromState(
          oldBillSnap.exists() ? oldBillSnap.data() : null,
          old.customerId,
          old.customerName,
          old.billingMonth,
          {
            totalDelta: -(Number(old.totalAmountPaise) || 0),
            deliveryCountDelta: -1,
            milkLitresDelta: -oldMilkLitres,
          }
        )
      );
      tx.set(
        newBillRef,
        buildBillUpdateFromState(
          newBillSnap.exists() ? newBillSnap.data() : null,
          old.customerId,
          old.customerName,
          newBillingMonth,
          {
            totalDelta: newTotalPaise,
            deliveryCountDelta: 1,
            milkLitresDelta: newMilkLitres,
          }
        )
      );
    }

    return { id: operationId, ...old, ...updatedData };
  });
}

export async function deleteDelivery(operationId) {
  const { db } = requireFirebase();
  const entryRef = doc(db, 'deliveries', operationId);

  return runTransaction(db, async (tx) => {
    const entrySnap = await tx.get(entryRef);
    if (!entrySnap.exists()) {
      return;
    }

    const old = entrySnap.data();
    const oldMilkLitres =
      old.productKey === 'doodh' && old.unit === 'litre'
        ? Number(old.quantity) || 0
        : 0;
    const billRef = doc(
      db,
      'monthlyBills',
      getMonthlyBillDocId(old.customerId, old.billingMonth)
    );
    const billSnap = await tx.get(billRef);

    tx.delete(entryRef);
    tx.set(
      billRef,
      buildBillUpdateFromState(
        billSnap.exists() ? billSnap.data() : null,
        old.customerId,
        old.customerName,
        old.billingMonth,
        {
          totalDelta: -(Number(old.totalAmountPaise) || 0),
          deliveryCountDelta: -1,
          milkLitresDelta: -oldMilkLitres,
        }
      )
    );
  });
}

export async function listDeliveriesByDate(date) {
  const { db } = requireFirebase();
  const q = query(collection(db, 'deliveries'), where('date', '==', date));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return sortByDateDesc(items);
}

export async function listDeliveriesForCustomerMonth(customerId, billingMonth) {
  const { db } = requireFirebase();
  const q = query(
    collection(db, 'deliveries'),
    where('customerId', '==', customerId),
    where('billingMonth', '==', billingMonth)
  );
  const snap = await getDocs(q);
  return sortByDateDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
}

// ---------------------------------------------------------------------------
// PAYMENTS (Idempotent operationId + scoped strictly to billingMonth)
// ---------------------------------------------------------------------------

export async function recordPayment({
  operationId,
  customerId,
  customerName,
  billingMonth,
  date,
  amountPaise,
  method,
  reference = '',
  note = '',
  adminUid = '',
}) {
  const { db } = requireFirebase();
  const opId = operationId || createOperationId('pay');
  const amtPaise = Math.round(Number(amountPaise));
  if (!Number.isInteger(amtPaise) || amtPaise <= 0) {
    throw new Error('Payment amount must be greater than ₹0.');
  }

  const payRef = doc(db, 'payments', opId);
  const billRef = doc(
    db,
    'monthlyBills',
    getMonthlyBillDocId(customerId, billingMonth)
  );

  return runTransaction(db, async (tx) => {
    const existingPay = await tx.get(payRef);
    if (existingPay.exists()) {
      return { id: existingPay.id, ...existingPay.data(), duplicate: true };
    }

    const billSnap = await tx.get(billRef);
    const paymentData = {
      operationId: opId,
      customerId,
      customerName: customerName || '',
      billingMonth,
      date,
      amountPaise: amtPaise,
      method,
      reference: String(reference || '').trim(),
      note: String(note || '').trim(),
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    tx.set(payRef, paymentData);
    tx.set(
      billRef,
      buildBillUpdateFromState(
        billSnap.exists() ? billSnap.data() : null,
        customerId,
        customerName,
        billingMonth,
        {
          paidDelta: amtPaise,
          paymentCountDelta: 1,
        }
      )
    );

    return { id: opId, ...paymentData, duplicate: false };
  });
}

export async function deletePayment(operationId) {
  const { db } = requireFirebase();
  const payRef = doc(db, 'payments', operationId);

  return runTransaction(db, async (tx) => {
    const paySnap = await tx.get(payRef);
    if (!paySnap.exists()) {
      return;
    }

    const old = paySnap.data();
    const billRef = doc(
      db,
      'monthlyBills',
      getMonthlyBillDocId(old.customerId, old.billingMonth)
    );
    const billSnap = await tx.get(billRef);

    tx.delete(payRef);
    tx.set(
      billRef,
      buildBillUpdateFromState(
        billSnap.exists() ? billSnap.data() : null,
        old.customerId,
        old.customerName,
        old.billingMonth,
        {
          paidDelta: -(Number(old.amountPaise) || 0),
          paymentCountDelta: -1,
        }
      )
    );
  });
}

export async function listPaymentsForCustomerMonth(customerId, billingMonth) {
  const { db } = requireFirebase();
  const q = query(
    collection(db, 'payments'),
    where('customerId', '==', customerId),
    where('billingMonth', '==', billingMonth)
  );
  const snap = await getDocs(q);
  return sortByDateDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
}

// ---------------------------------------------------------------------------
// MONTHLY BILLS & LIVE RECONCILIATION
// ---------------------------------------------------------------------------

export async function getMonthlyBillsForMonth(billingMonth) {
  const { db } = requireFirebase();
  const q = query(
    collection(db, 'monthlyBills'),
    where('billingMonth', '==', billingMonth)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getCustomerMonthlyDetails(customerId, billingMonth) {
  const [deliveries, payments] = await Promise.all([
    listDeliveriesForCustomerMonth(customerId, billingMonth),
    listPaymentsForCustomerMonth(customerId, billingMonth),
  ]);
  const summary = computeBillSummary(deliveries, payments);
  return { deliveries, payments, summary };
}

export async function reconcileMonthlyBill(customerId, customerName, billingMonth) {
  const { db } = requireFirebase();
  const { deliveries, payments, summary } = await getCustomerMonthlyDetails(
    customerId,
    billingMonth
  );
  const billRef = doc(
    db,
    'monthlyBills',
    getMonthlyBillDocId(customerId, billingMonth)
  );
  await setDoc(billRef, {
    customerId,
    customerName: customerName || '',
    billingMonth,
    ...summary,
    updatedAt: serverTimestamp(),
  });
  return { deliveries, payments, summary };
}
