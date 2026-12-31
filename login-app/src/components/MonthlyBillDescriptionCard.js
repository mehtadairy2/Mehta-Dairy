import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatQuantityWithUnit,
  getProductByKey,
} from '../constants/products';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import { formatBillingMonthLabel } from '../utils/date';
import { buildMonthlyProductBreakdown, formatINR } from '../utils/money';

export default function MonthlyBillDescriptionCard({
  customerName,
  billingMonth,
  deliveries = [],
  paidAmountPaise = 0,
  previousNetBalancePaise = 0,
  totalDuePaise,
}) {
  const breakdown = useMemo(
    () => buildMonthlyProductBreakdown(deliveries),
    [deliveries]
  );

  const allItems = useMemo(
    () => [...breakdown.milkItems, ...breakdown.otherProductItems],
    [breakdown.milkItems, breakdown.otherProductItems]
  );

  const safePrevPaise = Math.round(Number(previousNetBalancePaise) || 0);
  const isPrevAdvance = safePrevPaise < 0;
  const computedTotalDue = Number.isFinite(totalDuePaise)
    ? totalDuePaise
    : safePrevPaise + breakdown.grandTotalPaise - paidAmountPaise;
  const isAdvance = computedTotalDue < 0;
  const isPaid =
    (breakdown.grandTotalPaise > 0 || safePrevPaise > 0) &&
    computedTotalDue === 0;

  let statusLabel = 'NO BILL';
  let statusBg = 'rgba(255,255,255,0.22)';
  if (isAdvance) {
    statusLabel = 'ADVANCE';
    statusBg = COLORS.success;
  } else if (isPaid) {
    statusLabel = 'PAID';
    statusBg = COLORS.success;
  } else if (paidAmountPaise > 0 && computedTotalDue > 0) {
    statusLabel = 'PARTIAL';
    statusBg = '#D97706';
  } else if (computedTotalDue > 0) {
    statusLabel = 'DUE';
    statusBg = COLORS.error;
  }

  return (
    <View style={styles.card}>
      {/* Screenshot-Ready Brand Header (Current Month Only) */}
      <View style={styles.brandHeader}>
        <View style={{ flex: 1 }}>
          <View style={styles.brandTopRow}>
            <Ionicons
              name="receipt-outline"
              size={13}
              color="rgba(255,255,255,0.85)"
            />
            <Text style={styles.brandEyebrow}>MEHTA DAIRY · BILL SUMMARY</Text>
          </View>
          {customerName ? (
            <Text style={styles.customerName} numberOfLines={1}>
              {customerName}
            </Text>
          ) : null}
          <Text style={styles.monthText}>
            {formatBillingMonthLabel(billingMonth)}
          </Text>
        </View>

        <View style={[styles.statusPill, { backgroundColor: statusBg }]}>
          <Text style={styles.statusPillText}>{statusLabel}</Text>
        </View>
      </View>

      <View style={styles.cardBody}>
        {/* Itemized Current Month Table (Doodh, Dahi, Chhaach, Paneer, Ghee, Custom) */}
        <View style={styles.tableBox}>
          <View style={styles.tableHeader}>
            <Text style={[styles.colHeader, styles.colItem]}>ITEM</Text>
            <Text style={[styles.colHeader, styles.colQtyRate]}>
              QTY × RATE
            </Text>
            <Text style={[styles.colHeader, styles.colAmount]}>AMOUNT</Text>
          </View>

          {allItems.length === 0 ? (
            <View style={styles.tableEmptyRow}>
              <Text style={styles.tableEmptyText}>
                Is mahine abhi koi entry nahi hai
              </Text>
            </View>
          ) : (
            allItems.map((item, idx) => {
              const isMilk = item.productKey === 'doodh';
              const product = getProductByKey(item.productKey);
              return (
                <View
                  key={item.key}
                  style={[
                    styles.tableRow,
                    idx > 0 && styles.tableRowDivider,
                  ]}
                >
                  <View style={[styles.colItem, styles.itemCell]}>
                    <View
                      style={[
                        styles.itemDot,
                        {
                          backgroundColor: isMilk
                            ? COLORS.primaryLight
                            : COLORS.eveningBg,
                        },
                      ]}
                    >
                      <Ionicons
                        name={isMilk ? 'water-outline' : product.icon}
                        size={12}
                        color={isMilk ? COLORS.primary : COLORS.eveningText}
                      />
                    </View>
                    <Text style={styles.itemNameText} numberOfLines={1}>
                      {item.productName || product.label}
                    </Text>
                  </View>

                  <Text
                    style={[styles.qtyRateText, styles.colQtyRate]}
                    numberOfLines={1}
                  >
                    {formatQuantityWithUnit(item.quantity, item.unit)} ×{' '}
                    {formatINR(item.unitRatePaise)}
                  </Text>

                  <Text style={[styles.amountText, styles.colAmount]}>
                    {formatINR(item.totalAmountPaise)}
                  </Text>
                </View>
              );
            })
          )}

          <View style={styles.tableSubtotalRow}>
            <Text style={styles.tableSubtotalLabel}>
              Total Bill ({formatBillingMonthLabel(billingMonth)})
            </Text>
            <Text style={styles.tableSubtotalValue}>
              {formatINR(breakdown.grandTotalPaise)}
            </Text>
          </View>
        </View>

        {/* Combined Totals Box (No separate Previous Balance banner) */}
        <View style={styles.totalsBox}>
          <View style={styles.totalLine}>
            <Text style={styles.totalLabel}>
              {isPrevAdvance ? 'Previous Advance' : 'Previous Balance'}
            </Text>
            <Text
              style={[
                styles.totalValue,
                isPrevAdvance && { color: COLORS.success },
              ]}
            >
              {isPrevAdvance
                ? `- ${formatINR(Math.abs(safePrevPaise))}`
                : formatINR(safePrevPaise)}
            </Text>
          </View>

          <View style={styles.totalLine}>
            <Text style={styles.totalLabel}>Current Month Bill</Text>
            <Text style={styles.totalValue}>
              + {formatINR(breakdown.grandTotalPaise)}
            </Text>
          </View>

          <View style={styles.totalLine}>
            <Text style={[styles.totalLabel, { color: COLORS.success }]}>
              Current Month Jama
            </Text>
            <Text style={[styles.totalValue, { color: COLORS.success }]}>
              - {formatINR(paidAmountPaise)}
            </Text>
          </View>

          <View style={styles.grandDivider} />

          <View style={styles.totalLine}>
            <Text style={styles.grandLabel}>
              {isAdvance ? 'Advance / Credit' : 'Total Due'}
            </Text>
            <Text
              style={[
                styles.balanceValue,
                {
                  color:
                    computedTotalDue > 0
                      ? COLORS.error
                      : isAdvance || isPaid
                        ? COLORS.success
                        : COLORS.textPrimary,
                },
              ]}
            >
              {formatINR(
                isAdvance ? Math.abs(computedTotalDue) : computedTotalDue
              )}
            </Text>
          </View>
        </View>

        <Text style={styles.receiptFooter}>Mehta Dairy · Thank you!</Text>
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
    overflow: 'hidden',
    elevation: 3,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.base,
    paddingVertical: SPACING.md,
  },
  brandTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 2,
  },
  brandEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.85)',
    letterSpacing: 0.8,
  },
  customerName: {
    fontSize: FONT_SIZES.lg,
    fontWeight: '800',
    color: COLORS.white,
  },
  monthText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.9)',
    marginTop: 1,
  },
  statusPill: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.white,
    letterSpacing: 0.5,
  },
  cardBody: {
    padding: SPACING.md,
  },
  tableBox: {
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.md,
    overflow: 'hidden',
    marginBottom: SPACING.sm + 2,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  colHeader: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 0.4,
  },
  colItem: {
    flex: 1.25,
  },
  colQtyRate: {
    flex: 1.15,
    textAlign: 'right',
    paddingRight: SPACING.sm,
  },
  colAmount: {
    minWidth: 68,
    textAlign: 'right',
  },
  tableEmptyRow: {
    paddingVertical: SPACING.md,
    alignItems: 'center',
  },
  tableEmptyText: {
    fontSize: FONT_SIZES.xs + 1,
    color: COLORS.textMuted,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 3,
    backgroundColor: COLORS.white,
  },
  tableRowDivider: {
    borderTopWidth: 1,
    borderTopColor: COLORS.surface,
  },
  itemCell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  itemDot: {
    width: 22,
    height: 22,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemNameText: {
    flex: 1,
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  qtyRateText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  amountText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  tableSubtotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.primaryLight,
    borderTopWidth: 1,
    borderTopColor: COLORS.primaryBorder,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 7,
  },
  tableSubtotalLabel: {
    fontSize: FONT_SIZES.xs,
    fontWeight: '700',
    color: COLORS.primary,
  },
  tableSubtotalValue: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '800',
    color: COLORS.primary,
  },
  totalsBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    gap: 5,
  },
  totalLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.md,
  },
  totalLabel: {
    flex: 1,
    fontSize: FONT_SIZES.xs + 1,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  totalValue: {
    fontSize: FONT_SIZES.sm + 1,
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  grandDivider: {
    height: 1.25,
    backgroundColor: COLORS.border,
    marginVertical: 2,
  },
  grandLabel: {
    fontSize: FONT_SIZES.md,
    color: COLORS.textPrimary,
    fontWeight: '800',
  },
  balanceValue: {
    fontSize: FONT_SIZES.xl,
    fontWeight: '800',
  },
  receiptFooter: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: SPACING.sm,
    letterSpacing: 0.3,
  },
});
