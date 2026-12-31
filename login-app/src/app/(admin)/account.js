import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { showConfirm } from '../../utils/alerts';
import { Ionicons } from '@expo/vector-icons';
import Card from '../../components/Card';
import PrimaryButton from '../../components/PrimaryButton';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import { firebaseConfig } from '../../config/firebase';

export default function AdminAccountScreen() {
  const { user, profile, logout, forgotPassword } = useAuth();
  const [sendingReset, setSendingReset] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handlePasswordReset = async () => {
    setError('');
    setMessage('');
    if (!user?.email) return;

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
          <Ionicons name="shield-checkmark" size={30} color={COLORS.primary} />
        </View>
        <Text style={styles.name}>
          {profile?.displayName || 'Mehta Dairy Admin'}
        </Text>
        <Text style={styles.email}>{user?.email}</Text>
        <View style={styles.roleBadge}>
          <Text style={styles.roleText}>ADMIN ROLE</Text>
        </View>
      </Card>

      {error ? (
        <StateBanner type="error" message={error} style={styles.gap} />
      ) : null}
      {message ? (
        <StateBanner type="success" message={message} style={styles.gap} />
      ) : null}

      <Card style={styles.gap}>
        <Text style={styles.sectionTitle}>Firebase Connection</Text>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Project ID</Text>
          <Text style={styles.infoValue}>
            {firebaseConfig.projectId || 'Not configured'}
          </Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Backend</Text>
          <Text style={styles.infoValue}>Auth + Cloud Firestore</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Currency Storage</Text>
          <Text style={styles.infoValue}>Whole-number Paise (₹)</Text>
        </View>
      </Card>

      <View style={styles.actions}>
        <PrimaryButton
          title="Send Password Reset Email"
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
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
  },
  roleText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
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
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm + 2,
    gap: SPACING.md,
  },
  infoLabel: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textMuted,
  },
  infoValue: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textPrimary,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right',
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
  },
  actions: {
    gap: SPACING.md,
    marginTop: SPACING.xs,
  },
});
