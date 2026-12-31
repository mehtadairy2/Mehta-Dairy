import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import BillBreakdownCard from '../../components/BillBreakdownCard';
import Card from '../../components/Card';
import LoadingView from '../../components/LoadingView';
import MonthNavigator from '../../components/MonthNavigator';
import MonthlyBillDescriptionCard from '../../components/MonthlyBillDescriptionCard';
import PaymentRow from '../../components/PaymentRow';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { COLORS, FONT_SIZES, SPACING } from '../../constants/theme';
import {
  getCustomerBillWithCarryForward,
  getFriendlyFirestoreError,
} from '../../services/dairyService';
import {
  formatBillingMonthLabel,
  getCurrentBillingMonth,
} from '../../utils/date';

export default function CustomerBillsScreen() {
  const { customerId, profile } = useAuth();
  const [billingMonth, setBillingMonth] = useState(getCurrentBillingMonth());
  const [details, setDetails] = useState({
    deliveries: [],
    payments: [],
    otherMonthPaymentsMadeInMonth: [],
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
  const [error, setError] = useState('');

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (!customerId) {
        setError('Customer account is not linked yet.');
        setLoading(false);
        return;
      }

      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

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
        setRefreshing(false);
      }
    },
    [customerId, billingMonth]
  );

  useFocusEffect(
    useCallback(() => {
      loadData(false);
    }, [loadData])
  );

  if (loading && !refreshing) {
    return <LoadingView message="Loading monthly bill..." />;
  }

  return (
    <ScrollView
      style={styles.root}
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

      {error ? (
        <StateBanner
          type="error"
          message={error}
          actionLabel="Retry"
          onAction={() => loadData(false)}
          style={styles.gapTop}
        />
      ) : null}

      <View style={styles.gapTop}>
        <BillBreakdownCard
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
      </View>

      <Text style={styles.sectionTitle}>Bill Description</Text>
      <View style={styles.gap}>
        <MonthlyBillDescriptionCard
          customerName={profile?.displayName || ''}
          billingMonth={billingMonth}
          deliveries={details.deliveries}
          paidAmountPaise={details.summary.paidAmountPaise}
          previousNetBalancePaise={
            details.carryForward?.previousNetBalancePaise || 0
          }
          totalDuePaise={details.carryForward?.totalDuePaise}
        />
      </View>

      <Text style={styles.sectionTitle}>
        Payments Applied to {formatBillingMonthLabel(billingMonth)} (
        {details.payments.length})
      </Text>
      {details.payments.length === 0 ? (
        <Card style={styles.gap}>
          <Text style={styles.emptyText}>
            No payments applied to {formatBillingMonthLabel(billingMonth)} bill
            yet.
          </Text>
        </Card>
      ) : (
        <View style={styles.gap}>
          {details.payments.map((payment) => (
            <PaymentRow key={payment.id} payment={payment} />
          ))}
        </View>
      )}

      {(details.otherMonthPaymentsMadeInMonth || []).length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>
            Paid in {formatBillingMonthLabel(billingMonth)} for Other Months (
            {details.otherMonthPaymentsMadeInMonth.length})
          </Text>
          {details.otherMonthPaymentsMadeInMonth.map((payment) => (
            <PaymentRow key={payment.id} payment={payment} isExternalMonth />
          ))}
        </>
      ) : null}
    </ScrollView>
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
  gap: {
    marginBottom: SPACING.base,
  },
  sectionTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: SPACING.base,
    marginBottom: SPACING.sm,
  },
  emptyText: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingVertical: SPACING.sm,
  },
});
