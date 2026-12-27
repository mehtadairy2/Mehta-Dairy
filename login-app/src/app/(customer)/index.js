import { useCallback, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import BillBreakdownCard from '../../components/BillBreakdownCard';
import Card from '../../components/Card';
import DeliveryRow from '../../components/DeliveryRow';
import EmptyState from '../../components/EmptyState';
import LoadingView from '../../components/LoadingView';
import PaymentRow from '../../components/PaymentRow';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { COLORS, FONT_SIZES, SPACING } from '../../constants/theme';
import {
  getCustomerById,
  getCustomerMonthlyDetails,
  getFriendlyFirestoreError,
} from '../../services/dairyService';
import { getCurrentBillingMonth } from '../../utils/date';

export default function CustomerHomeScreen() {
  const router = useRouter();
  const { customerId, profile } = useAuth();
  const currentMonth = getCurrentBillingMonth();

  const [customer, setCustomer] = useState(null);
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
        const [custData, monthData] = await Promise.all([
          getCustomerById(customerId),
          getCustomerMonthlyDetails(customerId, currentMonth),
        ]);
        setCustomer(custData);
        setDetails(monthData);
      } catch (err) {
        setError(getFriendlyFirestoreError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [customerId, currentMonth]
  );

  useFocusEffect(
    useCallback(() => {
      loadData(false);
    }, [loadData])
  );

  if (loading && !refreshing) {
    return <LoadingView message="Loading your account..." />;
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
      <Text style={styles.greeting}>
        Namaste, {customer?.name || profile?.displayName || 'Customer'}!
      </Text>

      {error ? (
        <StateBanner
          type="error"
          message={error}
          actionLabel="Retry"
          onAction={() => loadData(false)}
          style={styles.gap}
        />
      ) : null}

      <View style={styles.gap}>
        <BillBreakdownCard
          billingMonth={currentMonth}
          totalAmountPaise={details.summary.totalAmountPaise}
          paidAmountPaise={details.summary.paidAmountPaise}
          balanceAmountPaise={details.summary.balanceAmountPaise}
          milkLitres={details.summary.milkLitres}
          deliveryCount={details.summary.deliveryCount}
          paymentCount={details.summary.paymentCount}
        />
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent Deliveries</Text>
        <Pressable onPress={() => router.push('/(customer)/deliveries')}>
          <Text style={styles.link}>View All</Text>
        </Pressable>
      </View>

      {details.deliveries.length === 0 ? (
        <Card style={styles.gap}>
          <EmptyState
            icon="water-outline"
            title="No deliveries this month yet"
            message="Your Subah and Shaam milk deliveries and extra sales will appear here."
          />
        </Card>
      ) : (
        <View style={styles.gap}>
          {details.deliveries.slice(0, 4).map((entry) => (
            <DeliveryRow key={entry.id} entry={entry} showDate />
          ))}
        </View>
      )}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent Payments</Text>
        <Pressable onPress={() => router.push('/(customer)/bills')}>
          <Text style={styles.link}>View Bill</Text>
        </Pressable>
      </View>

      {details.payments.length === 0 ? (
        <Card>
          <Text style={styles.emptySmall}>
            No payments recorded for this month yet.
          </Text>
        </Card>
      ) : (
        details.payments.slice(0, 3).map((payment) => (
          <PaymentRow key={payment.id} payment={payment} />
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
  greeting: {
    fontSize: FONT_SIZES.xl,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.md,
  },
  gap: {
    marginBottom: SPACING.base,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  sectionTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  link: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.primary,
  },
  emptySmall: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingVertical: SPACING.sm,
  },
});
