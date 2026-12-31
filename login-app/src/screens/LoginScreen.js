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
import { showAlert } from '../utils/alerts';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AppLogo from '../components/AppLogo';
import Checkbox from '../components/Checkbox';
import InputField from '../components/InputField';
import PrimaryButton from '../components/PrimaryButton';
import {
  loginWithIdentifier,
  logout,
  sendPasswordReset,
} from '../services/authService';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';
import { validateIdentifier, validateLoginForm } from '../utils/validation';

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const passwordInputRef = useRef(null);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  const [errors, setErrors] = useState({ identifier: '', password: '' });
  const [formError, setFormError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [authenticatedUser, setAuthenticatedUser] = useState(null);

  const horizontalPadding = width < 360 ? SPACING.base : SPACING.xl;

  const handleIdentifierChange = (value) => {
    setIdentifier(value);
    if (errors.identifier) {
      setErrors((prev) => ({ ...prev, identifier: '' }));
    }
    if (formError) {
      setFormError('');
    }
  };

  const handlePasswordChange = (value) => {
    setPassword(value);
    if (errors.password) {
      setErrors((prev) => ({ ...prev, password: '' }));
    }
    if (formError) {
      setFormError('');
    }
  };

  const handleLogin = async () => {
    Keyboard.dismiss();
    setFormError('');

    const { identifierError, passwordError, isValid } = validateLoginForm({
      identifier,
      password,
    });

    if (!isValid) {
      setErrors({ identifier: identifierError, password: passwordError });
      return;
    }

    setErrors({ identifier: '', password: '' });
    setIsLoading(true);

    try {
      const response = await loginWithIdentifier({
        identifier,
        password,
        rememberMe,
      });
      setAuthenticatedUser(response.user);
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

    const trimmed = identifier.trim();
    if (trimmed) {
      const identifierError = validateIdentifier(trimmed);
      if (identifierError) {
        setErrors((prev) => ({ ...prev, identifier: identifierError }));
        return;
      }
    }

    setIsResetting(true);
    try {
      const response = await sendPasswordReset(trimmed);
      showAlert('Forgot Password', response.message);
    } catch {
      showAlert(
        'Forgot Password',
        'Unable to start password reset right now. Please try again.'
      );
    } finally {
      setIsResetting(false);
    }
  };

  const handleSignUpPress = () => {
    showAlert(
      'Sign Up',
      'Sign Up screen is not built yet. Connect this link to your registration screen or Firebase createUserWithEmailAndPassword flow.'
    );
  };

  const handleLogout = async () => {
    setIsLoading(true);
    try {
      await logout();
      setAuthenticatedUser(null);
      setShowPassword(false);
      setFormError('');
      setErrors({ identifier: '', password: '' });
    } finally {
      setIsLoading(false);
    }
  };

  const contentPaddingStyle = {
    paddingTop: insets.top + SPACING.xl,
    paddingBottom: insets.bottom + SPACING.xl,
    paddingHorizontal: horizontalPadding,
  };

  if (authenticatedUser) {
    return (
      <View style={styles.root}>
        <ScrollView
          contentContainerStyle={[styles.scrollContent, contentPaddingStyle]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.formContainer}>
            <AppLogo />

            <View style={styles.successCard}>
              <View style={styles.successIconWrap}>
                <Ionicons
                  name="checkmark-circle"
                  size={44}
                  color={COLORS.success}
                />
              </View>
              <Text style={styles.successTitle}>Demo Login Successful</Text>
              <Text style={styles.successSubtitle}>
                Signed in without a backend. Replace authService.js with Firebase
                Authentication when you are ready.
              </Text>

              <View style={styles.detailBox}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Account</Text>
                  <Text style={styles.detailValue} numberOfLines={1}>
                    {authenticatedUser.identifier}
                  </Text>
                </View>
                <View style={styles.detailDivider} />
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Method</Text>
                  <Text style={styles.detailValue}>
                    {authenticatedUser.identifierType === 'email'
                      ? 'Email'
                      : 'Mobile Number'}
                  </Text>
                </View>
                <View style={styles.detailDivider} />
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Remember Me</Text>
                  <Text style={styles.detailValue}>
                    {authenticatedUser.rememberMe ? 'Enabled' : 'Off'}
                  </Text>
                </View>
              </View>

              <PrimaryButton
                title="Log Out"
                variant="outline"
                onPress={handleLogout}
                loading={isLoading}
              />
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[styles.scrollContent, contentPaddingStyle]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.formContainer}>
          <AppLogo />

          <View style={styles.header}>
            <Text style={styles.heading}>Welcome Back!</Text>
            <Text style={styles.subtitle}>Please login to your account.</Text>
          </View>

          {formError ? (
            <View style={styles.formErrorBanner}>
              <Ionicons
                name="warning-outline"
                size={18}
                color={COLORS.error}
                style={styles.formErrorIcon}
              />
              <Text style={styles.formErrorText}>{formError}</Text>
            </View>
          ) : null}

          <InputField
            label="Email or Mobile Number"
            value={identifier}
            onChangeText={handleIdentifierChange}
            placeholder="name@example.com or 9876543210"
            error={errors.identifier}
            leftIcon="person-outline"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="username"
            textContentType="username"
            returnKeyType="next"
            editable={!isLoading}
            onSubmitEditing={() => passwordInputRef.current?.focus()}
          />

          <InputField
            inputRef={passwordInputRef}
            label="Password"
            value={password}
            onChangeText={handlePasswordChange}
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
            <Checkbox
              label="Remember Me"
              checked={rememberMe}
              onToggle={() => setRememberMe((prev) => !prev)}
              disabled={isLoading}
            />

            <Pressable
              onPress={handleForgotPassword}
              disabled={isLoading || isResetting}
              hitSlop={8}
              accessibilityRole="button"
              style={({ pressed }) => pressed && styles.linkPressed}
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

          <Text style={styles.demoNote}>
            Demo mode: enter any valid email or mobile number and a 6+ character
            password.
          </Text>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Don&apos;t have an account? </Text>
            <Pressable
              onPress={handleSignUpPress}
              hitSlop={8}
              accessibilityRole="button"
              style={({ pressed }) => pressed && styles.linkPressed}
            >
              <Text style={styles.signUpLink}>Sign Up</Text>
            </Pressable>
          </View>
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
    marginBottom: SPACING.xs + 2,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: FONT_SIZES.base,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  formErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.errorBackground,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    marginBottom: SPACING.base,
  },
  formErrorIcon: {
    marginRight: SPACING.sm,
  },
  formErrorText: {
    flex: 1,
    fontSize: FONT_SIZES.sm,
    color: COLORS.error,
    lineHeight: 18,
  },
  optionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.xs,
    marginBottom: SPACING.xl,
    gap: SPACING.sm,
  },
  forgotText: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '600',
    color: COLORS.primary,
  },
  linkPressed: {
    opacity: 0.7,
  },
  buttonWrap: {
    marginBottom: SPACING.base,
  },
  demoNote: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 17,
    marginBottom: SPACING.xl,
    paddingHorizontal: SPACING.sm,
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
  signUpLink: {
    fontSize: FONT_SIZES.sm + 1,
    fontWeight: '700',
    color: COLORS.primary,
  },
  successCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.lg,
    padding: SPACING.xl,
  },
  successIconWrap: {
    alignSelf: 'center',
    width: 68,
    height: 68,
    borderRadius: RADII.full,
    backgroundColor: COLORS.successBackground,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.base,
  },
  successTitle: {
    fontSize: FONT_SIZES.xl,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  successSubtitle: {
    fontSize: FONT_SIZES.sm + 1,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: SPACING.lg,
  },
  detailBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    paddingHorizontal: SPACING.base,
    marginBottom: SPACING.xl,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.md,
    gap: SPACING.md,
  },
  detailDivider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
  },
  detailLabel: {
    fontSize: FONT_SIZES.sm,
    color: COLORS.textMuted,
    fontWeight: '500',
  },
  detailValue: {
    flexShrink: 1,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textPrimary,
    fontWeight: '600',
    textAlign: 'right',
  },
});
