import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PAYMENT_METHOD_LABELS } from '../constants/products';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import {
  formatBillingMonthLabel,
  formatIndianDateReadable,
} from '../utils/date';
import { formatINR } from '../utils/money';

export default function PaymentRow({
  payment,
  onDelete,
  isExternalMonth = false,
}) {
  const methodLabel = PAYMENT_METHOD_LABELS[payment.method] || payment.method;
  const appliedMonth = payment.billingMonth || String(payment.date || '').slice(0, 7);
  const paidMonth = String(payment.date || '').slice(0, 7);
  const isCrossMonth = Boolean(paidMonth && appliedMonth && paidMonth !== appliedMonth);
  const isSplitPart =
    Number.isFinite(payment.allocationTotalPaise) &&
    payment.allocationTotalPaise > payment.amountPaise;

  return (
    <View style={[styles.row, isExternalMonth && styles.rowExternal]}>
      <View
        style={[
          styles.iconWrap,
          isExternalMonth && styles.iconWrapExternal,
        ]}
      >
        <Ionicons
          name={
            isExternalMonth
              ? 'swap-horizontal-outline'
              : 'checkmark-circle-outline'
          }
          size={20}
          color={isExternalMonth ? COLORS.primary : COLORS.success}
        />
      </View>

      <View style={styles.body}>
        <View style={styles.topLine}>
          <Text style={styles.title}>{methodLabel}</Text>
          <Text
            style={[
              styles.amount,
              isExternalMonth && styles.amountExternal,
            ]}
          >
            {isExternalMonth ? '' : '+ '}
            {formatINR(payment.amountPaise)}
          </Text>
        </View>

        <View style={styles.badgeRow}>
          <View
            style={[
              styles.monthBadge,
              (isCrossMonth || isExternalMonth) && styles.monthBadgeCross,
            ]}
          >
            <Text
              style={[
                styles.monthBadgeText,
                (isCrossMonth || isExternalMonth) && styles.monthBadgeTextCross,
              ]}
            >
              Applied: {formatBillingMonthLabel(appliedMonth)} bill
            </Text>
          </View>
          {isSplitPart ? (
            <View style={styles.splitBadge}>
              <Text style={styles.splitBadgeText}>
                Split of {formatINR(payment.allocationTotalPaise)}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.bottomLine}>
          <Text style={styles.metaText} numberOfLines={2}>
            Paid {formatIndianDateReadable(payment.date)}
            {payment.reference ? `  •  Ref: ${payment.reference}` : ''}
            {payment.note ? `  •  ${payment.note}` : ''}
            {isExternalMonth ? '  •  Is month mein count nahi hui' : ''}
          </Text>

          {onDelete ? (
            <Pressable
              onPress={() => onDelete(payment)}
              hitSlop={8}
              accessibilityLabel="Delete payment"
              style={styles.deleteBtn}
            >
              <Ionicons name="trash-outline" size={18} color={COLORS.error} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  rowExternal: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.primaryBorder,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm + 2,
    backgroundColor: COLORS.successBackground,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md,
    marginTop: 2,
  },
  iconWrapExternal: {
    backgroundColor: COLORS.primaryLight,
  },
  body: {
    flex: 1,
  },
  topLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  amount: {
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.success,
  },
  amountExternal: {
    color: COLORS.primary,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  monthBadge: {
    backgroundColor: COLORS.successBackground,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  monthBadgeCross: {
    backgroundColor: COLORS.primaryLight,
  },
  monthBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.success,
  },
  monthBadgeTextCross: {
    color: COLORS.primary,
  },
  splitBadge: {
    backgroundColor: COLORS.warningBackground,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  splitBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.warning,
  },
  bottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  metaText: {
    flex: 1,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    lineHeight: 16,
  },
  deleteBtn: {
    padding: 2,
  },
});
