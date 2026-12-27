import { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Card from '../../components/Card';
import DeliveryRow from '../../components/DeliveryRow';
import EmptyState from '../../components/EmptyState';
import LoadingView from '../../components/LoadingView';
import MonthNavigator from '../../components/MonthNavigator';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import {
  getFriendlyFirestoreError,
  listDeliveriesForCustomerMonth,
} from '../../services/dairyService';
import { getCurrentBillingMonth } from '../../utils/date';
import { formatINR } from '../../utils/money';

export default function CustomerDeliveriesScreen() {
  const { customerId } = useAuth();
  const [billingMonth, setBillingMonth] = useState(getCurrentBillingMonth());
  const [categoryFilter, setCategoryFilter] = useState('all'); // 'all' | 'milk' | 'extra'
  const [shiftFilter, setShiftFilter] = useState('all'); // 'all' | 'subah' | 'shaam'

  const [entries, setEntries] = useState([]);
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
        const list = await listDeliveriesForCustomerMonth(
          customerId,
          billingMonth
        );
        setEntries(list);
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

  const filteredEntries = useMemo(() => {
    return entries.filter((entry) => {
      if (categoryFilter === 'milk' && entry.category !== 'milk') return false;
      if (categoryFilter === 'extra' && entry.category !== 'extra') return false;
      if (shiftFilter !== 'all' && entry.shift !== shiftFilter) return false;
      return true;
    });
  }, [entries, categoryFilter, shiftFilter]);

  const filteredTotalPaise = useMemo(
    () =>
      filteredEntries.reduce(
        (sum, item) => sum + Math.round(Number(item.totalAmountPaise) || 0),
        0
      ),
    [filteredEntries]
  );

  if (loading && !refreshing) {
    return <LoadingView message="Loading deliveries..." />;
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

      <View style={styles.filterRow}>
        {[
          { key: 'all', label: 'All Items' },
          { key: 'milk', label: 'Doodh' },
          { key: 'extra', label: 'Extra Sales' },
        ].map((item) => {
          const active = categoryFilter === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setCategoryFilter(item.key)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text
                style={[styles.chipText, active && styles.chipTextActive]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.filterRow}>
        {[
          { key: 'all', label: 'All Shifts' },
          { key: 'subah', label: 'Subah' },
          { key: 'shaam', label: 'Shaam' },
        ].map((item) => {
          const active = shiftFilter === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setShiftFilter(item.key)}
              style={[styles.chip, active && styles.chipActiveAlt]}
            >
              <Text
                style={[styles.chipText, active && styles.chipTextActive]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {error ? (
        <StateBanner
          type="error"
          message={error}
          actionLabel="Retry"
          onAction={() => loadData(false)}
          style={styles.gap}
        />
      ) : null}

      <View style={styles.summaryStrip}>
        <Text style={styles.summaryLabel}>
          {filteredEntries.length}{' '}
          {filteredEntries.length === 1 ? 'entry' : 'entries'}
        </Text>
        <Text style={styles.summaryAmount}>
          Total: {formatINR(filteredTotalPaise)}
        </Text>
      </View>

      {filteredEntries.length === 0 ? (
        <Card>
          <EmptyState
            icon="water-outline"
            title="No deliveries match your filter"
            message="Switch the month or clear filters to see your full delivery record."
          />
        </Card>
      ) : (
        filteredEntries.map((entry) => (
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
  filterRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.sm + 2,
  },
  chip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    borderRadius: RADII.full,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  chipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipActiveAlt: {
    backgroundColor: COLORS.textPrimary,
    borderColor: COLORS.textPrimary,
  },
  chipText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  chipTextActive: {
    color: COLORS.white,
  },
  gap: {
    marginTop: SPACING.md,
  },
  summaryStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.base,
    marginBottom: SPACING.sm,
  },
  summaryLabel: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  summaryAmount: {
    fontSize: FONT_SIZES.md,
    color: COLORS.primary,
    fontWeight: '700',
  },
});
