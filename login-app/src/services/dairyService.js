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
  writeBatch,
} from 'firebase/firestore';
import { requireFirebase } from '../config/firebase';
import {
  buildCustomProductKey,
  getProductByKey,
  getQuickQuantitiesForUnit,
  normalizeCustomProduct,
} from '../constants/products';
import { getBillingMonthFromDate, getTodayISODate } from '../utils/date';
import { createOperationId } from '../utils/id';
import {
  calculateLineTotalPaise,
  computeBillSummary,
  computeCarryForwardSummary,
} from '../utils/money';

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

/**
 * Deterministic unique Firestore doc ID per (customer, date, shift, product).
 * Prevents duplicate records on double-taps, retries, or repeat saves.
 */
export function getDeliverySlotId(customerId, date, shift, productKey) {
  const safe = (v) => String(v || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `slot_${safe(customerId)}_${safe(date)}_${safe(shift)}_${safe(productKey)}`;
}

export async function findDeliveriesForSlot({
  customerId,
  date,
  shift,
  productKey,
}) {
  const { db } = requireFirebase();
  const q = query(
    collection(db, 'deliveries'),
    where('customerId', '==', customerId),
    where('date', '==', date)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((item) => item.shift === shift && item.productKey === productKey);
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
// CUSTOM PRODUCTS CATALOG (Standard products remain built-in)
// ---------------------------------------------------------------------------

export async function listCustomProducts({ includeInactive = true } = {}) {
  const { db } = requireFirebase();
  const snap = await getDocs(collection(db, 'products'));
  const items = snap.docs
    .map((d) => normalizeCustomProduct({ id: d.id, ...d.data() }))
    .filter((p) => (includeInactive ? true : p.active));
  return items.sort((a, b) =>
    String(a.label || '').localeCompare(String(b.label || ''))
  );
}

export async function createCustomProduct({
  label,
  subtitle = '',
  defaultUnit = 'item',
  defaultRatePaise = null,
  adminUid = '',
}) {
  const { db } = requireFirebase();
  const cleanLabel = String(label || '').trim();
  if (!cleanLabel) {
    throw new Error('Product name is required.');
  }

  const key = buildCustomProductKey(cleanLabel);
  const allowedUnits = ['litre', 'kg', 'item'];
  const safeDefaultRate =
    Number.isInteger(defaultRatePaise) && defaultRatePaise > 0
      ? defaultRatePaise
      : null;

  const data = {
    key,
    label: cleanLabel,
    subtitle: String(subtitle || '').trim() || 'Custom',
    category: 'extra',
    defaultUnit,
    allowedUnits,
    quickQuantities: getQuickQuantitiesForUnit(defaultUnit),
    defaultRatePaise: safeDefaultRate,
    icon: 'cube-outline',
    isCustom: true,
    active: true,
    createdBy: adminUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'products', key), data);
  return normalizeCustomProduct(data);
}

export async function updateCustomProduct(
  productKey,
  { label, subtitle = '', defaultUnit = 'item', defaultRatePaise = null }
) {
  const { db } = requireFirebase();
  const cleanLabel = String(label || '').trim();
  if (!cleanLabel) {
    throw new Error('Product name is required.');
  }

  const safeDefaultRate =
    Number.isInteger(defaultRatePaise) && defaultRatePaise > 0
      ? defaultRatePaise
      : null;

  await updateDoc(doc(db, 'products', productKey), {
    key: productKey,
    label: cleanLabel,
    subtitle: String(subtitle || '').trim() || 'Custom',
    defaultUnit,
    quickQuantities: getQuickQuantitiesForUnit(defaultUnit),
    defaultRatePaise: safeDefaultRate,
    updatedAt: serverTimestamp(),
  });
}

export async function setCustomProductActive(productKey, active) {
  const { db } = requireFirebase();
  await updateDoc(doc(db, 'products', productKey), {
    key: productKey,
    active: Boolean(active),
    updatedAt: serverTimestamp(),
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

function getRateTimestampMs(record) {
  if (!record) return 0;
  if (Number.isFinite(record.createdAtMs)) return record.createdAtMs;
  if (record.createdAt?.toMillis) return record.createdAt.toMillis();
  if (typeof record.createdAt === 'string') {
    const parsed = Date.parse(record.createdAt);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function compareRatesByEffectiveThenNewest(a, b) {
  const monthA = String(a.effectiveFrom || '').slice(0, 7);
  const monthB = String(b.effectiveFrom || '').slice(0, 7);
  if (monthA !== monthB) {
    return monthB.localeCompare(monthA);
  }
  const tsDiff = getRateTimestampMs(b) - getRateTimestampMs(a);
  if (tsDiff !== 0) {
    return tsDiff;
  }
  return String(b.effectiveFrom || '').localeCompare(
    String(a.effectiveFrom || '')
  );
}

export async function getCustomerRateHistory(customerId) {
  const { db } = requireFirebase();
  const snap = await getDocs(
    collection(db, 'customers', customerId, 'rateHistory')
  );
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return items.sort(compareRatesByEffectiveThenNewest);
}

/**
 * Returns the latest active display rate for a product from rateHistory + currentRates.
 * Keeps UI accurate even if a legacy doc had an earlier effectiveFrom correction in the same month.
 */
export function getLatestProductRate({
  rateHistory = [],
  currentRates = {},
  productKey,
}) {
  const currentEntry = currentRates?.[productKey] || null;
  if (!currentEntry || currentEntry.active === false) {
    return currentEntry;
  }

  const historyMatches = rateHistory
    .filter((item) => item.productKey === productKey)
    .sort(compareRatesByEffectiveThenNewest);

  if (historyMatches.length === 0) {
    return currentEntry;
  }

  const latestHistory = historyMatches[0];
  return {
    ...currentEntry,
    productKey,
    label: latestHistory.productLabel || currentEntry.label,
    unit: latestHistory.unit || currentEntry.unit,
    ratePaise: latestHistory.ratePaise,
    effectiveFrom: latestHistory.effectiveFrom || currentEntry.effectiveFrom,
    active: true,
    removedFrom: null,
  };
}

export async function setCustomerProductRate({
  customerId,
  productKey,
  productLabel,
  unit,
  ratePaise,
  effectiveFrom,
  adminUid,
}) {
  const { db } = requireFirebase();
  const fallbackProduct = getProductByKey(productKey);
  const resolvedLabel = String(productLabel || fallbackProduct.label).trim();
  const roundedRatePaise = Math.round(Number(ratePaise));
  const effDate = String(effectiveFrom || getTodayISODate()).trim();
  const nowMs = Date.now();

  if (!Number.isInteger(roundedRatePaise) || roundedRatePaise < 0) {
    throw new Error('Rate must be a valid non-negative amount.');
  }

  const customerRef = doc(db, 'customers', customerId);
  const customerSnap = await getDoc(customerRef);
  if (!customerSnap.exists()) {
    throw new Error('Customer not found.');
  }

  const historyRef = doc(collection(db, 'customers', customerId, 'rateHistory'));
  const rateRecord = {
    customerId,
    productKey,
    productLabel: resolvedLabel,
    unit: unit || fallbackProduct.defaultUnit,
    ratePaise: roundedRatePaise,
    effectiveFrom: effDate,
    createdBy: adminUid || '',
    createdAtMs: nowMs,
    createdAt: serverTimestamp(),
  };

  // Atomic batch: append rateHistory + keep customers/{id}.currentRates consistent together.
  const batch = writeBatch(db);
  batch.set(historyRef, rateRecord);

  const currentRates = customerSnap.data().currentRates || {};
  const existing = currentRates[productKey];
  const existingMonth = String(existing?.effectiveFrom || '').slice(0, 7);
  const nextMonth = effDate.slice(0, 7);

  // Replace currentRates snapshot when adding, re-adding, setting same/newer month,
  // or updating a rate for the current/latest month (even if effectiveFrom is earlier in that month).
  const shouldReplaceCurrent =
    !existing || existing.active === false || nextMonth >= existingMonth;

  if (shouldReplaceCurrent) {
    batch.update(customerRef, {
      [`currentRates.${productKey}`]: {
        productKey,
        label: resolvedLabel,
        unit: unit || fallbackProduct.defaultUnit,
        ratePaise: roundedRatePaise,
        effectiveFrom: effDate,
        active: true,
        removedFrom: null,
        updatedAtMs: nowMs,
      },
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return { id: historyRef.id, ...rateRecord };
}

/**
 * Soft-removes a product from a customer starting on `effectiveFrom`.
 * Preserves rateHistory and all previous deliveries, bills, and payments.
 */
export async function removeCustomerProduct({
  customerId,
  productKey,
  effectiveFrom,
}) {
  const { db } = requireFirebase();
  const product = getProductByKey(productKey);
  const effDate = String(effectiveFrom || getTodayISODate()).trim();
  const customerRef = doc(db, 'customers', customerId);
  const snap = await getDoc(customerRef);

  if (!snap.exists()) {
    throw new Error('Customer not found.');
  }

  const existing = snap.data().currentRates?.[product.key];
  if (!existing) {
    return;
  }

  await updateDoc(customerRef, {
    [`currentRates.${product.key}`]: {
      ...existing,
      productKey: product.key,
      label: existing.label || product.label,
      active: false,
      removedFrom: effDate,
    },
    updatedAt: serverTimestamp(),
  });
}

export function isProductActiveOnDate(currentRateEntry, deliveryDate) {
  if (!currentRateEntry) {
    return false;
  }
  if (
    currentRateEntry.active === false &&
    currentRateEntry.removedFrom &&
    String(deliveryDate || '') >= String(currentRateEntry.removedFrom)
  ) {
    return false;
  }
  return true;
}

/**
 * Picks the exact rate effective on `deliveryDate` from immutable rateHistory.
 * Changing a future rate or removing a product from a later date never alters earlier deliveries.
 */
export function resolveEffectiveRate({
  rateHistory = [],
  currentRates = {},
  productKey,
  deliveryDate,
}) {
  const currentEntry = currentRates?.[productKey];
  if (
    currentEntry &&
    currentEntry.active === false &&
    currentEntry.removedFrom &&
    String(deliveryDate || '') >= String(currentEntry.removedFrom)
  ) {
    return null;
  }

  const candidates = rateHistory
    .filter(
      (item) =>
        item.productKey === productKey &&
        String(item.effectiveFrom || '') <= String(deliveryDate || '')
    )
    .sort(compareRatesByEffectiveThenNewest);

  if (candidates.length > 0) {
    return candidates[0];
  }

  if (
    currentEntry &&
    (!currentEntry.effectiveFrom || currentEntry.effectiveFrom <= deliveryDate)
  ) {
    return currentEntry;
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
  productName,
  category,
  quantity,
  unit,
  unitRatePaise,
  note = '',
  adminUid = '',
  actorName = '',
  actorRole = 'admin',
}) {
  const { db } = requireFirebase();
  const fallbackProduct = getProductByKey(productKey);
  const resolvedName = String(productName || fallbackProduct.label).trim();
  const resolvedCategory = category || fallbackProduct.category || 'extra';
  const billingMonth = getBillingMonthFromDate(date);
  const opId = operationId || createOperationId('del');
  const qty = Number(quantity);
  const ratePaise = Math.round(Number(unitRatePaise));
  const totalAmountPaise = calculateLineTotalPaise(qty, ratePaise);
  const milkLitresAdd = productKey === 'doodh' && unit === 'litre' ? qty : 0;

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
      productKey,
      productName: resolvedName,
      category: resolvedCategory,
      quantity: qty,
      unit,
      unitRatePaise: ratePaise,
      totalAmountPaise,
      note: String(note || '').trim(),
      createdBy: adminUid,
      createdByName: String(actorName || '').trim() || 'Admin',
      createdByRole: actorRole || 'admin',
      updatedBy: adminUid,
      updatedByName: String(actorName || '').trim() || 'Admin',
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
  {
    date,
    shift,
    productKey,
    quantity,
    unit,
    unitRatePaise,
    note = '',
    adminUid = '',
    actorName = '',
  }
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
      productKey: old.productKey,
      productName: old.productName || product.label,
      category: old.category || product.category,
      quantity: qty,
      unit,
      unitRatePaise: ratePaise,
      totalAmountPaise: newTotalPaise,
      note: String(note || '').trim(),
      updatedBy: adminUid,
      updatedByName: String(actorName || '').trim() || 'Admin',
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

/**
 * Duplicate-safe delivery save:
 * - If 1 record already exists for (customerId, date, shift, productKey), updates it in place
 *   (preserving its original immutable unitRatePaise snapshot).
 * - If >1 legacy duplicate records exist, throws a clear error and never auto-deletes/merges them.
 * - If 0 records exist, creates/updates atomically using deterministic slot ID.
 */
export async function upsertDelivery({
  customerId,
  customerName,
  date,
  shift,
  productKey,
  productName,
  category,
  quantity,
  unit,
  unitRatePaise,
  note = '',
  adminUid = '',
  actorName = '',
  actorRole = 'admin',
  existingEntryId = null,
}) {
  if (existingEntryId) {
    const updated = await updateDelivery(existingEntryId, {
      date,
      shift,
      productKey,
      quantity,
      unit,
      unitRatePaise,
      note,
      adminUid,
      actorName,
    });
    return { ...updated, action: 'updated', duplicate: false };
  }

  const matches = await findDeliveriesForSlot({
    customerId,
    date,
    shift,
    productKey,
  });

  if (matches.length > 1) {
    const err = new Error(
      `Multiple duplicate entries (${matches.length}) already exist for ${customerName || 'this customer'} (${date}, ${shift}, ${productName || productKey}). Please clean up duplicates in Delivery History first.`
    );
    err.code = 'duplicate-slot-exists';
    throw err;
  }

  if (matches.length === 1) {
    const existing = matches[0];
    const updated = await updateDelivery(existing.id, {
      date,
      shift,
      productKey: existing.productKey,
      quantity,
      unit: existing.unit,
      // Preserves existing saved rate snapshot.
      unitRatePaise: existing.unitRatePaise,
      note: note !== undefined && note !== '' ? note : existing.note || '',
      adminUid,
      actorName,
    });
    return { ...updated, action: 'updated', duplicate: false };
  }

  const { db } = requireFirebase();
  const fallbackProduct = getProductByKey(productKey);
  const resolvedName = String(productName || fallbackProduct.label).trim();
  const resolvedCategory = category || fallbackProduct.category || 'extra';
  const billingMonth = getBillingMonthFromDate(date);
  const slotId = getDeliverySlotId(customerId, date, shift, productKey);
  const qty = Number(quantity);
  const ratePaise = Math.round(Number(unitRatePaise));
  const totalAmountPaise = calculateLineTotalPaise(qty, ratePaise);
  const milkLitresAdd = productKey === 'doodh' && unit === 'litre' ? qty : 0;

  const entryRef = doc(db, 'deliveries', slotId);
  const billRef = doc(
    db,
    'monthlyBills',
    getMonthlyBillDocId(customerId, billingMonth)
  );

  return runTransaction(db, async (tx) => {
    const existingSnap = await tx.get(entryRef);
    const billSnap = await tx.get(billRef);

    if (existingSnap.exists()) {
      const old = existingSnap.data();
      const oldRatePaise = Math.round(Number(old.unitRatePaise) || ratePaise);
      const nextTotalPaise = calculateLineTotalPaise(qty, oldRatePaise);
      const oldMilkLitres =
        old.productKey === 'doodh' && old.unit === 'litre'
          ? Number(old.quantity) || 0
          : 0;
      const updatedFields = {
        date,
        billingMonth,
        shift,
        productKey: old.productKey,
        productName: old.productName || resolvedName,
        category: old.category || resolvedCategory,
        quantity: qty,
        unit: old.unit || unit,
        unitRatePaise: oldRatePaise,
        totalAmountPaise: nextTotalPaise,
        note: String(note || '').trim(),
        updatedBy: adminUid,
        updatedByName: String(actorName || '').trim() || 'Admin',
        updatedAt: serverTimestamp(),
      };
      tx.update(entryRef, updatedFields);
      tx.set(
        billRef,
        buildBillUpdateFromState(
          billSnap.exists() ? billSnap.data() : null,
          customerId,
          customerName || old.customerName,
          billingMonth,
          {
            totalDelta: nextTotalPaise - (Number(old.totalAmountPaise) || 0),
            deliveryCountDelta: 0,
            milkLitresDelta: milkLitresAdd - oldMilkLitres,
          }
        )
      );
      return { id: slotId, ...old, ...updatedFields, action: 'updated', duplicate: false };
    }

    const entryData = {
      operationId: slotId,
      customerId,
      customerName: customerName || '',
      date,
      billingMonth,
      shift,
      productKey,
      productName: resolvedName,
      category: resolvedCategory,
      quantity: qty,
      unit,
      unitRatePaise: ratePaise,
      totalAmountPaise,
      note: String(note || '').trim(),
      createdBy: adminUid,
      createdByName: String(actorName || '').trim() || 'Admin',
      createdByRole: actorRole || 'admin',
      updatedBy: adminUid,
      updatedByName: String(actorName || '').trim() || 'Admin',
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
    return { id: slotId, ...entryData, action: 'created', duplicate: false };
  });
}

/**
 * CREATE-ONLY milk delivery helper for Worker role.
 * - Enforces productKey='doodh', category='milk', unit='litre', createdByRole='worker'.
 * - Does NOT write to `monthlyBills` (Admin & Customer bill views compute live from `deliveries`).
 * - Refuses to overwrite or delete any already-saved slot.
 */
export async function createWorkerMilkDelivery({
  customerId,
  customerName,
  date,
  shift,
  quantity,
  unitRatePaise,
  workerUid,
  workerName,
}) {
  if (!workerUid) {
    throw new Error('Worker session missing. Please log in again.');
  }

  const existing = await findDeliveriesForSlot({
    customerId,
    date,
    shift,
    productKey: 'doodh',
  });
  if (existing.length > 0) {
    const err = new Error(
      'Yeh entry pehle se saved hai. Edit ya delete sirf Admin kar sakta hai.'
    );
    err.code = 'slot-locked';
    throw err;
  }

  const { db } = requireFirebase();
  const billingMonth = getBillingMonthFromDate(date);
  const slotId = getDeliverySlotId(customerId, date, shift, 'doodh');
  const qty = Number(quantity);
  const ratePaise = Math.round(Number(unitRatePaise));
  const totalAmountPaise = calculateLineTotalPaise(qty, ratePaise);
  const entryRef = doc(db, 'deliveries', slotId);

  return runTransaction(db, async (tx) => {
    const existingSnap = await tx.get(entryRef);
    if (existingSnap.exists()) {
      const err = new Error(
        'Yeh entry pehle se saved hai. Edit ya delete sirf Admin kar sakta hai.'
      );
      err.code = 'slot-locked';
      throw err;
    }

    const entryData = {
      operationId: slotId,
      customerId,
      customerName: customerName || '',
      date,
      billingMonth,
      shift,
      productKey: 'doodh',
      productName: 'Doodh',
      category: 'milk',
      quantity: qty,
      unit: 'litre',
      unitRatePaise: ratePaise,
      totalAmountPaise,
      note: '',
      createdBy: workerUid,
      createdByName: String(workerName || '').trim() || 'Worker',
      createdByRole: 'worker',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    tx.set(entryRef, entryData);
    return { id: slotId, ...entryData, action: 'created' };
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

/**
 * Loads all deliveries for a single customer so cross-month From–To filters work cleanly.
 */
export async function listDeliveriesForCustomer(customerId) {
  const { db } = requireFirebase();
  const q = query(
    collection(db, 'deliveries'),
    where('customerId', '==', customerId)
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
  actorName = '',
  actorRole = 'admin',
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

/**
 * Atomically records one payment split across one or more billing months.
 * Each month receives its own linked payment doc (matching existing Firestore rules
 * with zero double-counting) inside a single transaction.
 */
export async function recordAllocatedPayment({
  operationId,
  customerId,
  customerName,
  date,
  method,
  allocations = [],
  reference = '',
  note = '',
  adminUid = '',
  actorName = '',
  actorRole = 'admin',
}) {
  const { db } = requireFirebase();
  const cleanAllocations = allocations
    .map((a) => ({
      billingMonth: String(a.billingMonth || '').trim(),
      amountPaise: Math.round(Number(a.amountPaise) || 0),
    }))
    .filter((a) => a.billingMonth && a.amountPaise > 0);

  if (cleanAllocations.length === 0) {
    throw new Error('Payment allocation must include at least one positive amount.');
  }

  const baseOpId = operationId || createOperationId('pay');
  const totalAmountPaise = cleanAllocations.reduce(
    (sum, a) => sum + a.amountPaise,
    0
  );
  const isSplit = cleanAllocations.length > 1;
  const allocatedMonths = cleanAllocations.map((a) => a.billingMonth);

  return runTransaction(db, async (tx) => {
    const payRefs = cleanAllocations.map((a) => {
      const docId = isSplit ? `${baseOpId}_${a.billingMonth}` : baseOpId;
      return { docId, ref: doc(db, 'payments', docId), allocation: a };
    });

    const uniqueMonths = Array.from(new Set(allocatedMonths));
    const billRefs = uniqueMonths.map((month) => ({
      month,
      ref: doc(db, 'monthlyBills', getMonthlyBillDocId(customerId, month)),
    }));

    // Firestore transactions require all reads before any writes.
    const existingPaySnaps = await Promise.all(
      payRefs.map((entry) => tx.get(entry.ref))
    );
    const existingBillSnaps = await Promise.all(
      billRefs.map((entry) => tx.get(entry.ref))
    );

    if (existingPaySnaps.every((snap) => snap.exists())) {
      return {
        duplicate: true,
        totalAmountPaise,
        allocations: cleanAllocations,
      };
    }

    const billStateByMonth = new Map();
    billRefs.forEach((entry, idx) => {
      billStateByMonth.set(
        entry.month,
        existingBillSnaps[idx].exists() ? existingBillSnaps[idx].data() : null
      );
    });

    const writtenPayments = [];

    for (let i = 0; i < payRefs.length; i += 1) {
      if (existingPaySnaps[i].exists()) {
        continue;
      }
      const { docId, ref, allocation } = payRefs[i];
      const paymentData = {
        operationId: docId,
        customerId,
        customerName: customerName || '',
        billingMonth: allocation.billingMonth,
        date,
        amountPaise: allocation.amountPaise,
        method,
        reference: String(reference || '').trim(),
        note: String(note || '').trim(),
        ...(isSplit
          ? {
              allocationGroupId: baseOpId,
              allocationTotalPaise: totalAmountPaise,
              allocatedMonths,
            }
          : {}),
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(ref, paymentData);
      writtenPayments.push({ id: docId, ...paymentData });

      const currentBillState = billStateByMonth.get(allocation.billingMonth);
      const nextBillState = buildBillUpdateFromState(
        currentBillState,
        customerId,
        customerName,
        allocation.billingMonth,
        {
          paidDelta: allocation.amountPaise,
          paymentCountDelta: 1,
        }
      );
      tx.set(
        doc(db, 'monthlyBills', getMonthlyBillDocId(customerId, allocation.billingMonth)),
        nextBillState
      );
      billStateByMonth.set(allocation.billingMonth, nextBillState);
    }

    return {
      duplicate: false,
      totalAmountPaise,
      allocations: cleanAllocations,
      payments: writtenPayments,
    };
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

/**
 * Loads selected month bill PLUS previous unpaid months carry-forward balance
 * strictly from existing deliveries/payments (read-only, zero DB migration).
 */
export async function getCustomerBillWithCarryForward(customerId, billingMonth) {
  const { db } = requireFirebase();
  const [delSnap, paySnap] = await Promise.all([
    getDocs(
      query(collection(db, 'deliveries'), where('customerId', '==', customerId))
    ),
    getDocs(
      query(collection(db, 'payments'), where('customerId', '==', customerId))
    ),
  ]);

  const allDeliveries = delSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const allPayments = paySnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const deliveries = sortByDateDesc(
    allDeliveries.filter(
      (item) =>
        (item.billingMonth || String(item.date || '').slice(0, 7)) ===
        billingMonth
    )
  );
  const payments = sortByDateDesc(
    allPayments.filter(
      (item) =>
        (item.billingMonth || String(item.date || '').slice(0, 7)) ===
        billingMonth
    )
  );

  // Informational audit trace: payments physically made in this month
  // that were APPLIED to a different billing month (never subtracted from this month!).
  const otherMonthPaymentsMadeInMonth = sortByDateDesc(
    allPayments.filter((item) => {
      const appliedMonth =
        item.billingMonth || String(item.date || '').slice(0, 7);
      const paidMonth = String(item.date || '').slice(0, 7);
      return paidMonth === billingMonth && appliedMonth !== billingMonth;
    })
  );

  const summary = computeBillSummary(deliveries, payments);
  const carryForward = computeCarryForwardSummary(
    allDeliveries,
    allPayments,
    billingMonth
  );

  return {
    deliveries,
    payments,
    otherMonthPaymentsMadeInMonth,
    summary,
    carryForward,
  };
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
