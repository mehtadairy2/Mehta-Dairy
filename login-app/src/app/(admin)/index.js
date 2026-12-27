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
import Card from '../../components/Card';
import DeliveryRow from '../../components/DeliveryRow';
import EmptyState from '../../components/EmptyState';
import LoadingView from '../../components/LoadingView';
import StateBanner from '../../components/StateBanner';
import SummaryStatCard from '../../components/SummaryStatCard';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import {
  getFriendlyFirestoreError,
  getMonthlyBillsForMonth,
  listCustomers,
  listDeliveriesByDate,
} from '../../services/dairyService';
import {
  formatBillingMonthLabel,
  formatIndianDateReadable,
  getCurrentBillingMonth,
  getTodayISODate,
} from '../../utils/date';
import { formatINR } from '../../utils/money';

export default function AdminDashboardScreen() {
  const router = useRouter();
  const today = getTodayISODate();
  const currentMonth = getCurrentBillingMonth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [stats, setStats] = useState({
    activeCustomers: 0,
    totalCustomers: 0,
    todayLitres: 0,
    todaySalesPaise: 0,
    todayEntriesCount: 0,
    morningCount: 0,
    eveningCount: 0,
    monthTotalPaise: 0,
    monthPaidPaise: 0,
    monthBalancePaise: 0,
  });
  const [recentDeliveries, setRecentDeliveries] = useState([]);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');

    try {
      const [customers, todayDeliveries, monthlyBills] = await Promise.all([
        listCustomers({ includeInactive: true }),
        listDeliveriesByDate(today),
        getMonthlyBillsForMonth(currentMonth),
      ]);

      let todayLitres = 0;
      let todaySalesPaise = 0;
      let morningCount = 0;
      let eveningCount = 0;

      for (const item of todayDeliveries) {
        todaySalesPaise += Math.round(Number(item.totalAmountPaise) || 0);
        if (item.productKey === 'doodh' && item.unit === 'litre') {
          todayLitres += Number(item.quantity) || 0;
        }
        if (item.shift === 'subah') morningCount += 1;
        if (item.shift === 'shaam') eveningCount += 1;
      }

      let monthTotalPaise = 0;
      let monthPaidPaise = 0;
      for (const bill of monthlyBills) {
        monthTotalPaise += Math.round(Number(bill.totalAmountPaise) || 0);
        monthPaidPaise += Math.round(Number(bill.paidAmountPaise) || 0);
      }

      setStats({
        activeCustomers: customers.filter((c) => c.active).length,
        totalCustomers: customers.length,
        todayLitres: Math.round(todayLitres * 1000) / 1000,
        todaySalesPaise,
        todayEntriesCount: todayDeliveries.length,
        morningCount,
        eveningCount,
        monthTotalPaise,
        monthPaidPaise,
        monthBalancePaise: monthTotalPaise - monthPaidPaise,
      });
      setRecentDeliveries(todayDeliveries.slice(0, 5));
    } catch (err) {
      setError(getFriendlyFirestoreError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [today, currentMonth]);

  useFocusEffect(
    useCallback(() => {
      loadDashboard(false);
    }, [loadDashboard])
  );

  if (loading && !refreshing) {
    return <LoadingView message="Loading dashboard..." />;
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadDashboard(true)}
          colors={[COLORS.primary]}
        />
      }
    >
      <Text style={styles.greeting}>Aaj: {formatIndianDateReadable(today)}</Text>

      {error ? (
        <StateBanner
          type="error"
          message={error}
          actionLabel="Retry"
          onAction={() => loadDashboard(false)}
          style={styles.sectionGap}
        />
      ) : null}

      <View style={styles.statsGrid}>
        <SummaryStatCard
          label="Today's Doodh"
          value={`${stats.todayLitres} L`}
          subtitle={`Subah ${stats.morningCount} · Shaam ${stats.eveningCount}`}
          icon="water-outline"
        />
        <SummaryStatCard
          label="Today's Sales"
          value={formatINR(stats.todaySalesPaise)}
          subtitle={`${stats.todayEntriesCount} entries`}
          icon="cash-outline"
          accentColor={COLORS.success}
          accentBg={COLORS.successBackground}
        />
      </View>

      <Card style={styles.sectionGap}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>
            {formatBillingMonthLabel(currentMonth)} Hisaab
          </Text>
          <Pressable
            onPress={() => router.push('/(admin)/bills')}
            hitSlop={8}
          >
            <Text style={styles.cardLink}>Open Bills →</Text>
          </Pressable>
        </View>
        <View style={styles.monthRow}>
          <View style={styles.monthCol}>
            <Text style={styles.monthLabel}>Total Bill</Text>
            <Text style={styles.monthValue}>
              {formatINR(stats.monthTotalPaise)}
            </Text>
          </View>
          <View style={styles.monthDivider} />
          <View style={styles.monthCol}>
            <Text style={styles.monthLabel}>Jama</Text>
            <Text style={[styles.monthValue, { color: COLORS.success }]}>
              {formatINR(stats.monthPaidPaise)}
            </Text>
          </View>
          <View style={styles.monthDivider} />
          <View style={styles.monthCol}>
            <Text style={styles.monthLabel}>Baaki</Text>
            <Text
              style={[
                styles.monthValue,
                {
                  color:
                    stats.monthBalancePaise > 0
                      ? COLORS.error
                      : COLORS.textPrimary,
                },
              ]}
            >
              {formatINR(stats.monthBalancePaise)}
            </Text>
          </View>
        </View>
      </Card>

      <Text style={styles.sectionTitle}>Quick Actions</Text>
      <View style={styles.quickRow}>
        <Pressable
          onPress={() => router.push('/(admin)/deliveries')}
          style={({ pressed }) => [styles.quickBtn, pressed && styles.pressed]}
        >
          <Ionicons name="add-circle-outline" size={22} color={COLORS.primary} />
          <Text style={styles.quickText}>Add Delivery</Text>
        </Pressable>

        <Pressable
          onPress={() => router.push('/(admin)/bills')}
          style={({ pressed }) => [styles.quickBtn, pressed && styles.pressed]}
        >
          <Ionicons name="wallet-outline" size={22} color={COLORS.success} />
          <Text style={styles.quickText}>Record Payment</Text>
        </Pressable>

        <Pressable
          onPress={() => router.push('/(admin)/customers')}
          style={({ pressed }) => [styles.quickBtn, pressed && styles.pressed]}
        >
          <Ionicons name="person-add-outline" size={22} color={COLORS.eveningText} />
          <Text style={styles.quickText}>
            Customers ({stats.activeCustomers})
          </Text>
        </Pressable>
      </View>

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Aaj ki Entries</Text>
        <Pressable onPress={() => router.push('/(admin)/deliveries')}>
          <Text style={styles.cardLink}>View All</Text>
        </Pressable>
      </View>

      {recentDeliveries.length === 0 ? (
        <Card>
          <EmptyState
            icon="bicycle-outline"
            title="No deliveries recorded today"
            message="Tap Add Delivery to record Subah or Shaam milk and extra product sales."
            actionTitle="Add Delivery"
            onAction={() => router.push('/(admin)/deliveries')}
          />
        </Card>
      ) : (
        recentDeliveries.map((entry) => (
          <DeliveryRow
            key={entry.id}
            entry={entry}
            showCustomer
            showDate={false}
          />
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
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: SPACING.md,
  },
  sectionGap: {
    marginBottom: SPACING.base,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginBottom: SPACING.base,
    flexWrap: 'wrap',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  cardTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  cardLink: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.primary,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    paddingVertical: SPACING.md,
  },
  monthCol: {
    flex: 1,
    alignItems: 'center',
  },
  monthLabel: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    fontWeight: '500',
    marginBottom: 2,
  },
  monthValue: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  monthDivider: {
    width: 1,
    height: 28,
    backgroundColor: COLORS.borderLight,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.base,
    marginBottom: SPACING.sm,
  },
  sectionTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  quickRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  quickBtn: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.md,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.xs,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pressed: {
    backgroundColor: COLORS.primaryLight,
  },
  quickText: {
    fontSize: FONT_SIZES.xs,
    fontWeight: '600',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
});
