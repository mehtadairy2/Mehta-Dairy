import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
} from 'react-native';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';

export default function PrimaryButton({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
}) {
  const isDisabled = disabled || loading;
  const isOutline = variant === 'outline';

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        isOutline ? styles.buttonOutline : styles.buttonPrimary,
        pressed && !isDisabled && (isOutline ? styles.outlinePressed : styles.primaryPressed),
        isDisabled && (isOutline ? styles.outlineDisabled : styles.primaryDisabled),
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={isOutline ? COLORS.primary : COLORS.white}
        />
      ) : (
        <Text
          style={[
            styles.text,
            isOutline ? styles.textOutline : styles.textPrimary,
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  buttonPrimary: {
    backgroundColor: COLORS.primary,
    elevation: 2,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  primaryPressed: {
    backgroundColor: COLORS.primaryPressed,
  },
  primaryDisabled: {
    backgroundColor: COLORS.primaryDisabled,
    elevation: 0,
    shadowOpacity: 0,
  },
  buttonOutline: {
    backgroundColor: COLORS.white,
    borderWidth: 1.25,
    borderColor: COLORS.border,
  },
  outlinePressed: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  outlineDisabled: {
    opacity: 0.6,
  },
  text: {
    fontSize: FONT_SIZES.md,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  textPrimary: {
    color: COLORS.white,
  },
  textOutline: {
    color: COLORS.textPrimary,
  },
});
