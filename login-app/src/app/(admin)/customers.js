import { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import EmptyState from '../../components/EmptyState';
import InputField from '../../components/InputField';
import LoadingView from '../../components/LoadingView';
import PrimaryButton from '../../components/PrimaryButton';
import StateBanner from '../../components/StateBanner';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import {
  createCustomer,
  getFriendlyFirestoreError,
  listCustomers,
} from '../../services/dairyService';
import { formatINR } from '../../utils/money';
import { getProductByKey } from '../../constants/products';
import { validateCustomerForm } from '../../utils/validation';

export default function AdminCustomersScreen() {
  const router = useRouter();

  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('active'); // 'all' | 'active' | 'inactive'

  const [modalVisible, setModalVisible] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [formErrors, setFormErrors] = useState({});
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadCustomers = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');

    try {
      const data = await listCustomers({ includeInactive: true });
      setCustomers(data);
    } catch (err) {
      setError(getFriendlyFirestoreError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadCustomers(false);
    }, [loadCustomers])
  );

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (filter === 'active' && !c.active) return false;
      if (filter === 'inactive' && c.active) return false;
      if (!q) return true;
      return (
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.phone || '').toLowerCase().includes(q) ||
        String(c.address || '').toLowerCase().includes(q)
      );
    });
  }, [customers, filter, search]);

  const openAddModal = () => {
    setName('');
    setPhone('');
    setAddress('');
    setFormErrors({});
    setSaveError('');
    setModalVisible(true);
  };

  const handleAddCustomer = async () => {
    setSaveError('');
    const { errors, isValid } = validateCustomerForm({ name, phone, address });
    if (!isValid) {
      setFormErrors(errors);
      return;
    }

    setSaving(true);
    try {
      const newId = await createCustomer({ name, phone, address });
      setModalVisible(false);
      await loadCustomers(false);
      router.push(`/(admin)/customer/${newId}`);
    } catch (err) {
      setSaveError(getFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !refreshing) {
    return <LoadingView message="Loading customers..." />;
  }

  return (
    <View style={styles.root}>
      <View style={styles.topControls}>
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={18} color={COLORS.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Search name or mobile..."
            placeholderTextColor={COLORS.placeholder}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={COLORS.placeholder} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.filterRow}>
          {[
            { key: 'active', label: 'Active' },
            { key: 'inactive', label: 'Inactive' },
            { key: 'all', label: 'All' },
          ].map((item) => {
            const active = filter === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setFilter(item.key)}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    active && styles.filterChipTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}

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
            onAction={() => loadCustomers(false)}
            style={{ marginTop: SPACING.sm }}
          />
        ) : null}
      </View>

      <FlatList
        data={filteredCustomers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadCustomers(true)}
            colors={[COLORS.primary]}
          />
        }
        ListEmptyComponent={
          <EmptyState
            icon="people-outline"
            title="No customers found"
            message="Add your first customer to set their custom milk rate and record daily deliveries."
            actionTitle="Add Customer"
            onAction={openAddModal}
          />
        }
        renderItem={({ item }) => {
          const rates = item.currentRates || {};
          const assignedProducts = Object.values(rates).filter(
            (r) => r && r.active !== false
          );
          const milkRate = rates.doodh && rates.doodh.active !== false ? rates.doodh : null;
          const productSummary =
            assignedProducts.length > 0
              ? assignedProducts
                  .map((p) => p.label || getProductByKey(p.productKey).label)
                  .join(', ')
              : 'No products assigned';

          return (
            <View style={styles.customerCardWrap}>
              <Pressable
                onPress={() => router.push(`/(admin)/customer/${item.id}`)}
                style={({ pressed }) => [
                  styles.customerCardTop,
                  pressed && styles.cardPressed,
                ]}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {String(item.name || 'C').charAt(0).toUpperCase()}
                  </Text>
                </View>

                <View style={styles.cardBody}>
                  <View style={styles.cardTopRow}>
                    <Text style={styles.name} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor: item.active
                            ? COLORS.successBackground
                            : COLORS.surface,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusText,
                          {
                            color: item.active
                              ? COLORS.success
                              : COLORS.textMuted,
                          },
                        ]}
                      >
                        {item.active ? 'Active' : 'Inactive'}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.phone}>{item.phone}</Text>
                  <Text style={styles.metaLine} numberOfLines={1}>
                    {milkRate
                      ? `Doodh: ${formatINR(milkRate.ratePaise)}/${milkRate.unit}`
                      : productSummary}
                    {'  •  '}
                    {item.loginEmail ? 'Login linked' : 'No login yet'}
                  </Text>
                </View>

                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={COLORS.placeholder}
                />
              </Pressable>

              <View style={styles.cardActionsRow}>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/(admin)/customer-history/[id]',
                      params: { id: item.id, name: item.name },
                    })
                  }
                  style={({ pressed }) => [
                    styles.cardActionBtn,
                    pressed && styles.cardActionPressed,
                  ]}
                >
                  <Ionicons
                    name="calendar-outline"
                    size={15}
                    color={COLORS.primary}
                  />
                  <Text style={styles.cardActionText}>Delivery History</Text>
                </Pressable>

                <View style={styles.cardActionDivider} />

                <Pressable
                  onPress={() => router.push(`/(admin)/customer/${item.id}`)}
                  style={({ pressed }) => [
                    styles.cardActionBtn,
                    pressed && styles.cardActionPressed,
                  ]}
                >
                  <Ionicons
                    name="options-outline"
                    size={15}
                    color={COLORS.textSecondary}
                  />
                  <Text style={styles.cardActionTextSecondary}>
                    Manage & Add Entry
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        }}
      />

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add New Customer</Text>
              <Pressable onPress={() => setModalVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled">
              {saveError ? (
                <StateBanner
                  type="error"
                  message={saveError}
                  style={{ marginBottom: SPACING.md }}
                />
              ) : null}

              <InputField
                label="Customer Name"
                value={name}
                onChangeText={(v) => {
                  setName(v);
                  if (formErrors.name) setFormErrors((p) => ({ ...p, name: '' }));
                }}
                placeholder="e.g. Rajesh Sharma"
                error={formErrors.name}
                leftIcon="person-outline"
                autoCapitalize="words"
              />

              <InputField
                label="Mobile Number"
                value={phone}
                onChangeText={(v) => {
                  setPhone(v);
                  if (formErrors.phone) {
                    setFormErrors((p) => ({ ...p, phone: '' }));
                  }
                }}
                placeholder="e.g. 9876543210"
                error={formErrors.phone}
                leftIcon="call-outline"
                keyboardType="phone-pad"
              />

              <InputField
                label="Address"
                value={address}
                onChangeText={(v) => {
                  setAddress(v);
                  if (formErrors.address) {
                    setFormErrors((p) => ({ ...p, address: '' }));
                  }
                }}
                placeholder="House no., Street / Colony"
                error={formErrors.address}
                leftIcon="location-outline"
                autoCapitalize="sentences"
                returnKeyType="done"
                onSubmitEditing={handleAddCustomer}
              />

              <PrimaryButton
                title="Save & Set Rates"
                onPress={handleAddCustomer}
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
  topControls: {
    backgroundColor: COLORS.white,
    paddingHorizontal: SPACING.base,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    height: 44,
    marginBottom: SPACING.sm + 2,
    gap: SPACING.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: FONT_SIZES.base,
    color: COLORS.textPrimary,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  filterChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 3,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  filterChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  filterChipText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  filterChipTextActive: {
    color: COLORS.primary,
  },
  addBtn: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 3,
    borderRadius: RADII.full,
    gap: 4,
  },
  addBtnText: {
    color: COLORS.white,
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
  },
  listContent: {
    padding: SPACING.base,
    paddingBottom: SPACING.xxl,
  },
  customerCardWrap: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: SPACING.sm + 2,
    overflow: 'hidden',
  },
  customerCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.md,
  },
  cardActionsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.surface,
  },
  cardActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: SPACING.sm + 2,
  },
  cardActionPressed: {
    backgroundColor: COLORS.primaryLight,
  },
  cardActionDivider: {
    width: 1,
    backgroundColor: COLORS.borderLight,
  },
  cardActionText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.primary,
  },
  cardActionTextSecondary: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  cardPressed: {
    backgroundColor: COLORS.primaryLight,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md,
  },
  avatarText: {
    fontSize: FONT_SIZES.lg,
    fontWeight: '700',
    color: COLORS.primary,
  },
  cardBody: {
    flex: 1,
    marginRight: SPACING.xs,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: 2,
  },
  name: {
    flex: 1,
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  statusBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADII.full,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  phone: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  metaLine: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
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
});
