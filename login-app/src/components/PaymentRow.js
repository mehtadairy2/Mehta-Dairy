import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PAYMENT_METHOD_LABELS } from '../constants/products';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import { formatIndianDateReadable } from '../utils/date';
import { formatINR } from '../utils/money';

export default function PaymentRow({ payment, onDelete }) {
  const methodLabel = PAYMENT_METHOD_LABELS[payment.method] || payment.method;

  return (
    <View style={styles.row}>
      <View style={styles.iconWrap}>
        <Ionicons name="checkmark-circle-outline" size={21} color={COLORS.success} />
      </View>

      <View style={styles.body}>
        <View style={styles.topLine}>
          <Text style={styles.title}>{methodLabel}</Text>
          <Text style={styles.amount}>+ {formatINR(payment.amountPaise)}</Text>
        </View>

        <View style={styles.bottomLine}>
          <Text style={styles.metaText} numberOfLines={2}>
            {formatIndianDateReadable(payment.date)}
            {payment.reference ? `  •  Ref: ${payment.reference}` : ''}
            {payment.note ? `  •  ${payment.note}` : ''}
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
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm + 2,
    backgroundColor: COLORS.successBackground,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md,
  },
  body: {
    flex: 1,
  },
  topLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 3,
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
