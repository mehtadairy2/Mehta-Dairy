import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  requireFirebase,
  withSecondaryAuth,
} from '../config/firebase';

export function getFriendlyAuthError(error) {
  const code = error?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check and try again.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection and retry.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact Mehta Dairy admin.';
    case 'auth/email-already-in-use':
      return 'This email is already registered with another account.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    default:
      return error?.message || 'Authentication failed. Please try again.';
  }
}

export async function fetchUserProfile(uid) {
  const { db } = requireFirebase();
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) {
    return null;
  }
  return { id: snap.id, ...snap.data() };
}

export async function signInWithEmail({ email, password }) {
  const { auth } = requireFirebase();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
  return credential.user;
}

export async function sendResetEmail(email) {
  const { auth } = requireFirebase();
  const cleanEmail = String(email || '').trim().toLowerCase();
  await sendPasswordResetEmail(auth, cleanEmail);
}

export async function signOutUser() {
  const { auth } = requireFirebase();
  await signOut(auth);
}

/**
 * Provisions a Firebase Auth login for a customer WITHOUT signing the Admin out.
 * Never stores or returns the password in Firestore.
 */
export async function provisionCustomerLogin({
  customerId,
  customerName,
  email,
  temporaryPassword,
  sendSetupEmail = true,
}) {
  const { db } = requireFirebase();
  const cleanEmail = String(email || '').trim().toLowerCase();

  const createdUid = await withSecondaryAuth(async (secondaryAuth) => {
    const credential = await createUserWithEmailAndPassword(
      secondaryAuth,
      cleanEmail,
      temporaryPassword
    );
    if (sendSetupEmail) {
      try {
        await sendPasswordResetEmail(secondaryAuth, cleanEmail);
      } catch {
        // Account still created; surface cleanly in UI note.
      }
    }
    return credential.user.uid;
  });

  // Written using the Admin's authenticated primary Firestore session.
  // Firestore rules enforce role == 'customer' and forbid password fields.
  await setDoc(doc(db, 'users', createdUid), {
    uid: createdUid,
    email: cleanEmail,
    displayName: String(customerName || '').trim(),
    role: 'customer',
    customerId,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await updateDoc(doc(db, 'customers', customerId), {
    authUid: createdUid,
    loginEmail: cleanEmail,
    updatedAt: serverTimestamp(),
  });

  return { uid: createdUid, email: cleanEmail };
}

/**
 * Provisions a Firebase Auth login for a Worker WITHOUT signing the Admin out.
 * Never stores or returns the password in Firestore.
 */
export async function provisionWorkerLogin({
  name,
  email,
  temporaryPassword,
  sendSetupEmail = true,
}) {
  const { db } = requireFirebase();
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();

  if (!cleanName) {
    throw new Error('Worker name is required.');
  }

  const createdUid = await withSecondaryAuth(async (secondaryAuth) => {
    const credential = await createUserWithEmailAndPassword(
      secondaryAuth,
      cleanEmail,
      temporaryPassword
    );
    if (sendSetupEmail) {
      try {
        await sendPasswordResetEmail(secondaryAuth, cleanEmail);
      } catch {
        // Account still created; Admin can share credentials directly.
      }
    }
    return credential.user.uid;
  });

  // Firestore rules allow Admin to create role == 'worker' with NO password field.
  await setDoc(doc(db, 'users', createdUid), {
    uid: createdUid,
    email: cleanEmail,
    displayName: cleanName,
    role: 'worker',
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return { uid: createdUid, email: cleanEmail, displayName: cleanName };
}

export async function listWorkers() {
  const { db } = requireFirebase();
  const q = query(collection(db, 'users'), where('role', '==', 'worker'));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return items.sort((a, b) =>
    String(a.displayName || a.email || '').localeCompare(
      String(b.displayName || b.email || '')
    )
  );
}

export async function setWorkerActiveStatus(workerUid, active) {
  const { db } = requireFirebase();
  await updateDoc(doc(db, 'users', workerUid), {
    active: Boolean(active),
    updatedAt: serverTimestamp(),
  });
}
