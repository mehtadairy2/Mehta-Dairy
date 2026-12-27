import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import {
  formatIndianDateReadable,
  getTodayISODate,
  isToday,
  shiftISODate,
} from '../utils/date';

export default function DateNavigator({ date, onChange }) {
  const today = isToday(date);

  return (
    <View style={styles.container}>
      <Pressable
        onPress={() => onChange(shiftISODate(date, -1))}
        hitSlop={8}
        accessibilityLabel="Previous day"
        style={({ pressed }) => [styles.arrowBtn, pressed && styles.pressed]}
      >
        <Ionicons name="chevron-back" size={20} color={COLORS.textPrimary} />
      </Pressable>

      <Pressable
        onPress={() => onChange(getTodayISODate())}
        style={styles.center}
        accessibilityLabel="Reset to today"
      >
        <Text style={styles.dateText}>{formatIndianDateReadable(date)}</Text>
        <Text style={styles.subText}>
          {today ? 'Aaj (Today)' : 'Tap for Today'}
        </Text>
      </Pressable>

      <Pressable
        onPress={() => onChange(shiftISODate(date, 1))}
        hitSlop={8}
        accessibilityLabel="Next day"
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
  dateText: {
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
