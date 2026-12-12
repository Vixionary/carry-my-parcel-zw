import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, signInWithCustomToken } from 'firebase/auth';
import { getDatabase, onValue, ref, type Unsubscribe } from 'firebase/database';
import type { LiveGpsUpdatePayload } from '@cmp/types';
import { apiRequest } from './api';

let webApp: FirebaseApp | null = null;
let authedUid: string | null = null;

function getWebFirebaseConfig() {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const databaseURL = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID;
  if (!apiKey || !databaseURL || !projectId) return null;
  return { apiKey, authDomain, databaseURL, projectId, appId };
}

export function isWebFirebaseConfigured(): boolean {
  return Boolean(getWebFirebaseConfig());
}

export async function subscribeWebDeliveryTracking(
  deliveryId: string,
  onPoint: (point: LiveGpsUpdatePayload | null) => void,
): Promise<Unsubscribe | null> {
  const cfg = getWebFirebaseConfig();
  if (!cfg) return null;

  if (!webApp) {
    webApp = getApps().length > 0 ? getApps()[0] : initializeApp(cfg);
  }

  if (!authedUid) {
    const tokenRes = await apiRequest<{
      firebaseConfigured: boolean;
      customToken: string | null;
      uid: string;
    }>('/auth/firebase-token', { method: 'POST' });
    if (!tokenRes.firebaseConfigured || !tokenRes.customToken) return null;
    await signInWithCustomToken(getAuth(webApp), tokenRes.customToken);
    authedUid = tokenRes.uid;
  }

  const db = getDatabase(webApp);
  return onValue(ref(db, `liveTracking/${deliveryId}`), (snap) => {
    onPoint(snap.exists() ? (snap.val() as LiveGpsUpdatePayload) : null);
  });
}
