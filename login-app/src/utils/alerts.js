import { Alert, Platform } from 'react-native';

/**
 * Cross-platform alert dialog.
 * On native Android/iOS it uses Alert.alert; on web (Safari / Chrome) it uses window.alert
 * because react-native-web's Alert.alert is a no-op.
 */
export function showAlert(title, message = '', onOk) {
  if (Platform.OS === 'web') {
    const text = message ? `${title}\n\n${message}` : String(title || '');
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(text);
    }
    if (typeof onOk === 'function') {
      onOk();
    }
    return;
  }

  Alert.alert(
    title,
    message,
    onOk ? [{ text: 'OK', onPress: onOk }] : [{ text: 'OK' }]
  );
}

/**
 * Cross-platform confirmation dialog.
 * Supports Logout, Delete, and Clear confirmations identically on Android, iOS, and Web.
 */
export function showConfirm({
  title,
  message = '',
  confirmText = 'OK',
  cancelText = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}) {
  if (Platform.OS === 'web') {
    const text = message ? `${title}\n\n${message}` : String(title || '');
    const confirmed =
      typeof window !== 'undefined' && typeof window.confirm === 'function'
        ? window.confirm(text)
        : false;
    if (confirmed) {
      if (typeof onConfirm === 'function') {
        onConfirm();
      }
    } else if (typeof onCancel === 'function') {
      onCancel();
    }
    return;
  }

  Alert.alert(title, message, [
    {
      text: cancelText,
      style: 'cancel',
      onPress: onCancel,
    },
    {
      text: confirmText,
      style: destructive ? 'destructive' : 'default',
      onPress: onConfirm,
    },
  ]);
}
