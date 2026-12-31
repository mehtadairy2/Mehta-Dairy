import { useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { showAlert } from '../../utils/alerts';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppLogo from '../../components/AppLogo';
import InputField from '../../components/InputField';
import PrimaryButton from '../../components/PrimaryButton';
import StateBanner from '../../components/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../../constants/theme';
import { validateEmail, validateLoginForm } from '../../utils/validation';

export default function LoginRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const passwordInputRef = useRef(null);

  const {
    login,
    forgotPassword,
    isFirebaseConfigured,
    missingFirebaseKeys,
    authError,
    user,
    role,
    logout,
    refreshProfile,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({ email: '', password: '' });
  const [formError, setFormError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const horizontalPadding = width < 360 ? SPACING.base : SPACING.xl;

  const handleLogin = async () => {
    Keyboard.dismiss();
    setFormError('');
    setInfoMessage('');

    if (!isFirebaseConfigured) {
      setFormError(
        'Firebase config is missing. Copy .env.example to .env, add your Firebase web app values, and restart Expo.'
      );
      return;
    }

    const { emailError, passwordError, isValid } = validateLoginForm({
      email,
      password,
    });

    if (!isValid) {
      setErrors({ email: emailError, password: passwordError });
      return;
    }

    setErrors({ email: '', password: '' });
    setIsLoading(true);
    try {
      await login({ email, password });
      setPassword('');
    } catch (error) {
      setFormError(
        error?.message || 'Unable to sign in right now. Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    Keyboard.dismiss();
    setFormError('');
    setInfoMessage('');

    if (!isFirebaseConfigured) {
      setFormError('Configure Firebase in .env before sending reset emails.');
      return;
    }

    const emailError = validateEmail(email);
    if (emailError) {
      setErrors((prev) => ({ ...prev, email: emailError }));
      return;
    }

    setIsResetting(true);
    try {
      await forgotPassword(email);
      setInfoMessage(
        `Password reset email sent to ${email.trim().toLowerCase()}. Please check your inbox or spam folder.`
      );
    } catch (error) {
      setFormError(
        error?.message || 'Could not send password reset email. Please retry.'
      );
    } finally {
      setIsResetting(false);
    }
  };

  const handleHowToGetAccount = () => {
    showAlert(
      'Customer Account Access',
      'Customer accounts are created by the Mehta Dairy Admin from the Customers tab. Ask your dairy admin to set up your login email.'
    );
  };

  const displayedError = formError || (!user || !role ? authError : '');

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + SPACING.xl,
            paddingBottom: insets.bottom + SPACING.xl,
            paddingHorizontal: horizontalPadding,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.formContainer}>
          <AppLogo appName="Mehta Dairy" />

          <View style={styles.header}>
            <Text style={styles.heading}>Welcome Back!</Text>
            <Text style={styles.subtitle}>
              Login to manage deliveries, bills, and payments.
            </Text>
          </View>

          {!isFirebaseConfigured ? (
            <StateBanner
              type="warning"
              title="Firebase Setup Required"
              message={`Missing in .env: ${missingFirebaseKeys.join(', ')}. See FIREBASE_SETUP.md to connect your Firebase project.`}
              style={styles.bannerGap}
            />
          ) : null}

          {displayedError ? (
            <StateBanner
              type="error"
              message={displayedError}
              actionLabel={user && !role ? 'Retry Role Check' : undefined}
              onAction={user && !role ? refreshProfile : undefined}
              style={styles.bannerGap}
            />
          ) : null}

          {infoMessage ? (
            <StateBanner
              type="success"
              message={infoMessage}
              style={styles.bannerGap}
            />
          ) : null}

          {user && !role ? (
            <View style={styles.pendingRoleBox}>
              <Text style={styles.pendingRoleText}>
                Signed in as {user.email}. Waiting for a valid Admin or Customer
                profile in Firestore.
              </Text>
              <PrimaryButton
                title="Sign Out"
                variant="outline"
                onPress={logout}
              />
            </View>
          ) : (
            <>
              <InputField
                label="Email Address"
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  if (errors.email) setErrors((prev) => ({ ...prev, email: '' }));
                  if (formError) setFormError('');
                }}
                placeholder="name@example.com"
                error={errors.email}
                leftIcon="mail-outline"
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
                editable={!isLoading}
                onSubmitEditing={() => passwordInputRef.current?.focus()}
              />

              <InputField
                inputRef={passwordInputRef}
                label="Password"
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  if (errors.password) {
                    setErrors((prev) => ({ ...prev, password: '' }));
                  }
                  if (formError) setFormError('');
                }}
                placeholder="Enter your password"
                error={errors.password}
                leftIcon="lock-closed-outline"
                rightIcon={showPassword ? 'eye-off-outline' : 'eye-outline'}
                onRightIconPress={() => setShowPassword((prev) => !prev)}
                rightIconAccessibilityLabel={
                  showPassword ? 'Hide password' : 'Show password'
                }
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoComplete="password"
                textContentType="password"
                returnKeyType="done"
                editable={!isLoading}
                onSubmitEditing={handleLogin}
              />

              <View style={styles.optionsRow}>
                <Text style={styles.hintText}>
                  Session stays signed in securely on this device.
                </Text>
                <Pressable
                  onPress={handleForgotPassword}
                  disabled={isLoading || isResetting}
                  hitSlop={8}
                  accessibilityRole="button"
                >
                  <Text style={styles.forgotText}>
                    {isResetting ? 'Sending...' : 'Forgot Password?'}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.buttonWrap}>
                <PrimaryButton
                  title="Login"
                  onPress={handleLogin}
                  loading={isLoading}
                  disabled={isResetting}
                />
              </View>

              <View style={styles.footerRow}>
                <Text style={styles.footerText}>New customer? </Text>
                <Pressable
                  onPress={handleHowToGetAccount}
                  hitSlop={8}
                  accessibilityRole="button"
                >
                  <Text style={styles.linkText}>Contact Dairy Admin</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  formContainer: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  heading: {
    fontSize: FONT_SIZES.xxl,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: FONT_SIZES.base,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 21,
  },
  bannerGap: {
    marginBottom: SPACING.base,
  },
  optionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.lg,
    gap: SPACING.sm,
  },
  hintText: {
    flex: 1,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
  },
  forgotText: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.primary,
  },
  buttonWrap: {
    marginBottom: SPACING.lg,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  footerText: {
    fontSize: FONT_SIZES.sm + 1,
    color: COLORS.textSecondary,
  },
  linkText: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.primary,
  },
  pendingRoleBox: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.md,
    padding: SPACING.base,
    gap: SPACING.md,
  },
  pendingRoleText: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
});
