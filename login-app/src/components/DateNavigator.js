import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import {
  formatIndianDate,
  formatIndianDateReadable,
  isToday,
  shiftISODate,
} from '../utils/date';
import { CalendarModal } from './CalendarDatePicker';

export default function DateNavigator({ date, onChange }) {
  const [calendarOpen, setCalendarOpen] = useState(false);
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
        onPress={() => setCalendarOpen(true)}
        style={styles.center}
        accessibilityLabel="Open calendar date picker"
      >
        <View style={styles.dateLine}>
          <Ionicons
            name="calendar-outline"
            size={15}
            color={COLORS.primary}
            style={{ marginRight: 5 }}
          />
          <Text style={styles.dateText}>{formatIndianDateReadable(date)}</Text>
        </View>
        <Text style={styles.subText}>
          {today
            ? `Aaj · ${formatIndianDate(date)}`
            : `${formatIndianDate(date)} · Tap for calendar`}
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

      <CalendarModal
        visible={calendarOpen}
        selectedDate={date}
        onSelectDate={onChange}
        onClose={() => setCalendarOpen(false)}
        title="Pick Delivery Date"
      />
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
  dateLine: {
    flexDirection: 'row',
    alignItems: 'center',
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
