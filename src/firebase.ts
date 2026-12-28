import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getDatabase, type Database } from 'firebase/database';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';

// Read Firebase Web Client configuration strictly from Vite environment variables.
// When omitted in local development, the app runs safely in offline/localStorage demo mode.
export const firebaseConfig = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY || '').trim(),
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim(),
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim(),
  databaseURL: (import.meta.env.VITE_FIREBASE_DATABASE_URL || '').trim(),
  storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '').trim(),
  messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim(),
  appId: (import.meta.env.VITE_FIREBASE_APP_ID || '').trim(),
  measurementId: (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || '').trim(),
};

let initializedApp: FirebaseApp | null = null;
let initializedAuth: Auth | null = null;
let initializedGoogleProvider: GoogleAuthProvider | null = null;
let initializedDb: Firestore | null = null;
let initializedRtdb: Database | null = null;
let initializedStorage: FirebaseStorage | null = null;

const hasRequiredFirebaseEnv = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

if (hasRequiredFirebaseEnv) {
  try {
    initializedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    initializedAuth = getAuth(initializedApp);
    initializedGoogleProvider = new GoogleAuthProvider();
    initializedGoogleProvider.setCustomParameters({ prompt: 'select_account' });

    const firestoreDatabaseId = import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID;
    initializedDb = firestoreDatabaseId
      ? getFirestore(initializedApp, firestoreDatabaseId)
      : getFirestore(initializedApp);

    if (firebaseConfig.databaseURL) {
      initializedRtdb = getDatabase(initializedApp);
    }

    if (firebaseConfig.storageBucket) {
      initializedStorage = getStorage(initializedApp);
    }
  } catch (err) {
    console.warn('[Firebase Client] Initialization failed, continuing in offline/demo mode:', err);
    initializedApp = null;
    initializedAuth = null;
    initializedGoogleProvider = null;
    initializedDb = null;
    initializedRtdb = null;
    initializedStorage = null;
  }
}

export const isFirebaseConfigured = Boolean(initializedApp && initializedAuth && initializedDb);
export const app: FirebaseApp | null = initializedApp;
export const auth: Auth | null = initializedAuth;
export const googleProvider: GoogleAuthProvider | null = initializedGoogleProvider;
export const db: Firestore | null = initializedDb;
export const rtdb: Database | null = initializedRtdb;
export const storage: FirebaseStorage | null = initializedStorage;

// Initialize Firebase Analytics with browser-support checking
export let analytics: Analytics | null = null;
if (typeof window !== 'undefined' && initializedApp && firebaseConfig.measurementId) {
  const analyticsApp = initializedApp;
  isSupported()
    .then((supported) => {
      if (supported && firebaseConfig.measurementId) {
        analytics = getAnalytics(analyticsApp);
      }
    })
    .catch(() => {
      // Analytics unsupported in this browser environment
    });
}

// Initialize Firebase App Check if configured and running in browser (excluding tests)
if (typeof window !== 'undefined' && initializedApp && import.meta.env.MODE !== 'test') {
  const appCheckTarget = initializedApp;
  const recaptchaKey = (import.meta.env.VITE_RECAPTCHA_SITE_KEY || '').trim();
  const isDev = import.meta.env.DEV;
  const debugToken = import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN;

  if (isDev && (debugToken || recaptchaKey)) {
    // Enable App Check debug token for local development
    // @ts-expect-error Firebase App Check global debug flag
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken === 'true' || debugToken ? debugToken : true;
  }

  if (recaptchaKey) {
    import('firebase/app-check')
      .then(({ initializeAppCheck, ReCaptchaV3Provider }) => {
        try {
          initializeAppCheck(appCheckTarget, {
            provider: new ReCaptchaV3Provider(recaptchaKey),
            isTokenAutoRefreshEnabled: true,
          });
        } catch (err) {
          console.warn('Firebase App Check initialization skipped:', err);
        }
      })
      .catch(() => {
        // App Check unsupported in current browser environment
      });
  }
}

export default initializedApp;
