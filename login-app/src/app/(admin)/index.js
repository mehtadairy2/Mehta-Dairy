import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Card from '../../components/Card';
import DateNavigator from '../../components/DateNavigator';
import EmptyState from '../../components/EmptyState';
import LoadingView from '../../components/LoadingView';
import StateBanner from '../../components/StateBanner';
import SummaryStatCard from '../../components/SummaryStatCard';
import { useAuth } from '../../context/AuthContext';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import {
  deleteDelivery,
  getCustomerRateHistory,
  getFriendlyFirestoreError,
  getMonthlyBillsForMonth,
  listCustomers,
  listDeliveriesByDate,
  resolveEffectiveRate,
  upsertDelivery,
} from '../../services/dairyService';
import {
  formatBillingMonthLabel,
  formatIndianDateReadable,
  getBillingMonthFromDate,
  getTodayISODate,
} from '../../utils/date';
import { formatINR, parseQuantity } from '../../utils/money';

function formatQtyInput(num) {
  if (!Number.isFinite(num) || num <= 0) return '';
  return Number.isInteger(num)
    ? String(num)
    : Number(num).toFixed(3).replace(/\.?0+$/, '');
}

function buildSavedSlotsMap(deliveriesForDate) {
  const map = {};
  for (const item of deliveriesForDate) {
    if (item.productKey !== 'doodh') continue;
    if (!map[item.customerId]) {
      map[item.customerId] = {
        subah: { entries: [], totalQty: 0 },
        shaam: { entries: [], totalQty: 0 },
      };
    }
    if (item.shift === 'subah' || item.shift === 'shaam') {
      const slot = map[item.customerId][item.shift];
      slot.entries.push(item);
      slot.totalQty = Math.round((slot.totalQty + (Number(item.quantity) || 0)) * 1000) / 1000;
    }
  }
  return map;
}

function buildDraftsFromSavedSlots(activeCustomers, slotsMap) {
  const next = {};
  for (const cust of activeCustomers) {
    const slot = slotsMap[cust.id];
    next[cust.id] = {
      subah: slot?.subah?.totalQty > 0 ? formatQtyInput(slot.subah.totalQty) : '',
      shaam: slot?.shaam?.totalQty > 0 ? formatQtyInput(slot.shaam.totalQty) : '',
    };
  }
  return next;
}

export default function AdminDashboardScreen() {
  const router = useRouter();
  const { user } = useAuth();

  const [selectedDate, setSelectedDate] = useState(getTodayISODate());
  const selectedMonth = getBillingMonthFromDate(selectedDate);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [bannerMsg, setBannerMsg] = useState({ type: '', text: '' });

  const [activeCustomers, setActiveCustomers] = useState([]);
  const [dayDeliveries, setDayDeliveries] = useState([]);
  const [rateHistoryMap, setRateHistoryMap] = useState({});
  const [stats, setStats] = useState({
    activeCount: 0,
    dayLitres: 0,
    daySalesPaise: 0,
    dayEntriesCount: 0,
    morningCount: 0,
    eveningCount: 0,
    monthTotalPaise: 0,
    monthPaidPaise: 0,
    monthBalancePaise: 0,
  });

  // Inputs initialized with already-saved Subah/Shaam milk quantities for selectedDate.
  const [drafts, setDrafts] = useState({});
  const [rowStatus, setRowStatus] = useState({});
  const [savingRows, setSavingRows] = useState({});

  const savedSlotsByCustomer = useMemo(
    () => buildSavedSlotsMap(dayDeliveries),
    [dayDeliveries]
  );

  const loadDashboard = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const [allCustomers, deliveriesForDate, monthlyBills] = await Promise.all([
          listCustomers({ includeInactive: true }),
          listDeliveriesByDate(selectedDate),
          getMonthlyBillsForMonth(selectedMonth),
        ]);

        const actives = allCustomers.filter((c) => c.active);
        const slotsMap = buildSavedSlotsMap(deliveriesForDate);

        setActiveCustomers(actives);
        setDayDeliveries(deliveriesForDate);
        setDrafts(buildDraftsFromSavedSlots(actives, slotsMap));

        const historyEntries = await Promise.all(
          actives.map(async (cust) => {
            try {
              const hist = await getCustomerRateHistory(cust.id);
              return [cust.id, hist];
            } catch {
              return [cust.id, []];
            }
          })
        );
        setRateHistoryMap(Object.fromEntries(historyEntries));

        let dayLitres = 0;
        let daySalesPaise = 0;
        let morningCount = 0;
        let eveningCount = 0;

        for (const item of deliveriesForDate) {
          daySalesPaise += Math.round(Number(item.totalAmountPaise) || 0);
          if (item.productKey === 'doodh' && item.unit === 'litre') {
            dayLitres += Number(item.quantity) || 0;
          }
          if (item.shift === 'subah') morningCount += 1;
          if (item.shift === 'shaam') eveningCount += 1;
        }

        let monthTotalPaise = 0;
        let monthPaidPaise = 0;
        for (const bill of monthlyBills) {
          monthTotalPaise += Math.round(Number(bill.totalAmountPaise) || 0);
          monthPaidPaise += Math.round(Number(bill.paidAmountPaise) || 0);
        }

        setStats({
          activeCount: actives.length,
          dayLitres: Math.round(dayLitres * 1000) / 1000,
          daySalesPaise,
          dayEntriesCount: deliveriesForDate.length,
          morningCount,
          eveningCount,
          monthTotalPaise,
          monthPaidPaise,
          monthBalancePaise: monthTotalPaise - monthPaidPaise,
        });
      } catch (err) {
        setError(getFriendlyFirestoreError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedDate, selectedMonth]
  );

  useFocusEffect(
    useCallback(() => {
      loadDashboard(false);
    }, [loadDashboard])
  );

  const handleDateChange = (nextDate) => {
    setSelectedDate(nextDate);
    setRowStatus({});
    setBannerMsg({ type: '', text: '' });
  };

  const getSavedText = (customerId, shift) => {
    const slot = savedSlotsByCustomer[customerId]?.[shift];
    return slot?.totalQty > 0 ? formatQtyInput(slot.totalQty) : '';
  };

  const updateDraftField = (customerId, field, value) => {
    setDrafts((prev) => ({
      ...prev,
      [customerId]: {
        ...(prev[customerId] || {
          subah: getSavedText(customerId, 'subah'),
          shaam: getSavedText(customerId, 'shaam'),
        }),
        [field]: value,
      },
    }));
    if (rowStatus[customerId]) {
      setRowStatus((prev) => {
        const next = { ...prev };
        delete next[customerId];
        return next;
      });
    }
  };

  // Reverts unsaved edits back to saved DB quantities (or empty if nothing saved).
  const handleCancelRow = (customerId) => {
    setDrafts((prev) => ({
      ...prev,
      [customerId]: {
        subah: getSavedText(customerId, 'subah'),
        shaam: getSavedText(customerId, 'shaam'),
      },
    }));
    setRowStatus((prev) => {
      const next = { ...prev };
      delete next[customerId];
      return next;
    });
  };

  const executeRowChanges = async (customer, ops) => {
    setSavingRows((prev) => ({ ...prev, [customer.id]: true }));
    setBannerMsg({ type: '', text: '' });

    const messages = [];
    const errors = [];

    try {
      for (const op of ops) {
        try {
          if (op.type === 'delete') {
            await deleteDelivery(op.entryId);
            messages.push(
              `${op.shift === 'subah' ? 'Subah' : 'Shaam'} deleted`
            );
          } else {
            const result = await upsertDelivery({
              customerId: customer.id,
              customerName: customer.name,
              date: selectedDate,
              shift: op.shift,
              productKey: 'doodh',
              productName: op.rateObj.productLabel || 'Doodh',
              category: 'milk',
              quantity: op.qty,
              unit: op.existingEntry?.unit || op.rateObj.unit || 'litre',
              unitRatePaise: op.existingEntry?.unitRatePaise ?? op.rateObj.ratePaise,
              note: op.existingEntry?.note || '',
              adminUid: user?.uid || '',
              existingEntryId: op.existingEntry?.id || null,
            });
            messages.push(
              `${op.shift === 'subah' ? 'Subah' : 'Shaam'} ${op.qty}L ${
                result.action === 'updated' ? 'updated' : 'saved'
              }`
            );
          }
        } catch (err) {
          errors.push(getFriendlyFirestoreError(err));
        }
      }

      if (errors.length > 0) {
        setRowStatus((prev) => ({
          ...prev,
          [customer.id]: {
            type: 'error',
            message: errors.join(' '),
          },
        }));
      } else if (messages.length > 0) {
        const msg = `${customer.name}: ${messages.join(' · ')}`;
        setRowStatus((prev) => ({
          ...prev,
          [customer.id]: { type: 'success', message: msg },
        }));
        setBannerMsg({ type: 'success', text: msg });
      }

      if (messages.length > 0) {
        await loadDashboard(true);
      }
    } finally {
      setSavingRows((prev) => ({ ...prev, [customer.id]: false }));
    }
  };

  const handleSaveRow = async (customer) => {
    if (savingRows[customer.id]) {
      return;
    }

    const rowDraft = drafts[customer.id] || {
      subah: getSavedText(customer.id, 'subah'),
      shaam: getSavedText(customer.id, 'shaam'),
    };
    const slotInfo = savedSlotsByCustomer[customer.id] || {
      subah: { entries: [], totalQty: 0 },
      shaam: { entries: [], totalQty: 0 },
    };

    const doodhRate = resolveEffectiveRate({
      rateHistory: rateHistoryMap[customer.id] || [],
      currentRates: customer.currentRates || {},
      productKey: 'doodh',
      deliveryDate: selectedDate,
    });

    const ops = [];
    const deleteConfirmLabels = [];

    for (const shift of ['subah', 'shaam']) {
      const shiftLabel = shift === 'subah' ? 'Subah' : 'Shaam';
      const raw = String(rowDraft[shift] ?? '').trim();
      const savedEntries = slotInfo[shift]?.entries || [];
      const savedText = getSavedText(customer.id, shift);

      // Nothing changed for this shift.
      if (raw === savedText) {
        continue;
      }

      // Never auto-merge or overwrite legacy duplicate entries.
      if (savedEntries.length > 1) {
        setRowStatus((prev) => ({
          ...prev,
          [customer.id]: {
            type: 'error',
            message: `${customer.name} (${shiftLabel}) mein ${savedEntries.length} duplicate entries hain. Pehle Delivery History se extra entry delete karein.`,
          },
        }));
        return;
      }

      const existingEntry = savedEntries.length === 1 ? savedEntries[0] : null;

      // Blank or 0 entered.
      const isZeroOrBlank = !raw || raw === '0' || raw === '0.0' || raw === '0.00';
      if (isZeroOrBlank) {
        if (existingEntry) {
          ops.push({ type: 'delete', shift, entryId: existingEntry.id });
          deleteConfirmLabels.push(
            `${shiftLabel} (${formatQtyInput(existingEntry.quantity)} L)`
          );
        }
        continue;
      }

      const qty = parseQuantity(raw);
      if (!Number.isFinite(qty) || qty <= 0) {
        setRowStatus((prev) => ({
          ...prev,
          [customer.id]: {
            type: 'error',
            message: `${shiftLabel} quantity valid positive number honi chahiye.`,
          },
        }));
        return;
      }

      if (!existingEntry && !doodhRate) {
        setRowStatus((prev) => ({
          ...prev,
          [customer.id]: {
            type: 'error',
            message: `${customer.name} ke liye ${formatIndianDateReadable(selectedDate)} par Doodh ka rate set nahi hai.`,
          },
        }));
        return;
      }

      ops.push({
        type: 'upsert',
        shift,
        qty,
        existingEntry,
        rateObj: doodhRate || {
          unit: existingEntry.unit,
          ratePaise: existingEntry.unitRatePaise,
          productLabel: existingEntry.productName || 'Doodh',
        },
      });
    }

    if (ops.length === 0) {
      setRowStatus((prev) => ({
        ...prev,
        [customer.id]: {
          type: 'error',
          message: 'Koi change nahi hai save karne ke liye.',
        },
      }));
      return;
    }

    // Confirm explicitly before deleting any saved entry (no accidental deletes!).
    if (deleteConfirmLabels.length > 0) {
      Alert.alert(
        'Clear Saved Entry?',
        `${customer.name} · ${formatIndianDateReadable(selectedDate)}\n\nDelete: ${deleteConfirmLabels.join(', ')}?\nMonthly bill automatically recalculate hoga.`,
        [
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => handleCancelRow(customer.id),
          },
          {
            text: 'Delete & Save',
            style: 'destructive',
            onPress: () => executeRowChanges(customer, ops),
          },
        ]
      );
      return;
    }

    await executeRowChanges(customer, ops);
  };

  if (loading && !refreshing) {
    return <LoadingView message="Loading dashboard..." />;
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadDashboard(true)}
            colors={[COLORS.primary]}
          />
        }
      >
        <View style={styles.sectionGap}>
          <DateNavigator date={selectedDate} onChange={handleDateChange} />
        </View>

        {error ? (
          <StateBanner
            type="error"
            message={error}
            actionLabel="Retry"
            onAction={() => loadDashboard(false)}
            style={styles.sectionGap}
          />
        ) : null}

        {bannerMsg.text ? (
          <StateBanner
            type={bannerMsg.type || 'success'}
            message={bannerMsg.text}
            style={styles.sectionGap}
          />
        ) : null}

        {/* 3-Column Daily Entry Table (Doodh Only, Active Customers Only) */}
        <Card style={[styles.sectionGap, styles.tableCard]}>
          <View style={styles.dailyHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Daily Entry (Doodh Only)</Text>
              <Text style={styles.dailySubtitle}>
                {formatIndianDateReadable(selectedDate)} · Saved entries auto-load
                & update on ✓
              </Text>
            </View>
            <View style={styles.activeBadge}>
              <Text style={styles.activeBadgeText}>
                {activeCustomers.length} active
              </Text>
            </View>
          </View>

          {activeCustomers.length === 0 ? (
            <EmptyState
              icon="people-outline"
              title="No active customers"
              message="Add an active customer first to record daily Subah & Shaam milk entries."
              actionTitle="Go to Customers"
              onAction={() => router.push('/(admin)/customers')}
            />
          ) : (
            <View>
              <View style={styles.tableHeaderRow}>
                <Text style={[styles.colHeader, styles.colCustomer]}>
                  Customer Name
                </Text>
                <Text style={[styles.colHeader, styles.colShift]}>Subah</Text>
                <Text style={[styles.colHeader, styles.colShift]}>Shaam</Text>
                <Text style={[styles.colHeader, styles.colActions]}>Action</Text>
              </View>

              {activeCustomers.map((customer, index) => {
                const savedSubah = getSavedText(customer.id, 'subah');
                const savedShaam = getSavedText(customer.id, 'shaam');
                const draft = drafts[customer.id] || {
                  subah: savedSubah,
                  shaam: savedShaam,
                };
                const isDirty =
                  String(draft.subah ?? '').trim() !== savedSubah ||
                  String(draft.shaam ?? '').trim() !== savedShaam;

                const status = rowStatus[customer.id];
                const isSaving = Boolean(savingRows[customer.id]);
                const slotInfo = savedSlotsByCustomer[customer.id];
                const dupSubah = slotInfo?.subah?.entries?.length > 1;
                const dupShaam = slotInfo?.shaam?.entries?.length > 1;
                const hasDuplicates = dupSubah || dupShaam;

                const milkRate = resolveEffectiveRate({
                  rateHistory: rateHistoryMap[customer.id] || [],
                  currentRates: customer.currentRates || {},
                  productKey: 'doodh',
                  deliveryDate: selectedDate,
                });

                return (
                  <View
                    key={customer.id}
                    style={[
                      styles.tableRowWrap,
                      index > 0 && styles.tableRowBorder,
                    ]}
                  >
                    <View style={styles.tableRow}>
                      <Pressable
                        onPress={() =>
                          router.push(
                            hasDuplicates
                              ? `/(admin)/customer-history/${customer.id}`
                              : `/(admin)/customer/${customer.id}`
                          )
                        }
                        style={styles.colCustomer}
                      >
                        <Text style={styles.custName} numberOfLines={2}>
                          {customer.name}
                        </Text>
                        <Text
                          style={[
                            styles.custRate,
                            !milkRate && styles.custRateMissing,
                          ]}
                          numberOfLines={1}
                        >
                          {milkRate
                            ? `${formatINR(milkRate.ratePaise)}/L`
                            : 'No rate'}
                        </Text>
                        {hasDuplicates ? (
                          <Text style={styles.dupChip} numberOfLines={1}>
                            ⚠ Dup ({dupSubah ? `S:${slotInfo.subah.entries.length}` : ''}
                            {dupSubah && dupShaam ? ' ' : ''}
                            {dupShaam ? `Sh:${slotInfo.shaam.entries.length}` : ''})
                          </Text>
                        ) : null}
                      </Pressable>

                      <View style={styles.colShift}>
                        <TextInput
                          style={[
                            styles.qtyInput,
                            savedSubah && styles.qtyInputSaved,
                            isDirty &&
                              String(draft.subah ?? '').trim() !== savedSubah &&
                              styles.qtyInputDirty,
                            !milkRate && !savedSubah && styles.qtyInputDisabled,
                          ]}
                          value={draft.subah}
                          onChangeText={(val) =>
                            updateDraftField(customer.id, 'subah', val)
                          }
                          placeholder="-"
                          placeholderTextColor={COLORS.placeholder}
                          keyboardType="decimal-pad"
                          editable={!isSaving}
                          returnKeyType="done"
                          accessibilityLabel={`${customer.name} Subah milk quantity`}
                        />
                      </View>

                      <View style={styles.colShift}>
                        <TextInput
                          style={[
                            styles.qtyInput,
                            savedShaam && styles.qtyInputSaved,
                            isDirty &&
                              String(draft.shaam ?? '').trim() !== savedShaam &&
                              styles.qtyInputDirty,
                            !milkRate && !savedShaam && styles.qtyInputDisabled,
                          ]}
                          value={draft.shaam}
                          onChangeText={(val) =>
                            updateDraftField(customer.id, 'shaam', val)
                          }
                          placeholder="-"
                          placeholderTextColor={COLORS.placeholder}
                          keyboardType="decimal-pad"
                          editable={!isSaving}
                          returnKeyType="done"
                          accessibilityLabel={`${customer.name} Shaam milk quantity`}
                        />
                      </View>

                      <View style={styles.colActions}>
                        <Pressable
                          onPress={() => handleSaveRow(customer)}
                          disabled={isSaving}
                          style={({ pressed }) => [
                            styles.actionIconBtn,
                            isDirty ? styles.saveBtnActive : styles.saveBtnIdle,
                            pressed && !isSaving && { opacity: 0.75 },
                          ]}
                          accessibilityLabel={`Save ${customer.name} milk entry`}
                        >
                          {isSaving ? (
                            <ActivityIndicator
                              size="small"
                              color={COLORS.white}
                            />
                          ) : (
                            <Ionicons
                              name="checkmark"
                              size={17}
                              color={isDirty ? COLORS.white : COLORS.success}
                            />
                          )}
                        </Pressable>

                        <Pressable
                          onPress={() => handleCancelRow(customer.id)}
                          disabled={isSaving}
                          style={({ pressed }) => [
                            styles.actionIconBtn,
                            styles.clearBtn,
                            pressed && !isSaving && { opacity: 0.75 },
                          ]}
                          accessibilityLabel={`Cancel unsaved edits for ${customer.name}`}
                        >
                          <Ionicons
                            name="close"
                            size={16}
                            color={COLORS.textSecondary}
                          />
                        </Pressable>
                      </View>
                    </View>

                    {status ? (
                      <Text
                        style={[
                          styles.rowStatusText,
                          status.type === 'error'
                            ? styles.rowErrorText
                            : styles.rowSuccessText,
                        ]}
                      >
                        {status.message}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          )}
        </Card>

        {/* Stats for Selected Date */}
        <View style={styles.statsGrid}>
          <SummaryStatCard
            label="Selected Day Doodh"
            value={`${stats.dayLitres} L`}
            subtitle={`Subah ${stats.morningCount} · Shaam ${stats.eveningCount}`}
            icon="water-outline"
          />
          <SummaryStatCard
            label="Selected Day Sales"
            value={formatINR(stats.daySalesPaise)}
            subtitle={`${stats.dayEntriesCount} entries`}
            icon="cash-outline"
            accentColor={COLORS.success}
            accentBg={COLORS.successBackground}
          />
        </View>

        {/* Monthly Hisaab */}
        <Card style={styles.sectionGap}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>
              {formatBillingMonthLabel(selectedMonth)} Hisaab
            </Text>
            <Pressable
              onPress={() => router.push('/(admin)/bills')}
              hitSlop={8}
            >
              <Text style={styles.cardLink}>Open Bills →</Text>
            </Pressable>
          </View>
          <View style={styles.monthRow}>
            <View style={styles.monthCol}>
              <Text style={styles.monthLabel}>Total Bill</Text>
              <Text style={styles.monthValue}>
                {formatINR(stats.monthTotalPaise)}
              </Text>
            </View>
            <View style={styles.monthDivider} />
            <View style={styles.monthCol}>
              <Text style={styles.monthLabel}>Jama</Text>
              <Text style={[styles.monthValue, { color: COLORS.success }]}>
                {formatINR(stats.monthPaidPaise)}
              </Text>
            </View>
            <View style={styles.monthDivider} />
            <View style={styles.monthCol}>
              <Text style={styles.monthLabel}>Baaki</Text>
              <Text
                style={[
                  styles.monthValue,
                  {
                    color:
                      stats.monthBalancePaise > 0
                        ? COLORS.error
                        : COLORS.textPrimary,
                  },
                ]}
              >
                {formatINR(stats.monthBalancePaise)}
              </Text>
            </View>
          </View>
        </Card>

        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <View style={styles.quickRow}>
          <Pressable
            onPress={() => router.push('/(admin)/customers')}
            style={({ pressed }) => [styles.quickBtn, pressed && styles.pressed]}
          >
            <Ionicons name="people-outline" size={22} color={COLORS.primary} />
            <Text style={styles.quickText}>Customers</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/(admin)/products')}
            style={({ pressed }) => [styles.quickBtn, pressed && styles.pressed]}
          >
            <Ionicons name="cube-outline" size={22} color={COLORS.eveningText} />
            <Text style={styles.quickText}>Products</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/(admin)/bills')}
            style={({ pressed }) => [styles.quickBtn, pressed && styles.pressed]}
          >
            <Ionicons name="wallet-outline" size={22} color={COLORS.success} />
            <Text style={styles.quickText}>Bills</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.pageBackground,
  },
  content: {
    padding: SPACING.base,
    paddingBottom: SPACING.xxl,
  },
  sectionGap: {
    marginBottom: SPACING.base,
  },
  tableCard: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md + 2,
  },
  dailyHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  dailySubtitle: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  activeBadge: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 3,
  },
  activeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.sm,
    paddingVertical: SPACING.xs + 3,
    paddingHorizontal: SPACING.xs,
    marginBottom: 4,
    gap: 6,
  },
  colHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  colCustomer: {
    flex: 1.35,
    paddingRight: 2,
  },
  colShift: {
    width: 56,
    textAlign: 'center',
    alignItems: 'center',
  },
  colActions: {
    width: 68,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    textAlign: 'center',
    gap: 4,
  },
  tableRowWrap: {
    paddingVertical: SPACING.sm,
    paddingHorizontal: 2,
  },
  tableRowBorder: {
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  custName: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
    color: COLORS.textPrimary,
    lineHeight: 17,
  },
  custRate: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  custRateMissing: {
    color: COLORS.error,
    fontWeight: '600',
  },
  dupChip: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.warning,
    marginTop: 1,
  },
  qtyInput: {
    width: '100%',
    height: 38,
    borderWidth: 1.25,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surface,
    textAlign: 'center',
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '600',
    color: COLORS.textPrimary,
    paddingHorizontal: 4,
  },
  qtyInputSaved: {
    backgroundColor: COLORS.successBackground,
    borderColor: COLORS.successBorder,
    color: COLORS.success,
  },
  qtyInputDirty: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
    color: COLORS.textPrimary,
  },
  qtyInputDisabled: {
    backgroundColor: COLORS.errorBackground,
    borderColor: COLORS.errorBorder,
  },
  actionIconBtn: {
    width: 31,
    height: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnIdle: {
    backgroundColor: COLORS.successBackground,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
  },
  saveBtnActive: {
    backgroundColor: COLORS.success,
  },
  clearBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  rowStatusText: {
    fontSize: FONT_SIZES.xs,
    marginTop: 5,
    lineHeight: 16,
  },
  rowErrorText: {
    color: COLORS.error,
    fontWeight: '500',
  },
  rowSuccessText: {
    color: COLORS.success,
    fontWeight: '600',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginBottom: SPACING.base,
    flexWrap: 'wrap',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  cardTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  cardLink: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.primary,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    paddingVertical: SPACING.md,
  },
  monthCol: {
    flex: 1,
    alignItems: 'center',
  },
  monthLabel: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    fontWeight: '500',
    marginBottom: 2,
  },
  monthValue: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  monthDivider: {
    width: 1,
    height: 28,
    backgroundColor: COLORS.borderLight,
  },
  sectionTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  quickRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  quickBtn: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.lg,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.xs,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  pressed: {
    backgroundColor: COLORS.primaryLight,
  },
  quickText: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
});
