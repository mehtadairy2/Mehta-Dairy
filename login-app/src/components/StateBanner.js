import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT_SIZES, RADII, SPACING } from '../constants/theme';

const VARIANTS = {
  error: {
    bg: COLORS.errorBackground,
    border: COLORS.errorBorder,
    text: COLORS.error,
    icon: 'alert-circle-outline',
  },
  warning: {
    bg: COLORS.warningBackground,
    border: COLORS.warningBorder,
    text: COLORS.warning,
    icon: 'warning-outline',
  },
  success: {
    bg: COLORS.successBackground,
    border: COLORS.successBorder,
    text: COLORS.success,
    icon: 'checkmark-circle-outline',
  },
  info: {
    bg: COLORS.primaryLight,
    border: COLORS.primaryBorder,
    text: COLORS.primary,
    icon: 'information-circle-outline',
  },
};

export default function StateBanner({
  type = 'info',
  title,
  message,
  actionLabel,
  onAction,
  style,
}) {
  const palette = VARIANTS[type] || VARIANTS.info;

  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: palette.bg, borderColor: palette.border },
        style,
      ]}
    >
      <Ionicons
        name={palette.icon}
        size={19}
        color={palette.text}
        style={styles.icon}
      />
      <View style={styles.content}>
        {title ? (
          <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
        ) : null}
        <Text style={[styles.message, { color: palette.text }]}>{message}</Text>
        {actionLabel && onAction ? (
          <Pressable
            onPress={onAction}
            hitSlop={8}
            style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.7 }]}
          >
            <Text style={[styles.actionText, { color: palette.text }]}>
              {actionLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  icon: {
    marginRight: SPACING.sm,
    marginTop: 1,
  },
  content: {
    flex: 1,
  },
  title: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
    marginBottom: 2,
  },
  message: {
    fontSize: FONT_SIZES.sm,
    lineHeight: 18,
  },
  actionBtn: {
    alignSelf: 'flex-start',
    marginTop: SPACING.xs + 2,
  },
  actionText: {
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});
