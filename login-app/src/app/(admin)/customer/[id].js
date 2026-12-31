import { useCallback, useMemo, useState } from 'react';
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
import { showAlert } from '../../../utils/alerts';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import CalendarDatePicker from '../../../components/CalendarDatePicker';
import Card from '../../../components/Card';
import InputField from '../../../components/InputField';
import LoadingView from '../../../components/LoadingView';
import PrimaryButton from '../../../components/PrimaryButton';
import StateBanner from '../../../components/StateBanner';
import { useAuth } from '../../../context/AuthContext';
import {
  UNIT_FULL_LABELS,
  getProductByKey,
  mergeProductsCatalog,
} from '../../../constants/products';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../../constants/theme';
import {
  getFriendlyAuthError,
  provisionCustomerLogin,
  sendResetEmail,
} from '../../../services/authService';
import {
  getCustomerById,
  getCustomerRateHistory,
  getFriendlyFirestoreError,
  getLatestProductRate,
  listCustomProducts,
  removeCustomerProduct,
  setCustomerActiveStatus,
  setCustomerProductRate,
  updateCustomer,
} from '../../../services/dairyService';
import {
  formatIndianDateReadable,
  getTodayISODate,
  isValidISODate,
} from '../../../utils/date';
import {
  formatINR,
  paiseToRupeesInput,
  rupeesToPaise,
} from '../../../utils/money';
import {
  validateCustomerForm,
  validateEmail,
  validatePassword,
} from '../../../utils/validation';

export default function CustomerDetailScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { user } = useAuth();

  const [customer, setCustomer] = useState(null);
  const [customProducts, setCustomProducts] = useState([]);
  const [rateHistory, setRateHistory] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showRateHistory, setShowRateHistory] = useState(false);

  // Profile Edit State
  const [editModal, setEditModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editErrors, setEditErrors] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);

  // Add / Update Product Rate Modal
  const [rateModal, setRateModal] = useState(false);
  const [rateProductKey, setRateProductKey] = useState('doodh');
  const [rateUnit, setRateUnit] = useState('litre');
  const [rateAmount, setRateAmount] = useState('');
  const [rateEffectiveFrom, setRateEffectiveFrom] = useState(getTodayISODate());
  const [rateError, setRateError] = useState('');
  const [savingRate, setSavingRate] = useState(false);

  // Remove Product Modal (effective date, preserves old history/bills)
  const [removeModalProduct, setRemoveModalProduct] = useState(null);
  const [removeEffectiveDate, setRemoveEffectiveDate] = useState(
    getTodayISODate()
  );
  const [removingProduct, setRemovingProduct] = useState(false);

  // Customer Login Provisioning State
  const [loginModal, setLoginModal] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [sendSetupEmail, setSendSetupEmail] = useState(true);
  const [loginError, setLoginError] = useState('');
  const [savingLogin, setSavingLogin] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  const [togglingStatus, setTogglingStatus] = useState(false);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (!id) return;
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const [custData, historyData, customProdList] = await Promise.all([
          getCustomerById(String(id)),
          getCustomerRateHistory(String(id)),
          listCustomProducts({ includeInactive: true }).catch(() => []),
        ]);

        if (!custData) {
          setError('Customer not found.');
          setCustomer(null);
        } else {
          setCustomer(custData);
          setRateHistory(historyData);
          setCustomProducts(customProdList);
        }
      } catch (err) {
        setError(getFriendlyFirestoreError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id]
  );

  useFocusEffect(
    useCallback(() => {
      loadData(false);
    }, [loadData])
  );

  const currentRates = customer?.currentRates || {};

  // Standard + custom products + any legacy keys saved on this customer
  const catalogProducts = useMemo(() => {
    const merged = mergeProductsCatalog(customProducts, {
      includeInactive: true,
    });
    const knownKeys = new Set(merged.map((p) => p.key));
    const extrasFromCustomer = Object.entries(currentRates)
      .filter(([key]) => !knownKeys.has(key))
      .map(([key, entry]) => ({
        key,
        label: entry?.label || key,
        subtitle: 'Custom',
        category: 'extra',
        defaultUnit: entry?.unit || 'item',
        allowedUnits: ['litre', 'kg', 'item'],
        quickQuantities: [0.5, 1, 2],
        icon: 'cube-outline',
        isCustom: true,
        active: true,
      }));
    return [...merged, ...extrasFromCustomer];
  }, [customProducts, currentRates]);

  const activeCatalogForAdd = useMemo(
    () =>
      mergeProductsCatalog(customProducts, {
        includeInactive: false,
      }),
    [customProducts]
  );

  const assignedProducts = useMemo(
    () =>
      catalogProducts.filter((p) => {
        const entry = currentRates[p.key];
        return Boolean(entry) && entry.active !== false;
      }),
    [catalogProducts, currentRates]
  );

  const removedProducts = useMemo(
    () =>
      catalogProducts.filter((p) => {
        const entry = currentRates[p.key];
        return Boolean(entry) && entry.active === false;
      }),
    [catalogProducts, currentRates]
  );

  const unassignedProducts = useMemo(
    () => activeCatalogForAdd.filter((p) => !currentRates[p.key]),
    [activeCatalogForAdd, currentRates]
  );

  const addableProducts = useMemo(
    () => [
      ...unassignedProducts,
      ...removedProducts.filter((p) => p.active !== false),
    ],
    [unassignedProducts, removedProducts]
  );

  const openEditProfile = () => {
    setEditName(customer.name || '');
    setEditPhone(customer.phone || '');
    setEditAddress(customer.address || '');
    setEditErrors({});
    setEditModal(true);
  };

  const handleSaveProfile = async () => {
    const { errors, isValid } = validateCustomerForm({
      name: editName,
      phone: editPhone,
      address: editAddress,
    });
    if (!isValid) {
      setEditErrors(errors);
      return;
    }

    setSavingProfile(true);
    setError('');
    setSuccessMsg('');
    try {
      await updateCustomer(customer.id, {
        name: editName,
        phone: editPhone,
        address: editAddress,
      });
      setEditModal(false);
      setSuccessMsg('Customer profile updated.');
      await loadData(false);
    } catch (err) {
      showAlert('Save Failed', getFriendlyFirestoreError(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleActive = async (nextActive) => {
    setTogglingStatus(true);
    setError('');
    setSuccessMsg('');
    try {
      await setCustomerActiveStatus(customer.id, nextActive);
      setCustomer((prev) => ({ ...prev, active: nextActive }));
      setSuccessMsg(
        nextActive
          ? 'Customer marked Active.'
          : 'Customer marked Inactive. Their login access is paused.'
      );
    } catch (err) {
      showAlert('Update Failed', getFriendlyFirestoreError(err));
    } finally {
      setTogglingStatus(false);
    }
  };

  const openRateModal = (productKey) => {
    const product = getProductByKey(productKey, catalogProducts);
    const existing = getLatestProductRate({
      rateHistory,
      currentRates,
      productKey: product.key,
    });
    setRateProductKey(product.key);
    setRateUnit(existing?.unit || product.defaultUnit);
    setRateAmount(
      existing
        ? paiseToRupeesInput(existing.ratePaise)
        : product.defaultRatePaise
          ? paiseToRupeesInput(product.defaultRatePaise)
          : ''
    );
    setRateEffectiveFrom(getTodayISODate());
    setRateError('');
    setRateModal(true);
  };

  const handleSaveRate = async () => {
    setRateError('');
    const paise = rupeesToPaise(rateAmount);
    if (!Number.isInteger(paise) || paise <= 0) {
      setRateError('Enter a valid positive rate in ₹ (e.g. 64 or 64.50).');
      return;
    }
    if (!isValidISODate(rateEffectiveFrom)) {
      setRateError('Please select a valid effective date from calendar.');
      return;
    }

    const productObj = getProductByKey(rateProductKey, catalogProducts);

    setSavingRate(true);
    try {
      await setCustomerProductRate({
        customerId: customer.id,
        productKey: rateProductKey,
        productLabel: productObj.label,
        unit: rateUnit,
        ratePaise: paise,
        effectiveFrom: rateEffectiveFrom,
        adminUid: user?.uid || '',
      });
      setRateModal(false);
      setSuccessMsg(
        `${productObj.label} rate saved! Purani entries aur bills ke amounts bilkul change nahi honge.`
      );
      await loadData(false);
    } catch (err) {
      setRateError(getFriendlyFirestoreError(err));
    } finally {
      setSavingRate(false);
    }
  };

  const openRemoveProductModal = (product) => {
    setRemoveModalProduct(product);
    setRemoveEffectiveDate(getTodayISODate());
  };

  const handleConfirmRemoveProduct = async () => {
    if (!removeModalProduct) return;
    setRemovingProduct(true);
    setError('');
    setSuccessMsg('');
    try {
      await removeCustomerProduct({
        customerId: customer.id,
        productKey: removeModalProduct.key,
        effectiveFrom: removeEffectiveDate,
      });
      const label = removeModalProduct.label;
      setRemoveModalProduct(null);
      setSuccessMsg(
        `${label} removed from ${formatIndianDateReadable(removeEffectiveDate)}. Purani entries, bills, aur payments safe hain.`
      );
      await loadData(false);
    } catch (err) {
      showAlert('Remove Failed', getFriendlyFirestoreError(err));
    } finally {
      setRemovingProduct(false);
    }
  };

  const handleOpenDeliveryHistory = () => {
    router.push({
      pathname: '/(admin)/customer-history/[id]',
      params: { id: customer.id, name: customer.name },
    });
  };

  const handleCreateCustomerLogin = async () => {
    setLoginError('');
    const emailErr = validateEmail(loginEmail);
    if (emailErr) {
      setLoginError(emailErr);
      return;
    }
    const passErr = validatePassword(tempPassword);
    if (passErr) {
      setLoginError(passErr);
      return;
    }

    setSavingLogin(true);
    try {
      await provisionCustomerLogin({
        customerId: customer.id,
        customerName: customer.name,
        email: loginEmail,
        temporaryPassword: tempPassword,
        sendSetupEmail,
      });
      setTempPassword('');
      setLoginModal(false);
      setSuccessMsg(
        sendSetupEmail
          ? 'Customer login created and password setup email sent. Password is never stored.'
          : 'Customer login created. Share the login email and temporary password securely (password is not stored).'
      );
      await loadData(false);
    } catch (err) {
      setLoginError(getFriendlyAuthError(err));
    } finally {
      setSavingLogin(false);
    }
  };

  const handleSendCustomerReset = async () => {
    if (!customer?.loginEmail) return;
    setSendingReset(true);
    setError('');
    setSuccessMsg('');
    try {
      await sendResetEmail(customer.loginEmail);
      setSuccessMsg(`Password reset email sent to ${customer.loginEmail}.`);
    } catch (err) {
      setError(getFriendlyAuthError(err));
    } finally {
      setSendingReset(false);
    }
  };

  if (loading && !refreshing) {
    return <LoadingView message="Loading customer details..." />;
  }

  if (!customer) {
    return (
      <View style={styles.centerFallback}>
        <StateBanner
          type="error"
          message={error || 'Customer not found.'}
          actionLabel="Go Back"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  const selectedProductObj = getProductByKey(rateProductKey, catalogProducts);

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadData(true)}
            colors={[COLORS.primary]}
          />
        }
      >
        {error ? (
          <StateBanner type="error" message={error} style={styles.gap} />
        ) : null}
        {successMsg ? (
          <StateBanner type="success" message={successMsg} style={styles.gap} />
        ) : null}

        {/* Profile & Navigation Card (no long inline delivery list) */}
        <Card style={styles.gap}>
          <View style={styles.profileHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.customerName}>{customer.name}</Text>
              <Text style={styles.customerSub}>{customer.phone}</Text>
              <Text style={styles.customerSub}>{customer.address}</Text>
            </View>
            <Pressable onPress={openEditProfile} style={styles.editIconBtn}>
              <Ionicons name="create-outline" size={20} color={COLORS.primary} />
            </Pressable>
          </View>

          <View style={styles.statusRow}>
            <Text style={styles.statusLabel}>
              Account Status: {customer.active ? 'Active' : 'Inactive'}
            </Text>
            <Switch
              value={Boolean(customer.active)}
              onValueChange={handleToggleActive}
              disabled={togglingStatus}
              trackColor={{ false: COLORS.border, true: COLORS.primaryBorder }}
              thumbColor={customer.active ? COLORS.primary : COLORS.textMuted}
            />
          </View>

          <View style={styles.quickActionRow}>
            <View style={{ flex: 1 }}>
              <PrimaryButton
                title="Delivery History"
                onPress={handleOpenDeliveryHistory}
              />
            </View>
            <View style={{ flex: 1 }}>
              <PrimaryButton
                title="Monthly Bill"
                variant="outline"
                onPress={() =>
                  router.push({
                    pathname: '/(admin)/bills',
                    params: { customerId: customer.id },
                  })
                }
              />
            </View>
          </View>
        </Card>

        {/* Manage Assigned Products */}
        <Card style={styles.gap}>
          <Text style={styles.sectionTitle}>Customer Products & Rates</Text>
          <Text style={styles.helperText}>
            Sirf is customer ke assigned products dikhte hain. Product remove
            karne se purani entries, bills ya payments delete nahi hote.
          </Text>

          {assignedProducts.length === 0 ? (
            <Text style={styles.emptyProductText}>
              Abhi koi product assigned nahi hai. Neeche se add karein.
            </Text>
          ) : (
            assignedProducts.map((product, index) => {
              const current = getLatestProductRate({
                rateHistory,
                currentRates,
                productKey: product.key,
              });
              return (
                <View key={product.key}>
                  {index > 0 ? <View style={styles.divider} /> : null}
                  <View style={styles.rateRow}>
                    <View style={styles.rateIcon}>
                      <Ionicons
                        name={product.icon}
                        size={18}
                        color={COLORS.primary}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rateProductName}>
                        {product.label} ({product.subtitle})
                      </Text>
                      <Text style={styles.rateValueText}>
                        {formatINR(current.ratePaise)}{' '}
                        {UNIT_FULL_LABELS[current.unit] || `/${current.unit}`} ·
                        from {formatIndianDateReadable(current.effectiveFrom)}
                      </Text>
                    </View>
                    <View style={styles.productBtnGroup}>
                      <Pressable
                        onPress={() => openRateModal(product.key)}
                        style={styles.setRateBtn}
                      >
                        <Text style={styles.setRateBtnText}>Edit</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => openRemoveProductModal(product)}
                        style={styles.removeBtn}
                        accessibilityLabel={`Remove ${product.label}`}
                      >
                        <Ionicons
                          name="close-circle-outline"
                          size={18}
                          color={COLORS.error}
                        />
                      </Pressable>
                    </View>
                  </View>
                </View>
              );
            })
          )}

          {addableProducts.length > 0 ? (
            <View style={styles.addProductsSection}>
              <Text style={styles.addProductsTitle}>+ Add Product</Text>
              <View style={styles.addChipRow}>
                {addableProducts.map((prod) => {
                  const isRemoved = currentRates[prod.key]?.active === false;
                  return (
                    <Pressable
                      key={prod.key}
                      onPress={() => openRateModal(prod.key)}
                      style={styles.addProductChip}
                    >
                      <Ionicons name="add" size={14} color={COLORS.primary} />
                      <Text style={styles.addProductChipText}>
                        {prod.label}
                        {isRemoved ? ' (Re-add)' : ''}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {removedProducts.length > 0 ? (
            <View style={styles.removedInfoBox}>
              {removedProducts.map((p) => {
                const entry = currentRates[p.key];
                return (
                  <Text key={p.key} style={styles.removedInfoText}>
                    • {p.label} stopped from{' '}
                    {formatIndianDateReadable(entry.removedFrom)} (past entries
                    safe)
                  </Text>
                );
              })}
            </View>
          ) : null}
        </Card>

        {/* Optional Collapsed Rate History */}
        <Card style={styles.gap}>
          <Pressable
            onPress={() => setShowRateHistory((prev) => !prev)}
            style={styles.collapseHeader}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="time-outline" size={18} color={COLORS.primary} />
              <Text style={styles.collapseTitle}>
                {showRateHistory
                  ? 'Rate History chhupayein'
                  : 'Rate History dekhein'}
              </Text>
            </View>
            <Ionicons
              name={showRateHistory ? 'chevron-up' : 'chevron-down'}
              size={19}
              color={COLORS.textMuted}
            />
          </Pressable>

          {showRateHistory ? (
            <View style={{ marginTop: SPACING.sm }}>
              {rateHistory.length === 0 ? (
                <Text style={styles.helperText}>
                  No rate changes recorded yet.
                </Text>
              ) : (
                rateHistory.map((item, idx) => (
                  <View key={item.id}>
                    {idx > 0 ? <View style={styles.divider} /> : null}
                    <View style={styles.historyRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.historyProduct}>
                          {item.productLabel ||
                            getProductByKey(item.productKey, catalogProducts)
                              .label}
                        </Text>
                        <Text style={styles.historyDate}>
                          Effective from{' '}
                          {formatIndianDateReadable(item.effectiveFrom)}
                        </Text>
                      </View>
                      <Text style={styles.historyRate}>
                        {formatINR(item.ratePaise)}/{item.unit}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          ) : null}
        </Card>

        {/* Customer Login Access */}
        <Card>
          <Text style={styles.sectionTitle}>Customer Login Access</Text>
          {customer.loginEmail ? (
            <View>
              <View style={styles.loginLinkedBox}>
                <Ionicons
                  name="checkmark-circle"
                  size={20}
                  color={COLORS.success}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.linkedEmail}>{customer.loginEmail}</Text>
                  <Text style={styles.linkedNote}>
                    Customer can log in and view only their own bills &
                    deliveries.
                  </Text>
                </View>
              </View>
              <PrimaryButton
                title="Send Password Reset Email"
                variant="outline"
                loading={sendingReset}
                onPress={handleSendCustomerReset}
              />
            </View>
          ) : (
            <View>
              <Text style={styles.helperText}>
                Create a login so this customer can see their daily deliveries,
                monthly bill, and payment history. Passwords are never stored in
                the database.
              </Text>
              <PrimaryButton
                title="Create Customer Login"
                onPress={() => {
                  setLoginEmail('');
                  setTempPassword('');
                  setLoginError('');
                  setSendSetupEmail(true);
                  setLoginModal(true);
                }}
              />
            </View>
          )}
        </Card>
      </ScrollView>

      {/* Edit Profile Modal */}
      <Modal
        visible={editModal}
        transparent
        animationType="slide"
        onRequestClose={() => setEditModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Customer</Text>
              <Pressable onPress={() => setEditModal(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={COLORS.textPrimary} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              <InputField
                label="Name"
                value={editName}
                onChangeText={setEditName}
                error={editErrors.name}
                autoCapitalize="words"
              />
              <InputField
                label="Mobile Number"
                value={editPhone}
                onChangeText={setEditPhone}
                error={editErrors.phone}
                keyboardType="phone-pad"
              />
              <InputField
                label="Address"
                value={editAddress}
                onChangeText={setEditAddress}
                error={editErrors.address}
                autoCapitalize="sentences"
              />
              <PrimaryButton
                title="Save Changes"
                onPress={handleSaveProfile}
                loading={savingProfile}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Add / Update Product Rate Modal */}
      <Modal
        visible={rateModal}
        transparent
        animationType="slide"
        onRequestClose={() => setRateModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {currentRates[selectedProductObj.key]?.active === false
                  ? `Re-add ${selectedProductObj.label}`
                  : currentRates[selectedProductObj.key]
                    ? `Update ${selectedProductObj.label} Rate`
                    : `Add ${selectedProductObj.label}`}
              </Text>
              <Pressable onPress={() => setRateModal(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={COLORS.textPrimary} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              {rateError ? (
                <StateBanner
                  type="error"
                  message={rateError}
                  style={{ marginBottom: SPACING.md }}
                />
              ) : null}

              <Text style={styles.fieldLabel}>Unit</Text>
              <View style={styles.chipRow}>
                {selectedProductObj.allowedUnits.map((unitKey) => {
                  const selected = rateUnit === unitKey;
                  return (
                    <Pressable
                      key={unitKey}
                      onPress={() => setRateUnit(unitKey)}
                      style={[styles.chip, selected && styles.chipActive]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextActive,
                        ]}
                      >
                        {UNIT_FULL_LABELS[unitKey] || unitKey}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <InputField
                label="Rate (₹)"
                value={rateAmount}
                onChangeText={setRateAmount}
                placeholder="e.g. 64"
                keyboardType="decimal-pad"
                leftIcon="pricetag-outline"
              />

              <CalendarDatePicker
                label="Effective From"
                title="Rate Effective Date"
                value={rateEffectiveFrom}
                onChange={setRateEffectiveFrom}
              />

              <Text style={styles.modalNote}>
                Note: Earlier delivery entries keep their saved rate snapshot and
                will not change.
              </Text>

              <PrimaryButton
                title="Save Product Rate"
                onPress={handleSaveRate}
                loading={savingRate}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Remove Product Modal (effective date) */}
      <Modal
        visible={Boolean(removeModalProduct)}
        transparent
        animationType="slide"
        onRequestClose={() => setRemoveModalProduct(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Remove {removeModalProduct?.label}
              </Text>
              <Pressable
                onPress={() => setRemoveModalProduct(null)}
                hitSlop={8}
              >
                <Ionicons name="close" size={24} color={COLORS.textPrimary} />
              </Pressable>
            </View>
            <Text style={styles.helperText}>
              Is product ki purani deliveries, bills aur payments delete nahi
              honge. Chuni hui date se nayi entries band ho jayengi.
            </Text>
            <CalendarDatePicker
              label="Removal Effective From"
              title="Select Removal Date"
              value={removeEffectiveDate}
              onChange={setRemoveEffectiveDate}
            />
            <PrimaryButton
              title={`Confirm Remove ${removeModalProduct?.label || ''}`}
              onPress={handleConfirmRemoveProduct}
              loading={removingProduct}
            />
          </View>
        </View>
      </Modal>

      {/* Provision Customer Login Modal */}
      <Modal
        visible={loginModal}
        transparent
        animationType="slide"
        onRequestClose={() => setLoginModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create Customer Login</Text>
              <Pressable onPress={() => setLoginModal(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={COLORS.textPrimary} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              {loginError ? (
                <StateBanner
                  type="error"
                  message={loginError}
                  style={{ marginBottom: SPACING.md }}
                />
              ) : null}

              <InputField
                label="Customer Login Email"
                value={loginEmail}
                onChangeText={setLoginEmail}
                placeholder="customer@example.com"
                keyboardType="email-address"
                leftIcon="mail-outline"
              />

              <InputField
                label="Temporary Password (not stored)"
                value={tempPassword}
                onChangeText={setTempPassword}
                placeholder="Minimum 6 characters"
                secureTextEntry
                leftIcon="lock-closed-outline"
              />

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>
                  Send password setup/reset email (Recommended)
                </Text>
                <Switch
                  value={sendSetupEmail}
                  onValueChange={setSendSetupEmail}
                  trackColor={{ false: COLORS.border, true: COLORS.primaryBorder }}
                  thumbColor={sendSetupEmail ? COLORS.primary : COLORS.textMuted}
                />
              </View>

              <Text style={styles.modalNote}>
                Admin stays signed in. Password is sent straight to Firebase Auth
                and is never saved or shown in Firestore.
              </Text>

              <PrimaryButton
                title="Create Login Account"
                onPress={handleCreateCustomerLogin}
                loading={savingLogin}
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
  centerFallback: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.base,
    backgroundColor: COLORS.pageBackground,
  },
  gap: {
    marginBottom: SPACING.base,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  customerName: {
    fontSize: FONT_SIZES.xl,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  customerSub: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    lineHeight: 19,
  },
  editIconBtn: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: SPACING.md,
  },
  statusLabel: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  quickActionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  sectionTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs + 2,
  },
  helperText: {
    fontSize: FONT_SIZES.xs + 1,
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginBottom: SPACING.md,
  },
  emptyProductText: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textMuted,
    paddingVertical: SPACING.sm,
  },
  loginLinkedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.successBackground,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  linkedEmail: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  linkedNote: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  rateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.md,
    gap: SPACING.sm + 2,
  },
  rateIcon: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rateProductName: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  rateValueText: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  productBtnGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  setRateBtn: {
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADII.full,
  },
  setRateBtnText: {
    fontSize: FONT_SIZES.xs,
    fontWeight: '700',
    color: COLORS.primary,
  },
  removeBtn: {
    padding: 4,
  },
  addProductsSection: {
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  addProductsTitle: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: SPACING.sm,
  },
  addChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  addProductChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 3,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  addProductChipText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.primary,
  },
  removedInfoBox: {
    marginTop: SPACING.md,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: 4,
  },
  removedInfoText: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
  },
  collapseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  collapseTitle: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.primary,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm + 2,
    gap: SPACING.md,
  },
  historyProduct: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  historyDate: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  historyRate: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.primary,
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
    maxHeight: '90%',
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  switchLabel: {
    flex: 1,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textPrimary,
    fontWeight: '500',
  },
  modalNote: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    lineHeight: 17,
    marginBottom: SPACING.base,
  },
});
