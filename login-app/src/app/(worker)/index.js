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
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Card from '../../components/Card';
import DateNavigator from '../../components/DateNavigator';
import EmptyState from '../../components/EmptyState';
import LoadingView from '../../components/LoadingView';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import {
  createWorkerMilkDelivery,
  getCustomerRateHistory,
  getFriendlyFirestoreError,
  listCustomers,
  listDeliveriesByDate,
  resolveEffectiveRate,
} from '../../services/dairyService';
import { formatIndianDateReadable, getTodayISODate } from '../../utils/date';
import { parseQuantity } from '../../utils/money';

function formatQtyText(num) {
  if (!Number.isFinite(num) || num <= 0) return '';
  return Number.isInteger(num)
    ? String(num)
    : Number(num).toFixed(3).replace(/\.?0+$/, '');
}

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

export default function WorkerDailyEntryScreen() {
  const { user, profile } = useAuth();
  const workerName = profile?.displayName || user?.email || 'Worker';

  const [selectedDate, setSelectedDate] = useState(() => getTodayISODate());
  const lastKnownTodayRef = useRef(getTodayISODate());

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [bannerMsg, setBannerMsg] = useState({ type: '', text: '' });

  const [activeCustomers, setActiveCustomers] = useState([]);
  const [dayDeliveries, setDayDeliveries] = useState([]);
  const [rateHistoryMap, setRateHistoryMap] = useState({});

  // Drafts hold ONLY new (unlocked) entries — already-saved slots are read-only!
  const [drafts, setDrafts] = useState({});
  const [rowStatus, setRowStatus] = useState({});
  const [savingRows, setSavingRows] = useState({});
  const [savingAll, setSavingAll] = useState(false);
  const [saveBarHeight, setSaveBarHeight] = useState(0);

  const milkSlotsByCustomer = useMemo(
    () => buildMilkSlotsByCustomer(dayDeliveries),
    [dayDeliveries]
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const nowToday = getTodayISODate();
        if (nowToday !== lastKnownTodayRef.current) {
          lastKnownTodayRef.current = nowToday;
          setSelectedDate(nowToday);
          setDrafts({});
          setRowStatus({});
          setBannerMsg({ type: '', text: '' });
        }
      }
    });
    return () => sub.remove();
  }, []);

  const loadData = useCallback(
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
        setActiveCustomers(actives);
        setDayDeliveries(deliveriesForDate);

        // Clear drafts for slots that are now saved in DB.
        const slotsMap = buildMilkSlotsByCustomer(deliveriesForDate);
        setDrafts((prev) => {
          const next = {};
          for (const cust of actives) {
            const slot = slotsMap[cust.id];
            const prevDraft = prev[cust.id] || {};
            const subahVal =
              slot?.subah?.entries?.length > 0 ? '' : prevDraft.subah || '';
            const shaamVal =
              slot?.shaam?.entries?.length > 0 ? '' : prevDraft.shaam || '';
            if (subahVal || shaamVal) {
              next[cust.id] = { subah: subahVal, shaam: shaamVal };
            }
          }
          return next;
        });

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
      loadData(false);
    }, [loadData])
  );

  const handleDateChange = (nextDate) => {
    setSelectedDate(nextDate);
    setDrafts({});
    setRowStatus({});
    setBannerMsg({ type: '', text: '' });
  };

  const pendingSummary = useMemo(() => {
    const pendingCustomers = [];
    let pendingFields = 0;

    for (const cust of activeCustomers) {
      const slot = milkSlotsByCustomer[cust.id];
      const draft = drafts[cust.id];
      if (!draft) continue;

      const subahLocked = (slot?.subah?.entries?.length || 0) > 0;
      const shaamLocked = (slot?.shaam?.entries?.length || 0) > 0;
      const hasSubah = !subahLocked && String(draft.subah || '').trim() !== '';
      const hasShaam = !shaamLocked && String(draft.shaam || '').trim() !== '';

      if (hasSubah || hasShaam) {
        pendingCustomers.push(cust);
        if (hasSubah) pendingFields += 1;
        if (hasShaam) pendingFields += 1;
      }
    }

    return {
      pendingCustomers,
      count: pendingCustomers.length,
      fields: pendingFields,
    };
  }, [activeCustomers, drafts, milkSlotsByCustomer]);

  const updateDraft = (customerId, shift, value) => {
    setDrafts((prev) => ({
      ...prev,
      [customerId]: {
        ...(prev[customerId] || { subah: '', shaam: '' }),
        [shift]: value,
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

  const clearRowDraft = (customerId) => {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[customerId];
      return next;
    });
    setRowStatus((prev) => {
      const next = { ...prev };
      delete next[customerId];
      return next;
    });
  };

  const planWorkerOps = (customer) => {
    const draft = drafts[customer.id] || { subah: '', shaam: '' };
    const slot = milkSlotsByCustomer[customer.id];

    const doodhRate = resolveEffectiveRate({
      rateHistory: rateHistoryMap[customer.id] || [],
      currentRates: customer.currentRates || {},
      productKey: 'doodh',
      deliveryDate: selectedDate,
    });

    const ops = [];
    for (const shift of ['subah', 'shaam']) {
      const isLocked = (slot?.[shift]?.entries?.length || 0) > 0;
      if (isLocked) continue;

      const raw = String(draft[shift] || '').trim();
      if (!raw) continue;

      const shiftLabel = shift === 'subah' ? 'Subah' : 'Shaam';
      const qty = parseQuantity(raw);
      if (!Number.isFinite(qty) || qty <= 0) {
        return {
          error: `${shiftLabel} quantity valid positive number honi chahiye.`,
          ops: [],
        };
      }

      if (!doodhRate) {
        return {
          error: `${customer.name} ke liye Doodh rate set nahi hai — Admin se rate set karwayein.`,
          ops: [],
        };
      }

      ops.push({
        shift,
        qty,
        ratePaise: doodhRate.ratePaise,
      });
    }

    return { error: '', ops };
  };

  const handleSaveRow = async (customer) => {
    if (savingRows[customer.id] || savingAll) return;

    const plan = planWorkerOps(customer);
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
          message: 'Nayi quantity enter karein (saved entry edit nahi hoti).',
        },
      }));
      return;
    }

    setSavingRows((prev) => ({ ...prev, [customer.id]: true }));
    setBannerMsg({ type: '', text: '' });

    const savedParts = [];
    const errors = [];

    try {
      for (const op of plan.ops) {
        try {
          await createWorkerMilkDelivery({
            customerId: customer.id,
            customerName: customer.name,
            date: selectedDate,
            shift: op.shift,
            quantity: op.qty,
            unitRatePaise: op.ratePaise,
            workerUid: user?.uid || '',
            workerName,
          });
          savedParts.push(
            `${op.shift === 'subah' ? 'Subah' : 'Shaam'} ${op.qty}L saved`
          );
        } catch (err) {
          errors.push(getFriendlyFirestoreError(err));
        }
      }

      if (errors.length > 0) {
        setRowStatus((prev) => ({
          ...prev,
          [customer.id]: { type: 'error', message: errors.join(' ') },
        }));
      } else if (savedParts.length > 0) {
        const msg = `${customer.name}: ${savedParts.join(' · ')}`;
        setRowStatus((prev) => ({
          ...prev,
          [customer.id]: { type: 'success', message: msg },
        }));
        setBannerMsg({ type: 'success', text: msg });
      }

      if (savedParts.length > 0) {
        await loadData(true);
      }
    } finally {
      setSavingRows((prev) => ({ ...prev, [customer.id]: false }));
    }
  };

  const handleSaveAll = async () => {
    if (savingAll || pendingSummary.count === 0) return;

    const validPlans = [];
    const nextRowStatus = {};
    let failedCount = 0;

    for (const customer of pendingSummary.pendingCustomers) {
      const plan = planWorkerOps(customer);
      if (plan.error) {
        nextRowStatus[customer.id] = { type: 'error', message: plan.error };
        failedCount += 1;
      } else if (plan.ops.length > 0) {
        validPlans.push({ customer, ops: plan.ops });
      }
    }

    if (validPlans.length === 0) {
      setRowStatus(nextRowStatus);
      setBannerMsg({
        type: 'error',
        text: 'Kuch rows mein rate missing ya invalid quantity hai — neeche message check karein.',
      });
      return;
    }

    setSavingAll(true);
    setBannerMsg({ type: '', text: '' });

    let savedEntries = 0;
    let savedCustomers = 0;
    const CHUNK_SIZE = 6;

    try {
      for (let i = 0; i < validPlans.length; i += CHUNK_SIZE) {
        const chunk = validPlans.slice(i, i + CHUNK_SIZE);
        await Promise.all(
          chunk.map(async ({ customer, ops }) => {
            let custSaved = 0;
            const custErrs = [];
            for (const op of ops) {
              try {
                await createWorkerMilkDelivery({
                  customerId: customer.id,
                  customerName: customer.name,
                  date: selectedDate,
                  shift: op.shift,
                  quantity: op.qty,
                  unitRatePaise: op.ratePaise,
                  workerUid: user?.uid || '',
                  workerName,
                });
                custSaved += 1;
                savedEntries += 1;
              } catch (err) {
                custErrs.push(getFriendlyFirestoreError(err));
              }
            }

            if (custErrs.length > 0) {
              failedCount += 1;
              nextRowStatus[customer.id] = {
                type: 'error',
                message: custErrs.join(' '),
              };
            } else if (custSaved > 0) {
              savedCustomers += 1;
              nextRowStatus[customer.id] = {
                type: 'success',
                message: `${custSaved} ${custSaved === 1 ? 'entry' : 'entries'} saved`,
              };
            }
          })
        );
      }

      if (savedEntries > 0) {
        await loadData(true);
      }
      setRowStatus(nextRowStatus);

      if (failedCount > 0) {
        setBannerMsg({
          type: 'warning',
          text: `${savedEntries} entries saved (${savedCustomers} customers). ${failedCount} row(s) mein issue hai.`,
        });
      } else if (savedEntries > 0) {
        setBannerMsg({
          type: 'success',
          text: `Done! ${savedCustomers} customers ki ${savedEntries} doodh entries save ho gayi.`,
        });
      }
    } finally {
      setSavingAll(false);
    }
  };

  if (loading && !refreshing) {
    return <LoadingView message="Loading daily milk list..." />;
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
          pendingSummary.count > 0 && {
            paddingBottom: Math.max(saveBarHeight, 84) + SPACING.lg,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadData(true)}
            colors={[COLORS.primary]}
          />
        }
      >
        <View style={styles.sectionGap}>
          <DateNavigator date={selectedDate} onChange={handleDateChange} />
        </View>

        <StateBanner
          type="info"
          message="Sirf Doodh (Subah/Shaam) entry allow hai. Saved entries lock rehti hain — correction sirf Admin kar sakta hai."
          style={styles.sectionGap}
        />

        {error ? (
          <StateBanner
            type="error"
            message={error}
            actionLabel="Retry"
            onAction={() => loadData(false)}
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

        <View style={styles.sectionHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Daily Milk Entry</Text>
            <Text style={styles.subText}>
              {formatIndianDateReadable(selectedDate)}
            </Text>
          </View>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {activeCustomers.length} active
            </Text>
          </View>
        </View>

        {activeCustomers.length === 0 ? (
          <Card>
            <EmptyState
              icon="people-outline"
              title="No active customers"
              message="Ask Admin to add active customers first."
            />
          </Card>
        ) : (
          activeCustomers.map((customer) => {
            const slot = milkSlotsByCustomer[customer.id] || {
              subah: { entries: [], totalQty: 0 },
              shaam: { entries: [], totalQty: 0 },
            };

            const subahLocked = slot.subah.entries.length > 0;
            const shaamLocked = slot.shaam.entries.length > 0;
            const bothLocked = subahLocked && shaamLocked;

            const draft = drafts[customer.id] || { subah: '', shaam: '' };
            const isDirty =
              (!subahLocked && String(draft.subah || '').trim() !== '') ||
              (!shaamLocked && String(draft.shaam || '').trim() !== '');
            const isSaving = Boolean(savingRows[customer.id]);
            const status = rowStatus[customer.id];

            const milkRate = resolveEffectiveRate({
              rateHistory: rateHistoryMap[customer.id] || [],
              currentRates: customer.currentRates || {},
              productKey: 'doodh',
              deliveryDate: selectedDate,
            });

            return (
              <Card key={customer.id} style={styles.customerCard}>
                <View style={styles.cardHeader}>
                  <Text style={styles.custName} numberOfLines={1}>
                    {customer.name}
                  </Text>
                  {bothLocked ? (
                    <View style={styles.lockedHeaderPill}>
                      <Ionicons
                        name="lock-closed"
                        size={11}
                        color={COLORS.success}
                      />
                      <Text style={styles.lockedHeaderText}>Saved</Text>
                    </View>
                  ) : !milkRate ? (
                    <Text style={styles.noRateText}>No rate</Text>
                  ) : null}
                </View>

                <View style={styles.milkRow}>
                  {/* Subah */}
                  <View style={styles.shiftField}>
                    <Text style={styles.shiftLabel}>Subah (L)</Text>
                    {subahLocked ? (
                      <View style={styles.lockedBox}>
                        <Ionicons
                          name="lock-closed"
                          size={12}
                          color={COLORS.success}
                        />
                        <Text style={styles.lockedValue}>
                          {formatQtyText(slot.subah.totalQty)} L
                        </Text>
                      </View>
                    ) : (
                      <TextInput
                        style={[
                          styles.qtyInput,
                          draft.subah && styles.qtyInputDirty,
                          !milkRate && styles.qtyInputDisabled,
                        ]}
                        value={draft.subah}
                        onChangeText={(val) =>
                          updateDraft(customer.id, 'subah', val)
                        }
                        placeholder="-"
                        placeholderTextColor={COLORS.placeholder}
                        keyboardType="decimal-pad"
                        editable={!isSaving && !savingAll && Boolean(milkRate)}
                        returnKeyType="done"
                        accessibilityLabel={`${customer.name} Subah milk quantity`}
                      />
                    )}
                  </View>

                  {/* Shaam */}
                  <View style={styles.shiftField}>
                    <Text style={styles.shiftLabel}>Shaam (L)</Text>
                    {shaamLocked ? (
                      <View style={styles.lockedBox}>
                        <Ionicons
                          name="lock-closed"
                          size={12}
                          color={COLORS.success}
                        />
                        <Text style={styles.lockedValue}>
                          {formatQtyText(slot.shaam.totalQty)} L
                        </Text>
                      </View>
                    ) : (
                      <TextInput
                        style={[
                          styles.qtyInput,
                          draft.shaam && styles.qtyInputDirty,
                          !milkRate && styles.qtyInputDisabled,
                        ]}
                        value={draft.shaam}
                        onChangeText={(val) =>
                          updateDraft(customer.id, 'shaam', val)
                        }
                        placeholder="-"
                        placeholderTextColor={COLORS.placeholder}
                        keyboardType="decimal-pad"
                        editable={!isSaving && !savingAll && Boolean(milkRate)}
                        returnKeyType="done"
                        accessibilityLabel={`${customer.name} Shaam milk quantity`}
                      />
                    )}
                  </View>

                  {!bothLocked ? (
                    <View style={styles.actionBtns}>
                      <Pressable
                        onPress={() => handleSaveRow(customer)}
                        disabled={isSaving || savingAll}
                        style={({ pressed }) => [
                          styles.iconBtn,
                          isDirty ? styles.saveBtnActive : styles.saveBtnIdle,
                          pressed && !isSaving && { opacity: 0.75 },
                        ]}
                        accessibilityLabel={`Save ${customer.name} milk`}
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
                        onPress={() => clearRowDraft(customer.id)}
                        disabled={isSaving || savingAll}
                        style={({ pressed }) => [
                          styles.iconBtn,
                          styles.clearBtn,
                          pressed && !isSaving && { opacity: 0.75 },
                        ]}
                        accessibilityLabel={`Clear ${customer.name} input`}
                      >
                        <Ionicons
                          name="close"
                          size={17}
                          color={COLORS.textSecondary}
                        />
                      </Pressable>
                    </View>
                  ) : null}
                </View>

                {status ? (
                  <Text
                    style={[
                      styles.rowStatus,
                      status.type === 'error'
                        ? styles.rowError
                        : styles.rowSuccess,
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

      {pendingSummary.count > 0 ? (
        <View
          onLayout={(e) => {
            const h = Math.ceil(e.nativeEvent.layout.height);
            if (h > 0 && h !== saveBarHeight) setSaveBarHeight(h);
          }}
          style={styles.stickySaveWrap}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.stickyTitle}>
              {pendingSummary.count}{' '}
              {pendingSummary.count === 1 ? 'customer' : 'customers'} ready
            </Text>
            <Text style={styles.stickySub}>
              {pendingSummary.fields} new{' '}
              {pendingSummary.fields === 1 ? 'entry' : 'entries'}
            </Text>
          </View>

          <Pressable
            onPress={() => {
              setDrafts({});
              setRowStatus({});
            }}
            disabled={savingAll}
            style={styles.cancelAllBtn}
          >
            <Text style={styles.cancelAllText}>Clear</Text>
          </Pressable>

          <Pressable
            onPress={handleSaveAll}
            disabled={savingAll}
            style={styles.saveAllBtn}
          >
            {savingAll ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <>
                <Ionicons name="checkmark-done" size={18} color={COLORS.white} />
                <Text style={styles.saveAllText}>
                  Save All ({pendingSummary.count})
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
    marginBottom: SPACING.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm + 2,
  },
  sectionTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  subText: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  badge: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  customerCard: {
    padding: SPACING.md,
    marginBottom: SPACING.sm + 2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  custName: {
    flex: 1,
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  lockedHeaderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.successBackground,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  lockedHeaderText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.success,
  },
  noRateText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.error,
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
  lockedBox: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.successBackground,
  },
  lockedValue: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.success,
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
  qtyInputDirty: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  qtyInputDisabled: {
    backgroundColor: COLORS.errorBackground,
    borderColor: COLORS.errorBorder,
  },
  actionBtns: {
    flexDirection: 'row',
    gap: 6,
    paddingBottom: 1,
  },
  iconBtn: {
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
  rowStatus: {
    fontSize: FONT_SIZES.xs,
    marginTop: 6,
    lineHeight: 16,
  },
  rowError: {
    color: COLORS.error,
    fontWeight: '500',
  },
  rowSuccess: {
    color: COLORS.success,
    fontWeight: '600',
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
  stickyTitle: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  stickySub: {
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
