import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import BillBreakdownCard from '../../components/BillBreakdownCard';
import Card from '../../components/Card';
import DeliveryRow from '../../components/DeliveryRow';
import LoadingView from '../../components/LoadingView';
import MonthNavigator from '../../components/MonthNavigator';
import PaymentRow from '../../components/PaymentRow';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { COLORS, FONT_SIZES, SPACING } from '../../constants/theme';
import {
  getCustomerMonthlyDetails,
  getFriendlyFirestoreError,
} from '../../services/dairyService';
import {
  formatBillingMonthLabel,
  getCurrentBillingMonth,
} from '../../utils/date';

export default function CustomerBillsScreen() {
  const { customerId } = useAuth();
  const [billingMonth, setBillingMonth] = useState(getCurrentBillingMonth());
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
        const monthData = await getCustomerMonthlyDetails(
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
          milkLitres={details.summary.milkLitres}
          deliveryCount={details.summary.deliveryCount}
          paymentCount={details.summary.paymentCount}
        />
      </View>

      <Text style={styles.sectionTitle}>
        Payment History ({details.payments.length})
      </Text>
      {details.payments.length === 0 ? (
        <Card style={styles.gap}>
          <Text style={styles.emptyText}>
            No payments recorded for {formatBillingMonthLabel(billingMonth)} yet.
          </Text>
        </Card>
      ) : (
        <View style={styles.gap}>
          {details.payments.map((payment) => (
            <PaymentRow key={payment.id} payment={payment} />
          ))}
        </View>
      )}

      <Text style={styles.sectionTitle}>
        Deliveries & Extra Sales ({details.deliveries.length})
      </Text>
      {details.deliveries.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>
            No entries for {formatBillingMonthLabel(billingMonth)}.
          </Text>
        </Card>
      ) : (
        details.deliveries.map((entry) => (
          <DeliveryRow key={entry.id} entry={entry} showDate />
        ))
      )}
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
