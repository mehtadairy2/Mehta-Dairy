import { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  auth,
  isFirebaseConfigured,
  missingFirebaseKeys,
} from '../config/firebase';
import {
  fetchUserProfile,
  getFriendlyAuthError,
  sendResetEmail,
  signInWithEmail,
  signOutUser,
} from '../services/authService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [initializing, setInitializing] = useState(true);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setInitializing(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setAuthError('');

      if (!firebaseUser) {
        setUser(null);
        setProfile(null);
        setInitializing(false);
        return;
      }

      try {
        const userProfile = await fetchUserProfile(firebaseUser.uid);

        if (!userProfile) {
          setUser(firebaseUser);
          setProfile(null);
          setAuthError(
            'Your account profile is missing in Firestore (users collection). Please contact Mehta Dairy admin.'
          );
        } else if (userProfile.active === false) {
          await signOutUser();
          setUser(null);
          setProfile(null);
          setAuthError(
            'Your account is currently inactive. Please contact Mehta Dairy admin.'
          );
        } else {
          setUser(firebaseUser);
          setProfile(userProfile);
        }
      } catch (error) {
        setUser(firebaseUser);
        setProfile(null);
        setAuthError(
          error?.message ||
            'Unable to verify your account role right now. Please check your internet connection and retry.'
        );
      } finally {
        setInitializing(false);
      }
    });

    return unsubscribe;
  }, []);

  const refreshProfile = async () => {
    if (!auth?.currentUser) {
      return null;
    }
    setAuthError('');
    try {
      const userProfile = await fetchUserProfile(auth.currentUser.uid);
      setProfile(userProfile);
      return userProfile;
    } catch (error) {
      setAuthError(error?.message || 'Unable to load profile.');
      return null;
    }
  };

  const login = async ({ email, password }) => {
    setAuthError('');
    try {
      const firebaseUser = await signInWithEmail({ email, password });
      const userProfile = await fetchUserProfile(firebaseUser.uid);

      if (!userProfile) {
        await signOutUser();
        throw new Error(
          'Your account does not have an assigned role yet. Ask Admin to add your users/{uid} record in Firestore.'
        );
      }

      if (userProfile.active === false) {
        await signOutUser();
        throw new Error(
          'Your account is inactive. Please contact Mehta Dairy admin.'
        );
      }

      if (userProfile.role === 'customer' && !userProfile.customerId) {
        await signOutUser();
        throw new Error(
          'Your login is not linked to a customer record yet. Please contact Admin.'
        );
      }

      if (
        userProfile.role !== 'admin' &&
        userProfile.role !== 'worker' &&
        userProfile.role !== 'customer'
      ) {
        await signOutUser();
        throw new Error('Unknown account role. Please contact Admin.');
      }

      setUser(firebaseUser);
      setProfile(userProfile);
      return userProfile;
    } catch (error) {
      const friendly = getFriendlyAuthError(error);
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const forgotPassword = async (email) => {
    try {
      await sendResetEmail(email);
    } catch (error) {
      throw new Error(getFriendlyAuthError(error));
    }
  };

  const logout = async () => {
    setAuthError('');
    try {
      if (isFirebaseConfigured) {
        await signOutUser();
      }
    } finally {
      setUser(null);
      setProfile(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        role: profile?.role || null,
        customerId: profile?.customerId || null,
        initializing,
        authError,
        isFirebaseConfigured,
        missingFirebaseKeys,
        login,
        logout,
        forgotPassword,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider.');
  }
  return ctx;
}
