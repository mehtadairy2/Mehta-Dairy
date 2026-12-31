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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Card from '../../components/Card';
import DailyDeliveryCard from '../../components/DailyDeliveryCard';
import EmptyState from '../../components/EmptyState';
import LoadingView from '../../components/LoadingView';
import MonthNavigator from '../../components/MonthNavigator';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import {
  formatQuantityWithUnit,
  formatUnitShort,
  getProductByKey,
  mergeProductsCatalog,
} from '../../constants/products';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import {
  getFriendlyFirestoreError,
  listCustomProducts,
  listDeliveriesForCustomerMonth,
} from '../../services/dairyService';
import {
  formatBillingMonthLabel,
  getCurrentBillingMonth,
} from '../../utils/date';
import {
  buildMonthlyProductBreakdown,
  formatINR,
  groupDeliveriesByDate,
} from '../../utils/money';

export default function CustomerDeliveriesScreen() {
  const { customerId } = useAuth();
  const insets = useSafeAreaInsets();
  const [billingMonth, setBillingMonth] = useState(getCurrentBillingMonth());

  const [entries, setEntries] = useState([]);
  const [customProducts, setCustomProducts] = useState([]);
  const [stickyExpanded, setStickyExpanded] = useState(false);
  const [stickyHeight, setStickyHeight] = useState(96);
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
        const [list, customList] = await Promise.all([
          listDeliveriesForCustomerMonth(customerId, billingMonth),
          listCustomProducts({ includeInactive: true }).catch(() => []),
        ]);
        setEntries(list);
        setCustomProducts(customList);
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
      setStickyExpanded(false);
      loadData(false);
    }, [loadData])
  );

  const handleMonthChange = (nextMonth) => {
    setStickyExpanded(false);
    setBillingMonth(nextMonth);
  };

  const catalogProducts = useMemo(
    () => mergeProductsCatalog(customProducts, { includeInactive: true }),
    [customProducts]
  );

  const dateGroups = useMemo(
    () => groupDeliveriesByDate(entries),
    [entries]
  );

  const monthTotals = useMemo(() => {
    const grandTotalPaise = entries.reduce(
      (sum, item) => sum + Math.round(Number(item.totalAmountPaise) || 0),
      0
    );
    const breakdown = buildMonthlyProductBreakdown(entries);
    const items = [...breakdown.milkItems, ...breakdown.otherProductItems];

    return {
      grandTotalPaise,
      items,
      entryCount: entries.length,
    };
  }, [entries]);

  if (loading && !refreshing) {
    return <LoadingView message="Loading deliveries..." />;
  }

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.root}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: stickyHeight + SPACING.lg },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadData(true)}
            colors={[COLORS.primary]}
          />
        }
      >
        <MonthNavigator
          billingMonth={billingMonth}
          onChange={handleMonthChange}
        />

        {error ? (
          <StateBanner
            type="error"
            message={error}
            actionLabel="Retry"
            onAction={() => loadData(false)}
            style={styles.gap}
          />
        ) : null}

        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Daily Records</Text>
          <Text style={styles.sectionCount}>
            {monthTotals.entryCount}{' '}
            {monthTotals.entryCount === 1 ? 'entry' : 'entries'}
          </Text>
        </View>

        {dateGroups.length === 0 ? (
          <Card style={styles.emptyCard}>
            <EmptyState
              icon="calendar-clear-outline"
              title="Is mahine koi delivery nahi"
              message="Doosra mahina dekhne ke liye upar arrows use karein."
            />
          </Card>
        ) : (
          dateGroups.map((dayGroup) => (
            <DailyDeliveryCard
              key={dayGroup.date}
              dayGroup={dayGroup}
              catalogProducts={catalogProducts}
              compact
            />
          ))
        )}
      </ScrollView>

      {/* Floating Modern Bottom Monthly Total Bar */}
      <View
        onLayout={(e) => {
          const nextH = Math.ceil(e.nativeEvent.layout.height);
          if (nextH > 0 && nextH !== stickyHeight) {
            setStickyHeight(nextH);
          }
        }}
        style={[
          styles.floatingWrap,
          { paddingBottom: Math.min(insets.bottom, 6) + SPACING.sm + 2 },
        ]}
      >
        {stickyExpanded && monthTotals.entryCount > 0 ? (
          <View style={styles.breakdownCard}>
            <View style={styles.breakdownHeader}>
              <Text style={styles.breakdownTitle}>Product Breakdown</Text>
              <Text style={styles.breakdownMonth}>
                {formatBillingMonthLabel(billingMonth)}
              </Text>
            </View>

            {monthTotals.items.map((item, idx) => {
              const prod = getProductByKey(item.productKey, catalogProducts);
              const isMilk = item.productKey === 'doodh';
              return (
                <View
                  key={item.key}
                  style={[
                    styles.breakdownRow,
                    idx > 0 && styles.breakdownRowDivider,
                  ]}
                >
                  <View
                    style={[
                      styles.breakdownIcon,
                      {
                        backgroundColor: isMilk
                          ? COLORS.primaryLight
                          : COLORS.eveningBg,
                      },
                    ]}
                  >
                    <Ionicons
                      name={isMilk ? 'water-outline' : prod.icon}
                      size={14}
                      color={isMilk ? COLORS.primary : COLORS.eveningText}
                    />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.breakdownName} numberOfLines={1}>
                      {item.productName}
                    </Text>
                    <Text style={styles.breakdownMeta} numberOfLines={1}>
                      {formatQuantityWithUnit(item.quantity, item.unit)} ×{' '}
                      {formatINR(item.unitRatePaise)}/
                      {formatUnitShort(item.unit)}
                    </Text>
                  </View>

                  <Text style={styles.breakdownAmt}>
                    {formatINR(item.totalAmountPaise)}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}

        <Pressable
          onPress={() =>
            monthTotals.entryCount > 0 && setStickyExpanded((prev) => !prev)
          }
          style={({ pressed }) => [
            styles.totalBar,
            pressed && monthTotals.entryCount > 0 && { opacity: 0.92 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Toggle monthly product breakdown"
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.totalBarEyebrow}>MONTHLY TOTAL</Text>
            <View style={styles.totalBarMonthRow}>
              <Text style={styles.totalBarMonth} numberOfLines={1}>
                {formatBillingMonthLabel(billingMonth)}
              </Text>
              {monthTotals.entryCount > 0 ? (
                <View style={styles.breakdownChip}>
                  <Text style={styles.breakdownChipText}>
                    {stickyExpanded ? 'Hide' : 'Breakdown'}
                  </Text>
                  <Ionicons
                    name={stickyExpanded ? 'chevron-down' : 'chevron-up'}
                    size={12}
                    color={COLORS.white}
                  />
                </View>
              ) : null}
            </View>
          </View>

          <Text style={styles.totalBarAmount}>
            {formatINR(monthTotals.grandTotalPaise)}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.pageBackground,
  },
  content: {
    paddingHorizontal: SPACING.base,
    paddingTop: SPACING.md,
  },
  gap: {
    marginTop: SPACING.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.base,
    marginBottom: SPACING.sm,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sectionCount: {
    fontSize: FONT_SIZES.xs,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  emptyCard: {
    borderRadius: RADII.lg,
  },
  floatingWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SPACING.base,
    paddingTop: SPACING.xs,
    backgroundColor: 'transparent',
  },
  breakdownCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.sm + 2,
    marginBottom: SPACING.sm,
    elevation: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
  },
  breakdownHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: SPACING.xs + 2,
    marginBottom: SPACING.xs,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surface,
  },
  breakdownTitle: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  breakdownMonth: {
    fontSize: FONT_SIZES.xs,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    gap: SPACING.sm + 2,
  },
  breakdownRowDivider: {
    borderTopWidth: 1,
    borderTopColor: COLORS.surface,
  },
  breakdownIcon: {
    width: 30,
    height: 30,
    borderRadius: RADII.sm + 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakdownName: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  breakdownMeta: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  breakdownAmt: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  totalBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.xl,
    paddingHorizontal: SPACING.base + 2,
    paddingVertical: SPACING.md,
    elevation: 10,
    shadowColor: '#1D4ED8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
  },
  totalBarEyebrow: {
    fontSize: 9,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.75)',
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  totalBarMonthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  totalBarMonth: {
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.white,
  },
  breakdownChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.full,
  },
  breakdownChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.white,
  },
  totalBarAmount: {
    fontSize: FONT_SIZES.xxl - 2,
    fontWeight: '800',
    color: COLORS.white,
  },
});
