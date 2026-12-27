import { useCallback, useState } from 'react';
import {
  Alert,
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
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Card from '../../../components/Card';
import InputField from '../../../components/InputField';
import LoadingView from '../../../components/LoadingView';
import PrimaryButton from '../../../components/PrimaryButton';
import StateBanner from '../../../components/StateBanner';
import { useAuth } from '../../../context/AuthContext';
import {
  PRODUCTS,
  UNIT_FULL_LABELS,
  getProductByKey,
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
  const [rateHistory, setRateHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Profile Edit State
  const [editModal, setEditModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editErrors, setEditErrors] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);

  // Rate Modal State
  const [rateModal, setRateModal] = useState(false);
  const [rateProductKey, setRateProductKey] = useState('doodh');
  const [rateUnit, setRateUnit] = useState('litre');
  const [rateAmount, setRateAmount] = useState('');
  const [rateEffectiveFrom, setRateEffectiveFrom] = useState(getTodayISODate());
  const [rateError, setRateError] = useState('');
  const [savingRate, setSavingRate] = useState(false);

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
        const [custData, historyData] = await Promise.all([
          getCustomerById(String(id)),
          getCustomerRateHistory(String(id)),
        ]);

        if (!custData) {
          setError('Customer not found.');
          setCustomer(null);
        } else {
          setCustomer(custData);
          setRateHistory(historyData);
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
      Alert.alert('Save Failed', getFriendlyFirestoreError(err));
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
      Alert.alert('Update Failed', getFriendlyFirestoreError(err));
    } finally {
      setTogglingStatus(false);
    }
  };

  const openRateModal = (productKey) => {
    const product = getProductByKey(productKey);
    const existing = customer.currentRates?.[product.key];
    setRateProductKey(product.key);
    setRateUnit(existing?.unit || product.defaultUnit);
    setRateAmount(existing ? paiseToRupeesInput(existing.ratePaise) : '');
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
      setRateError('Enter effective date in YYYY-MM-DD format.');
      return;
    }

    setSavingRate(true);
    try {
      await setCustomerProductRate({
        customerId: customer.id,
        productKey: rateProductKey,
        unit: rateUnit,
        ratePaise: paise,
        effectiveFrom: rateEffectiveFrom,
        adminUid: user?.uid || '',
      });
      setRateModal(false);
      setSuccessMsg(
        'Rate updated! Purani entries aur bills ke amounts bilkul change nahi honge.'
      );
      await loadData(false);
    } catch (err) {
      setRateError(getFriendlyFirestoreError(err));
    } finally {
      setSavingRate(false);
    }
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

  const selectedProductObj = getProductByKey(rateProductKey);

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

        {/* Profile Card */}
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
                title="Add Delivery"
                onPress={() =>
                  router.push({
                    pathname: '/(admin)/deliveries',
                    params: { customerId: customer.id },
                  })
                }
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

        {/* Customer Login Access */}
        <Card style={styles.gap}>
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
                    Customer can log in and view only their own bills & deliveries.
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

        {/* Customer-Specific Product Rates */}
        <Card style={styles.gap}>
          <Text style={styles.sectionTitle}>Customer Product Rates</Text>
          <Text style={styles.helperText}>
            Set separate rates for this customer. Updating a rate only affects
            entries on or after the chosen effective date.
          </Text>

          {PRODUCTS.map((product, index) => {
            const current = customer.currentRates?.[product.key];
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
                      {current
                        ? `${formatINR(current.ratePaise)} ${UNIT_FULL_LABELS[current.unit] || `/${current.unit}`} · from ${formatIndianDateReadable(current.effectiveFrom)}`
                        : 'Rate not set yet'}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => openRateModal(product.key)}
                    style={styles.setRateBtn}
                  >
                    <Text style={styles.setRateBtnText}>
                      {current ? 'Update' : 'Set Rate'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </Card>

        {/* Immutable Rate History */}
        <Card>
          <Text style={styles.sectionTitle}>Rate History (Immutable)</Text>
          {rateHistory.length === 0 ? (
            <Text style={styles.helperText}>No rate changes recorded yet.</Text>
          ) : (
            rateHistory.map((item, idx) => (
              <View key={item.id}>
                {idx > 0 ? <View style={styles.divider} /> : null}
                <View style={styles.historyRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.historyProduct}>
                      {item.productLabel || getProductByKey(item.productKey).label}
                    </Text>
                    <Text style={styles.historyDate}>
                      Effective from {formatIndianDateReadable(item.effectiveFrom)}
                    </Text>
                  </View>
                  <Text style={styles.historyRate}>
                    {formatINR(item.ratePaise)}/{item.unit}
                  </Text>
                </View>
              </View>
            ))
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

      {/* Set / Update Rate Modal */}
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
                Set {selectedProductObj.label} Rate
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

              <InputField
                label="Effective From (YYYY-MM-DD)"
                value={rateEffectiveFrom}
                onChangeText={setRateEffectiveFrom}
                placeholder="YYYY-MM-DD"
                leftIcon="calendar-outline"
              />

              <Text style={styles.modalNote}>
                Note: Earlier delivery entries keep their saved rate snapshot and
                will not change.
              </Text>

              <PrimaryButton
                title="Save Rate"
                onPress={handleSaveRate}
                loading={savingRate}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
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
