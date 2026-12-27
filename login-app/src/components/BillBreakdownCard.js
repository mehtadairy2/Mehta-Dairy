import { StyleSheet, Text, View } from 'react-native';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import { formatINR } from '../utils/money';
import { formatBillingMonthLabel } from '../utils/date';

export default function BillBreakdownCard({
  billingMonth,
  totalAmountPaise = 0,
  paidAmountPaise = 0,
  balanceAmountPaise = 0,
  milkLitres = 0,
  deliveryCount = 0,
  paymentCount = 0,
  customerName,
}) {
  const isPaid = totalAmountPaise > 0 && balanceAmountPaise <= 0;
  const isAdvance = balanceAmountPaise < 0;

  let badgeLabel = 'No Bill Yet';
  let badgeBg = COLORS.surface;
  let badgeText = COLORS.textMuted;

  if (totalAmountPaise > 0 && isAdvance) {
    badgeLabel = 'Advance Paid';
    badgeBg = COLORS.successBackground;
    badgeText = COLORS.success;
  } else if (isPaid) {
    badgeLabel = 'Fully Paid';
    badgeBg = COLORS.successBackground;
    badgeText = COLORS.success;
  } else if (paidAmountPaise > 0 && balanceAmountPaise > 0) {
    badgeLabel = 'Partially Paid';
    badgeBg = COLORS.warningBackground;
    badgeText = COLORS.warning;
  } else if (balanceAmountPaise > 0) {
    badgeLabel = 'Pending';
    badgeBg = COLORS.errorBackground;
    badgeText = COLORS.error;
  }

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.titleBlock}>
          {customerName ? (
            <Text style={styles.customerName} numberOfLines={1}>
              {customerName}
            </Text>
          ) : null}
          <Text style={styles.monthLabel}>
            {formatBillingMonthLabel(billingMonth)}
          </Text>
        </View>
        <View style={[styles.badge, { backgroundColor: badgeBg }]}>
          <Text style={[styles.badgeText, { color: badgeText }]}>
            {badgeLabel}
          </Text>
        </View>
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>Total Bill</Text>
          <Text style={styles.metricValue}>{formatINR(totalAmountPaise)}</Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.metric}>
          <Text style={styles.metricLabel}>Jama</Text>
          <Text style={[styles.metricValue, { color: COLORS.success }]}>
            {formatINR(paidAmountPaise)}
          </Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.metric}>
          <Text style={styles.metricLabel}>
            {isAdvance ? 'Advance' : 'Baaki'}
          </Text>
          <Text
            style={[
              styles.metricValue,
              {
                color:
                  balanceAmountPaise > 0
                    ? COLORS.error
                    : isAdvance
                      ? COLORS.success
                      : COLORS.textPrimary,
              },
            ]}
          >
            {formatINR(isAdvance ? Math.abs(balanceAmountPaise) : balanceAmountPaise)}
          </Text>
        </View>
      </View>

      <View style={styles.metaRow}>
        <Text style={styles.metaText}>
          Doodh: {milkLitres} L
        </Text>
        <Text style={styles.metaDot}>•</Text>
        <Text style={styles.metaText}>
          {deliveryCount} {deliveryCount === 1 ? 'entry' : 'entries'}
        </Text>
        <Text style={styles.metaDot}>•</Text>
        <Text style={styles.metaText}>
          {paymentCount} {paymentCount === 1 ? 'payment' : 'payments'}
        </Text>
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
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.base,
    gap: SPACING.sm,
  },
  titleBlock: {
    flex: 1,
  },
  customerName: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  monthLabel: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  badge: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.full,
  },
  badgeText: {
    fontSize: FONT_SIZES.xs,
    fontWeight: '700',
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.xs,
    marginBottom: SPACING.md,
  },
  metric: {
    flex: 1,
    alignItems: 'center',
  },
  metricLabel: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    fontWeight: '500',
    marginBottom: 2,
  },
  metricValue: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  divider: {
    width: 1,
    height: 28,
    backgroundColor: COLORS.borderLight,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: SPACING.xs + 2,
  },
  metaText: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    fontWeight: '500',
  },
  metaDot: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.placeholder,
  },
});
