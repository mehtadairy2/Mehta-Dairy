import { StyleSheet, Text, View } from 'react-native';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import { formatINR } from '../utils/money';
import { formatBillingMonthLabel } from '../utils/date';

export default function BillBreakdownCard({
  billingMonth,
  totalAmountPaise = 0,
  paidAmountPaise = 0,
  balanceAmountPaise = 0,
  previousBalancePaise,
  showPreviousColumn = false,
  milkLitres = 0,
  deliveryCount = 0,
  paymentCount = 0,
  customerName,
}) {
  const hasPreviousCol = showPreviousColumn || Number.isFinite(previousBalancePaise);
  const safePrevPaise = Number.isFinite(previousBalancePaise)
    ? Math.round(previousBalancePaise)
    : 0;
  const effectiveDuePaise = hasPreviousCol
    ? safePrevPaise + totalAmountPaise - paidAmountPaise
    : balanceAmountPaise;

  const isPrevAdvance = safePrevPaise < 0;
  const isPaid =
    (totalAmountPaise > 0 || safePrevPaise > 0) && effectiveDuePaise <= 0;
  const isAdvance = effectiveDuePaise < 0;

  let badgeLabel = 'No Bill Yet';
  let badgeBg = COLORS.surface;
  let badgeText = COLORS.textMuted;

  if (isAdvance) {
    badgeLabel = 'Advance Paid';
    badgeBg = COLORS.successBackground;
    badgeText = COLORS.success;
  } else if (isPaid) {
    badgeLabel = 'Fully Paid';
    badgeBg = COLORS.successBackground;
    badgeText = COLORS.success;
  } else if (paidAmountPaise > 0 && effectiveDuePaise > 0) {
    badgeLabel = 'Partially Paid';
    badgeBg = COLORS.warningBackground;
    badgeText = COLORS.warning;
  } else if (effectiveDuePaise > 0) {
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
        {hasPreviousCol ? (
          <>
            <View style={styles.metric}>
              <Text style={styles.metricLabel} numberOfLines={1}>
                {isPrevAdvance ? 'Prev Adv' : 'Prev Bal'}
              </Text>
              <Text
                style={[
                  styles.metricValue,
                  styles.metricValueCompact,
                  {
                    color:
                      safePrevPaise > 0
                        ? COLORS.warning
                        : isPrevAdvance
                          ? COLORS.success
                          : COLORS.textSecondary,
                  },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {isPrevAdvance
                  ? formatINR(Math.abs(safePrevPaise))
                  : formatINR(safePrevPaise)}
              </Text>
            </View>
            <View style={styles.divider} />
          </>
        ) : null}

        <View style={styles.metric}>
          <Text style={styles.metricLabel} numberOfLines={1}>
            {hasPreviousCol ? 'Current Bill' : 'Total Bill'}
          </Text>
          <Text
            style={[
              styles.metricValue,
              hasPreviousCol && styles.metricValueCompact,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatINR(totalAmountPaise)}
          </Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.metric}>
          <Text style={styles.metricLabel} numberOfLines={1}>
            Jama
          </Text>
          <Text
            style={[
              styles.metricValue,
              hasPreviousCol && styles.metricValueCompact,
              { color: COLORS.success },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatINR(paidAmountPaise)}
          </Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.metric}>
          <Text style={styles.metricLabel} numberOfLines={1}>
            {isAdvance ? 'Advance' : hasPreviousCol ? 'Total Due' : 'Baaki'}
          </Text>
          <Text
            style={[
              styles.metricValue,
              hasPreviousCol && styles.metricValueCompact,
              {
                color:
                  effectiveDuePaise > 0
                    ? COLORS.error
                    : isAdvance
                      ? COLORS.success
                      : COLORS.textPrimary,
              },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatINR(
              isAdvance ? Math.abs(effectiveDuePaise) : effectiveDuePaise
            )}
          </Text>
        </View>
      </View>

      <View style={styles.metaRow}>
        <Text style={styles.metaText}>Doodh: {milkLitres} L</Text>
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
    paddingHorizontal: 4,
    marginBottom: SPACING.md,
  },
  metric: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  metricLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '500',
    marginBottom: 2,
  },
  metricValue: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  metricValueCompact: {
    fontSize: FONT_SIZES.sm + 1,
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
