import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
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
import { showConfirm } from '../../utils/alerts';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Card from '../../components/Card';
import DateNavigator from '../../components/DateNavigator';
import EmptyState from '../../components/EmptyState';
import LoadingView from '../../components/LoadingView';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import {
  deleteDelivery,
  getCustomerRateHistory,
  getFriendlyFirestoreError,
  listCustomers,
  listDeliveriesByDate,
  resolveEffectiveRate,
  upsertDelivery,
} from '../../services/dairyService';
import {
  formatIndianDateReadable,
  getTodayISODate,
} from '../../utils/date';
import { formatINR, parseQuantity } from '../../utils/money';

function formatQtyInput(num) {
  if (!Number.isFinite(num) || num <= 0) return '';
  return Number.isInteger(num)
    ? String(num)
    : Number(num).toFixed(3).replace(/\.?0+$/, '');
}

// Tracks ONLY Doodh (milk) entries per active customer for the selected date.
function buildMilkSlotsByCustomer(deliveriesForDate) {
  const map = {};
  for (const item of deliveriesForDate) {
    if (item.productKey !== 'doodh') continue;
    const cid = item.customerId;
    if (!cid) continue;
    if (!map[cid]) {
      map[cid] = {
        subah: { entries: [], totalQty: 0 },
        shaam: { entries: [], totalQty: 0 },
      };
    }
    const shiftKey = item.shift === 'shaam' ? 'shaam' : 'subah';
    const qty = Number(item.quantity) || 0;
    map[cid][shiftKey].entries.push(item);
    map[cid][shiftKey].totalQty =
      Math.round((map[cid][shiftKey].totalQty + qty) * 1000) / 1000;
  }
  return map;
}

function buildDraftsFromSlots(activeCustomers, slotsMap) {
  const next = {};
  for (const cust of activeCustomers) {
    const slot = slotsMap[cust.id];
    next[cust.id] = {
      subah:
        slot?.subah?.totalQty > 0 ? formatQtyInput(slot.subah.totalQty) : '',
      shaam:
        slot?.shaam?.totalQty > 0 ? formatQtyInput(slot.shaam.totalQty) : '',
    };
  }
  return next;
}

export default function AdminDashboardScreen() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const adminName = profile?.displayName || user?.email || 'Admin';

  // Always start on TODAY; never persist old selectedDate or unsaved drafts.
  const [selectedDate, setSelectedDate] = useState(() => getTodayISODate());
  const lastKnownTodayRef = useRef(getTodayISODate());

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [bannerMsg, setBannerMsg] = useState({ type: '', text: '' });

  const [activeCustomers, setActiveCustomers] = useState([]);
  const [dayDeliveries, setDayDeliveries] = useState([]);
  const [rateHistoryMap, setRateHistoryMap] = useState({});

  const [drafts, setDrafts] = useState({});
  const [rowStatus, setRowStatus] = useState({});
  const [savingRows, setSavingRows] = useState({});
  const [savingAll, setSavingAll] = useState(false);
  const [saveBarHeight, setSaveBarHeight] = useState(0);

  const milkSlotsByCustomer = useMemo(
    () => buildMilkSlotsByCustomer(dayDeliveries),
    [dayDeliveries]
  );

  // If app resumes on a new calendar day, automatically reset to TODAY.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const nowToday = getTodayISODate();
        if (nowToday !== lastKnownTodayRef.current) {
          lastKnownTodayRef.current = nowToday;
          setSelectedDate(nowToday);
          setRowStatus({});
          setBannerMsg({ type: '', text: '' });
        }
      }
    });
    return () => sub.remove();
  }, []);

  const loadDashboard = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const [allCustomers, deliveriesForDate] = await Promise.all([
          listCustomers({ includeInactive: true }),
          listDeliveriesByDate(selectedDate),
        ]);

        const actives = allCustomers.filter((c) => c.active);
        const slotsMap = buildMilkSlotsByCustomer(deliveriesForDate);

        setActiveCustomers(actives);
        setDayDeliveries(deliveriesForDate);
        // Always reflect latest saved DB entries (including updates made in Delivery History).
        setDrafts(buildDraftsFromSlots(actives, slotsMap));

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
      } catch (err) {
        setError(getFriendlyFirestoreError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedDate]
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

  const getSavedMilkText = useCallback(
    (customerId, shift) => {
      const slot = milkSlotsByCustomer[customerId]?.[shift];
      return slot?.totalQty > 0 ? formatQtyInput(slot.totalQty) : '';
    },
    [milkSlotsByCustomer]
  );

  const dirtySummary = useMemo(() => {
    const dirtyCustomers = [];
    let changedFields = 0;

    for (const cust of activeCustomers) {
      const savedSubah = getSavedMilkText(cust.id, 'subah');
      const savedShaam = getSavedMilkText(cust.id, 'shaam');
      const draft = drafts[cust.id];
      if (!draft) continue;

      const subahChanged = String(draft.subah ?? '').trim() !== savedSubah;
      const shaamChanged = String(draft.shaam ?? '').trim() !== savedShaam;
      if (subahChanged || shaamChanged) {
        dirtyCustomers.push(cust);
        if (subahChanged) changedFields += 1;
        if (shaamChanged) changedFields += 1;
      }
    }

    return {
      dirtyCustomers,
      changedCustomersCount: dirtyCustomers.length,
      changedFields,
    };
  }, [activeCustomers, drafts, getSavedMilkText]);

  const updateDraftField = (customerId, field, value) => {
    setDrafts((prev) => ({
      ...prev,
      [customerId]: {
        ...(prev[customerId] || {
          subah: getSavedMilkText(customerId, 'subah'),
          shaam: getSavedMilkText(customerId, 'shaam'),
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

  const handleCancelRow = (customerId) => {
    setDrafts((prev) => ({
      ...prev,
      [customerId]: {
        subah: getSavedMilkText(customerId, 'subah'),
        shaam: getSavedMilkText(customerId, 'shaam'),
      },
    }));
    setRowStatus((prev) => {
      const next = { ...prev };
      delete next[customerId];
      return next;
    });
  };

  const handleCancelAll = () => {
    setDrafts(buildDraftsFromSlots(activeCustomers, milkSlotsByCustomer));
    setRowStatus({});
    setBannerMsg({ type: '', text: '' });
  };

  const planCustomerOps = (customer) => {
    const rowDraft = drafts[customer.id] || {
      subah: getSavedMilkText(customer.id, 'subah'),
      shaam: getSavedMilkText(customer.id, 'shaam'),
    };
    const slot = milkSlotsByCustomer[customer.id] || {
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
    const deleteLabels = [];

    for (const shift of ['subah', 'shaam']) {
      const shiftLabel = shift === 'subah' ? 'Subah' : 'Shaam';
      const raw = String(rowDraft[shift] ?? '').trim();
      const savedEntries = slot[shift]?.entries || [];
      const savedText = getSavedMilkText(customer.id, shift);

      if (raw === savedText) continue;

      if (savedEntries.length > 1) {
        return {
          error: `${customer.name} (${shiftLabel}) mein ${savedEntries.length} duplicate entries hain. Pehle Delivery History se extra entry delete karein.`,
          ops: [],
          deleteLabels: [],
        };
      }

      const existingEntry = savedEntries.length === 1 ? savedEntries[0] : null;
      const isZeroOrBlank =
        !raw || raw === '0' || raw === '0.0' || raw === '0.00';

      if (isZeroOrBlank) {
        if (existingEntry) {
          ops.push({ type: 'delete', shift, entryId: existingEntry.id });
          deleteLabels.push(
            `${customer.name} (${shiftLabel} ${formatQtyInput(existingEntry.quantity)} L)`
          );
        }
        continue;
      }

      const qty = parseQuantity(raw);
      if (!Number.isFinite(qty) || qty <= 0) {
        return {
          error: `${shiftLabel} quantity valid positive number honi chahiye.`,
          ops: [],
          deleteLabels: [],
        };
      }

      if (!existingEntry && !doodhRate) {
        return {
          error: `${customer.name} ke liye ${formatIndianDateReadable(selectedDate)} par Doodh ka rate set nahi hai.`,
          ops: [],
          deleteLabels: [],
        };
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

    return { error: '', ops, deleteLabels };
  };

  const executeMilkChanges = async (customer, ops) => {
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
              unitRatePaise:
                op.existingEntry?.unitRatePaise ?? op.rateObj.ratePaise,
              note: op.existingEntry?.note || '',
              adminUid: user?.uid || '',
              actorName: adminName,
              actorRole: 'admin',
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
          [customer.id]: { type: 'error', message: errors.join(' ') },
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
    if (savingRows[customer.id] || savingAll) return;

    const plan = planCustomerOps(customer);
    if (plan.error) {
      setRowStatus((prev) => ({
        ...prev,
        [customer.id]: { type: 'error', message: plan.error },
      }));
      return;
    }

    if (plan.ops.length === 0) {
      setRowStatus((prev) => ({
        ...prev,
        [customer.id]: {
          type: 'error',
          message: 'Koi change nahi hai save karne ke liye.',
        },
      }));
      return;
    }

    if (plan.deleteLabels.length > 0) {
      showConfirm({
        title: 'Clear Saved Entry?',
        message: `${customer.name} · ${formatIndianDateReadable(selectedDate)}\n\nDelete: ${plan.deleteLabels.join(', ')}?\nMonthly bill automatically recalculate hoga.`,
        cancelText: 'Cancel',
        confirmText: 'Delete & Save',
        destructive: true,
        onCancel: () => handleCancelRow(customer.id),
        onConfirm: () => executeMilkChanges(customer, plan.ops),
      });
      return;
    }

    await executeMilkChanges(customer, plan.ops);
  };

  const executeBulkSave = async (validPlans, initialRowErrors) => {
    setSavingAll(true);
    setBannerMsg({ type: '', text: '' });

    const nextRowStatus = { ...initialRowErrors };
    let savedEntriesCount = 0;
    let savedCustomersCount = 0;
    let failedCount = Object.keys(initialRowErrors).length;
    const failedDraftOverrides = {};

    const CHUNK_SIZE = 6;
    try {
      for (let i = 0; i < validPlans.length; i += CHUNK_SIZE) {
        const chunk = validPlans.slice(i, i + CHUNK_SIZE);
        await Promise.all(
          chunk.map(async ({ customer, ops }) => {
            let custSaved = 0;
            const custErrors = [];

            for (const op of ops) {
              try {
                if (op.type === 'delete') {
                  await deleteDelivery(op.entryId);
                } else {
                  await upsertDelivery({
                    customerId: customer.id,
                    customerName: customer.name,
                    date: selectedDate,
                    shift: op.shift,
                    productKey: 'doodh',
                    productName: op.rateObj.productLabel || 'Doodh',
                    category: 'milk',
                    quantity: op.qty,
                    unit: op.existingEntry?.unit || op.rateObj.unit || 'litre',
                    unitRatePaise:
                      op.existingEntry?.unitRatePaise ?? op.rateObj.ratePaise,
                    note: op.existingEntry?.note || '',
                    adminUid: user?.uid || '',
                    actorName: adminName,
                    actorRole: 'admin',
                    existingEntryId: op.existingEntry?.id || null,
                  });
                }
                custSaved += 1;
                savedEntriesCount += 1;
              } catch (err) {
                custErrors.push(getFriendlyFirestoreError(err));
              }
            }

            if (custErrors.length > 0) {
              failedCount += 1;
              nextRowStatus[customer.id] = {
                type: 'error',
                message: custErrors.join(' '),
              };
              if (drafts[customer.id]) {
                failedDraftOverrides[customer.id] = drafts[customer.id];
              }
            } else if (custSaved > 0) {
              savedCustomersCount += 1;
              nextRowStatus[customer.id] = {
                type: 'success',
                message: `${custSaved} ${custSaved === 1 ? 'entry' : 'entries'} saved`,
              };
            }
          })
        );
      }

      for (const cid of Object.keys(initialRowErrors)) {
        if (drafts[cid]) {
          failedDraftOverrides[cid] = drafts[cid];
        }
      }

      if (savedEntriesCount > 0) {
        await loadDashboard(true);
        if (Object.keys(failedDraftOverrides).length > 0) {
          setDrafts((prev) => ({ ...prev, ...failedDraftOverrides }));
        }
      }

      setRowStatus(nextRowStatus);

      if (failedCount > 0) {
        setBannerMsg({
          type: 'warning',
          text: `${savedEntriesCount} entries saved (${savedCustomersCount} customers). ${failedCount} row(s) mein error/warning hai.`,
        });
      } else if (savedEntriesCount > 0) {
        setBannerMsg({
          type: 'success',
          text: `All done! ${savedCustomersCount} customers ki ${savedEntriesCount} doodh entries save ho gayi.`,
        });
      }
    } finally {
      setSavingAll(false);
    }
  };

  const handleSaveAll = async () => {
    if (savingAll || dirtySummary.changedCustomersCount === 0) return;

    const validPlans = [];
    const rowErrors = {};
    const allDeleteLabels = [];

    for (const customer of dirtySummary.dirtyCustomers) {
      const plan = planCustomerOps(customer);
      if (plan.error) {
        rowErrors[customer.id] = { type: 'error', message: plan.error };
      } else if (plan.ops.length > 0) {
        validPlans.push({ customer, ops: plan.ops });
        allDeleteLabels.push(...plan.deleteLabels);
      }
    }

    if (validPlans.length === 0) {
      setRowStatus(rowErrors);
      setBannerMsg({
        type: 'error',
        text: 'Kuch rows mein rate missing ya invalid quantity hai — neeche red message check karein.',
      });
      return;
    }

    if (allDeleteLabels.length > 0) {
      const previewList = allDeleteLabels.slice(0, 6).join('\n• ');
      const extraCount =
        allDeleteLabels.length > 6
          ? `\n...aur ${allDeleteLabels.length - 6} aur`
          : '';
      showConfirm({
        title: 'Clear Saved Entries?',
        message: `Save All se ye saved doodh entries delete hongi:\n• ${previewList}${extraCount}\n\nBaaki saari entries save/update ho jayengi.`,
        cancelText: 'Cancel',
        confirmText: 'Delete & Save All',
        destructive: true,
        onConfirm: () => executeBulkSave(validPlans, rowErrors),
      });
      return;
    }

    await executeBulkSave(validPlans, rowErrors);
  };

  if (loading && !refreshing) {
    return <LoadingView message="Loading today's milk entries..." />;
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        style={styles.root}
        contentContainerStyle={[
          styles.content,
          dirtySummary.changedCustomersCount > 0 && {
            paddingBottom: Math.max(saveBarHeight, 84) + SPACING.lg,
          },
        ]}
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

        {/* Doodh-Only Daily Entry Cards */}
        <View style={styles.dailySectionHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Daily Entry (Doodh)</Text>
            <Text style={styles.dailySubtitle}>
              {formatIndianDateReadable(selectedDate)} · Dahi / extra products
              ke liye History → kholein
            </Text>
          </View>
          <View style={styles.activeBadge}>
            <Text style={styles.activeBadgeText}>
              {activeCustomers.length} active
            </Text>
          </View>
        </View>

        {activeCustomers.length === 0 ? (
          <Card style={styles.sectionGap}>
            <EmptyState
              icon="people-outline"
              title="No active customers"
              message="Add an active customer first to record daily Subah/Shaam milk entries."
              actionTitle="Go to Customers"
              onAction={() => router.push('/(admin)/customers')}
            />
          </Card>
        ) : (
          activeCustomers.map((customer) => {
            const slot = milkSlotsByCustomer[customer.id] || {
              subah: { entries: [], totalQty: 0 },
              shaam: { entries: [], totalQty: 0 },
            };

            const savedSubah = getSavedMilkText(customer.id, 'subah');
            const savedShaam = getSavedMilkText(customer.id, 'shaam');
            const draft = drafts[customer.id] || {
              subah: savedSubah,
              shaam: savedShaam,
            };
            const isSubahDirty =
              String(draft.subah ?? '').trim() !== savedSubah;
            const isShaamDirty =
              String(draft.shaam ?? '').trim() !== savedShaam;
            const isDirty = isSubahDirty || isShaamDirty;

            const status = rowStatus[customer.id];
            const isSaving = Boolean(savingRows[customer.id]);
            const dupSubah = slot.subah.entries.length > 1;
            const dupShaam = slot.shaam.entries.length > 1;
            const hasDuplicates = dupSubah || dupShaam;

            const milkRate = resolveEffectiveRate({
              rateHistory: rateHistoryMap[customer.id] || [],
              currentRates: customer.currentRates || {},
              productKey: 'doodh',
              deliveryDate: selectedDate,
            });

            return (
              <Card key={customer.id} style={styles.customerDailyCard}>
                {/* Card Header: Name & Rate + History link */}
                <View style={styles.custCardHeader}>
                  <Pressable
                    onPress={() =>
                      router.push(
                        hasDuplicates
                          ? {
                              pathname: '/(admin)/customer-history/[id]',
                              params: { id: customer.id, name: customer.name },
                            }
                          : `/(admin)/customer/${customer.id}`
                      )
                    }
                    style={{ flex: 1 }}
                  >
                    <Text style={styles.custName} numberOfLines={1}>
                      {customer.name}
                    </Text>
                    <View style={styles.custMetaLine}>
                      <Text
                        style={[
                          styles.custRate,
                          !milkRate && styles.custRateMissing,
                        ]}
                      >
                        Doodh:{' '}
                        {milkRate
                          ? `${formatINR(milkRate.ratePaise)}/L`
                          : 'No rate'}
                      </Text>
                      {hasDuplicates ? (
                        <Text style={styles.dupChip}>
                          ⚠ Dup ({dupSubah ? `S:${slot.subah.entries.length}` : ''}
                          {dupSubah && dupShaam ? ' ' : ''}
                          {dupShaam ? `Sh:${slot.shaam.entries.length}` : ''})
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>

                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: '/(admin)/customer-history/[id]',
                        params: { id: customer.id, name: customer.name },
                      })
                    }
                    hitSlop={6}
                  >
                    <Text style={styles.historyLink}>History →</Text>
                  </Pressable>
                </View>

                {/* Subah & Shaam Milk Inputs + ✓ / ✕ */}
                <View style={styles.milkRow}>
                  <View style={styles.shiftField}>
                    <Text style={styles.shiftLabel}>Subah (L)</Text>
                    <TextInput
                      style={[
                        styles.qtyInput,
                        savedSubah && styles.qtyInputSaved,
                        isSubahDirty && styles.qtyInputDirty,
                        !milkRate && !savedSubah && styles.qtyInputDisabled,
                      ]}
                      value={draft.subah}
                      onChangeText={(val) =>
                        updateDraftField(customer.id, 'subah', val)
                      }
                      placeholder="-"
                      placeholderTextColor={COLORS.placeholder}
                      keyboardType="decimal-pad"
                      editable={!isSaving && !savingAll}
                      returnKeyType="done"
                      accessibilityLabel={`${customer.name} Subah milk quantity`}
                    />
                  </View>

                  <View style={styles.shiftField}>
                    <Text style={styles.shiftLabel}>Shaam (L)</Text>
                    <TextInput
                      style={[
                        styles.qtyInput,
                        savedShaam && styles.qtyInputSaved,
                        isShaamDirty && styles.qtyInputDirty,
                        !milkRate && !savedShaam && styles.qtyInputDisabled,
                      ]}
                      value={draft.shaam}
                      onChangeText={(val) =>
                        updateDraftField(customer.id, 'shaam', val)
                      }
                      placeholder="-"
                      placeholderTextColor={COLORS.placeholder}
                      keyboardType="decimal-pad"
                      editable={!isSaving && !savingAll}
                      returnKeyType="done"
                      accessibilityLabel={`${customer.name} Shaam milk quantity`}
                    />
                  </View>

                  <View style={styles.actionButtons}>
                    <Pressable
                      onPress={() => handleSaveRow(customer)}
                      disabled={isSaving || savingAll}
                      style={({ pressed }) => [
                        styles.actionIconBtn,
                        isDirty ? styles.saveBtnActive : styles.saveBtnIdle,
                        pressed && !isSaving && { opacity: 0.75 },
                      ]}
                      accessibilityLabel={`Save ${customer.name} daily milk`}
                    >
                      {isSaving ? (
                        <ActivityIndicator size="small" color={COLORS.white} />
                      ) : (
                        <Ionicons
                          name="checkmark"
                          size={18}
                          color={isDirty ? COLORS.white : COLORS.success}
                        />
                      )}
                    </Pressable>

                    <Pressable
                      onPress={() => handleCancelRow(customer.id)}
                      disabled={isSaving || savingAll}
                      style={({ pressed }) => [
                        styles.actionIconBtn,
                        styles.clearBtn,
                        pressed && !isSaving && { opacity: 0.75 },
                      ]}
                      accessibilityLabel={`Cancel unsaved edits for ${customer.name}`}
                    >
                      <Ionicons
                        name="close"
                        size={17}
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
              </Card>
            );
          })
        )}
      </ScrollView>

      {/* Sticky Bulk Save All Bar (Only visible when 1+ customer rows have unsaved edits) */}
      {dirtySummary.changedCustomersCount > 0 ? (
        <View
          onLayout={(e) => {
            const h = Math.ceil(e.nativeEvent.layout.height);
            if (h > 0 && h !== saveBarHeight) setSaveBarHeight(h);
          }}
          style={styles.stickySaveWrap}
        >
          <View style={styles.stickySaveInfo}>
            <Text style={styles.stickySaveTitle}>
              {dirtySummary.changedCustomersCount}{' '}
              {dirtySummary.changedCustomersCount === 1
                ? 'customer changed'
                : 'customers changed'}
            </Text>
            <Text style={styles.stickySaveSub}>
              {dirtySummary.changedFields} unsaved{' '}
              {dirtySummary.changedFields === 1 ? 'entry' : 'entries'}
            </Text>
          </View>

          <Pressable
            onPress={handleCancelAll}
            disabled={savingAll}
            style={({ pressed }) => [
              styles.cancelAllBtn,
              pressed && !savingAll && { opacity: 0.75 },
            ]}
          >
            <Text style={styles.cancelAllText}>Cancel</Text>
          </Pressable>

          <Pressable
            onPress={handleSaveAll}
            disabled={savingAll}
            style={({ pressed }) => [
              styles.saveAllBtn,
              pressed && !savingAll && { opacity: 0.85 },
            ]}
          >
            {savingAll ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <>
                <Ionicons name="checkmark-done" size={18} color={COLORS.white} />
                <Text style={styles.saveAllText}>
                  Save All ({dirtySummary.changedCustomersCount})
                </Text>
              </>
            )}
          </Pressable>
        </View>
      ) : null}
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
  dailySectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: SPACING.sm + 2,
  },
  dailySubtitle: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    marginTop: 1,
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
  customerDailyCard: {
    padding: SPACING.md,
    marginBottom: SPACING.sm + 2,
  },
  custCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  custName: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  custMetaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.xs + 2,
    marginTop: 1,
  },
  custRate: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  custRateMissing: {
    color: COLORS.error,
    fontWeight: '600',
  },
  dupChip: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.warning,
  },
  historyLink: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '600',
    color: COLORS.primary,
  },
  milkRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACING.sm,
  },
  shiftField: {
    flex: 1,
  },
  shiftLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
    marginBottom: 3,
  },
  qtyInput: {
    height: 40,
    borderWidth: 1.25,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surface,
    textAlign: 'center',
    fontSize: FONT_SIZES.base,
    fontWeight: '600',
    color: COLORS.textPrimary,
    paddingHorizontal: 6,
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
  actionButtons: {
    flexDirection: 'row',
    gap: 6,
    paddingBottom: 1,
  },
  actionIconBtn: {
    width: 38,
    height: 38,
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
    marginTop: 6,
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
  sectionTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  stickySaveWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    paddingHorizontal: SPACING.base,
    paddingVertical: SPACING.sm + 2,
    elevation: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
  },
  stickySaveInfo: {
    flex: 1,
  },
  stickySaveTitle: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  stickySaveSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  cancelAllBtn: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cancelAllText: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  saveAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.base,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADII.md,
    backgroundColor: COLORS.success,
    minWidth: 116,
    justifyContent: 'center',
  },
  saveAllText: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
    color: COLORS.white,
  },
});
