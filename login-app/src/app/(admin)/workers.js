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
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import {
  getFriendlyAuthError,
  listWorkers,
  provisionWorkerLogin,
  setWorkerActiveStatus,
} from '../../services/authService';
import { getFriendlyFirestoreError } from '../../services/dairyService';
import { showAlert } from '../../utils/alerts';

export default function AdminWorkersScreen() {
  const [workers, setWorkers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [togglingUid, setTogglingUid] = useState('');

  // Add Worker Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadWorkers = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');
    try {
      const list = await listWorkers();
      setWorkers(list);
    } catch (err) {
      setError(getFriendlyFirestoreError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadWorkers(false);
    }, [loadWorkers])
  );

  const openAddModal = () => {
    setName('');
    setEmail('');
    setPassword('');
    setFormError('');
    setModalOpen(true);
  };

  const handleAddWorker = async () => {
    setFormError('');
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName) {
      setFormError('Worker name is required.');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!password || password.length < 6) {
      setFormError('Temporary password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    setSuccessMsg('');
    try {
      await provisionWorkerLogin({
        name: cleanName,
        email: cleanEmail,
        temporaryPassword: password,
        sendSetupEmail: true,
      });
      setModalOpen(false);
      setPassword('');
      setSuccessMsg(
        `Worker "${cleanName}" (${cleanEmail}) created! Password Firestore mein save nahi hua — seedha Worker ko share karein.`
      );
      await loadWorkers(true);
    } catch (err) {
      setFormError(getFriendlyAuthError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (worker, nextActive) => {
    setTogglingUid(worker.id);
    setError('');
    setSuccessMsg('');
    try {
      await setWorkerActiveStatus(worker.id, nextActive);
      setWorkers((prev) =>
        prev.map((item) =>
          item.id === worker.id ? { ...item, active: nextActive } : item
        )
      );
      setSuccessMsg(
        nextActive
          ? `${worker.displayName || worker.email} is now Active.`
          : `${worker.displayName || worker.email} paused. Login blocked until reactivated.`
      );
    } catch (err) {
      showAlert('Update Failed', getFriendlyFirestoreError(err));
    } finally {
      setTogglingUid('');
    }
  };

  if (loading && !refreshing) {
    return <LoadingView message="Loading workers..." />;
  }

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadWorkers(true)}
            colors={[COLORS.primary]}
          />
        }
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Workers</Text>
            <Text style={styles.subtitle}>
              Sirf Subah/Shaam Doodh entry create karne ke liye
            </Text>
          </View>
          <Pressable onPress={openAddModal} style={styles.addBtn}>
            <Ionicons name="add" size={18} color={COLORS.white} />
            <Text style={styles.addBtnText}>Add Worker</Text>
          </Pressable>
        </View>

        <StateBanner
          type="info"
          message="Worker sirf active customers ki Doodh entry add kar sakta hai — edit/delete, extra products, bills, payments aur roles par access nahi hai."
          style={styles.gap}
        />

        {error ? (
          <StateBanner
            type="error"
            message={error}
            actionLabel="Retry"
            onAction={() => loadWorkers(false)}
            style={styles.gap}
          />
        ) : null}
        {successMsg ? (
          <StateBanner type="success" message={successMsg} style={styles.gap} />
        ) : null}

        {workers.length === 0 ? (
          <Card>
            <EmptyState
              icon="people-outline"
              title="No workers yet"
              message="Add a Worker login so staff can enter daily Subah/Shaam milk quantities without seeing bills or payments."
              actionTitle="Add First Worker"
              onAction={openAddModal}
            />
          </Card>
        ) : (
          workers.map((worker) => {
            const isActive = worker.active !== false;
            return (
              <Card key={worker.id} style={styles.workerCard}>
                <View style={styles.workerRow}>
                  <View
                    style={[
                      styles.avatar,
                      !isActive && { backgroundColor: COLORS.surface },
                    ]}
                  >
                    <Ionicons
                      name="person-outline"
                      size={20}
                      color={isActive ? COLORS.primary : COLORS.textMuted}
                    />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.workerName} numberOfLines={1}>
                      {worker.displayName || 'Worker'}
                    </Text>
                    <Text style={styles.workerEmail} numberOfLines={1}>
                      {worker.email}
                    </Text>
                    <Text
                      style={[
                        styles.statusText,
                        { color: isActive ? COLORS.success : COLORS.error },
                      ]}
                    >
                      {isActive ? 'Active · Can add milk entries' : 'Inactive · Login paused'}
                    </Text>
                  </View>

                  <Switch
                    value={isActive}
                    disabled={togglingUid === worker.id}
                    onValueChange={(val) => handleToggleActive(worker, val)}
                    trackColor={{
                      false: COLORS.border,
                      true: COLORS.primaryBorder,
                    }}
                    thumbColor={isActive ? COLORS.primary : COLORS.textMuted}
                  />
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Worker Account</Text>
              <Pressable onPress={() => setModalOpen(false)} hitSlop={8}>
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

              <StateBanner
                type="info"
                message="Secondary auth se account banega — aapka Admin login active rahega aur password database mein save nahi hoga."
                style={{ marginBottom: SPACING.md }}
              />

              <InputField
                label="Worker Name"
                value={name}
                onChangeText={setName}
                placeholder="e.g. Ramesh"
                leftIcon="person-outline"
              />

              <InputField
                label="Login Email"
                value={email}
                onChangeText={setEmail}
                placeholder="e.g. ramesh@mehtadairy.com"
                keyboardType="email-address"
                autoCapitalize="none"
                leftIcon="mail-outline"
              />

              <InputField
                label="Temporary Password (min 6 chars)"
                value={password}
                onChangeText={setPassword}
                placeholder="Enter temporary password"
                secureTextEntry
                leftIcon="lock-closed-outline"
              />

              <PrimaryButton
                title="Create Worker Login"
                onPress={handleAddWorker}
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  title: {
    fontSize: FONT_SIZES.xl,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  subtitle: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.full,
  },
  addBtnText: {
    fontSize: FONT_SIZES.xs + 1,
    fontWeight: '700',
    color: COLORS.white,
  },
  gap: {
    marginBottom: SPACING.md,
  },
  workerCard: {
    padding: SPACING.md,
    marginBottom: SPACING.sm + 2,
  },
  workerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  workerName: {
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  workerEmail: {
    fontSize: FONT_SIZES.xs + 1,
    color: COLORS.textSecondary,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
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
    marginBottom: SPACING.md,
  },
  modalTitle: {
    fontSize: FONT_SIZES.lg,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
});
