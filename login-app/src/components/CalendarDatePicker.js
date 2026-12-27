import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import {
  formatIndianDate,
  formatIndianDateReadable,
  getTodayISODate,
  isValidISODate,
} from '../utils/date';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function buildMonthGrid(year, monthIndex) {
  const firstDayOfWeek = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells = [];

  for (let i = 0; i < firstDayOfWeek; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(`${year}-${pad2(monthIndex + 1)}-${pad2(day)}`);
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

export function CalendarModal({
  visible,
  selectedDate,
  onSelectDate,
  onClose,
  title = 'Select Date',
}) {
  const today = getTodayISODate();

  const getInitialYM = (dateStr) => {
    const valid = isValidISODate(dateStr) ? dateStr : today;
    const [y, m] = valid.split('-').map(Number);
    return { year: y, monthIndex: m - 1 };
  };

  const [viewYM, setViewYM] = useState(() => getInitialYM(selectedDate));

  useEffect(() => {
    if (visible) {
      setViewYM(getInitialYM(selectedDate));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, selectedDate]);

  const cells = useMemo(
    () => buildMonthGrid(viewYM.year, viewYM.monthIndex),
    [viewYM.year, viewYM.monthIndex]
  );

  const shiftMonth = (delta) => {
    setViewYM((prev) => {
      const next = new Date(prev.year, prev.monthIndex + delta, 1);
      return { year: next.getFullYear(), monthIndex: next.getMonth() };
    });
  };

  const handlePick = (isoDate) => {
    onSelectDate(isoDate);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <View style={styles.monthNav}>
            <Pressable
              onPress={() => shiftMonth(-1)}
              hitSlop={8}
              style={styles.navBtn}
              accessibilityLabel="Previous month"
            >
              <Ionicons
                name="chevron-back"
                size={20}
                color={COLORS.textPrimary}
              />
            </Pressable>
            <Text style={styles.monthLabel}>
              {MONTHS[viewYM.monthIndex]} {viewYM.year}
            </Text>
            <Pressable
              onPress={() => shiftMonth(1)}
              hitSlop={8}
              style={styles.navBtn}
              accessibilityLabel="Next month"
            >
              <Ionicons
                name="chevron-forward"
                size={20}
                color={COLORS.textPrimary}
              />
            </Pressable>
          </View>

          <View style={styles.weekRow}>
            {WEEKDAYS.map((day) => (
              <Text key={day} style={styles.weekDay}>
                {day}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {cells.map((isoDate, index) => {
              if (!isoDate) {
                return <View key={`empty-${index}`} style={styles.cell} />;
              }
              const dayNum = Number(isoDate.slice(8, 10));
              const isSelected = isoDate === selectedDate;
              const isTodayDate = isoDate === today;

              return (
                <View key={isoDate} style={styles.cell}>
                  <Pressable
                    onPress={() => handlePick(isoDate)}
                    style={({ pressed }) => [
                      styles.dayCircle,
                      isTodayDate && !isSelected && styles.todayCircle,
                      isSelected && styles.selectedCircle,
                      pressed && !isSelected && styles.pressedCircle,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        isTodayDate && !isSelected && styles.todayText,
                        isSelected && styles.selectedText,
                      ]}
                    >
                      {dayNum}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>

          <View style={styles.footer}>
            <Pressable
              onPress={() => handlePick(today)}
              style={styles.todayBtn}
            >
              <Text style={styles.todayBtnText}>Aaj (Today)</Text>
            </Pressable>
            <Pressable onPress={onClose} style={styles.cancelBtn}>
              <Text style={styles.cancelBtnText}>Close</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export default function CalendarDatePicker({
  label,
  value,
  onChange,
  placeholder = 'Select date',
  title = 'Select Date',
  error = '',
  disabled = false,
  format = 'readable', // 'readable' -> '27 Dec 2026' | 'numeric' -> '27/12/2026'
  style,
}) {
  const [open, setOpen] = useState(false);

  const displayText = isValidISODate(value)
    ? format === 'numeric'
      ? formatIndianDate(value)
      : `${formatIndianDateReadable(value)} (${formatIndianDate(value)})`
    : placeholder;

  return (
    <View style={[styles.container, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}

      <Pressable
        onPress={() => !disabled && setOpen(true)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label || title}
        style={({ pressed }) => [
          styles.field,
          pressed && !disabled && styles.fieldPressed,
          Boolean(error) && styles.fieldError,
          disabled && styles.fieldDisabled,
        ]}
      >
        <Ionicons
          name="calendar-outline"
          size={19}
          color={error ? COLORS.error : COLORS.primary}
          style={styles.fieldIcon}
        />
        <Text
          style={[
            styles.fieldText,
            !isValidISODate(value) && styles.placeholderText,
          ]}
        >
          {displayText}
        </Text>
        <Ionicons name="chevron-down" size={18} color={COLORS.textMuted} />
      </Pressable>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <CalendarModal
        visible={open}
        selectedDate={value}
        onSelectDate={onChange}
        onClose={() => setOpen(false)}
        title={title}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: SPACING.base,
  },
  label: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs + 2,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    borderWidth: 1.25,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.md + 2,
  },
  fieldPressed: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  fieldError: {
    borderColor: COLORS.error,
    backgroundColor: COLORS.errorBackground,
  },
  fieldDisabled: {
    opacity: 0.6,
  },
  fieldIcon: {
    marginRight: SPACING.sm + 2,
  },
  fieldText: {
    flex: 1,
    fontSize: FONT_SIZES.base,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  placeholderText: {
    color: COLORS.placeholder,
    fontWeight: '400',
  },
  errorText: {
    marginTop: SPACING.xs,
    fontSize: FONT_SIZES.xs,
    color: COLORS.error,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.base,
  },
  sheet: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    padding: SPACING.base,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  modalTitle: {
    fontSize: FONT_SIZES.lg,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: SPACING.xs,
  },
  weekDay: {
    flex: 1,
    textAlign: 'center',
    fontSize: FONT_SIZES.xs,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    width: '14.2857%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  dayCircle: {
    width: 36,
    height: 36,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayCircle: {
    borderWidth: 1.5,
    borderColor: COLORS.primary,
  },
  selectedCircle: {
    backgroundColor: COLORS.primary,
  },
  pressedCircle: {
    backgroundColor: COLORS.primaryLight,
  },
  dayText: {
    fontSize: FONT_SIZES.sm + 1,
    color: COLORS.textPrimary,
    fontWeight: '500',
  },
  todayText: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  selectedText: {
    color: COLORS.white,
    fontWeight: '700',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  todayBtn: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primaryLight,
  },
  todayBtnText: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
    color: COLORS.primary,
  },
  cancelBtn: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  cancelBtnText: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
