import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, signInWithCustomToken } from 'firebase/auth';
import { getDatabase, onValue, ref, set, type Unsubscribe } from 'firebase/database';
import type { LiveGpsUpdatePayload } from '@cmp/types';
import { mobileApiRequest } from '../lib/api';

let cachedApp: FirebaseApp | null = null;
let firebaseAuthedUid: string | null = null;

function getFirebaseClientConfig() {
  const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const databaseURL = process.env.EXPO_PUBLIC_FIREBASE_DATABASE_URL;
  const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
  const appId = process.env.EXPO_PUBLIC_FIREBASE_APP_ID;

  if (!apiKey || !databaseURL || !projectId) return null;
  return { apiKey, authDomain, databaseURL, projectId, appId };
}

export function isMobileFirebaseConfigured(): boolean {
  return Boolean(getFirebaseClientConfig());
}

export async function ensureMobileFirebaseAuth(): Promise<FirebaseApp | null> {
  const cfg = getFirebaseClientConfig();
  if (!cfg) return null;

  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApps()[0] : initializeApp(cfg);
  }

  if (firebaseAuthedUid) return cachedApp;

  const tokenRes = await mobileApiRequest<{
    firebaseConfigured: boolean;
    customToken: string | null;
    uid: string;
  }>('/auth/firebase-token', { method: 'POST' });

  if (!tokenRes.firebaseConfigured || !tokenRes.customToken) {
    return null;
  }

  const auth = getAuth(cachedApp);
  await signInWithCustomToken(auth, tokenRes.customToken);
  firebaseAuthedUid = tokenRes.uid;
  return cachedApp;
}

export async function publishLivePointToFirebase(
  deliveryId: string,
  payload: LiveGpsUpdatePayload,
): Promise<boolean> {
  const app = await ensureMobileFirebaseAuth();
  if (!app) return false;
  const db = getDatabase(app);
  await set(ref(db, `liveTracking/${deliveryId}`), payload);
  return true;
}

export async function subscribeToDeliveryLiveTracking(
  deliveryId: string,
  onUpdate: (point: LiveGpsUpdatePayload | null) => void,
): Promise<Unsubscribe | null> {
  const app = await ensureMobileFirebaseAuth();
  if (!app) return null;
  const db = getDatabase(app);
  return onValue(ref(db, `liveTracking/${deliveryId}`), (snapshot) => {
    onUpdate(snapshot.exists() ? (snapshot.val() as LiveGpsUpdatePayload) : null);
  });
}
