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
import { Ionicons } from '@expo/vector-icons';
import BillBreakdownCard from '../../components/BillBreakdownCard';
import LoadingView from '../../components/LoadingView';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import {
  getCustomerBillWithCarryForward,
  getCustomerById,
  getFriendlyFirestoreError,
} from '../../services/dairyService';
import { getCurrentBillingMonth } from '../../utils/date';

export default function CustomerHomeScreen() {
  const router = useRouter();
  const { customerId, profile } = useAuth();
  const currentMonth = getCurrentBillingMonth();

  const [customer, setCustomer] = useState(null);
  const [summary, setSummary] = useState({
    totalAmountPaise: 0,
    paidAmountPaise: 0,
    balanceAmountPaise: 0,
    deliveryCount: 0,
    paymentCount: 0,
    milkLitres: 0,
  });
  const [previousBalancePaise, setPreviousBalancePaise] = useState(0);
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
          getCustomerBillWithCarryForward(customerId, currentMonth),
        ]);
        setCustomer(custData);
        setSummary(monthData.summary);
        setPreviousBalancePaise(
          monthData.carryForward?.previousNetBalancePaise || 0
        );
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
          totalAmountPaise={summary.totalAmountPaise}
          paidAmountPaise={summary.paidAmountPaise}
          balanceAmountPaise={summary.balanceAmountPaise}
          previousBalancePaise={previousBalancePaise}
          showPreviousColumn
          milkLitres={summary.milkLitres}
          deliveryCount={summary.deliveryCount}
          paymentCount={summary.paymentCount}
        />
      </View>

      <View style={styles.navGrid}>
        <Pressable
          onPress={() => router.push('/(customer)/deliveries')}
          style={({ pressed }) => [styles.navCard, pressed && styles.pressed]}
        >
          <View style={styles.iconCircle}>
            <Ionicons name="water-outline" size={22} color={COLORS.primary} />
          </View>
          <Text style={styles.navTitle}>Meri Deliveries</Text>
          <Text style={styles.navSub}>Daily Subah & Shaam record</Text>
        </Pressable>

        <Pressable
          onPress={() => router.push('/(customer)/bills')}
          style={({ pressed }) => [styles.navCard, pressed && styles.pressed]}
        >
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: COLORS.successBackground },
            ]}
          >
            <Ionicons name="receipt-outline" size={22} color={COLORS.success} />
          </View>
          <Text style={styles.navTitle}>Monthly Bill</Text>
          <Text style={styles.navSub}>Total, Jama & Payments</Text>
        </Pressable>
      </View>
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
  navGrid: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  navCard: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.lg,
    padding: SPACING.base,
    alignItems: 'center',
  },
  pressed: {
    backgroundColor: COLORS.primaryLight,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  navTitle: {
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'center',
    marginBottom: 2,
  },
  navSub: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
});
