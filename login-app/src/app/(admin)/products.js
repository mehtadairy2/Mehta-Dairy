import { useCallback, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Card from '../../components/Card';
import EmptyState from '../../components/EmptyState';
import InputField from '../../components/InputField';
import LoadingView from '../../components/LoadingView';
import PrimaryButton from '../../components/PrimaryButton';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import {
  STANDARD_PRODUCTS,
  UNIT_FULL_LABELS,
  UNIT_OPTIONS,
} from '../../constants/products';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import {
  createCustomProduct,
  getFriendlyFirestoreError,
  listCustomProducts,
  setCustomProductActive,
  updateCustomProduct,
} from '../../services/dairyService';
import {
  formatINR,
  paiseToRupeesInput,
  rupeesToPaise,
} from '../../utils/money';

export default function AdminProductsScreen() {
  const { user } = useAuth();

  const [customProducts, setCustomProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [label, setLabel] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [defaultUnit, setDefaultUnit] = useState('item');
  const [defaultRate, setDefaultRate] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [togglingKey, setTogglingKey] = useState('');

  const loadProducts = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');

    try {
      const list = await listCustomProducts({ includeInactive: true });
      setCustomProducts(list);
    } catch (err) {
      setError(getFriendlyFirestoreError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadProducts(false);
    }, [loadProducts])
  );

  const openAddModal = () => {
    setEditingProduct(null);
    setLabel('');
    setSubtitle('');
    setDefaultUnit('item');
    setDefaultRate('');
    setFormError('');
    setModalVisible(true);
  };

  const openEditModal = (product) => {
    setEditingProduct(product);
    setLabel(product.label || '');
    setSubtitle(product.subtitle === 'Custom' ? '' : product.subtitle || '');
    setDefaultUnit(product.defaultUnit || 'item');
    setDefaultRate(
      product.defaultRatePaise
        ? paiseToRupeesInput(product.defaultRatePaise)
        : ''
    );
    setFormError('');
    setModalVisible(true);
  };

  const handleSave = async () => {
    setFormError('');
    const cleanLabel = label.trim();
    if (!cleanLabel) {
      setFormError('Please enter a product name (e.g. Paneer, Khoya, Makkhan).');
      return;
    }

    let defaultRatePaise = null;
    if (defaultRate.trim()) {
      const parsed = rupeesToPaise(defaultRate);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        setFormError('Default rate must be a valid positive amount in ₹.');
        return;
      }
      defaultRatePaise = parsed;
    }

    setSaving(true);
    setSuccessMsg('');
    try {
      if (editingProduct) {
        await updateCustomProduct(editingProduct.key, {
          label: cleanLabel,
          subtitle,
          defaultUnit,
          defaultRatePaise,
        });
        setSuccessMsg(
          `"${cleanLabel}" updated. Purani entries aur bills ke saved product names aur rates bilkul change nahi honge.`
        );
      } else {
        await createCustomProduct({
          label: cleanLabel,
          subtitle,
          defaultUnit,
          defaultRatePaise,
          adminUid: user?.uid || '',
        });
        setSuccessMsg(
          `"${cleanLabel}" added! Ab aap ise kisi bhi customer ke detail page se assign kar sakte hain.`
        );
      }
      setModalVisible(false);
      await loadProducts(true);
    } catch (err) {
      setFormError(getFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (product, nextActive) => {
    setTogglingKey(product.key);
    setError('');
    setSuccessMsg('');
    try {
      await setCustomProductActive(product.key, nextActive);
      setCustomProducts((prev) =>
        prev.map((item) =>
          item.key === product.key ? { ...item, active: nextActive } : item
        )
      );
      setSuccessMsg(
        nextActive
          ? `"${product.label}" reactivated.`
          : `"${product.label}" deactivated. Purani entries aur bills safe hain.`
      );
    } catch (err) {
      setError(getFriendlyFirestoreError(err));
    } finally {
      setTogglingKey('');
    }
  };

  if (loading && !refreshing) {
    return <LoadingView message="Loading products..." />;
  }

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadProducts(true)}
            colors={[COLORS.primary]}
          />
        }
      >
        <View style={styles.topRow}>
          <Text style={styles.helperText}>
            Standard products ke alawa apne custom products (Paneer, Makkhan,
            Khoya, etc.) yahan manage karein.
          </Text>
          <Pressable onPress={openAddModal} style={styles.addBtn}>
            <Ionicons name="add" size={18} color={COLORS.white} />
            <Text style={styles.addBtnText}>Add</Text>
          </Pressable>
        </View>

        {error ? (
          <StateBanner
            type="error"
            message={error}
            actionLabel="Retry"
            onAction={() => loadProducts(false)}
            style={styles.gap}
          />
        ) : null}
        {successMsg ? (
          <StateBanner type="success" message={successMsg} style={styles.gap} />
        ) : null}

        <Card style={styles.gap}>
          <Text style={styles.sectionTitle}>Standard Products</Text>
          {STANDARD_PRODUCTS.map((prod, idx) => (
            <View key={prod.key}>
              {idx > 0 ? <View style={styles.divider} /> : null}
              <View style={styles.productRow}>
                <View style={styles.iconWrap}>
                  <Ionicons name={prod.icon} size={19} color={COLORS.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.productName}>{prod.label}</Text>
                  <Text style={styles.productMeta}>
                    {prod.subtitle} · Default{' '}
                    {UNIT_FULL_LABELS[prod.defaultUnit] || prod.defaultUnit}
                  </Text>
                </View>
                <View style={styles.builtInBadge}>
                  <Text style={styles.builtInText}>Built-in</Text>
                </View>
              </View>
            </View>
          ))}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>
            Custom Products ({customProducts.length})
          </Text>
          {customProducts.length === 0 ? (
            <EmptyState
              icon="cube-outline"
              title="No custom products yet"
              message="Tap Add to create products like Paneer, Makkhan, or Khoya and assign customer-specific rates."
              actionTitle="Add Custom Product"
              onAction={openAddModal}
            />
          ) : (
            customProducts.map((prod, idx) => (
              <View key={prod.key}>
                {idx > 0 ? <View style={styles.divider} /> : null}
                <View style={styles.productRow}>
                  <View
                    style={[
                      styles.iconWrap,
                      !prod.active && styles.iconWrapInactive,
                    ]}
                  >
                    <Ionicons
                      name="cube-outline"
                      size={19}
                      color={prod.active ? COLORS.primary : COLORS.textMuted}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.productName,
                        !prod.active && styles.textInactive,
                      ]}
                    >
                      {prod.label}
                    </Text>
                    <Text style={styles.productMeta}>
                      {prod.subtitle ? `${prod.subtitle} · ` : ''}
                      {UNIT_FULL_LABELS[prod.defaultUnit] || prod.defaultUnit}
                      {prod.defaultRatePaise
                        ? ` · Default ${formatINR(prod.defaultRatePaise)}`
                        : ''}
                    </Text>
                  </View>
                  <View style={styles.actions}>
                    <Pressable
                      onPress={() => openEditModal(prod)}
                      hitSlop={8}
                      style={styles.editBtn}
                      accessibilityLabel={`Edit ${prod.label}`}
                    >
                      <Ionicons
                        name="create-outline"
                        size={18}
                        color={COLORS.primary}
                      />
                    </Pressable>
                    <Switch
                      value={Boolean(prod.active)}
                      onValueChange={(next) => handleToggleActive(prod, next)}
                      disabled={togglingKey === prod.key}
                      trackColor={{
                        false: COLORS.border,
                        true: COLORS.primaryBorder,
                      }}
                      thumbColor={
                        prod.active ? COLORS.primary : COLORS.textMuted
                      }
                    />
                  </View>
                </View>
              </View>
            ))
          )}
        </Card>
      </ScrollView>

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingProduct ? 'Edit Custom Product' : 'Add Custom Product'}
              </Text>
              <Pressable onPress={() => setModalVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled">
              {formError ? (
                <StateBanner
                  type="error"
                  message={formError}
                  style={{ marginBottom: SPACING.md }}
                />
              ) : null}

              <InputField
                label="Product Name"
                value={label}
                onChangeText={setLabel}
                placeholder="e.g. Paneer, Makkhan, Khoya"
                autoCapitalize="words"
                leftIcon="cube-outline"
              />

              <InputField
                label="Description (Optional)"
                value={subtitle}
                onChangeText={setSubtitle}
                placeholder="e.g. Fresh Malai Paneer"
                autoCapitalize="sentences"
                leftIcon="document-text-outline"
              />

              <Text style={styles.fieldLabel}>Default Unit</Text>
              <View style={styles.chipRow}>
                {UNIT_OPTIONS.map((unitOpt) => {
                  const selected = defaultUnit === unitOpt.key;
                  return (
                    <Pressable
                      key={unitOpt.key}
                      onPress={() => setDefaultUnit(unitOpt.key)}
                      style={[styles.chip, selected && styles.chipActive]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextActive,
                        ]}
                      >
                        {unitOpt.label} ({unitOpt.full})
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <InputField
                label="Default Rate in ₹ (Optional)"
                value={defaultRate}
                onChangeText={setDefaultRate}
                placeholder="e.g. 380"
                keyboardType="decimal-pad"
                leftIcon="pricetag-outline"
              />

              <Text style={styles.modalNote}>
                Rename ya deactivate karne par purani delivery entries aur bills
                ke saved product name, rate aur amount change nahi honge.
              </Text>

              <PrimaryButton
                title={editingProduct ? 'Save Changes' : 'Create Product'}
                onPress={handleSave}
                loading={saving}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.pageBackground,
  },
  content: {
    padding: SPACING.base,
    paddingBottom: SPACING.xxl,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.base,
  },
  helperText: {
    flex: 1,
    fontSize: FONT_SIZES.xs + 1,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.full,
  },
  addBtnText: {
    color: COLORS.white,
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
  },
  gap: {
    marginBottom: SPACING.base,
  },
  sectionTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
  },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.md,
    gap: SPACING.sm + 2,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm + 2,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapInactive: {
    backgroundColor: COLORS.surface,
  },
  productName: {
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  textInactive: {
    color: COLORS.textMuted,
  },
  productMeta: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  builtInBadge: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  builtInText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  editBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    padding: SPACING.xl,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.base,
  },
  modalTitle: {
    fontSize: FONT_SIZES.lg,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  fieldLabel: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs + 2,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.base,
  },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  chipTextActive: {
    color: COLORS.white,
  },
  modalNote: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    lineHeight: 17,
    marginBottom: SPACING.base,
  },
});
