import { useCallback, useMemo, useState } from 'react';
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
import BillBreakdownCard from '../../components/BillBreakdownCard';
import CalendarDatePicker from '../../components/CalendarDatePicker';
import Card from '../../components/Card';
import EmptyState from '../../components/EmptyState';
import InputField from '../../components/InputField';
import LoadingView from '../../components/LoadingView';
import MonthNavigator from '../../components/MonthNavigator';
import MonthlyBillDescriptionCard from '../../components/MonthlyBillDescriptionCard';
import PaymentRow from '../../components/PaymentRow';
import PrimaryButton from '../../components/PrimaryButton';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { PAYMENT_METHODS } from '../../constants/products';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import {
  deletePayment,
  getCustomerBillWithCarryForward,
  getFriendlyFirestoreError,
  listCustomers,
  reconcileMonthlyBill,
  recordPayment,
} from '../../services/dairyService';
import {
  formatBillingMonthLabel,
  getCurrentBillingMonth,
  getTodayISODate,
  isValidISODate,
} from '../../utils/date';
import { createOperationId } from '../../utils/id';
import { formatINR, rupeesToPaise } from '../../utils/money';

export default function AdminBillsScreen() {
  const { user } = useAuth();
  const params = useLocalSearchParams();

  const [billingMonth, setBillingMonth] = useState(getCurrentBillingMonth());
  const [customers, setCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [details, setDetails] = useState({
    deliveries: [],
    payments: [],
    summary: {
      totalAmountPaise: 0,
      paidAmountPaise: 0,
      balanceAmountPaise: 0,
      deliveryCount: 0,
      paymentCount: 0,
      milkLitres: 0,
    },
    carryForward: {
      previousUnpaidMonths: [],
      previousNonZeroMonths: [],
      previousUnpaidBalancePaise: 0,
      previousAdvancePaise: 0,
      previousNetBalancePaise: 0,
      currentMonthTotalPaise: 0,
      currentMonthPaidPaise: 0,
      currentMonthBalancePaise: 0,
      totalDuePaise: 0,
    },
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Record Payment Modal State
  const [paymentModal, setPaymentModal] = useState(false);
  const [paymentTargetMonth, setPaymentTargetMonth] = useState(
    getCurrentBillingMonth()
  );
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(getTodayISODate());
  const [payMethod, setPayMethod] = useState('cash');
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState('');
  const [pendingPayOpId, setPendingPayOpId] = useState(() =>
    createOperationId('pay')
  );
  const [savingPay, setSavingPay] = useState(false);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const customerList = await listCustomers({ includeInactive: true });
        setCustomers(customerList);

        const paramCustId =
          typeof params?.customerId === 'string' ? params.customerId : '';

        let nextCustId = selectedCustomerId;
        if (paramCustId && customerList.some((c) => c.id === paramCustId)) {
          nextCustId = paramCustId;
        } else if (
          !nextCustId ||
          !customerList.some((c) => c.id === nextCustId)
        ) {
          nextCustId = customerList[0]?.id || '';
        }

        setSelectedCustomerId(nextCustId);

        if (nextCustId) {
          const monthData = await getCustomerBillWithCarryForward(
            nextCustId,
            billingMonth
          );
          setDetails(monthData);
        } else {
          setDetails({
            deliveries: [],
            payments: [],
            summary: {
              totalAmountPaise: 0,
              paidAmountPaise: 0,
              balanceAmountPaise: 0,
              deliveryCount: 0,
              paymentCount: 0,
              milkLitres: 0,
            },
            carryForward: {
              previousUnpaidMonths: [],
              previousNonZeroMonths: [],
              previousUnpaidBalancePaise: 0,
              previousAdvancePaise: 0,
              previousNetBalancePaise: 0,
              currentMonthTotalPaise: 0,
              currentMonthPaidPaise: 0,
              currentMonthBalancePaise: 0,
              totalDuePaise: 0,
            },
          });
        }
      } catch (err) {
        setError(getFriendlyFirestoreError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [billingMonth, params?.customerId, selectedCustomerId]
  );

  useFocusEffect(
    useCallback(() => {
      loadData(false);
    }, [loadData])
  );

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const handleSelectCustomer = async (customerId) => {
    setSelectedCustomerId(customerId);
    setSuccessMsg('');
    setError('');
    setLoading(true);
    try {
      const monthData = await getCustomerBillWithCarryForward(
        customerId,
        billingMonth
      );
      setDetails(monthData);
    } catch (err) {
      setError(getFriendlyFirestoreError(err));
    } finally {
      setLoading(false);
    }
  };

  const openPaymentModal = () => {
    setPaymentTargetMonth(billingMonth);
    setPayAmount('');
    setPayDate(getTodayISODate());
    setPayMethod('cash');
    setPayRef('');
    setPayNote('');
    setPayError('');
    setPendingPayOpId(createOperationId('pay'));
    setPaymentModal(true);
  };

  const handleSavePayment = async () => {
    setPayError('');
    const amtPaise = rupeesToPaise(payAmount);
    if (!Number.isInteger(amtPaise) || amtPaise <= 0) {
      setPayError('Enter a valid payment amount greater than ₹0.');
      return;
    }
    if (!isValidISODate(payDate)) {
      setPayError('Please select a valid payment date.');
      return;
    }

    setSavingPay(true);
    try {
      const targetMonth = paymentTargetMonth || billingMonth;
      const result = await recordPayment({
        operationId: pendingPayOpId,
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        billingMonth: targetMonth,
        date: payDate,
        amountPaise: amtPaise,
        method: payMethod,
        reference: payRef,
        note: payNote,
        adminUid: user?.uid || '',
      });

      setPaymentModal(false);
      setPendingPayOpId(createOperationId('pay'));
      setSuccessMsg(
        result.duplicate
          ? 'Payment was already recorded (duplicate prevented).'
          : `${formatINR(amtPaise)} jama against ${formatBillingMonthLabel(targetMonth)} bill!`
      );
      await loadData(true);
    } catch (err) {
      setPayError(getFriendlyFirestoreError(err));
    } finally {
      setSavingPay(false);
    }
  };

  const handleDeletePayment = (payment) => {
    Alert.alert(
      'Delete Payment',
      `Remove payment of ${formatINR(payment.amountPaise)} from ${formatBillingMonthLabel(payment.billingMonth)} bill?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setError('');
            setSuccessMsg('');
            try {
              await deletePayment(payment.id);
              setSuccessMsg('Payment removed and balance updated.');
              await loadData(true);
            } catch (err) {
              setError(getFriendlyFirestoreError(err));
            }
          },
        },
      ]
    );
  };

  const handleReconcile = async () => {
    if (!selectedCustomer) return;
    setReconciling(true);
    setError('');
    setSuccessMsg('');
    try {
      await reconcileMonthlyBill(
        selectedCustomer.id,
        selectedCustomer.name,
        billingMonth
      );
      const refreshed = await getCustomerBillWithCarryForward(
        selectedCustomer.id,
        billingMonth
      );
      setDetails(refreshed);
      setSuccessMsg(
        `${formatBillingMonthLabel(billingMonth)} bill summary synced with exact entries & payments.`
      );
    } catch (err) {
      setError(getFriendlyFirestoreError(err));
    } finally {
      setReconciling(false);
    }
  };

  if (loading && !refreshing) {
    return <LoadingView message="Loading monthly bill..." />;
  }

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadData(true)}
            colors={[COLORS.primary]}
          />
        }
      >
        <MonthNavigator billingMonth={billingMonth} onChange={setBillingMonth} />

        {customers.length > 0 ? (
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
                  onPress={() => handleSelectCustomer(cust.id)}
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
        ) : null}

        {error ? (
          <StateBanner
            type="error"
            message={error}
            actionLabel="Retry"
            onAction={() => loadData(false)}
            style={styles.gap}
          />
        ) : null}
        {successMsg ? (
          <StateBanner type="success" message={successMsg} style={styles.gap} />
        ) : null}

        {!selectedCustomer ? (
          <Card style={styles.gapTop}>
            <EmptyState
              icon="receipt-outline"
              title="No customers yet"
              message="Add a customer first to view their monthly bill and record payments."
            />
          </Card>
        ) : (
          <>
            <BillBreakdownCard
              customerName={selectedCustomer.name}
              billingMonth={billingMonth}
              totalAmountPaise={details.summary.totalAmountPaise}
              paidAmountPaise={details.summary.paidAmountPaise}
              balanceAmountPaise={details.summary.balanceAmountPaise}
              previousBalancePaise={
                details.carryForward?.previousNetBalancePaise || 0
              }
              showPreviousColumn
              milkLitres={details.summary.milkLitres}
              deliveryCount={details.summary.deliveryCount}
              paymentCount={details.summary.paymentCount}
            />

            <View style={styles.actionRow}>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title="Payment Jama Karo"
                  onPress={openPaymentModal}
                />
              </View>
              <Pressable
                onPress={handleReconcile}
                disabled={reconciling}
                style={styles.syncBtn}
                accessibilityLabel="Recalculate bill summary"
              >
                <Ionicons
                  name="refresh-outline"
                  size={20}
                  color={COLORS.primary}
                />
              </Pressable>
            </View>

            {/* Monthly Bill Description (Previous Net + Milk + Products + Total Due) */}
            <Text style={styles.sectionTitle}>Bill Description</Text>
            <View style={styles.gap}>
              <MonthlyBillDescriptionCard
                billingMonth={billingMonth}
                deliveries={details.deliveries}
                paidAmountPaise={details.summary.paidAmountPaise}
                previousNetBalancePaise={
                  details.carryForward?.previousNetBalancePaise || 0
                }
                previousNonZeroMonths={
                  details.carryForward?.previousNonZeroMonths || []
                }
                totalDuePaise={details.carryForward?.totalDuePaise}
              />
            </View>

            {/* Payments History */}
            <Text style={styles.sectionTitle}>
              Payments ({details.payments.length})
            </Text>
            {details.payments.length === 0 ? (
              <Card>
                <Text style={styles.emptySmallText}>
                  No payments recorded against{' '}
                  {formatBillingMonthLabel(billingMonth)} bill yet.
                </Text>
              </Card>
            ) : (
              details.payments.map((payment) => (
                <PaymentRow
                  key={payment.id}
                  payment={payment}
                  onDelete={handleDeletePayment}
                />
              ))
            )}
          </>
        )}
      </ScrollView>

      {/* Record Payment Modal */}
      <Modal
        visible={paymentModal}
        transparent
        animationType="slide"
        onRequestClose={() => setPaymentModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Payment Jama Karo</Text>
              <Pressable onPress={() => setPaymentModal(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled">
              {payError ? (
                <StateBanner
                  type="error"
                  message={payError}
                  style={{ marginBottom: SPACING.md }}
                />
              ) : null}

              <Text style={styles.label}>Kis mahine ke bill mein jama?</Text>
              <View style={styles.targetMonthRow}>
                {[
                  {
                    billingMonth,
                    label: `${formatBillingMonthLabel(billingMonth)} (Current)`,
                  },
                  ...(details.carryForward?.previousUnpaidMonths || []).map(
                    (item) => ({
                      billingMonth: item.billingMonth,
                      label: `${formatBillingMonthLabel(item.billingMonth)} · Baaki ${formatINR(item.balanceAmountPaise)}`,
                    })
                  ),
                ].map((opt) => {
                  const active = paymentTargetMonth === opt.billingMonth;
                  return (
                    <Pressable
                      key={opt.billingMonth}
                      onPress={() => setPaymentTargetMonth(opt.billingMonth)}
                      style={[
                        styles.targetMonthChip,
                        active && styles.targetMonthChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.targetMonthText,
                          active && styles.targetMonthTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <StateBanner
                type="info"
                message={`This payment will be deducted ONLY from ${selectedCustomer?.name}'s ${formatBillingMonthLabel(paymentTargetMonth)} bill (will not be double-counted in another month).`}
                style={{ marginBottom: SPACING.md }}
              />

              <InputField
                label="Amount (₹)"
                value={payAmount}
                onChangeText={setPayAmount}
                placeholder="e.g. 500"
                keyboardType="decimal-pad"
                leftIcon="cash-outline"
              />

              <CalendarDatePicker
                label="Payment Date"
                title="Select Payment Date"
                value={payDate}
                onChange={setPayDate}
              />

              <Text style={styles.label}>Payment Method</Text>
              <View style={styles.methodRow}>
                {PAYMENT_METHODS.map((item) => {
                  const active = payMethod === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => setPayMethod(item.key)}
                      style={[
                        styles.methodBtn,
                        active && styles.methodBtnActive,
                      ]}
                    >
                      <Ionicons
                        name={item.icon}
                        size={16}
                        color={active ? COLORS.white : COLORS.textSecondary}
                      />
                      <Text
                        style={[
                          styles.methodBtnText,
                          active && styles.methodBtnTextActive,
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <InputField
                label="Transaction Reference (Optional)"
                value={payRef}
                onChangeText={setPayRef}
                placeholder="e.g. UPI ref / receipt no."
                leftIcon="receipt-outline"
              />

              <InputField
                label="Note (Optional)"
                value={payNote}
                onChangeText={setPayNote}
                placeholder="e.g. Cash received at morning delivery"
                leftIcon="document-text-outline"
                autoCapitalize="sentences"
              />

              <PrimaryButton
                title="Save Payment"
                onPress={handleSavePayment}
                loading={savingPay}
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
    paddingBottom: SPACING.xxl,
  },
  chipScroll: {
    gap: SPACING.sm,
    paddingVertical: SPACING.md,
  },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.full,
    backgroundColor: COLORS.white,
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
  gap: {
    marginBottom: SPACING.base,
  },
  gapTop: {
    marginTop: SPACING.md,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginVertical: SPACING.base,
  },
  syncBtn: {
    width: 52,
    height: 52,
    borderRadius: RADII.md,
    backgroundColor: COLORS.white,
    borderWidth: 1.25,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  emptySmallText: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingVertical: SPACING.sm,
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
  label: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs + 2,
  },
  methodRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  methodBtn: {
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
  methodBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  methodBtnText: {
    fontSize: FONT_SIZES.xs,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  methodBtnTextActive: {
    color: COLORS.white,
  },
  targetMonthRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  targetMonthChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 3,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  targetMonthChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  targetMonthText: {
    fontSize: FONT_SIZES.xs,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  targetMonthTextActive: {
    color: COLORS.white,
  },
});
