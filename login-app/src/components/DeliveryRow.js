import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatQuantityWithUnit,
  getProductByKey,
  SHIFT_LABELS,
} from '../constants/products';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import { formatIndianDateReadable } from '../utils/date';
import { formatINR } from '../utils/money';

export default function DeliveryRow({
  entry,
  showCustomer = false,
  showDate = true,
  onEdit,
  onDelete,
}) {
  const product = getProductByKey(entry.productKey);
  const isMorning = entry.shift === 'subah';

  return (
    <View style={styles.row}>
      <View style={styles.iconWrap}>
        <Ionicons name={product.icon} size={20} color={COLORS.primary} />
      </View>

      <View style={styles.body}>
        <View style={styles.topLine}>
          <Text style={styles.title} numberOfLines={1}>
            {showCustomer && entry.customerName
              ? `${entry.customerName} · ${entry.productName || product.label}`
              : entry.productName || product.label}
          </Text>
          <Text style={styles.amount}>{formatINR(entry.totalAmountPaise)}</Text>
        </View>

        <View style={styles.metaLine}>
          <View
            style={[
              styles.shiftBadge,
              {
                backgroundColor: isMorning
                  ? COLORS.morningBg
                  : COLORS.eveningBg,
              },
            ]}
          >
            <Text
              style={[
                styles.shiftText,
                {
                  color: isMorning ? COLORS.morningText : COLORS.eveningText,
                },
              ]}
            >
              {SHIFT_LABELS[entry.shift] || entry.shift}
            </Text>
          </View>

          <Text style={styles.metaText}>
            {formatQuantityWithUnit(entry.quantity, entry.unit)} ×{' '}
            {formatINR(entry.unitRatePaise)}
          </Text>
        </View>

        <View style={styles.bottomLine}>
          <Text style={styles.dateText}>
            {showDate ? formatIndianDateReadable(entry.date) : ''}
            {showDate && entry.note ? '  •  ' : ''}
            {entry.note || ''}
          </Text>

          {onEdit || onDelete ? (
            <View style={styles.actions}>
              {onEdit ? (
                <Pressable
                  onPress={() => onEdit(entry)}
                  hitSlop={8}
                  accessibilityLabel="Edit entry"
                  style={styles.iconAction}
                >
                  <Ionicons
                    name="create-outline"
                    size={18}
                    color={COLORS.primary}
                  />
                </Pressable>
              ) : null}
              {onDelete ? (
                <Pressable
                  onPress={() => onDelete(entry)}
                  hitSlop={8}
                  accessibilityLabel="Delete entry"
                  style={styles.iconAction}
                >
                  <Ionicons
                    name="trash-outline"
                    size={18}
                    color={COLORS.error}
                  />
                </Pressable>
              ) : null}
            </View>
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
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm + 2,
    backgroundColor: COLORS.primaryLight,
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
    gap: SPACING.sm,
    marginBottom: 4,
  },
  title: {
    flex: 1,
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  amount: {
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: 4,
  },
  shiftBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADII.full,
  },
  shiftText: {
    fontSize: 11,
    fontWeight: '700',
  },
  metaText: {
    fontSize: FONT_SIZES.xs + 1,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  bottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  dateText: {
    flex: 1,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  iconAction: {
    padding: 2,
  },
});
