import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Card from '../../components/Card';
import PrimaryButton from '../../components/PrimaryButton';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import { showConfirm } from '../../utils/alerts';

export default function WorkerAccountScreen() {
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
          <Ionicons name="water" size={30} color={COLORS.primary} />
        </View>
        <Text style={styles.name}>
          {profile?.displayName || 'Mehta Dairy Worker'}
        </Text>
        <Text style={styles.email}>{user?.email}</Text>
        <View style={styles.roleBadge}>
          <Text style={styles.roleText}>WORKER ROLE</Text>
        </View>
      </Card>

      {error ? (
        <StateBanner type="error" message={error} style={styles.gap} />
      ) : null}
      {message ? (
        <StateBanner type="success" message={message} style={styles.gap} />
      ) : null}

      <Card style={styles.gap}>
        <Text style={styles.sectionTitle}>Access Summary</Text>
        <View style={styles.infoRow}>
          <Ionicons
            name="checkmark-circle-outline"
            size={18}
            color={COLORS.success}
          />
          <Text style={styles.infoText}>
            Active customers ki Subah/Shaam Doodh entry add kar sakte hain.
          </Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.infoRow}>
          <Ionicons name="lock-closed-outline" size={18} color={COLORS.textMuted} />
          <Text style={styles.infoText}>
            Saved entries edit/delete, extra products, rates, bills aur payments
            sirf Admin manage karta hai.
          </Text>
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
    backgroundColor: COLORS.morningBg,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
  },
  roleText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.morningText,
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
    alignItems: 'flex-start',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
  },
  infoText: {
    flex: 1,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    lineHeight: 19,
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
