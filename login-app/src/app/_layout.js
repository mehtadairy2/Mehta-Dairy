import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Slot, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import LoadingView from '../components/LoadingView';
import { AuthProvider, useAuth } from '../context/AuthContext';

function useWebIOSPolish() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return;
    }

    const ensureMeta = (name, content) => {
      let el = document.querySelector(`meta[name="${name}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute('name', name);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    ensureMeta(
      'viewport',
      'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover'
    );
    ensureMeta('apple-mobile-web-app-capable', 'yes');
    ensureMeta('mobile-web-app-capable', 'yes');
    ensureMeta('apple-mobile-web-app-title', 'Mehta Dairy');
    ensureMeta('apple-mobile-web-app-status-bar-style', 'default');
    ensureMeta('theme-color', '#2563EB');

    if (!document.querySelector('link[rel="apple-touch-icon"]')) {
      const link = document.createElement('link');
      link.setAttribute('rel', 'apple-touch-icon');
      link.setAttribute('sizes', '180x180');
      link.setAttribute('href', '/apple-touch-icon.png');
      document.head.appendChild(link);
    }

    if (!document.querySelector('link[rel="manifest"]')) {
      const manifest = document.createElement('link');
      manifest.setAttribute('rel', 'manifest');
      manifest.setAttribute('href', '/manifest.json');
      document.head.appendChild(manifest);
    }

    // Register lightweight app-shell service worker (never caches Firebase API calls).
    if (
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      window.isSecureContext
    ) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Non-fatal in private browsing or restricted browsers.
      });
    }

    const styleId = 'mehta-dairy-ios-web-polish';
    if (!document.getElementById(styleId)) {
      const style = document.createElement('style');
      style.id = styleId;
      style.textContent = `
        html, body, #root {
          height: 100%;
          max-height: 100dvh;
          overflow: hidden;
          overscroll-behavior-y: none;
          -webkit-tap-highlight-color: transparent;
          background-color: #E2E8F0;
        }
        /* Prevent iOS Safari auto-zoom when tapping inputs */
        input, textarea, select {
          font-size: 16px !important;
        }
      `;
      document.head.appendChild(style);
    }
  }, []);
}

function NavigationGuard() {
  const { user, role, initializing } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (initializing) {
      return;
    }

    const group = segments[0];

    if (!user || !role) {
      if (group !== '(auth)') {
        router.replace('/(auth)/login');
      }
      return;
    }

    if (role === 'admin') {
      if (group !== '(admin)') {
        router.replace('/(admin)');
      }
      return;
    }

    if (role === 'worker') {
      if (group !== '(worker)') {
        router.replace('/(worker)');
      }
      return;
    }

    if (role === 'customer') {
      if (group !== '(customer)') {
        router.replace('/(customer)');
      }
    }
  }, [user, role, initializing, segments, router]);

  if (initializing) {
    return <LoadingView message="Starting Mehta Dairy..." />;
  }

  return <Slot />;
}

export default function RootLayout() {
  useWebIOSPolish();

  const content = (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <NavigationGuard />
      </AuthProvider>
    </SafeAreaProvider>
  );

  if (Platform.OS === 'web') {
    return (
      <View style={styles.webBackdrop}>
        <View style={styles.webPhoneShell}>{content}</View>
      </View>
    );
  }

  return content;
}

const styles = StyleSheet.create({
  webBackdrop: {
    flex: 1,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  webPhoneShell: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
  },
});
