import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  TextInput,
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
  recordDelivery,
  resolveEffectiveRate,
  updateDelivery,
  upsertDelivery,
} from '../../../services/dairyService';
import { createOperationId } from '../../../utils/id';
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

function formatQtyText(num) {
  if (!Number.isFinite(num) || num <= 0) return '';
  return Number.isInteger(num)
    ? String(num)
    : Number(num).toFixed(3).replace(/\.?0+$/, '');
}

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

  // From–To date filter (only applies when ✓ Submit is tapped)
  const [draftFromDate, setDraftFromDate] = useState(initialRange.fromDate);
  const [draftToDate, setDraftToDate] = useState(initialRange.toDate);
  const [filterError, setFilterError] = useState('');
  const [appliedRange, setAppliedRange] = useState(initialRange);
  const [pickerTarget, setPickerTarget] = useState(null);
  const [stickyExpanded, setStickyExpanded] = useState(false);
  const [stickyHeight, setStickyHeight] = useState(110);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Unified Easy Form Modal ('milk' tab = Doodh Subah/Shaam synced with Home | 'other' tab = Dahi/Chhaach/Ghee/Custom)
  const [formOpen, setFormOpen] = useState(false);
  const [formTab, setFormTab] = useState('milk'); // 'milk' | 'other'
  const [formDate, setFormDate] = useState(getTodayISODate());
  const [formError, setFormError] = useState('');
  const [savingForm, setSavingForm] = useState(false);

  // Doodh tab state (both Subah & Shaam synced with Admin Home!)
  const [milkSubahQty, setMilkSubahQty] = useState('');
  const [milkShaamQty, setMilkShaamQty] = useState('');

  // Other Products tab state (no Subah/Shaam shift UI — multiple entries per day allowed)
  const [editingOtherEntry, setEditingOtherEntry] = useState(null);
  const [otherProductKey, setOtherProductKey] = useState('');
  const [otherQty, setOtherQty] = useState('1');
  const [otherNote, setOtherNote] = useState('');
  // Unique idempotency key per new entry form open (prevents double-tap dupes, allows multiple purchases/day)
  const pendingOtherOpIdRef = useRef(null);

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
      prevInlineText: summarizeInline(prevBreakdown),
      currInlineText: summarizeInline(currBreakdown),
      allInlineText: summarizeInline(allBreakdown),
    };
  }, [filteredDeliveries, dateGroups.length, currentMonth]);

  // Helper to read existing Doodh entries for any date so Easy Form stays synced with Admin Home!
  const getMilkEntriesForDate = useCallback(
    (isoDate) => {
      const subah = [];
      const shaam = [];
      for (const item of allDeliveries) {
        if (item.date === isoDate && item.productKey === 'doodh') {
          if (item.shift === 'shaam') shaam.push(item);
          else subah.push(item);
        }
      }
      const sumQty = (arr) =>
        Math.round(arr.reduce((s, x) => s + (Number(x.quantity) || 0), 0) * 1000) /
        1000;
      return {
        subah,
        shaam,
        subahText: subah.length > 0 ? formatQtyText(sumQty(subah)) : '',
        shaamText: shaam.length > 0 ? formatQtyText(sumQty(shaam)) : '',
      };
    },
    [allDeliveries]
  );

  const loadMilkDraftForDate = useCallback(
    (isoDate) => {
      const existing = getMilkEntriesForDate(isoDate);
      setMilkSubahQty(existing.subahText);
      setMilkShaamQty(existing.shaamText);
    },
    [getMilkEntriesForDate]
  );

  const getEligibleOtherProductsForDate = useCallback(
    (isoDate) =>
      catalogProducts.filter((p) => {
        if (p.key === 'doodh') return false;
        const entry = currentRates[p.key];
        return Boolean(entry) && isProductActiveOnDate(entry, isoDate);
      }),
    [catalogProducts, currentRates]
  );

  const openEasyForm = (tab = 'milk', targetDate = '') => {
    const safeDate =
      (typeof targetDate === 'string' &&
        isValidISODate(targetDate) &&
        targetDate) ||
      getTodayISODate();

    setFormError('');
    setEditingOtherEntry(null);
    pendingOtherOpIdRef.current = createOperationId('del');
    setFormDate(safeDate);
    loadMilkDraftForDate(safeDate);

    const eligibleOthers = getEligibleOtherProductsForDate(safeDate);
    if (eligibleOthers.length > 0) {
      setOtherProductKey(eligibleOthers[0].key);
      setOtherQty(String(eligibleOthers[0].quickQuantities?.[0] || 1));
    } else {
      setOtherProductKey('');
      setOtherQty('1');
    }
    setOtherNote('');

    setFormTab(tab);
    setFormOpen(true);
  };

  const openEditEntry = (entry) => {
    setFormError('');
    setFormDate(entry.date);

    if (entry.productKey === 'doodh') {
      setEditingOtherEntry(null);
      loadMilkDraftForDate(entry.date);
      setFormTab('milk');
    } else {
      setEditingOtherEntry(entry);
      setOtherProductKey(entry.productKey);
      setOtherQty(String(entry.quantity));
      setOtherNote(entry.note || '');
      setFormTab('other');
    }
    setFormOpen(true);
  };

  const handleFormDateChange = (nextDate) => {
    setFormDate(nextDate);
    setFormError('');
    loadMilkDraftForDate(nextDate);
    if (!editingOtherEntry) {
      const eligibleOthers = getEligibleOtherProductsForDate(nextDate);
      if (!eligibleOthers.some((p) => p.key === otherProductKey)) {
        setOtherProductKey(eligibleOthers[0]?.key || '');
      }
    }
  };

  const milkRateForFormDate = useMemo(
    () =>
      resolveEffectiveRate({
        rateHistory,
        currentRates,
        productKey: 'doodh',
        deliveryDate: formDate,
      }),
    [rateHistory, currentRates, formDate]
  );

  const milkExistingOnFormDate = useMemo(
    () => getMilkEntriesForDate(formDate),
    [getMilkEntriesForDate, formDate]
  );

  const eligibleOthersForFormDate = useMemo(
    () => getEligibleOtherProductsForDate(formDate),
    [getEligibleOtherProductsForDate, formDate]
  );

  const otherActiveRate = useMemo(() => {
    if (editingOtherEntry) {
      return {
        ratePaise: editingOtherEntry.unitRatePaise,
        unit: editingOtherEntry.unit,
      };
    }
    if (!otherProductKey) return null;
    return resolveEffectiveRate({
      rateHistory,
      currentRates,
      productKey: otherProductKey,
      deliveryDate: formDate,
    });
  }, [editingOtherEntry, rateHistory, currentRates, otherProductKey, formDate]);

  const otherProductObj = getProductByKey(otherProductKey, catalogProducts);
  const parsedOtherQty = parseQuantity(otherQty);
  const otherPreviewPaise =
    otherActiveRate && Number.isFinite(parsedOtherQty)
      ? calculateLineTotalPaise(parsedOtherQty, otherActiveRate.ratePaise)
      : 0;

  const executeMilkFormSave = async (ops) => {
    setSavingForm(true);
    setFormError('');
    const summaryParts = [];

    try {
      for (const op of ops) {
        if (op.type === 'delete') {
          await deleteDelivery(op.entryId);
          summaryParts.push(
            `${op.shift === 'subah' ? 'Subah' : 'Shaam'} deleted`
          );
        } else {
          const res = await upsertDelivery({
            customerId: customer.id,
            customerName: customer.name,
            date: formDate,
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
            existingEntryId: op.existingEntry?.id || null,
          });
          summaryParts.push(
            `${op.shift === 'subah' ? 'Subah' : 'Shaam'} ${op.qty}L ${
              res.action === 'updated' ? 'updated' : 'saved'
            }`
          );
        }
      }

      setFormOpen(false);
      setSuccessMsg(
        `Doodh (${formatIndianDateReadable(formDate)}): ${summaryParts.join(' · ')}. Main page par bhi reflect ho gaya!`
      );
      await loadData(true);
    } catch (err) {
      setFormError(getFriendlyFirestoreError(err));
    } finally {
      setSavingForm(false);
    }
  };

  const handleSaveMilkForm = async () => {
    if (!customer || savingForm) return;
    setFormError('');

    if (!isValidISODate(formDate)) {
      setFormError('Please select a valid date.');
      return;
    }

    const existing = getMilkEntriesForDate(formDate);
    const ops = [];
    const deleteLabels = [];

    for (const [shift, rawInput] of [
      ['subah', milkSubahQty],
      ['shaam', milkShaamQty],
    ]) {
      const shiftLabel = shift === 'subah' ? 'Subah' : 'Shaam';
      const raw = String(rawInput ?? '').trim();
      const savedList = existing[shift];
      const savedText = shift === 'subah' ? existing.subahText : existing.shaamText;

      if (raw === savedText) continue;

      if (savedList.length > 1) {
        setFormError(
          `${shiftLabel} mein ${savedList.length} duplicate entries hain. Pehle extra entry delete karein.`
        );
        return;
      }

      const existingEntry = savedList.length === 1 ? savedList[0] : null;
      const isZeroOrBlank =
        !raw || raw === '0' || raw === '0.0' || raw === '0.00';

      if (isZeroOrBlank) {
        if (existingEntry) {
          ops.push({ type: 'delete', shift, entryId: existingEntry.id });
          deleteLabels.push(
            `${shiftLabel} (${formatQtyText(existingEntry.quantity)} L)`
          );
        }
        continue;
      }

      const qty = parseQuantity(raw);
      if (!Number.isFinite(qty) || qty <= 0) {
        setFormError(`${shiftLabel} quantity valid positive number honi chahiye.`);
        return;
      }

      if (!existingEntry && !milkRateForFormDate) {
        setFormError(
          `${customer.name} ke liye ${formatIndianDateReadable(formDate)} par Doodh ka rate set nahi hai.`
        );
        return;
      }

      ops.push({
        type: 'upsert',
        shift,
        qty,
        existingEntry,
        rateObj: milkRateForFormDate || {
          unit: existingEntry.unit,
          ratePaise: existingEntry.unitRatePaise,
          productLabel: existingEntry.productName || 'Doodh',
        },
      });
    }

    if (ops.length === 0) {
      setFormError('Koi change nahi hai save karne ke liye.');
      return;
    }

    if (deleteLabels.length > 0) {
      Alert.alert(
        'Delete Saved Doodh Entry?',
        `${formatIndianDateReadable(formDate)}\nDelete: ${deleteLabels.join(', ')}?\nMain page aur monthly bill update ho jayega.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete & Save',
            style: 'destructive',
            onPress: () => executeMilkFormSave(ops),
          },
        ]
      );
      return;
    }

    await executeMilkFormSave(ops);
  };

  const handleSaveOtherForm = async () => {
    if (!customer || savingForm) return;
    setFormError('');

    if (!isValidISODate(formDate)) {
      setFormError('Please select a valid date.');
      return;
    }
    if (!editingOtherEntry && !otherProductKey) {
      setFormError('Please select a product (assign products in Customer Detail first).');
      return;
    }
    const qty = parseQuantity(otherQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError('Enter a valid positive quantity.');
      return;
    }
    if (!editingOtherEntry && !otherActiveRate) {
      setFormError(
        `No active rate for ${otherProductObj.label} on ${formatIndianDateReadable(formDate)}.`
      );
      return;
    }

    setSavingForm(true);
    try {
      if (editingOtherEntry) {
        await updateDelivery(editingOtherEntry.id, {
          date: formDate,
          // Preserves existing stored shift value required by Firestore rules.
          shift: editingOtherEntry.shift || 'subah',
          productKey: editingOtherEntry.productKey,
          quantity: qty,
          unit: editingOtherEntry.unit,
          unitRatePaise: editingOtherEntry.unitRatePaise,
          note: otherNote,
          adminUid: user?.uid || '',
        });
        setSuccessMsg(
          `${editingOtherEntry.productName} updated! Date card & monthly bill update ho gaye.`
        );
      } else {
        const opId = pendingOtherOpIdRef.current || createOperationId('del');
        pendingOtherOpIdRef.current = opId;
        const res = await recordDelivery({
          operationId: opId,
          customerId: customer.id,
          customerName: customer.name,
          date: formDate,
          // Internal default shift so live Firestore rules remain valid; UI hides shifts for non-milk products.
          shift: 'subah',
          productKey: otherProductKey,
          productName: otherProductObj.label,
          category: 'extra',
          quantity: qty,
          unit: otherActiveRate.unit,
          unitRatePaise: otherActiveRate.ratePaise,
          note: otherNote,
          adminUid: user?.uid || '',
        });
        pendingOtherOpIdRef.current = null;
        setSuccessMsg(
          `${otherProductObj.label} (${formatINR(res.totalAmountPaise)}) alag entry ke roop mein add ho gaya!`
        );
      }

      setFormOpen(false);
      await loadData(true);
    } catch (err) {
      setFormError(getFriendlyFirestoreError(err));
    } finally {
      setSavingForm(false);
    }
  };

  const handleDeleteEntry = (entry) => {
    Alert.alert(
      'Delete Entry',
      `Delete ${entry.productName} (${formatIndianDateReadable(entry.date)} · ${formatINR(entry.totalAmountPaise)})? Date card aur monthly bill update ho jayega.`,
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
                'Entry deleted! Date card, sticky total, aur monthly bill update ho gaye.'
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
    if (pickerTarget === 'from') setDraftFromDate(isoDate);
    else if (pickerTarget === 'to') setDraftToDate(isoDate);
  };

  if (loading && !refreshing) {
    return <LoadingView message="Loading delivery history..." />;
  }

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
        {/* Customer Name + Easy Entry Form Button */}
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
            onPress={() => openEasyForm('other', '')}
            style={styles.addHeaderBtn}
          >
            <Ionicons name="add" size={16} color={COLORS.white} />
            <Text style={styles.addHeaderBtnText}>Entry</Text>
          </Pressable>
        </View>

        {/* From–To Date Filter Card */}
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
            />
          </Card>
        ) : (
          dateGroups.map((dayGroup) => (
            <DailyDeliveryCard
              key={dayGroup.date}
              dayGroup={dayGroup}
              catalogProducts={catalogProducts}
              onEditEntry={openEditEntry}
              onDeleteEntry={handleDeleteEntry}
              onAddForDate={(dateStr) => openEasyForm('other', dateStr)}
            />
          ))
        )}
      </ScrollView>

      {/* Non-scrolling Sticky Bottom Total Card */}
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

      {/* Calendar Modal for From / To Filter */}
      <CalendarModal
        visible={Boolean(pickerTarget)}
        selectedDate={pickerTarget === 'from' ? draftFromDate : draftToDate}
        onSelectDate={handleCalendarSelect}
        onClose={() => setPickerTarget(null)}
        title={pickerTarget === 'from' ? 'Select From Date' : 'Select To Date'}
      />

      {/* Easy Form Modal: Tab 1 = Doodh (Subah/Shaam synced with Home), Tab 2 = Other Products */}
      <Modal
        visible={formOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFormOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {displayName || 'Customer'} · Entry Form
              </Text>
              <Pressable onPress={() => setFormOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            {/* Clean 2-Tab Switcher (locked while editing an existing extra product entry) */}
            {!editingOtherEntry ? (
              <View style={styles.formTabRow}>
                <Pressable
                  onPress={() => {
                    setFormError('');
                    setFormTab('milk');
                  }}
                  style={[
                    styles.formTabBtn,
                    formTab === 'milk' && styles.formTabBtnActive,
                  ]}
                >
                  <Ionicons
                    name="water-outline"
                    size={16}
                    color={
                      formTab === 'milk' ? COLORS.white : COLORS.textSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.formTabText,
                      formTab === 'milk' && styles.formTabTextActive,
                    ]}
                  >
                    Doodh (Subah / Shaam)
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setFormError('');
                    setFormTab('other');
                  }}
                  style={[
                    styles.formTabBtn,
                    formTab === 'other' && styles.formTabBtnActive,
                  ]}
                >
                  <Ionicons
                    name="cube-outline"
                    size={16}
                    color={
                      formTab === 'other' ? COLORS.white : COLORS.textSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.formTabText,
                      formTab === 'other' && styles.formTabTextActive,
                    ]}
                  >
                    Other Products
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <ScrollView keyboardShouldPersistTaps="handled">
              {formError ? (
                <StateBanner
                  type="error"
                  message={formError}
                  style={{ marginBottom: SPACING.md }}
                />
              ) : null}

              <CalendarDatePicker
                label="Date"
                title="Select Delivery Date"
                value={formDate}
                onChange={handleFormDateChange}
              />

              {formTab === 'milk' ? (
                <>
                  <Text style={styles.syncNote}>
                    Yeh Subah / Shaam doodh entry main Admin Home page ke saath
                    direct synced hai (ek hi record update hoga).
                  </Text>

                  <View style={styles.milkDualRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.label}>Subah (L)</Text>
                      <TextInput
                        style={[
                          styles.milkInput,
                          milkExistingOnFormDate.subahText &&
                            styles.milkInputSaved,
                        ]}
                        value={milkSubahQty}
                        onChangeText={setMilkSubahQty}
                        placeholder="e.g. 1"
                        placeholderTextColor={COLORS.placeholder}
                        keyboardType="decimal-pad"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.label}>Shaam (L)</Text>
                      <TextInput
                        style={[
                          styles.milkInput,
                          milkExistingOnFormDate.shaamText &&
                            styles.milkInputSaved,
                        ]}
                        value={milkShaamQty}
                        onChangeText={setMilkShaamQty}
                        placeholder="e.g. 1.5"
                        placeholderTextColor={COLORS.placeholder}
                        keyboardType="decimal-pad"
                      />
                    </View>
                  </View>

                  <View style={styles.rateSummaryBox}>
                    <Text style={styles.rateSummaryLabel}>
                      Lagu Doodh Rate ({formatIndianDateReadable(formDate)})
                    </Text>
                    <Text
                      style={[
                        styles.rateSummaryValue,
                        !milkRateForFormDate && { color: COLORS.error },
                      ]}
                    >
                      {milkRateForFormDate
                        ? `${formatINR(milkRateForFormDate.ratePaise)}/L`
                        : 'No rate set'}
                    </Text>
                  </View>

                  <PrimaryButton
                    title="Save / Update Doodh"
                    onPress={handleSaveMilkForm}
                    loading={savingForm}
                  />
                </>
              ) : (
                <>
                  {!editingOtherEntry ? (
                    eligibleOthersForFormDate.length === 0 ? (
                      <StateBanner
                        type="info"
                        message={`Is customer ke liye ${formatIndianDateReadable(formDate)} par koi extra product (Dahi / Chhaach / Ghee / Custom) assigned nahi hai. Pehle Customer Detail se product assign karein.`}
                        style={{ marginBottom: SPACING.md }}
                      />
                    ) : (
                      <>
                        <Text style={styles.label}>Product</Text>
                        <View style={styles.chipRow}>
                          {eligibleOthersForFormDate.map((prod) => {
                            const active = otherProductKey === prod.key;
                            return (
                              <Pressable
                                key={prod.key}
                                onPress={() => {
                                  setOtherProductKey(prod.key);
                                  setOtherQty(
                                    String(prod.quickQuantities?.[0] || 1)
                                  );
                                }}
                                style={[
                                  styles.chip,
                                  active && styles.chipActive,
                                ]}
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
                    )
                  ) : (
                    <Text style={styles.editMeta}>
                      Product: {editingOtherEntry.productName} · Saved rate{' '}
                      {formatINR(editingOtherEntry.unitRatePaise)}/
                      {formatUnitShort(editingOtherEntry.unit)} (preserved)
                    </Text>
                  )}

                  <Text style={styles.label}>
                    Quantity (
                    {formatUnitShort(
                      otherActiveRate?.unit || otherProductObj.defaultUnit
                    )}
                    )
                  </Text>
                  <View style={styles.qtyRow}>
                    {(otherProductObj.quickQuantities || [0.5, 1, 2]).map(
                      (q) => {
                        const active = Number(otherQty) === q;
                        return (
                          <Pressable
                            key={q}
                            onPress={() => setOtherQty(String(q))}
                            style={[
                              styles.qtyBtn,
                              active && styles.qtyBtnActive,
                            ]}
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
                      }
                    )}
                  </View>

                  <InputField
                    label="Manual Quantity"
                    value={otherQty}
                    onChangeText={setOtherQty}
                    keyboardType="decimal-pad"
                  />

                  <InputField
                    label="Note (Optional)"
                    value={otherNote}
                    onChangeText={setOtherNote}
                    placeholder="e.g. Fresh curd / extra order"
                    autoCapitalize="sentences"
                  />

                  <View style={styles.rateSummaryBox}>
                    <View>
                      <Text style={styles.rateSummaryLabel}>Lagu Rate</Text>
                      <Text style={styles.rateSummaryValue}>
                        {otherActiveRate
                          ? `${formatINR(otherActiveRate.ratePaise)}/${formatUnitShort(otherActiveRate.unit)}`
                          : 'Not active'}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.rateSummaryLabel}>Total Amount</Text>
                      <Text style={styles.totalPreviewValue}>
                        {formatINR(otherPreviewPaise)}
                      </Text>
                    </View>
                  </View>

                  <PrimaryButton
                    title={
                      editingOtherEntry
                        ? `Update Product · ${formatINR(otherPreviewPaise)}`
                        : `Save Product · ${formatINR(otherPreviewPaise)}`
                    }
                    onPress={handleSaveOtherForm}
                    loading={savingForm}
                    disabled={
                      !editingOtherEntry &&
                      (eligibleOthersForFormDate.length === 0 ||
                        !otherActiveRate)
                    }
                  />
                </>
              )}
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
    paddingHorizontal: SPACING.md + 2,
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
    maxHeight: '92%',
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
  formTabRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  formTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  formTabBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  formTabText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  formTabTextActive: {
    color: COLORS.white,
  },
  syncNote: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    lineHeight: 17,
    marginBottom: SPACING.md,
  },
  milkDualRow: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  milkInput: {
    height: 48,
    borderWidth: 1.25,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    textAlign: 'center',
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  milkInputSaved: {
    backgroundColor: COLORS.successBackground,
    borderColor: COLORS.successBorder,
    color: COLORS.success,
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
