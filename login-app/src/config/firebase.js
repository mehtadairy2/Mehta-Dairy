import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteApp, getApp, getApps, initializeApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const FIREBASE_ENV_KEYS = [
  { key: 'EXPO_PUBLIC_FIREBASE_API_KEY', field: 'apiKey' },
  { key: 'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN', field: 'authDomain' },
  { key: 'EXPO_PUBLIC_FIREBASE_PROJECT_ID', field: 'projectId' },
  { key: 'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET', field: 'storageBucket' },
  { key: 'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID', field: 'messagingSenderId' },
  { key: 'EXPO_PUBLIC_FIREBASE_APP_ID', field: 'appId' },
];

// Expo statically replaces process.env.EXPO_PUBLIC_* references at bundle time.
export const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY?.trim() || '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID?.trim() || '',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() || '',
  messagingSenderId:
    process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID?.trim() || '',
};

export const missingFirebaseKeys = FIREBASE_ENV_KEYS.filter(
  ({ field }) => !firebaseConfig[field]
).map(({ key }) => key);

export const isFirebaseConfigured = missingFirebaseKeys.length === 0;

let app = null;
let auth = null;
let db = null;

function createPrimaryAuth(firebaseApp) {
  if (Platform.OS === 'web') {
    return FirebaseAuth.getAuth(firebaseApp);
  }

  try {
    const persistenceFn = FirebaseAuth.getReactNativePersistence;
    if (typeof persistenceFn === 'function') {
      return FirebaseAuth.initializeAuth(firebaseApp, {
        persistence: persistenceFn(AsyncStorage),
      });
    }
    return FirebaseAuth.getAuth(firebaseApp);
  } catch {
    // Handles Fast Refresh where Auth may already be initialized for this app.
    return FirebaseAuth.getAuth(firebaseApp);
  }
}

if (isFirebaseConfigured) {
  app =
    getApps().some((item) => item.name === '[DEFAULT]')
      ? getApp()
      : initializeApp(firebaseConfig);
  auth = createPrimaryAuth(app);
  db = getFirestore(app);
}

export function requireFirebase() {
  if (!isFirebaseConfigured || !auth || !db) {
    throw new Error(
      `Firebase is not configured yet. Add ${missingFirebaseKeys.join(', ')} to .env and restart Expo.`
    );
  }
  return { app, auth, db };
}

/**
 * Creates a disposable secondary Firebase Auth instance (in-memory persistence)
 * so the Admin can register a customer's Auth account without getting signed out.
 */
export async function withSecondaryAuth(callback) {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase is not configured yet.');
  }

  const name = `provisioning-${Date.now()}`;
  const secondaryApp = initializeApp(firebaseConfig, name);
  const secondaryAuth = FirebaseAuth.initializeAuth(secondaryApp, {
    persistence: FirebaseAuth.inMemoryPersistence,
  });

  try {
    return await callback(secondaryAuth);
  } finally {
    try {
      await FirebaseAuth.signOut(secondaryAuth);
    } catch {
      // Ignore cleanup sign-out error.
    }
    try {
      await deleteApp(secondaryApp);
    } catch {
      // Ignore cleanup delete error.
    }
  }
}

export { app, auth, db };
