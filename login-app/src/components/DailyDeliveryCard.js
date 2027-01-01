import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatQuantityWithUnit,
  formatUnitShort,
  getProductByKey,
} from '../constants/products';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import { formatIndianDate, formatIndianDateReadable } from '../utils/date';
import { formatINR } from '../utils/money';

function EntryActions({ entry, onEdit, onDelete }) {
  if (!onEdit && !onDelete) {
    return null;
  }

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

const SHORT_MONTHS = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
];
const WEEKDAYS = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday',
  'Thursday', 'Friday', 'Saturday',
];

function getDateBadgeParts(isoDate) {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return { dayNum: '--', monthShort: '---', weekday: '' };
  }
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  return {
    dayNum: String(d).padStart(2, '0'),
    monthShort: SHORT_MONTHS[m - 1] || '---',
    weekday: WEEKDAYS[dt.getDay()] || '',
  };
}

function formatAuditTimestamp(ts) {
  if (!ts) return '';
  let dt = null;
  if (typeof ts.toDate === 'function') {
    dt = ts.toDate();
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) dt = parsed;
  }
  if (!dt) return '';
  try {
    return dt.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

function buildAuditText(entry) {
  const roleLabel = entry.createdByRole === 'worker' ? 'Worker' : 'Admin';
  const author = entry.createdByName
    ? `${entry.createdByName}${entry.createdByRole === 'worker' ? ' (Worker)' : ''}`
    : entry.createdByRole === 'worker'
      ? roleLabel
      : 'Admin';
  const timeStr = formatAuditTimestamp(entry.createdAt);
  return timeStr ? `By ${author} · ${timeStr}` : `By ${author}`;
}

function MilkShiftRow({
  label,
  iconName,
  badgeBg,
  badgeColor,
  entry,
  onEdit,
  onDelete,
  compact = false,
  showAuditMeta = false,
}) {
  return (
    <View style={[styles.itemRow, compact && styles.itemRowCompact]}>
      <View
        style={[
          styles.shiftBadge,
          compact && styles.shiftBadgeCompact,
          { backgroundColor: badgeBg },
        ]}
      >
        {compact && iconName ? (
          <Ionicons
            name={iconName}
            size={11}
            color={badgeColor}
            style={{ marginRight: 3 }}
          />
        ) : null}
        <Text
          style={[
            styles.shiftText,
            compact && styles.shiftTextCompact,
            { color: badgeColor },
          ]}
        >
          {label}
        </Text>
      </View>

      {compact ? (
        <View style={styles.compactMainCol}>
          <View style={styles.compactInlineMain}>
            <Text style={styles.itemTitleCompact} numberOfLines={1}>
              {formatQuantityWithUnit(entry.quantity, entry.unit)}
            </Text>
            <Text style={styles.itemRatePillText} numberOfLines={1}>
              @ {formatINR(entry.unitRatePaise)}/{formatUnitShort(entry.unit)}
            </Text>
          </View>
          {entry.note ? (
            <Text style={styles.itemNoteCompact} numberOfLines={1}>
              {entry.note}
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.itemMain}>
          <Text style={styles.itemTitle}>
            {formatQuantityWithUnit(entry.quantity, entry.unit)}
          </Text>
          <Text style={styles.itemSub}>
            {formatINR(entry.unitRatePaise)}/{formatUnitShort(entry.unit)}
            {entry.note ? ` · ${entry.note}` : ''}
          </Text>
          {showAuditMeta ? (
            <Text style={styles.auditMetaText} numberOfLines={1}>
              {buildAuditText(entry)}
            </Text>
          ) : null}
        </View>
      )}

      <Text style={[styles.itemAmount, compact && styles.itemAmountCompact]}>
        {formatINR(entry.totalAmountPaise)}
      </Text>
      <EntryActions entry={entry} onEdit={onEdit} onDelete={onDelete} />
    </View>
  );
}

function groupOtherEntriesByProduct(entries = [], catalogProducts = []) {
  const byProduct = new Map();

  for (const entry of entries) {
    const key = String(entry.productKey || entry.productName || 'other');
    const product = getProductByKey(entry.productKey, catalogProducts);

    if (!byProduct.has(key)) {
      byProduct.set(key, {
        key,
        label: entry.productName || product.label,
        icon: product.icon,
        entries: [],
        subtotalPaise: 0,
      });
    }

    const group = byProduct.get(key);
    group.entries.push(entry);
    group.subtotalPaise += Math.round(Number(entry.totalAmountPaise) || 0);
  }

  return Array.from(byProduct.values())
    .map((group) => ({
      ...group,
      entries: [...group.entries].sort((a, b) => {
        const aMs = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const bMs = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        if (aMs !== bMs) return aMs - bMs;
        return String(a.id || '').localeCompare(String(b.id || ''));
      }),
    }))
    .sort((a, b) => String(a.label).localeCompare(String(b.label)));
}

export default function DailyDeliveryCard({
  dayGroup,
  catalogProducts = [],
  onEditEntry,
  onDeleteEntry,
  onAddForDate,
  compact = false,
  showAuditMeta = false,
}) {
  const hasMilk =
    dayGroup.subahMilk.length > 0 || dayGroup.shaamMilk.length > 0;
  const hasOther = dayGroup.otherProducts.length > 0;
  const otherProductGroups = hasOther
    ? groupOtherEntriesByProduct(dayGroup.otherProducts, catalogProducts)
    : [];
  const totalItemsCount =
    dayGroup.subahMilk.length +
    dayGroup.shaamMilk.length +
    dayGroup.otherProducts.length;
  const dateBadge = compact ? getDateBadgeParts(dayGroup.date) : null;

  return (
    <View style={[styles.card, compact && styles.cardCompact]}>
      {/* Date Header & Day Total */}
      <View style={[styles.header, compact && styles.headerCompact]}>
        {compact ? (
          <View style={styles.dateBlockCompact}>
            <View style={styles.calendarPill}>
              <Text style={styles.calendarPillDay}>{dateBadge.dayNum}</Text>
              <Text style={styles.calendarPillMonth}>
                {dateBadge.monthShort}
              </Text>
            </View>
            <View>
              <Text style={styles.dateWeekdayCompact}>{dateBadge.weekday}</Text>
              <Text style={styles.dateMetaCompact}>
                {formatIndianDate(dayGroup.date)} · {totalItemsCount}{' '}
                {totalItemsCount === 1 ? 'item' : 'items'}
              </Text>
            </View>
          </View>
        ) : (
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
        )}

        {compact ? (
          <View style={styles.dayTotalPill}>
            <Text style={styles.dayTotalPillText}>
              {formatINR(dayGroup.dayTotalPaise)}
            </Text>
          </View>
        ) : (
          <View style={styles.totalBlock}>
            <Text style={styles.totalLabel}>Day Total</Text>
            <Text style={styles.totalValue}>
              {formatINR(dayGroup.dayTotalPaise)}
            </Text>
          </View>
        )}
      </View>

      {/* Doodh (Subah & Shaam managed separately) */}
      {hasMilk ? (
        <View style={[styles.subSection, compact && styles.subSectionCompact]}>
          {!compact ? (
            <View style={styles.subHeader}>
              <Ionicons name="water-outline" size={14} color={COLORS.primary} />
              <Text style={styles.subHeaderText}>Doodh</Text>
            </View>
          ) : null}

          {dayGroup.subahMilk.map((entry) => (
            <MilkShiftRow
              key={entry.id}
              label="Subah"
              iconName="sunny-outline"
              badgeBg={COLORS.morningBg}
              badgeColor={COLORS.morningText}
              entry={entry}
              onEdit={onEditEntry}
              onDelete={onDeleteEntry}
              compact={compact}
              showAuditMeta={showAuditMeta}
            />
          ))}

          {dayGroup.shaamMilk.map((entry) => (
            <MilkShiftRow
              key={entry.id}
              label="Shaam"
              iconName="moon-outline"
              badgeBg={COLORS.eveningBg}
              badgeColor={COLORS.eveningText}
              entry={entry}
              onEdit={onEditEntry}
              onDelete={onDeleteEntry}
              compact={compact}
              showAuditMeta={showAuditMeta}
            />
          ))}
        </View>
      ) : null}

      {/* Extra & Custom Products */}
      {hasOther ? (
        <View
          style={[
            styles.subSection,
            compact && styles.subSectionCompact,
            hasMilk && styles.subSectionSpaced,
          ]}
        >
          {!compact ? (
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
          ) : null}

          {otherProductGroups.map((group) => {
            if (group.entries.length === 1) {
              const entry = group.entries[0];
              return (
                <View
                  key={group.key}
                  style={[styles.itemRow, compact && styles.itemRowCompact]}
                >
                  <View
                    style={[
                      styles.prodIcon,
                      compact && styles.prodIconCompact,
                    ]}
                  >
                    <Ionicons
                      name={group.icon}
                      size={compact ? 13 : 15}
                      color={COLORS.eveningText}
                    />
                  </View>

                  {compact ? (
                    <View style={styles.compactMainCol}>
                      <View style={styles.compactInlineMain}>
                        <Text style={styles.itemTitleCompact} numberOfLines={1}>
                          {entry.productName || group.label}
                        </Text>
                        <Text style={styles.itemRatePillText} numberOfLines={1}>
                          {formatQuantityWithUnit(entry.quantity, entry.unit)} ×{' '}
                          {formatINR(entry.unitRatePaise)}
                        </Text>
                      </View>
                      {entry.note ? (
                        <Text style={styles.itemNoteCompact} numberOfLines={1}>
                          {entry.note}
                        </Text>
                      ) : null}
                    </View>
                  ) : (
                    <View style={styles.itemMain}>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {entry.productName || group.label}
                      </Text>
                      <Text style={styles.itemSub} numberOfLines={2}>
                        {formatQuantityWithUnit(entry.quantity, entry.unit)} ×{' '}
                        {formatINR(entry.unitRatePaise)}
                        {entry.note ? ` · ${entry.note}` : ''}
                      </Text>
                      {showAuditMeta ? (
                        <Text style={styles.auditMetaText} numberOfLines={1}>
                          {buildAuditText(entry)}
                        </Text>
                      ) : null}
                    </View>
                  )}

                  <Text
                    style={[
                      styles.itemAmount,
                      compact && styles.itemAmountCompact,
                    ]}
                  >
                    {formatINR(entry.totalAmountPaise)}
                  </Text>
                  <EntryActions
                    entry={entry}
                    onEdit={onEditEntry}
                    onDelete={onDeleteEntry}
                  />
                </View>
              );
            }

            return (
              <View
                key={group.key}
                style={[
                  styles.prodGroupBox,
                  compact && styles.prodGroupBoxCompact,
                ]}
              >
                <View style={styles.prodGroupHeader}>
                  <View
                    style={[
                      styles.prodIcon,
                      compact && styles.prodIconCompact,
                    ]}
                  >
                    <Ionicons
                      name={group.icon}
                      size={compact ? 13 : 15}
                      color={COLORS.eveningText}
                    />
                  </View>

                  <View style={styles.prodGroupTitleWrap}>
                    <Text
                      style={[
                        styles.itemTitle,
                        compact && styles.itemTitleCompact,
                      ]}
                      numberOfLines={1}
                    >
                      {group.label}
                    </Text>
                    <View style={styles.countBadge}>
                      <Text style={styles.countBadgeText}>
                        {group.entries.length} entries
                      </Text>
                    </View>
                  </View>

                  <Text
                    style={[
                      styles.groupSubtotal,
                      compact && styles.itemAmountCompact,
                    ]}
                  >
                    {formatINR(group.subtotalPaise)}
                  </Text>
                </View>

                <View
                  style={[
                    styles.prodGroupEntries,
                    compact && styles.prodGroupEntriesCompact,
                  ]}
                >
                  {group.entries.map((entry, idx) => (
                    <View
                      key={entry.id}
                      style={[
                        styles.groupEntryRow,
                        compact && styles.groupEntryRowCompact,
                      ]}
                    >
                      <Text style={styles.entryIndex}>#{idx + 1}</Text>
                      <View style={styles.itemMain}>
                        <Text style={styles.entryQtyText}>
                          {formatQuantityWithUnit(entry.quantity, entry.unit)} ×{' '}
                          {formatINR(entry.unitRatePaise)}
                        </Text>
                        {entry.note ? (
                          <Text style={styles.itemSub} numberOfLines={1}>
                            {entry.note}
                          </Text>
                        ) : null}
                        {showAuditMeta ? (
                          <Text style={styles.auditMetaText} numberOfLines={1}>
                            {buildAuditText(entry)}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={styles.entryAmountText}>
                        {formatINR(entry.totalAmountPaise)}
                      </Text>
                      <EntryActions
                        entry={entry}
                        onEdit={onEditEntry}
                        onDelete={onDeleteEntry}
                      />
                    </View>
                  ))}
                </View>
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
  cardCompact: {
    borderRadius: RADII.lg,
    marginBottom: SPACING.sm + 2,
    borderColor: COLORS.borderLight,
    elevation: 2,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  headerCompact: {
    backgroundColor: COLORS.white,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 1,
    borderBottomColor: COLORS.surface,
  },
  dateBlockCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
  },
  calendarPill: {
    width: 38,
    height: 38,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarPillDay: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '800',
    color: COLORS.primary,
    lineHeight: 16,
  },
  calendarPillMonth: {
    fontSize: 9,
    fontWeight: '700',
    color: COLORS.primary,
    letterSpacing: 0.5,
  },
  dateWeekdayCompact: {
    fontSize: FONT_SIZES.base - 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
    lineHeight: 18,
  },
  dateMetaCompact: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  dayTotalPill: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm + 3,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  dayTotalPillText: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '800',
    color: COLORS.primary,
  },
  subSectionCompact: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xs + 3,
    paddingBottom: SPACING.xs + 3,
  },
  itemRowCompact: {
    paddingVertical: 4,
    gap: SPACING.sm,
  },
  shiftBadgeCompact: {
    flexDirection: 'row',
    justifyContent: 'center',
    minWidth: 64,
    paddingHorizontal: SPACING.xs + 3,
    paddingVertical: 4,
  },
  shiftTextCompact: {
    fontSize: 11,
    fontWeight: '700',
  },
  compactMainCol: {
    flex: 1,
  },
  compactInlineMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  itemTitleCompact: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  itemRatePillText: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  itemNoteCompact: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  itemAmountCompact: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  prodIconCompact: {
    width: 28,
    height: 28,
    borderRadius: RADII.sm + 1,
  },
  prodGroupBoxCompact: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 3,
    marginVertical: 3,
    borderRadius: RADII.md,
  },
  prodGroupEntriesCompact: {
    marginTop: 5,
    paddingTop: 4,
    gap: 1,
  },
  groupEntryRowCompact: {
    paddingVertical: 3,
  },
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
  prodGroupBox: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 3,
    marginVertical: SPACING.xs,
  },
  prodGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  prodGroupTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    flexWrap: 'wrap',
  },
  countBadge: {
    backgroundColor: COLORS.eveningBg,
    paddingHorizontal: SPACING.xs + 3,
    paddingVertical: 2,
    borderRadius: RADII.full,
  },
  countBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.eveningText,
  },
  groupSubtotal: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  prodGroupEntries: {
    marginTop: SPACING.xs + 2,
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    gap: 2,
  },
  groupEntryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    gap: SPACING.xs + 2,
  },
  entryIndex: {
    minWidth: 22,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  entryQtyText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  entryAmountText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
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
  auditMetaText: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 2,
    fontStyle: 'italic',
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
