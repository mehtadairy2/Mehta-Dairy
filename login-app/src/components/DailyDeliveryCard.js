import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatQuantityWithUnit,
  formatUnitShort,
  getProductByKey,
  SHIFT_LABELS,
} from '../constants/products';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import { formatIndianDate, formatIndianDateReadable } from '../utils/date';
import { formatINR } from '../utils/money';

function EntryActions({ entry, onEdit, onDelete }) {
  return (
    <View style={styles.actions}>
      {onEdit ? (
        <Pressable
          onPress={() => onEdit(entry)}
          hitSlop={8}
          accessibilityLabel={`Edit ${entry.productName || entry.productKey}`}
          style={styles.actionBtn}
        >
          <Ionicons name="create-outline" size={17} color={COLORS.primary} />
        </Pressable>
      ) : null}
      {onDelete ? (
        <Pressable
          onPress={() => onDelete(entry)}
          hitSlop={8}
          accessibilityLabel={`Delete ${entry.productName || entry.productKey}`}
          style={styles.actionBtn}
        >
          <Ionicons name="trash-outline" size={17} color={COLORS.error} />
        </Pressable>
      ) : null}
    </View>
  );
}

function MilkShiftRow({ label, badgeBg, badgeColor, entry, onEdit, onDelete }) {
  return (
    <View style={styles.itemRow}>
      <View style={[styles.shiftBadge, { backgroundColor: badgeBg }]}>
        <Text style={[styles.shiftText, { color: badgeColor }]}>{label}</Text>
      </View>

      <View style={styles.itemMain}>
        <Text style={styles.itemTitle}>
          {formatQuantityWithUnit(entry.quantity, entry.unit)}
        </Text>
        <Text style={styles.itemSub}>
          {formatINR(entry.unitRatePaise)}/{formatUnitShort(entry.unit)}
          {entry.note ? ` · ${entry.note}` : ''}
        </Text>
      </View>

      <Text style={styles.itemAmount}>{formatINR(entry.totalAmountPaise)}</Text>
      <EntryActions entry={entry} onEdit={onEdit} onDelete={onDelete} />
    </View>
  );
}

export default function DailyDeliveryCard({
  dayGroup,
  catalogProducts = [],
  onEditEntry,
  onDeleteEntry,
  onAddForDate,
}) {
  const hasMilk =
    dayGroup.subahMilk.length > 0 || dayGroup.shaamMilk.length > 0;
  const hasOther = dayGroup.otherProducts.length > 0;

  return (
    <View style={styles.card}>
      {/* Date Header & Day Total */}
      <View style={styles.header}>
        <View style={styles.dateBlock}>
          <Ionicons
            name="calendar-outline"
            size={16}
            color={COLORS.primary}
            style={{ marginRight: 6 }}
          />
          <View>
            <Text style={styles.dateReadable}>
              {formatIndianDateReadable(dayGroup.date)}
            </Text>
            <Text style={styles.dateNumeric}>
              {formatIndianDate(dayGroup.date)}
            </Text>
          </View>
        </View>

        <View style={styles.totalBlock}>
          <Text style={styles.totalLabel}>Day Total</Text>
          <Text style={styles.totalValue}>
            {formatINR(dayGroup.dayTotalPaise)}
          </Text>
        </View>
      </View>

      {/* Doodh (Subah & Shaam managed separately) */}
      {hasMilk ? (
        <View style={styles.subSection}>
          <View style={styles.subHeader}>
            <Ionicons name="water-outline" size={14} color={COLORS.primary} />
            <Text style={styles.subHeaderText}>Doodh</Text>
          </View>

          {dayGroup.subahMilk.map((entry) => (
            <MilkShiftRow
              key={entry.id}
              label="Subah"
              badgeBg={COLORS.morningBg}
              badgeColor={COLORS.morningText}
              entry={entry}
              onEdit={onEditEntry}
              onDelete={onDeleteEntry}
            />
          ))}

          {dayGroup.shaamMilk.map((entry) => (
            <MilkShiftRow
              key={entry.id}
              label="Shaam"
              badgeBg={COLORS.eveningBg}
              badgeColor={COLORS.eveningText}
              entry={entry}
              onEdit={onEditEntry}
              onDelete={onDeleteEntry}
            />
          ))}
        </View>
      ) : null}

      {/* Extra & Custom Products */}
      {hasOther ? (
        <View style={[styles.subSection, hasMilk && styles.subSectionSpaced]}>
          <View style={styles.subHeader}>
            <Ionicons
              name="cube-outline"
              size={14}
              color={COLORS.eveningText}
            />
            <Text style={[styles.subHeaderText, { color: COLORS.eveningText }]}>
              Products
            </Text>
          </View>

          {dayGroup.otherProducts.map((entry) => {
            const product = getProductByKey(entry.productKey, catalogProducts);

            return (
              <View key={entry.id} style={styles.itemRow}>
                <View style={styles.prodIcon}>
                  <Ionicons
                    name={product.icon}
                    size={15}
                    color={COLORS.eveningText}
                  />
                </View>

                <View style={styles.itemMain}>
                  <Text style={styles.itemTitle} numberOfLines={1}>
                    {entry.productName || product.label}
                  </Text>
                  <Text style={styles.itemSub} numberOfLines={2}>
                    {SHIFT_LABELS[entry.shift] || entry.shift} ·{' '}
                    {formatQuantityWithUnit(entry.quantity, entry.unit)} ×{' '}
                    {formatINR(entry.unitRatePaise)}
                    {entry.note ? ` · ${entry.note}` : ''}
                  </Text>
                </View>

                <Text style={styles.itemAmount}>
                  {formatINR(entry.totalAmountPaise)}
                </Text>
                <EntryActions
                  entry={entry}
                  onEdit={onEditEntry}
                  onDelete={onDeleteEntry}
                />
              </View>
            );
          })}
        </View>
      ) : null}

      {onAddForDate ? (
        <Pressable
          onPress={() => onAddForDate(dayGroup.date)}
          style={({ pressed }) => [
            styles.addDateBtn,
            pressed && { backgroundColor: COLORS.primaryLight },
          ]}
        >
          <Ionicons name="add-circle-outline" size={15} color={COLORS.primary} />
          <Text style={styles.addDateBtnText}>Add entry for this date</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: SPACING.md,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  dateBlock: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dateReadable: {
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  dateNumeric: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  totalBlock: {
    alignItems: 'flex-end',
  },
  totalLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
  },
  totalValue: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.primary,
  },
  subSection: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm + 2,
    paddingBottom: SPACING.xs,
  },
  subSectionSpaced: {
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: SPACING.xs,
  },
  subHeaderText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.xs + 3,
    gap: SPACING.sm,
  },
  shiftBadge: {
    minWidth: 52,
    alignItems: 'center',
    paddingHorizontal: SPACING.xs + 2,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  shiftText: {
    fontSize: 11,
    fontWeight: '700',
  },
  prodIcon: {
    width: 30,
    height: 30,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.eveningBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemMain: {
    flex: 1,
  },
  itemTitle: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  itemSub: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  itemAmount: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionBtn: {
    padding: 4,
  },
  addDateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.surface,
  },
  addDateBtnText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '600',
    color: COLORS.primary,
  },
});
