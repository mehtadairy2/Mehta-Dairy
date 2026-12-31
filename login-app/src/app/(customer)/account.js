import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { showConfirm } from '../../utils/alerts';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Card from '../../components/Card';
import PrimaryButton from '../../components/PrimaryButton';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import {
  getCustomerById,
  getFriendlyFirestoreError,
} from '../../services/dairyService';

export default function CustomerAccountScreen() {
  const { user, profile, customerId, logout, forgotPassword } = useAuth();
  const [customer, setCustomer] = useState(null);
  const [sendingReset, setSendingReset] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useFocusEffect(
    useCallback(() => {
      if (!customerId) return;
      getCustomerById(customerId)
        .then(setCustomer)
        .catch((err) => setError(getFriendlyFirestoreError(err)));
    }, [customerId])
  );

  const handlePasswordReset = async () => {
    if (!user?.email) return;
    setError('');
    setMessage('');
    setSendingReset(true);
    try {
      await forgotPassword(user.email);
      setMessage(`Password reset email sent to ${user.email}.`);
    } catch (err) {
      setError(err?.message || 'Unable to send reset email.');
    } finally {
      setSendingReset(false);
    }
  };

  const handleLogout = () => {
    showConfirm({
      title: 'Log Out',
      message: 'Are you sure you want to log out?',
      cancelText: 'Cancel',
      confirmText: 'Log Out',
      destructive: true,
      onConfirm: logout,
    });
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Card style={styles.profileCard}>
        <View style={styles.avatar}>
          <Ionicons name="person" size={30} color={COLORS.primary} />
        </View>
        <Text style={styles.name}>
          {customer?.name || profile?.displayName || 'Customer'}
        </Text>
        <Text style={styles.email}>{user?.email}</Text>
        <View style={styles.roleBadge}>
          <Text style={styles.roleText}>CUSTOMER</Text>
        </View>
      </Card>

      {error ? (
        <StateBanner type="error" message={error} style={styles.gap} />
      ) : null}
      {message ? (
        <StateBanner type="success" message={message} style={styles.gap} />
      ) : null}

      <Card style={styles.gap}>
        <Text style={styles.sectionTitle}>Profile Details</Text>
        <View style={styles.row}>
          <Text style={styles.label}>Mobile</Text>
          <Text style={styles.value}>{customer?.phone || '-'}</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.row}>
          <Text style={styles.label}>Address</Text>
          <Text style={styles.value}>{customer?.address || '-'}</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.row}>
          <Text style={styles.label}>Login Email</Text>
          <Text style={styles.value}>{user?.email || '-'}</Text>
        </View>
      </Card>

      <View style={styles.actions}>
        <PrimaryButton
          title="Change / Reset Password"
          variant="outline"
          loading={sendingReset}
          onPress={handlePasswordReset}
        />
        <PrimaryButton title="Log Out" onPress={handleLogout} />
      </View>
    </ScrollView>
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
  profileCard: {
    alignItems: 'center',
    paddingVertical: SPACING.xl,
    marginBottom: SPACING.base,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  name: {
    fontSize: FONT_SIZES.xl,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  email: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    marginBottom: SPACING.sm + 2,
  },
  roleBadge: {
    backgroundColor: COLORS.successBackground,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
  },
  roleText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.success,
    letterSpacing: 0.6,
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
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm + 2,
    gap: SPACING.md,
  },
  label: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textMuted,
  },
  value: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flexShrink: 1,
    textAlign: 'right',
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
  },
  actions: {
    gap: SPACING.md,
  },
});
