import * as admin from 'firebase-admin';
import * as path from 'path';
import * as fs from 'fs';
import dotenv from 'dotenv';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

let hasExplicitCredentials = false;

function normalizePrivateKey(rawKey: string): string {
  return rawKey.trim().replace(/^["']|["']$/g, '').replace(/\\n/g, '\n');
}

if (!admin.apps.length) {
  const keyPaths = [
    path.resolve(process.cwd(), 'serviceAccountKey.json'),
    path.resolve(process.cwd(), '../functions/serviceAccountKey.json'),
    path.resolve(process.cwd(), 'functions/serviceAccountKey.json'),
    path.resolve(__dirname, '../../functions/serviceAccountKey.json'),
  ];

  let credentialFound = false;

  // 1. Prefer explicit Render/server environment variables
  if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
    try {
      const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId: process.env.FIREBASE_PROJECT_ID || 'yoyo-c46c3',
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL.trim(),
          privateKey,
        }),
        databaseURL: process.env.FIREBASE_DATABASE_URL || 'https://yoyo-c46c3-default-rtdb.firebaseio.com',
      });
      credentialFound = true;
      hasExplicitCredentials = true;
      console.log('[Firebase Admin] Initialized with environment credentials');
    } catch (err) {
      console.warn('[Firebase Admin] Failed initializing with environment credentials:', err);
    }
  }

  // 2. Fallback to local service account file for local development
  if (!credentialFound) {
    for (const kp of keyPaths) {
      if (fs.existsSync(kp)) {
        try {
          const serviceAccount = JSON.parse(fs.readFileSync(kp, 'utf8'));
          admin.initializeApp({
            credential: admin.credential.cert(serviceAccount),
            databaseURL: process.env.FIREBASE_DATABASE_URL || 'https://yoyo-c46c3-default-rtdb.firebaseio.com',
            projectId: serviceAccount.project_id || process.env.FIREBASE_PROJECT_ID || 'yoyo-c46c3',
          });
          credentialFound = true;
          hasExplicitCredentials = true;
          console.log(`[Firebase Admin] Initialized with local service account file`);
          break;
        } catch (err) {
          console.warn(`[Firebase Admin] Failed parsing local service account JSON:`, err);
        }
      }
    }
  }

  // 3. Resilient fallback without credentials so server never crashes at startup
  if (!credentialFound) {
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      hasExplicitCredentials = true;
    }
    try {
      admin.initializeApp({
        projectId: process.env.FIREBASE_PROJECT_ID || 'yoyo-c46c3',
        databaseURL: process.env.FIREBASE_DATABASE_URL || 'https://yoyo-c46c3-default-rtdb.firebaseio.com',
      });
      console.warn(
        '[Firebase Admin] No service account credentials detected; running with limited offline/fallback mode until FIREBASE_CLIENT_EMAIL & FIREBASE_PRIVATE_KEY are set.'
      );
    } catch (err) {
      console.warn('[Firebase Admin] Fallback init error:', err);
    }
  }
} else {
  hasExplicitCredentials = Boolean(
    (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS
  );
}

export const isFirebaseAdminConfigured = hasExplicitCredentials;

let firestoreInstance: Firestore;
try {
  firestoreInstance = process.env.FIREBASE_DATABASE_ID
    ? getFirestore(process.env.FIREBASE_DATABASE_ID)
    : getFirestore();
  if (typeof (firestoreInstance as any).settings === 'function') {
    firestoreInstance.settings({ ignoreUndefinedProperties: true });
  }
} catch (err) {
  console.warn('[Firebase Admin] Firestore initialization warning:', err);
  firestoreInstance = {} as Firestore;
}

export const db = firestoreInstance;
export const auth = admin.apps.length ? admin.auth() : ({} as admin.auth.Auth);
export default admin;
