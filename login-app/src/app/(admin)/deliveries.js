import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Card from '../../components/Card';
import DateNavigator from '../../components/DateNavigator';
import DeliveryRow from '../../components/DeliveryRow';
import EmptyState from '../../components/EmptyState';
import InputField from '../../components/InputField';
import LoadingView from '../../components/LoadingView';
import PrimaryButton from '../../components/PrimaryButton';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import {
  PRODUCTS,
  SHIFTS,
  formatUnitShort,
  getProductByKey,
} from '../../constants/products';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import {
  deleteDelivery,
  getCustomerRateHistory,
  getFriendlyFirestoreError,
  listCustomers,
  listDeliveriesByDate,
  recordDelivery,
  resolveEffectiveRate,
  updateDelivery,
} from '../../services/dairyService';
import { formatIndianDateReadable, getTodayISODate } from '../../utils/date';
import { createOperationId } from '../../utils/id';
import {
  calculateLineTotalPaise,
  formatINR,
  parseQuantity,
} from '../../utils/money';

export default function AdminDeliveriesScreen() {
  const { user } = useAuth();
  const params = useLocalSearchParams();

  const [selectedDate, setSelectedDate] = useState(getTodayISODate());
  const [customers, setCustomers] = useState([]);
  const [entries, setEntries] = useState([]);
  const [rateCache, setRateCache] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Quick Entry Form State
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [shift, setShift] = useState('subah');
  const [productKey, setProductKey] = useState('doodh');
  const [quantityInput, setQuantityInput] = useState('1');
  const [note, setNote] = useState('');
  const [pendingOperationId, setPendingOperationId] = useState(() =>
    createOperationId('del')
  );
  const [saving, setSaving] = useState(false);

  // Edit Existing Entry Modal State
  const [editingEntry, setEditingEntry] = useState(null);
  const [editShift, setEditShift] = useState('subah');
  const [editQty, setEditQty] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const [customerList, dayEntries] = await Promise.all([
          listCustomers({ includeInactive: false }),
          listDeliveriesByDate(selectedDate),
        ]);
        setCustomers(customerList);
        setEntries(dayEntries);

        const paramCustId =
          typeof params?.customerId === 'string' ? params.customerId : '';

        setSelectedCustomerId((current) => {
          if (paramCustId && customerList.some((c) => c.id === paramCustId)) {
            return paramCustId;
          }
          if (current && customerList.some((c) => c.id === current)) {
            return current;
          }
          return customerList[0]?.id || '';
        });
      } catch (err) {
        setError(getFriendlyFirestoreError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedDate, params?.customerId]
  );

  useFocusEffect(
    useCallback(() => {
      loadData(false);
    }, [loadData])
  );

  // Load immutable rateHistory for selected customer so past dates pick exact rate.
  useEffect(() => {
    if (!selectedCustomerId || rateCache[selectedCustomerId]) {
      return;
    }
    let cancelled = false;
    getCustomerRateHistory(selectedCustomerId)
      .then((history) => {
        if (!cancelled) {
          setRateCache((prev) => ({ ...prev, [selectedCustomerId]: history }));
        }
      })
      .catch(() => {
        // Falls back cleanly to customer.currentRates snapshot.
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCustomerId, rateCache]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const selectedProduct = getProductByKey(productKey);

  const effectiveRate = useMemo(() => {
    if (!selectedCustomer) return null;
    return resolveEffectiveRate({
      rateHistory: rateCache[selectedCustomer.id] || [],
      currentRates: selectedCustomer.currentRates || {},
      productKey: selectedProduct.key,
      deliveryDate: selectedDate,
    });
  }, [selectedCustomer, rateCache, selectedProduct.key, selectedDate]);

  const parsedQuantity = parseQuantity(quantityInput);
  const previewTotalPaise =
    effectiveRate && Number.isFinite(parsedQuantity)
      ? calculateLineTotalPaise(parsedQuantity, effectiveRate.ratePaise)
      : 0;

  const dayTotals = useMemo(() => {
    let totalPaise = 0;
    let litres = 0;
    for (const item of entries) {
      totalPaise += Math.round(Number(item.totalAmountPaise) || 0);
      if (item.productKey === 'doodh' && item.unit === 'litre') {
        litres += Number(item.quantity) || 0;
      }
    }
    return { totalPaise, litres: Math.round(litres * 1000) / 1000 };
  }, [entries]);

  const handleSaveEntry = async () => {
    setError('');
    setSuccessMsg('');

    if (!selectedCustomer) {
      setError('Please select a customer first (add one in Customers tab).');
      return;
    }
    if (!effectiveRate) {
      setError(
        `No rate set for ${selectedCustomer.name} - ${selectedProduct.label} on ${formatIndianDateReadable(selectedDate)}. Open Customer Details to set the rate first.`
      );
      return;
    }
    if (!Number.isFinite(parsedQuantity) || parsedQuantity <= 0) {
      setError('Please enter a valid quantity greater than 0.');
      return;
    }

    setSaving(true);
    try {
      const result = await recordDelivery({
        operationId: pendingOperationId,
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        date: selectedDate,
        shift,
        productKey: selectedProduct.key,
        quantity: parsedQuantity,
        unit: effectiveRate.unit || selectedProduct.defaultUnit,
        unitRatePaise: effectiveRate.ratePaise,
        note,
        adminUid: user?.uid || '',
      });

      setNote('');
      // Generate a fresh operationId ONLY after confirmed save!
      // If a network retry happens before that, the same ID prevents duplicates.
      setPendingOperationId(createOperationId('del'));
      setSuccessMsg(
        result.duplicate
          ? 'Entry was already saved (duplicate prevented).'
          : `${selectedCustomer.name} · ${selectedProduct.label} (${formatINR(result.totalAmountPaise)}) saved!`
      );
      await loadData(true);
    } catch (err) {
      setError(getFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (entry) => {
    setEditingEntry(entry);
    setEditShift(entry.shift);
    setEditQty(String(entry.quantity));
    setEditNote(entry.note || '');
    setEditError('');
  };

  const handleSaveEdit = async () => {
    setEditError('');
    const qty = parseQuantity(editQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setEditError('Enter a valid positive quantity.');
      return;
    }

    setSavingEdit(true);
    try {
      await updateDelivery(editingEntry.id, {
        date: editingEntry.date,
        shift: editShift,
        productKey: editingEntry.productKey,
        quantity: qty,
        unit: editingEntry.unit,
        // Keeps the original immutable unit rate snapshot!
        unitRatePaise: editingEntry.unitRatePaise,
        note: editNote,
        adminUid: user?.uid || '',
      });
      setEditingEntry(null);
      setSuccessMsg('Delivery entry updated and monthly bill recalculated.');
      await loadData(true);
    } catch (err) {
      setEditError(getFriendlyFirestoreError(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteEntry = (entry) => {
    Alert.alert(
      'Delete Entry',
      `Delete ${entry.customerName} · ${entry.productName} (${formatINR(entry.totalAmountPaise)})? Monthly bill balance will update automatically.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setError('');
            setSuccessMsg('');
            try {
              await deleteDelivery(entry.id);
              setSuccessMsg('Entry deleted and monthly bill updated.');
              await loadData(true);
            } catch (err) {
              setError(getFriendlyFirestoreError(err));
            }
          },
        },
      ]
    );
  };

  if (loading && !refreshing) {
    return <LoadingView message="Loading deliveries..." />;
  }

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadData(true)}
            colors={[COLORS.primary]}
          />
        }
      >
        <DateNavigator date={selectedDate} onChange={setSelectedDate} />

        {error ? (
          <StateBanner type="error" message={error} style={styles.gapTop} />
        ) : null}
        {successMsg ? (
          <StateBanner
            type="success"
            message={successMsg}
            style={styles.gapTop}
          />
        ) : null}

        {/* Quick Delivery Entry Card */}
        <Card style={styles.gapTop}>
          <Text style={styles.cardTitle}>Quick Delivery / Extra Sale</Text>

          {customers.length === 0 ? (
            <StateBanner
              type="info"
              message="Add an active customer first from the Customers tab."
            />
          ) : (
            <>
              <Text style={styles.label}>Customer</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipScroll}
              >
                {customers.map((cust) => {
                  const selected = cust.id === selectedCustomerId;
                  return (
                    <Pressable
                      key={cust.id}
                      onPress={() => {
                        setSelectedCustomerId(cust.id);
                        setPendingOperationId(createOperationId('del'));
                      }}
                      style={[styles.chip, selected && styles.chipActive]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextActive,
                        ]}
                      >
                        {cust.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Text style={styles.label}>Shift</Text>
              <View style={styles.shiftRow}>
                {SHIFTS.map((item) => {
                  const active = shift === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => setShift(item.key)}
                      style={[styles.shiftBtn, active && styles.shiftBtnActive]}
                    >
                      <Ionicons
                        name={item.icon}
                        size={17}
                        color={active ? COLORS.white : COLORS.textSecondary}
                      />
                      <Text
                        style={[
                          styles.shiftBtnText,
                          active && styles.shiftBtnTextActive,
                        ]}
                      >
                        {item.label} ({item.subtitle})
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>Product</Text>
              <View style={styles.productRow}>
                {PRODUCTS.map((prod) => {
                  const active = productKey === prod.key;
                  return (
                    <Pressable
                      key={prod.key}
                      onPress={() => {
                        setProductKey(prod.key);
                        setQuantityInput(String(prod.quickQuantities[0] === 0.5 ? 1 : prod.quickQuantities[0]));
                        setPendingOperationId(createOperationId('del'));
                      }}
                      style={[
                        styles.productChip,
                        active && styles.productChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.productChipText,
                          active && styles.productChipTextActive,
                        ]}
                      >
                        {prod.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>
                Quantity (
                {formatUnitShort(
                  effectiveRate?.unit || selectedProduct.defaultUnit
                )}
                )
              </Text>
              <View style={styles.qtyRow}>
                {selectedProduct.quickQuantities.map((q) => {
                  const active = Number(quantityInput) === q;
                  return (
                    <Pressable
                      key={q}
                      onPress={() => setQuantityInput(String(q))}
                      style={[styles.qtyBtn, active && styles.qtyBtnActive]}
                    >
                      <Text
                        style={[
                          styles.qtyBtnText,
                          active && styles.qtyBtnTextActive,
                        ]}
                      >
                        {q}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <InputField
                label="Manual Quantity"
                value={quantityInput}
                onChangeText={setQuantityInput}
                placeholder="e.g. 1.5"
                keyboardType="decimal-pad"
                leftIcon="calculator-outline"
              />

              <InputField
                label="Note (Optional)"
                value={note}
                onChangeText={setNote}
                placeholder="e.g. Extra guest / packet note"
                leftIcon="document-text-outline"
                autoCapitalize="sentences"
              />

              {/* Live Rate & Total Snapshot Box */}
              <View style={styles.rateSummaryBox}>
                <View>
                  <Text style={styles.rateSummaryLabel}>Customer Rate</Text>
                  <Text style={styles.rateSummaryValue}>
                    {effectiveRate
                      ? `${formatINR(effectiveRate.ratePaise)} / ${formatUnitShort(effectiveRate.unit)}`
                      : 'Not set for this date'}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.rateSummaryLabel}>Total Amount</Text>
                  <Text style={styles.totalPreviewValue}>
                    {formatINR(previewTotalPaise)}
                  </Text>
                </View>
              </View>

              <PrimaryButton
                title={
                  effectiveRate
                    ? `Save Entry · ${formatINR(previewTotalPaise)}`
                    : 'Set Customer Rate First'
                }
                onPress={handleSaveEntry}
                loading={saving}
                disabled={!effectiveRate}
              />
            </>
          )}
        </Card>

        {/* Entries for Selected Date */}
        <View style={styles.listHeader}>
          <Text style={styles.sectionTitle}>
            Entries ({entries.length})
          </Text>
          <Text style={styles.dayTotalText}>
            {dayTotals.litres} L · {formatINR(dayTotals.totalPaise)}
          </Text>
        </View>

        {entries.length === 0 ? (
          <Card>
            <EmptyState
              icon="bicycle-outline"
              title="No entries for this date"
              message="Save a Subah or Shaam delivery above to see it here."
            />
          </Card>
        ) : (
          entries.map((entry) => (
            <DeliveryRow
              key={entry.id}
              entry={entry}
              showCustomer
              showDate={false}
              onEdit={openEditModal}
              onDelete={handleDeleteEntry}
            />
          ))
        )}
      </ScrollView>

      {/* Edit Entry Modal */}
      <Modal
        visible={Boolean(editingEntry)}
        transparent
        animationType="slide"
        onRequestClose={() => setEditingEntry(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Delivery Entry</Text>
              <Pressable onPress={() => setEditingEntry(null)} hitSlop={8}>
                <Ionicons name="close" size={24} color={COLORS.textPrimary} />
              </Pressable>
            </View>
            {editingEntry ? (
              <ScrollView keyboardShouldPersistTaps="handled">
                {editError ? (
                  <StateBanner
                    type="error"
                    message={editError}
                    style={{ marginBottom: SPACING.md }}
                  />
                ) : null}

                <Text style={styles.editMeta}>
                  {editingEntry.customerName} · {editingEntry.productName} · Saved
                  rate {formatINR(editingEntry.unitRatePaise)}/{formatUnitShort(editingEntry.unit)}
                </Text>

                <Text style={styles.label}>Shift</Text>
                <View style={styles.shiftRow}>
                  {SHIFTS.map((item) => {
                    const active = editShift === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        onPress={() => setEditShift(item.key)}
                        style={[styles.shiftBtn, active && styles.shiftBtnActive]}
                      >
                        <Text
                          style={[
                            styles.shiftBtnText,
                            active && styles.shiftBtnTextActive,
                          ]}
                        >
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <InputField
                  label={`Quantity (${formatUnitShort(editingEntry.unit)})`}
                  value={editQty}
                  onChangeText={setEditQty}
                  keyboardType="decimal-pad"
                />

                <InputField
                  label="Note (Optional)"
                  value={editNote}
                  onChangeText={setEditNote}
                  autoCapitalize="sentences"
                />

                <PrimaryButton
                  title="Update Entry"
                  onPress={handleSaveEdit}
                  loading={savingEdit}
                />
              </ScrollView>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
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
  gapTop: {
    marginTop: SPACING.md,
  },
  cardTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.md,
  },
  label: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs + 2,
  },
  chipScroll: {
    gap: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipText: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  chipTextActive: {
    color: COLORS.white,
  },
  shiftRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  shiftBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: SPACING.sm + 3,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  shiftBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  shiftBtnText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  shiftBtnTextActive: {
    color: COLORS.white,
  },
  productRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  productChip: {
    flex: 1,
    minWidth: 70,
    alignItems: 'center',
    paddingVertical: SPACING.sm + 1,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  productChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  productChipText: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  productChipTextActive: {
    color: COLORS.primary,
  },
  qtyRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  qtyBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  qtyBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  qtyBtnText: {
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  qtyBtnTextActive: {
    color: COLORS.white,
  },
  rateSummaryBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: RADII.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  rateSummaryLabel: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  rateSummaryValue: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  totalPreviewValue: {
    fontSize: FONT_SIZES.xl,
    fontWeight: '700',
    color: COLORS.primary,
    marginTop: 1,
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  sectionTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  dayTotalText: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
    color: COLORS.primary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    padding: SPACING.xl,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  modalTitle: {
    fontSize: FONT_SIZES.lg,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  editMeta: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    marginBottom: SPACING.md,
  },
});
