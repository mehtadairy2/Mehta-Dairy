import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatQuantityWithUnit,
  formatUnitShort,
  getProductByKey,
} from '../constants/products';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import { formatBillingMonthLabel } from '../utils/date';
import { buildMonthlyProductBreakdown, formatINR } from '../utils/money';

export default function MonthlyBillDescriptionCard({
  billingMonth,
  deliveries = [],
  paidAmountPaise = 0,
  previousNetBalancePaise = 0,
  previousNonZeroMonths = [],
  totalDuePaise,
}) {
  const [showPreviousBreakdown, setShowPreviousBreakdown] = useState(false);

  const breakdown = useMemo(
    () => buildMonthlyProductBreakdown(deliveries),
    [deliveries]
  );

  const hasMilk = breakdown.milkItems.length > 0;
  const hasOther = breakdown.otherProductItems.length > 0;
  const hasPrevious = previousNetBalancePaise !== 0 || previousNonZeroMonths.length > 0;
  const isPrevAdvance = previousNetBalancePaise < 0;

  const computedTotalDue = Number.isFinite(totalDuePaise)
    ? totalDuePaise
    : previousNetBalancePaise + breakdown.grandTotalPaise - paidAmountPaise;

  const isAdvance = computedTotalDue < 0;

  if (!hasMilk && !hasOther && !hasPrevious && paidAmountPaise === 0) {
    return (
      <View style={styles.card}>
        <Text style={styles.emptyText}>
          No bill description available for{' '}
          {formatBillingMonthLabel(billingMonth)} yet.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      {/* Previous Months Carry-Forward (Unpaid Baaki or Advance Credit) */}
      {hasPrevious ? (
        <View
          style={[
            styles.prevBox,
            isPrevAdvance && styles.prevBoxAdvance,
          ]}
        >
          <Pressable
            onPress={() => setShowPreviousBreakdown((prev) => !prev)}
            style={styles.prevHeader}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.prevTitle,
                  isPrevAdvance && { color: COLORS.success },
                ]}
              >
                {isPrevAdvance
                  ? 'Pichhle mahino ka advance'
                  : 'Pichhle mahino ka baaki'}
              </Text>
              <Text style={styles.prevSubtitle}>
                {previousNonZeroMonths.length}{' '}
                {previousNonZeroMonths.length === 1 ? 'month' : 'months'} · Tap
                to {showPreviousBreakdown ? 'hide' : 'view'} breakdown
              </Text>
            </View>
            <Text
              style={[
                styles.prevAmount,
                isPrevAdvance && { color: COLORS.success },
              ]}
            >
              {isPrevAdvance
                ? `- ${formatINR(Math.abs(previousNetBalancePaise))}`
                : formatINR(previousNetBalancePaise)}
            </Text>
            <Ionicons
              name={showPreviousBreakdown ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={isPrevAdvance ? COLORS.success : COLORS.warning}
              style={{ marginLeft: 4 }}
            />
          </Pressable>

          {showPreviousBreakdown ? (
            <View
              style={[
                styles.prevList,
                isPrevAdvance && { borderTopColor: COLORS.successBorder },
              ]}
            >
              {previousNonZeroMonths.map((item) => {
                const isMonthAdv = item.balanceAmountPaise < 0;
                return (
                  <View key={item.billingMonth} style={styles.prevMonthRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.prevMonthName}>
                        {formatBillingMonthLabel(item.billingMonth)}
                      </Text>
                      <Text style={styles.prevMonthMeta}>
                        Bill {formatINR(item.totalAmountPaise)} · Jama{' '}
                        {formatINR(item.paidAmountPaise)}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.prevMonthBal,
                        isMonthAdv && { color: COLORS.success },
                      ]}
                    >
                      {isMonthAdv
                        ? `Adv ${formatINR(Math.abs(item.balanceAmountPaise))}`
                        : `Baaki ${formatINR(item.balanceAmountPaise)}`}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Milk (Doodh) Description */}
      {hasMilk ? (
        <View style={styles.groupBlock}>
          <View style={styles.groupHeader}>
            <View style={styles.groupTitleRow}>
              <View style={styles.iconWrap}>
                <Ionicons name="water-outline" size={16} color={COLORS.primary} />
              </View>
              <Text style={styles.groupTitle}>
                Doodh ({formatQuantityWithUnit(breakdown.milkTotalQty, 'litre')})
              </Text>
            </View>
            <Text style={styles.groupSubtotal}>
              {formatINR(breakdown.milkTotalPaise)}
            </Text>
          </View>

          {breakdown.milkItems.map((item) => (
            <View key={item.key} style={styles.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemDetail}>
                  {formatQuantityWithUnit(item.quantity, item.unit)} ×{' '}
                  {formatINR(item.unitRatePaise)}/{formatUnitShort(item.unit)}
                </Text>
                <Text style={styles.itemSub}>
                  {item.entryCount} {item.entryCount === 1 ? 'entry' : 'entries'}
                </Text>
              </View>
              <Text style={styles.itemAmount}>
                {formatINR(item.totalAmountPaise)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {hasMilk && hasOther ? <View style={styles.sectionDivider} /> : null}

      {/* Other & Custom Products Description */}
      {hasOther ? (
        <View style={styles.groupBlock}>
          <View style={styles.groupHeader}>
            <View style={styles.groupTitleRow}>
              <View style={[styles.iconWrap, styles.iconWrapOther]}>
                <Ionicons
                  name="cube-outline"
                  size={16}
                  color={COLORS.eveningText}
                />
              </View>
              <Text style={styles.groupTitle}>Other Products</Text>
            </View>
            <Text style={styles.groupSubtotal}>
              {formatINR(breakdown.otherTotalPaise)}
            </Text>
          </View>

          {breakdown.otherProductItems.map((item) => {
            const product = getProductByKey(item.productKey);
            return (
              <View key={item.key} style={styles.itemRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName}>
                    {item.productName || product.label}
                  </Text>
                  <Text style={styles.itemDetail}>
                    {formatQuantityWithUnit(item.quantity, item.unit)} ×{' '}
                    {formatINR(item.unitRatePaise)}/{formatUnitShort(item.unit)}
                    {' · '}
                    {item.entryCount}{' '}
                    {item.entryCount === 1 ? 'entry' : 'entries'}
                  </Text>
                </View>
                <Text style={styles.itemAmount}>
                  {formatINR(item.totalAmountPaise)}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Combined Formula Summary */}
      <View style={styles.totalsBox}>
        <View style={styles.totalLine}>
          <Text style={styles.totalLabel}>
            {isPrevAdvance
              ? 'Pichhle mahino ka advance'
              : 'Pichhle mahino ka baaki'}
          </Text>
          <Text
            style={[
              styles.totalValue,
              previousNetBalancePaise > 0 && { color: COLORS.warning },
              isPrevAdvance && { color: COLORS.success },
            ]}
          >
            {isPrevAdvance
              ? `- ${formatINR(Math.abs(previousNetBalancePaise))}`
              : formatINR(previousNetBalancePaise)}
          </Text>
        </View>

        <View style={styles.totalLine}>
          <Text style={styles.totalLabel}>
            Current month bill ({formatBillingMonthLabel(billingMonth)})
          </Text>
          <Text style={styles.totalValue}>
            + {formatINR(breakdown.grandTotalPaise)}
          </Text>
        </View>

        <View style={styles.totalLine}>
          <Text style={[styles.totalLabel, { color: COLORS.success }]}>
            Current month jama (Paid)
          </Text>
          <Text style={[styles.totalValue, { color: COLORS.success }]}>
            - {formatINR(paidAmountPaise)}
          </Text>
        </View>

        <View style={styles.thinDivider} />

        <View style={styles.totalLine}>
          <Text style={styles.grandLabel}>
            {isAdvance ? 'Advance Jama' : 'Total Due (Ab tak ka)'}
          </Text>
          <Text
            style={[
              styles.balanceValue,
              {
                color:
                  computedTotalDue > 0
                    ? COLORS.error
                    : isAdvance
                      ? COLORS.success
                      : COLORS.textPrimary,
              },
            ]}
          >
            {formatINR(
              isAdvance ? Math.abs(computedTotalDue) : computedTotalDue
            )}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: SPACING.base,
  },
  emptyText: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingVertical: SPACING.sm,
  },
  prevBox: {
    backgroundColor: COLORS.warningBackground,
    borderWidth: 1,
    borderColor: COLORS.warningBorder,
    borderRadius: RADII.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  prevBoxAdvance: {
    backgroundColor: COLORS.successBackground,
    borderColor: COLORS.successBorder,
  },
  prevHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  prevTitle: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.warning,
  },
  prevSubtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  prevAmount: {
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.warning,
  },
  prevList: {
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.warningBorder,
    gap: SPACING.xs + 2,
  },
  prevMonthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  prevMonthName: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  prevMonthMeta: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  prevMonthBal: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.error,
  },
  groupBlock: {
    marginBottom: SPACING.xs,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  groupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapOther: {
    backgroundColor: COLORS.eveningBg,
  },
  groupTitle: {
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  groupSubtotal: {
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.xs + 3,
    paddingLeft: 38,
    gap: SPACING.sm,
  },
  itemName: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 1,
  },
  itemDetail: {
    fontSize: FONT_SIZES.xs + 1,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  itemSub: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  itemAmount: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
    marginVertical: SPACING.md,
  },
  totalsBox: {
    marginTop: SPACING.md,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: SPACING.md,
    gap: SPACING.xs + 2,
  },
  totalLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.md,
  },
  totalLabel: {
    flex: 1,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  totalValue: {
    fontSize: FONT_SIZES.sm + 1,
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  thinDivider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
    marginVertical: 3,
  },
  grandLabel: {
    fontSize: FONT_SIZES.base,
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  balanceValue: {
    fontSize: FONT_SIZES.lg,
    fontWeight: '700',
  },
});
