import { useEffect } from 'react';
import { Slot, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import LoadingView from '../components/LoadingView';
import { AuthProvider, useAuth } from '../context/AuthContext';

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
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <NavigationGuard />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
