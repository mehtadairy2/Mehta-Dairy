# Mehta Dairy — Firebase Setup & Deployment Guide

This app uses **Firebase Authentication** (Email/Password) and **Cloud Firestore** via the Firebase JS SDK (`firebase` v12+).

> **Security rule:** Never place a Firebase Admin SDK private key or service account JSON file inside this mobile app or `.env`.

## 1. Create a Firebase Project
1. Go to [Firebase Console](https://console.firebase.google.com/) and create a project (e.g. `mehta-dairy`).
2. Inside the project, go to **Build → Authentication → Get started** and enable **Email/Password**.
3. Go to **Build → Firestore Database → Create database**, choose **Production mode**, and pick a nearby region (e.g. `asia-south1` Mumbai).

## 2. Register a Web App & Configure `.env`
1. In Firebase Console, go to **Project Settings → General → Your apps → Web (`</>`)**.
2. Register an app (e.g. `Mehta Dairy Mobile`).
3. Copy `.env.example` to `.env` inside `k:\Mehta Dairy\login-app\.env` and fill in:
   - `EXPO_PUBLIC_FIREBASE_API_KEY`
   - `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`
   - `EXPO_PUBLIC_FIREBASE_PROJECT_ID`
   - `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`
   - `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
   - `EXPO_PUBLIC_FIREBASE_APP_ID`
4. Restart Metro with cache clear after editing `.env`:
   ```powershell
   npx.cmd expo start --clear
   ```

> Firebase Web config values are client identifiers (not secret admin keys). Real access protection is enforced by **Firebase Authentication** and **Cloud Firestore Security Rules**.

## 3. Deploy Firestore Security Rules & Indexes
Copy the contents of [firestore.rules](./firestore.rules) into **Firebase Console → Firestore Database → Rules → Publish**.

Or deploy via Firebase CLI:
```powershell
npm install -g firebase-tools
firebase login
firebase use <YOUR_PROJECT_ID>
firebase deploy --only firestore:rules,firestore:indexes
```

## 4. Bootstrap the First Admin Account (Secure Role Assignment)
Because client-side rules intentionally **block** anyone from setting `role: "admin"` from the app, create the first Admin account directly in Firebase Console (or via a secure server script with Admin SDK custom claims):

1. In **Firebase Console → Authentication → Users → Add user**, create your Admin email and password.
2. Copy the created user's **User UID**.
3. In **Firebase Console → Firestore Database → Start collection**:
   - Collection ID: `users`
   - Document ID: `<ADMIN_USER_UID>`
   - Fields:
     - `uid` (string): `<ADMIN_USER_UID>`
     - `email` (string): `<admin email in lowercase>`
     - `displayName` (string): `Mehta Dairy Admin`
     - `role` (string): `admin`
     - `customerId` (null): `null`
     - `active` (boolean): `true`
4. *(Recommended extra hardening)* You may also set the Firebase Auth custom claim `{ role: "admin" }` from a trusted server/Admin SDK script outside this mobile app. The security rules check both `request.auth.token.role == 'admin'` and the active `users/{uid}` document.

## 5. Creating Customer Login Accounts
Once logged in as Admin, open **Customers → Select Customer → Customer Login Access**:
- Enter the customer's email and a temporary password (never stored or displayed in Firestore).
- The app uses a **temporary secondary Firebase app instance** with in-memory persistence so the Admin stays logged in.
- Optionally leave **Send password setup email** enabled so the customer sets their own private password right away via Firebase's reset email link.
