import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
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
import {
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
} from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import CalendarDatePicker, {
  CalendarModal,
} from '../../../components/CalendarDatePicker';
import Card from '../../../components/Card';
import DailyDeliveryCard from '../../../components/DailyDeliveryCard';
import EmptyState from '../../../components/EmptyState';
import InputField from '../../../components/InputField';
import LoadingView from '../../../components/LoadingView';
import PrimaryButton from '../../../components/PrimaryButton';
import StateBanner from '../../../components/StateBanner';
import { useAuth } from '../../../context/AuthContext';
import {
  formatQuantityWithUnit,
  formatUnitShort,
  getProductByKey,
  mergeProductsCatalog,
  SHIFTS,
} from '../../../constants/products';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../../constants/theme';
import {
  deleteDelivery,
  getCustomerById,
  getCustomerRateHistory,
  getFriendlyFirestoreError,
  isProductActiveOnDate,
  listCustomProducts,
  listDeliveriesForCustomer,
  resolveEffectiveRate,
  updateDelivery,
  upsertDelivery,
} from '../../../services/dairyService';
import {
  formatBillingMonthLabel,
  formatIndianDate,
  formatIndianDateReadable,
  getCurrentBillingMonth,
  getMonthDateRange,
  getTodayISODate,
  isValidISODate,
} from '../../../utils/date';
import {
  buildMonthlyProductBreakdown,
  calculateLineTotalPaise,
  formatINR,
  groupDeliveriesByDate,
  parseQuantity,
} from '../../../utils/money';

export default function CustomerDeliveryHistoryScreen() {
  const { id, name: passedName } = useLocalSearchParams();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const initialRange = useMemo(
    () => getMonthDateRange(getCurrentBillingMonth()),
    []
  );

  const [customer, setCustomer] = useState(null);
  const [customProducts, setCustomProducts] = useState([]);
  const [rateHistory, setRateHistory] = useState([]);
  const [allDeliveries, setAllDeliveries] = useState([]);

  // Draft date filter inputs (only take effect when Submit / ✓ is tapped!)
  const [draftFromDate, setDraftFromDate] = useState(initialRange.fromDate);
  const [draftToDate, setDraftToDate] = useState(initialRange.toDate);
  const [filterError, setFilterError] = useState('');

  // Currently applied range driving BOTH cards AND sticky total card
  const [appliedRange, setAppliedRange] = useState(initialRange);

  // Compact calendar modal state: null | 'from' | 'to'
  const [pickerTarget, setPickerTarget] = useState(null);
  const [stickyExpanded, setStickyExpanded] = useState(false);
  const [stickyHeight, setStickyHeight] = useState(110);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Add / Edit Delivery Modal
  const [entryModal, setEntryModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [entryDate, setEntryDate] = useState(getTodayISODate());
  const [entryShift, setEntryShift] = useState('subah');
  const [entryProductKey, setEntryProductKey] = useState('doodh');
  const [entryQty, setEntryQty] = useState('1');
  const [entryNote, setEntryNote] = useState('');
  const [entryError, setEntryError] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);

  const displayName =
    customer?.name || (typeof passedName === 'string' ? passedName : '');

  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: 'Delivery History',
    });
  }, [navigation]);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (!id) return;
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const [custData, customerDeliveries, historyData, customProdList] =
          await Promise.all([
            getCustomerById(String(id)),
            listDeliveriesForCustomer(String(id)),
            getCustomerRateHistory(String(id)),
            listCustomProducts({ includeInactive: true }).catch(() => []),
          ]);

        if (!custData) {
          setError('Customer not found.');
          setCustomer(null);
        } else {
          setCustomer(custData);
          setAllDeliveries(customerDeliveries);
          setRateHistory(historyData);
          setCustomProducts(customProdList);
        }
      } catch (err) {
        setError(getFriendlyFirestoreError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id]
  );

  useFocusEffect(
    useCallback(() => {
      loadData(false);
    }, [loadData])
  );

  const currentRates = customer?.currentRates || {};

  // Standard + custom products + any legacy keys saved on this customer
  const catalogProducts = useMemo(() => {
    const merged = mergeProductsCatalog(customProducts, {
      includeInactive: true,
    });
    const knownKeys = new Set(merged.map((p) => p.key));
    const extras = Object.entries(currentRates)
      .filter(([key]) => !knownKeys.has(key))
      .map(([key, entry]) => ({
        key,
        label: entry?.label || key,
        subtitle: 'Custom',
        category: 'extra',
        defaultUnit: entry?.unit || 'item',
        allowedUnits: ['litre', 'kg', 'item'],
        quickQuantities: [0.5, 1, 2],
        icon: 'cube-outline',
        isCustom: true,
        active: true,
      }));
    return [...merged, ...extras];
  }, [customProducts, currentRates]);

  // Inclusive range filter driven ONLY by appliedRange (never draft inputs).
  const filteredDeliveries = useMemo(
    () =>
      allDeliveries.filter(
        (item) =>
          item.date >= appliedRange.fromDate &&
          item.date <= appliedRange.toDate
      ),
    [allDeliveries, appliedRange]
  );

  const dateGroups = useMemo(
    () => groupDeliveriesByDate(filteredDeliveries),
    [filteredDeliveries]
  );

  const currentMonth = getCurrentBillingMonth();

  const stickyTotals = useMemo(() => {
    const previousDeliveries = [];
    const currentMonthDeliveries = [];
    const otherDeliveries = [];

    let grandTotalPaise = 0;
    let milkLitres = 0;

    for (const item of filteredDeliveries) {
      grandTotalPaise += Math.round(Number(item.totalAmountPaise) || 0);
      if (item.productKey === 'doodh' && item.unit === 'litre') {
        milkLitres += Number(item.quantity) || 0;
      }
      const m = String(item.billingMonth || item.date?.slice(0, 7) || '');
      if (m && m < currentMonth) {
        previousDeliveries.push(item);
      } else if (m === currentMonth) {
        currentMonthDeliveries.push(item);
      } else {
        otherDeliveries.push(item);
      }
    }

    const prevBreakdown = buildMonthlyProductBreakdown(previousDeliveries);
    const currBreakdown = buildMonthlyProductBreakdown(currentMonthDeliveries);
    const allBreakdown = buildMonthlyProductBreakdown(filteredDeliveries);

    const summarizeInline = (b) => {
      const parts = [];
      if (b.milkTotalQty > 0) {
        parts.push(
          `Doodh ${formatQuantityWithUnit(b.milkTotalQty, 'litre')} (${formatINR(b.milkTotalPaise)})`
        );
      }
      for (const p of b.otherProductItems) {
        parts.push(
          `${p.productName} ${formatQuantityWithUnit(p.quantity, p.unit)} (${formatINR(p.totalAmountPaise)})`
        );
      }
      return parts.join(' · ');
    };

    return {
      grandTotalPaise,
      milkLitres: Math.round(milkLitres * 1000) / 1000,
      entryCount: filteredDeliveries.length,
      dayCount: dateGroups.length,
      prevBreakdown,
      currBreakdown,
      allBreakdown,
      hasPrev: previousDeliveries.length > 0,
      hasCurr: currentMonthDeliveries.length > 0,
      hasOther: otherDeliveries.length > 0,
      prevInlineText: summarizeInline(prevBreakdown),
      currInlineText: summarizeInline(currBreakdown),
      allInlineText: summarizeInline(allBreakdown),
    };
  }, [filteredDeliveries, dateGroups.length, currentMonth]);

  const isDraftChanged =
    draftFromDate !== appliedRange.fromDate ||
    draftToDate !== appliedRange.toDate;

  const handleApplyFilter = () => {
    setFilterError('');
    if (!isValidISODate(draftFromDate) || !isValidISODate(draftToDate)) {
      setFilterError('Please select both From Date and To Date.');
      return;
    }
    if (draftFromDate > draftToDate) {
      setFilterError(
        'From Date, To Date ke baad nahi ho sakti. Sahi date range chunein.'
      );
      return;
    }
    setAppliedRange({ fromDate: draftFromDate, toDate: draftToDate });
  };

  const handleCalendarSelect = (isoDate) => {
    setFilterError('');
    if (pickerTarget === 'from') {
      setDraftFromDate(isoDate);
    } else if (pickerTarget === 'to') {
      setDraftToDate(isoDate);
    }
  };

  const eligibleProductsForEntryDate = useMemo(
    () =>
      catalogProducts.filter((p) => {
        const entry = currentRates[p.key];
        return Boolean(entry) && isProductActiveOnDate(entry, entryDate);
      }),
    [catalogProducts, currentRates, entryDate]
  );

  const activeEntryRate = useMemo(() => {
    if (editingEntry) {
      return {
        ratePaise: editingEntry.unitRatePaise,
        unit: editingEntry.unit,
      };
    }
    return resolveEffectiveRate({
      rateHistory,
      currentRates,
      productKey: entryProductKey,
      deliveryDate: entryDate,
    });
  }, [editingEntry, rateHistory, currentRates, entryProductKey, entryDate]);

  const parsedEntryQty = parseQuantity(entryQty);
  const previewTotalPaise =
    activeEntryRate && Number.isFinite(parsedEntryQty)
      ? calculateLineTotalPaise(parsedEntryQty, activeEntryRate.ratePaise)
      : 0;

  const openAddModal = (targetDate = '') => {
    const defaultDate =
      (typeof targetDate === 'string' &&
        isValidISODate(targetDate) &&
        targetDate) ||
      getTodayISODate();

    const eligible = catalogProducts.filter((p) => {
      const entry = currentRates[p.key];
      return Boolean(entry) && isProductActiveOnDate(entry, defaultDate);
    });

    if (eligible.length === 0) {
      Alert.alert(
        'No Active Product',
        `No assigned product is active on ${formatIndianDateReadable(defaultDate)}. Assign a product and rate on the Customer Detail page first.`
      );
      return;
    }

    const firstProd = eligible[0];
    setEditingEntry(null);
    setEntryDate(defaultDate);
    setEntryShift('subah');
    setEntryProductKey(firstProd.key);
    setEntryQty(
      firstProd.key === 'doodh'
        ? '1'
        : String(firstProd.quickQuantities[0] || 1)
    );
    setEntryNote('');
    setEntryError('');
    setEntryModal(true);
  };

  const openEditModal = (entry) => {
    setEditingEntry(entry);
    setEntryDate(entry.date);
    setEntryShift(entry.shift);
    setEntryProductKey(entry.productKey);
    setEntryQty(String(entry.quantity));
    setEntryNote(entry.note || '');
    setEntryError('');
    setEntryModal(true);
  };

  const handleSaveEntry = async () => {
    setEntryError('');
    if (!isValidISODate(entryDate)) {
      setEntryError('Please select a valid date.');
      return;
    }
    const qty = parseQuantity(entryQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setEntryError('Enter a valid positive quantity.');
      return;
    }
    if (!editingEntry && !activeEntryRate) {
      setEntryError(
        `No active rate for ${getProductByKey(entryProductKey, catalogProducts).label} on ${formatIndianDateReadable(entryDate)}.`
      );
      return;
    }

    setSavingEntry(true);
    try {
      const inAppliedRange =
        entryDate >= appliedRange.fromDate && entryDate <= appliedRange.toDate;

      if (editingEntry) {
        await updateDelivery(editingEntry.id, {
          date: entryDate,
          shift: entryShift,
          productKey: editingEntry.productKey,
          quantity: qty,
          unit: editingEntry.unit,
          // Preserves original immutable unitRatePaise snapshot
          unitRatePaise: editingEntry.unitRatePaise,
          note: entryNote,
          adminUid: user?.uid || '',
        });
        setSuccessMsg(
          'Entry updated! Date card total, sticky total, aur monthly bill update ho gaye.'
        );
      } else {
        const prodObj = getProductByKey(entryProductKey, catalogProducts);
        const result = await upsertDelivery({
          customerId: customer.id,
          customerName: customer.name,
          date: entryDate,
          shift: entryShift,
          productKey: entryProductKey,
          productName: prodObj.label,
          category: prodObj.category,
          quantity: qty,
          unit: activeEntryRate.unit,
          unitRatePaise: activeEntryRate.ratePaise,
          note: entryNote,
          adminUid: user?.uid || '',
        });
        const baseMsg =
          result.action === 'updated'
            ? `${prodObj.label} existing entry updated (${formatINR(result.totalAmountPaise)}) — duplicate prevented!`
            : `${prodObj.label} (${formatINR(result.totalAmountPaise)}) saved!`;
        setSuccessMsg(
          inAppliedRange
            ? baseMsg
            : `${baseMsg} (${formatIndianDateReadable(entryDate)} current filter range se bahar hai.)`
        );
      }

      setEntryModal(false);
      await loadData(true);
    } catch (err) {
      setEntryError(getFriendlyFirestoreError(err));
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteEntry = (entry) => {
    Alert.alert(
      'Delete Entry',
      `Delete ${entry.productName} (${formatIndianDateReadable(entry.date)} · ${formatINR(entry.totalAmountPaise)})? Date card aur monthly bill balance update ho jayega.`,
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
              setSuccessMsg(
                'Entry deleted! Date card total, sticky total, aur monthly bill update ho gaye.'
              );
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
    return <LoadingView message="Loading delivery history..." />;
  }

  const activeEntryProductObj = getProductByKey(entryProductKey, catalogProducts);

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: stickyHeight + SPACING.base },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadData(true)}
            colors={[COLORS.primary]}
          />
        }
      >
        {/* Customer Name & Add Entry Button */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.customerName} numberOfLines={1}>
              {displayName || 'Customer'}
            </Text>
            <Text style={styles.subText}>
              Date-wise Subah, Shaam & Products
            </Text>
          </View>
          <Pressable
            onPress={() => openAddModal('')}
            style={styles.addHeaderBtn}
          >
            <Ionicons name="add" size={16} color={COLORS.white} />
            <Text style={styles.addHeaderBtnText}>Add Entry</Text>
          </Pressable>
        </View>

        {/* From–To Date Filter Card (Submit / ✓ to apply) */}
        <Card style={styles.filterCard}>
          <View style={styles.filterRow}>
            <Pressable
              onPress={() => setPickerTarget('from')}
              style={styles.dateBox}
              accessibilityLabel="Select From Date"
            >
              <Text style={styles.dateBoxLabel}>From Date</Text>
              <View style={styles.dateBoxValueRow}>
                <Ionicons
                  name="calendar-outline"
                  size={15}
                  color={COLORS.primary}
                />
                <Text style={styles.dateBoxValue} numberOfLines={1}>
                  {formatIndianDate(draftFromDate)}
                </Text>
              </View>
            </Pressable>

            <Pressable
              onPress={() => setPickerTarget('to')}
              style={styles.dateBox}
              accessibilityLabel="Select To Date"
            >
              <Text style={styles.dateBoxLabel}>To Date</Text>
              <View style={styles.dateBoxValueRow}>
                <Ionicons
                  name="calendar-outline"
                  size={15}
                  color={COLORS.primary}
                />
                <Text style={styles.dateBoxValue} numberOfLines={1}>
                  {formatIndianDate(draftToDate)}
                </Text>
              </View>
            </Pressable>

            <Pressable
              onPress={handleApplyFilter}
              accessibilityRole="button"
              accessibilityLabel="Submit date range filter"
              style={({ pressed }) => [
                styles.submitBtn,
                isDraftChanged && styles.submitBtnDirty,
                pressed && { opacity: 0.8 },
              ]}
            >
              <Ionicons name="checkmark" size={22} color={COLORS.white} />
            </Pressable>
          </View>

          {filterError ? (
            <Text style={styles.filterErrorText}>{filterError}</Text>
          ) : isDraftChanged ? (
            <Text style={styles.filterHintText}>
              Date range badalne ke liye ✓ button dabayein.
            </Text>
          ) : null}
        </Card>

        {error ? (
          <StateBanner
            type="error"
            message={error}
            actionLabel="Retry"
            onAction={() => loadData(false)}
            style={styles.gapTop}
          />
        ) : null}
        {successMsg ? (
          <StateBanner
            type="success"
            message={successMsg}
            style={styles.gapTop}
          />
        ) : null}

        <View style={styles.listHeader}>
          <Text style={styles.sectionTitle} numberOfLines={1}>
            {formatIndianDateReadable(appliedRange.fromDate)} –{' '}
            {formatIndianDateReadable(appliedRange.toDate)}
          </Text>
          <Text style={styles.countText}>
            {stickyTotals.dayCount}{' '}
            {stickyTotals.dayCount === 1 ? 'day' : 'days'}
          </Text>
        </View>

        {dateGroups.length === 0 ? (
          <Card>
            <EmptyState
              icon="calendar-outline"
              title="Is date range mein koi entry nahi"
              message={`${formatIndianDate(appliedRange.fromDate)} se ${formatIndianDate(appliedRange.toDate)} ke beech koi delivery record nahi mila.`}
              actionTitle="Add Entry"
              onAction={() => openAddModal('')}
            />
          </Card>
        ) : (
          dateGroups.map((dayGroup) => (
            <DailyDeliveryCard
              key={dayGroup.date}
              dayGroup={dayGroup}
              catalogProducts={catalogProducts}
              onEditEntry={openEditModal}
              onDeleteEntry={handleDeleteEntry}
              onAddForDate={(dateStr) => openAddModal(dateStr)}
            />
          ))
        )}
      </ScrollView>

      {/* Sticky Grand Total Card with Previous & Current Month Product Description */}
      <View
        onLayout={(e) => {
          const nextH = Math.ceil(e.nativeEvent.layout.height);
          if (nextH > 0 && nextH !== stickyHeight) {
            setStickyHeight(nextH);
          }
        }}
        style={[
          styles.stickyTotalWrap,
          { paddingBottom: Math.min(insets.bottom, 6) + SPACING.sm },
        ]}
      >
        <View style={styles.stickyTotalCard}>
          {stickyExpanded && stickyTotals.entryCount > 0 ? (
            <View style={styles.stickyExpandBody}>
              {stickyTotals.hasPrev ? (
                <View style={styles.stickyGroupBlock}>
                  <View style={styles.stickyGroupHeader}>
                    <Text style={styles.stickyGroupTitle}>
                      Previous Month(s) Total
                    </Text>
                    <Text style={styles.stickyGroupSubtotal}>
                      {formatINR(stickyTotals.prevBreakdown.grandTotalPaise)}
                    </Text>
                  </View>
                  {[
                    ...stickyTotals.prevBreakdown.milkItems,
                    ...stickyTotals.prevBreakdown.otherProductItems,
                  ].map((item) => (
                    <View key={`prev-${item.key}`} style={styles.stickyItemRow}>
                      <Text style={styles.stickyItemText} numberOfLines={1}>
                        {item.productName}:{' '}
                        {formatQuantityWithUnit(item.quantity, item.unit)} ×{' '}
                        {formatINR(item.unitRatePaise)}
                      </Text>
                      <Text style={styles.stickyItemAmt}>
                        {formatINR(item.totalAmountPaise)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {stickyTotals.hasCurr ? (
                <View
                  style={[
                    styles.stickyGroupBlock,
                    stickyTotals.hasPrev && styles.stickyGroupDivider,
                  ]}
                >
                  <View style={styles.stickyGroupHeader}>
                    <Text style={styles.stickyGroupTitle}>
                      {formatBillingMonthLabel(currentMonth)} (Current)
                    </Text>
                    <Text style={styles.stickyGroupSubtotal}>
                      {formatINR(stickyTotals.currBreakdown.grandTotalPaise)}
                    </Text>
                  </View>
                  {[
                    ...stickyTotals.currBreakdown.milkItems,
                    ...stickyTotals.currBreakdown.otherProductItems,
                  ].map((item) => (
                    <View key={`curr-${item.key}`} style={styles.stickyItemRow}>
                      <Text style={styles.stickyItemText} numberOfLines={1}>
                        {item.productName}:{' '}
                        {formatQuantityWithUnit(item.quantity, item.unit)} ×{' '}
                        {formatINR(item.unitRatePaise)}
                      </Text>
                      <Text style={styles.stickyItemAmt}>
                        {formatINR(item.totalAmountPaise)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {!stickyTotals.hasPrev && !stickyTotals.hasCurr ? (
                <View style={styles.stickyGroupBlock}>
                  {[
                    ...stickyTotals.allBreakdown.milkItems,
                    ...stickyTotals.allBreakdown.otherProductItems,
                  ].map((item) => (
                    <View key={`all-${item.key}`} style={styles.stickyItemRow}>
                      <Text style={styles.stickyItemText} numberOfLines={1}>
                        {item.productName}:{' '}
                        {formatQuantityWithUnit(item.quantity, item.unit)} ×{' '}
                        {formatINR(item.unitRatePaise)}
                      </Text>
                      <Text style={styles.stickyItemAmt}>
                        {formatINR(item.totalAmountPaise)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          <Pressable
            onPress={() =>
              stickyTotals.entryCount > 0 &&
              setStickyExpanded((prev) => !prev)
            }
            style={styles.stickySummaryRow}
            accessibilityRole="button"
            accessibilityLabel="Toggle product totals description"
          >
            <View style={{ flex: 1 }}>
              <View style={styles.stickyTitleLine}>
                <Text style={styles.stickyRangeLabel} numberOfLines={1}>
                  {formatIndianDate(appliedRange.fromDate)} –{' '}
                  {formatIndianDate(appliedRange.toDate)}
                </Text>
                {stickyTotals.entryCount > 0 ? (
                  <Ionicons
                    name={stickyExpanded ? 'chevron-down' : 'chevron-up'}
                    size={15}
                    color={COLORS.primary}
                  />
                ) : null}
              </View>

              {stickyTotals.entryCount === 0 ? (
                <Text style={styles.stickyMetaText} numberOfLines={1}>
                  Is date range mein koi entry nahi
                </Text>
              ) : (
                <>
                  {stickyTotals.hasPrev ? (
                    <Text style={styles.stickyDescLine} numberOfLines={1}>
                      Prev: {stickyTotals.prevInlineText}
                    </Text>
                  ) : null}
                  {stickyTotals.hasCurr ? (
                    <Text style={styles.stickyDescLine} numberOfLines={1}>
                      Curr: {stickyTotals.currInlineText}
                    </Text>
                  ) : !stickyTotals.hasPrev ? (
                    <Text style={styles.stickyDescLine} numberOfLines={1}>
                      {stickyTotals.allInlineText}
                    </Text>
                  ) : null}
                </>
              )}
            </View>

            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.stickyTotalLabel}>Range Total</Text>
              <Text style={styles.stickyTotalValue}>
                {formatINR(stickyTotals.grandTotalPaise)}
              </Text>
            </View>
          </Pressable>
        </View>
      </View>

      {/* Calendar Modal for From / To Date Fields */}
      <CalendarModal
        visible={Boolean(pickerTarget)}
        selectedDate={
          pickerTarget === 'from' ? draftFromDate : draftToDate
        }
        onSelectDate={handleCalendarSelect}
        onClose={() => setPickerTarget(null)}
        title={pickerTarget === 'from' ? 'Select From Date' : 'Select To Date'}
      />

      {/* Add / Edit Entry Modal */}
      <Modal
        visible={entryModal}
        transparent
        animationType="slide"
        onRequestClose={() => setEntryModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingEntry ? 'Edit Delivery Entry' : 'Add Delivery Entry'}
              </Text>
              <Pressable onPress={() => setEntryModal(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled">
              {entryError ? (
                <StateBanner
                  type="error"
                  message={entryError}
                  style={{ marginBottom: SPACING.md }}
                />
              ) : null}

              <CalendarDatePicker
                label="Delivery Date"
                title="Select Delivery Date"
                value={entryDate}
                onChange={setEntryDate}
              />

              <Text style={styles.label}>Shift</Text>
              <View style={styles.shiftRow}>
                {SHIFTS.map((item) => {
                  const active = entryShift === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => setEntryShift(item.key)}
                      style={[
                        styles.shiftBtn,
                        active && styles.shiftBtnActive,
                      ]}
                    >
                      <Ionicons
                        name={item.icon}
                        size={16}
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

              {!editingEntry ? (
                <>
                  <Text style={styles.label}>Product</Text>
                  <View style={styles.chipRow}>
                    {eligibleProductsForEntryDate.map((prod) => {
                      const active = entryProductKey === prod.key;
                      return (
                        <Pressable
                          key={prod.key}
                          onPress={() => {
                            setEntryProductKey(prod.key);
                            setEntryQty(
                              prod.key === 'doodh'
                                ? '1'
                                : String(prod.quickQuantities[0] || 1)
                            );
                          }}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              active && styles.chipTextActive,
                            ]}
                          >
                            {prod.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : (
                <Text style={styles.editMeta}>
                  Product: {editingEntry.productName} · Saved rate{' '}
                  {formatINR(editingEntry.unitRatePaise)}/
                  {formatUnitShort(editingEntry.unit)} (preserved)
                </Text>
              )}

              <Text style={styles.label}>
                Quantity (
                {formatUnitShort(
                  activeEntryRate?.unit || activeEntryProductObj.defaultUnit
                )}
                )
              </Text>
              <View style={styles.qtyRow}>
                {activeEntryProductObj.quickQuantities.map((q) => {
                  const active = Number(entryQty) === q;
                  return (
                    <Pressable
                      key={q}
                      onPress={() => setEntryQty(String(q))}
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
                value={entryQty}
                onChangeText={setEntryQty}
                keyboardType="decimal-pad"
              />

              <InputField
                label="Note (Optional)"
                value={entryNote}
                onChangeText={setEntryNote}
                placeholder="e.g. Extra guest"
                autoCapitalize="sentences"
              />

              <View style={styles.rateSummaryBox}>
                <View>
                  <Text style={styles.rateSummaryLabel}>Lagu Rate</Text>
                  <Text style={styles.rateSummaryValue}>
                    {activeEntryRate
                      ? `${formatINR(activeEntryRate.ratePaise)}/${formatUnitShort(activeEntryRate.unit)}`
                      : 'Not active on this date'}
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
                  editingEntry
                    ? `Update Entry · ${formatINR(previewTotalPaise)}`
                    : `Save Entry · ${formatINR(previewTotalPaise)}`
                }
                onPress={handleSaveEntry}
                loading={savingEntry}
                disabled={!editingEntry && !activeEntryRate}
              />
            </ScrollView>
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
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  customerName: {
    fontSize: FONT_SIZES.xl,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  subText: {
    fontSize: FONT_SIZES.xs + 1,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  addHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.full,
  },
  addHeaderBtnText: {
    color: COLORS.white,
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
  },
  filterCard: {
    padding: SPACING.sm + 2,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: SPACING.sm,
  },
  dateBox: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 3,
    justifyContent: 'center',
  },
  dateBoxLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  dateBoxValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dateBoxValue: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  submitBtn: {
    width: 48,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnDirty: {
    backgroundColor: COLORS.success,
  },
  filterErrorText: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.error,
    fontWeight: '600',
    marginTop: SPACING.xs + 2,
  },
  filterHintText: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.primary,
    fontWeight: '500',
    marginTop: SPACING.xs + 2,
  },
  gapTop: {
    marginTop: SPACING.md,
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.base,
    marginBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  sectionTitle: {
    flex: 1,
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  countText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  stickyTotalWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    paddingHorizontal: SPACING.base,
    paddingTop: SPACING.sm + 2,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  stickyTotalCard: {
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 1,
  },
  stickySummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  stickyTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 2,
  },
  stickyRangeLabel: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  stickyMetaText: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  stickyDescLine: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '500',
    lineHeight: 15,
  },
  stickyExpandBody: {
    marginBottom: SPACING.sm,
    paddingBottom: SPACING.xs,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.primaryBorder,
  },
  stickyGroupBlock: {
    marginBottom: SPACING.xs,
  },
  stickyGroupDivider: {
    paddingTop: SPACING.xs + 2,
    borderTopWidth: 1,
    borderTopColor: COLORS.primaryBorder,
  },
  stickyGroupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 3,
  },
  stickyGroupTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  stickyGroupSubtotal: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  stickyItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 2,
    gap: SPACING.sm,
  },
  stickyItemText: {
    flex: 1,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  stickyItemAmt: {
    fontSize: FONT_SIZES.xs,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  stickyTotalLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
  },
  stickyTotalValue: {
    fontSize: FONT_SIZES.xl,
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
    maxHeight: '90%',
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
    fontSize: FONT_SIZES.xs + 1,
    color: COLORS.textSecondary,
    marginBottom: SPACING.md,
  },
  label: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs + 2,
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
    gap: 5,
    paddingVertical: SPACING.sm + 2,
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
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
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
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  chipTextActive: {
    color: COLORS.white,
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
});
