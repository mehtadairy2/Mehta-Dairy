import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import {
  formatBillingMonthLabel,
  getCurrentBillingMonth,
  shiftBillingMonth,
} from '../utils/date';

export default function MonthNavigator({ billingMonth, onChange }) {
  const isCurrent = billingMonth === getCurrentBillingMonth();

  return (
    <View style={styles.container}>
      <Pressable
        onPress={() => onChange(shiftBillingMonth(billingMonth, -1))}
        hitSlop={8}
        accessibilityLabel="Previous month"
        style={({ pressed }) => [styles.arrowBtn, pressed && styles.pressed]}
      >
        <Ionicons name="chevron-back" size={20} color={COLORS.textPrimary} />
      </Pressable>

      <Pressable
        onPress={() => onChange(getCurrentBillingMonth())}
        style={styles.center}
        accessibilityLabel="Go to current month"
      >
        <Text style={styles.monthText}>
          {formatBillingMonthLabel(billingMonth)}
        </Text>
        <Text style={styles.subText}>
          {isCurrent ? 'Current Month' : 'Tap for Current Month'}
        </Text>
      </Pressable>

      <Pressable
        onPress={() => onChange(shiftBillingMonth(billingMonth, 1))}
        hitSlop={8}
        accessibilityLabel="Next month"
        style={({ pressed }) => [styles.arrowBtn, pressed && styles.pressed]}
      >
        <Ionicons name="chevron-forward" size={20} color={COLORS.textPrimary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.md,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.sm,
  },
  arrowBtn: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    backgroundColor: COLORS.primaryLight,
  },
  center: {
    alignItems: 'center',
    paddingHorizontal: SPACING.sm,
  },
  monthText: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  subText: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.primary,
    fontWeight: '500',
    marginTop: 1,
  },
});
