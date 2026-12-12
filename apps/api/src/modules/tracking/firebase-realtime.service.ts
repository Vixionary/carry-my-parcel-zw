import { Injectable, OnModuleInit } from '@nestjs/common';
import * as admin from 'firebase-admin';
import {
  PlatformRole,
  type LiveGpsUpdatePayload,
  TrackingSessionStatus,
} from '@cmp/types';

export interface FirebaseAccessRecord {
  courierUid: string;
  customerUid: string;
  senderUid: string;
  sessionId: string;
  status: TrackingSessionStatus;
  updatedAt: number;
}

/**
 * Production Firebase Admin SDK + Realtime Database integration.
 * - Mints custom auth tokens with verified server-side RBAC claims (never trusts client claims).
 * - Writes trackingAccess/{deliveryId} and liveTracking/{deliveryId} to Firebase RTDB when configured.
 * - Maintains an isolated in-memory mirror in dev/test when Firebase env vars are absent,
 *   always reporting firebaseConfigured honestly.
 */
@Injectable()
export class FirebaseRealtimeService implements OnModuleInit {
  private app: admin.app.App | null = null;
  public isConfigured = false;
  public simulateSyncFailure = false;

  /** Local mirror used for dev/test verification & offline fallback inspection */
  readonly mirrorLiveTracking = new Map<string, LiveGpsUpdatePayload>();
  readonly mirrorTrackingAccess = new Map<string, FirebaseAccessRecord>();

  onModuleInit(): void {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
    const databaseURL = process.env.FIREBASE_DATABASE_URL;

    if (!projectId || !clientEmail || !privateKey || !databaseURL) {
      this.isConfigured = false;
      return;
    }

    try {
      const existing = admin.apps.find((a) => a?.name === 'cmp-tracking');
      this.app =
        existing ||
        admin.initializeApp(
          {
            credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
            databaseURL,
          },
          'cmp-tracking',
        );
      this.isConfigured = true;
    } catch {
      this.isConfigured = false;
      this.app = null;
    }
  }

  private hasAdminRole(roles: PlatformRole[]): boolean {
    return roles.some((r) =>
      [
        PlatformRole.SUPER_ADMIN,
        PlatformRole.OPS_ADMIN,
        PlatformRole.SUPPORT_ADMIN,
        PlatformRole.COMPLIANCE_ADMIN,
      ].includes(r),
    );
  }

  /**
   * Mints a Firebase Custom Auth Token strictly from the verified NestJS JWT user.
   */
  async createCustomAuthToken(userId: string, roles: PlatformRole[]) {
    const isAdmin = this.hasAdminRole(roles);
    const claims = { isAdmin, roles };

    if (!this.isConfigured || !this.app) {
      return {
        firebaseConfigured: false,
        customToken: null,
        uid: userId,
        claims,
        databaseUrl: process.env.FIREBASE_DATABASE_URL || null,
        fallbackTransport: 'websocket_and_rest',
        notice:
          'Firebase Admin SDK credentials (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY, FIREBASE_DATABASE_URL) are not configured yet. Using authenticated WebSocket/REST tracking transport.',
      };
    }

    const customToken = await this.app.auth().createCustomToken(userId, claims);
    return {
      firebaseConfigured: true,
      customToken,
      uid: userId,
      claims,
      databaseUrl: process.env.FIREBASE_DATABASE_URL || null,
      fallbackTransport: 'firebase_rtdb',
    };
  }

  async syncTrackingAccess(deliveryId: string, access: FirebaseAccessRecord): Promise<void> {
    if (this.simulateSyncFailure) {
      throw new Error('Simulated Firebase Realtime Database write failure');
    }
    this.mirrorTrackingAccess.set(deliveryId, access);
    if (this.isConfigured && this.app) {
      await this.app.database().ref(`trackingAccess/${deliveryId}`).set(access);
    }
  }

  async syncLiveLocation(deliveryId: string, point: LiveGpsUpdatePayload): Promise<void> {
    if (this.simulateSyncFailure) {
      throw new Error('Simulated Firebase Realtime Database write failure');
    }
    this.mirrorLiveTracking.set(deliveryId, point);
    if (this.isConfigured && this.app) {
      await this.app.database().ref(`liveTracking/${deliveryId}`).set(point);
    }
  }

  async markSessionEnded(deliveryId: string, status: TrackingSessionStatus): Promise<void> {
    if (this.simulateSyncFailure) {
      throw new Error('Simulated Firebase Realtime Database write failure');
    }
    const existingAccess = this.mirrorTrackingAccess.get(deliveryId);
    if (existingAccess) {
      existingAccess.status = status;
      existingAccess.updatedAt = Date.now();
    }
    if (this.isConfigured && this.app) {
      await this.app.database().ref(`trackingAccess/${deliveryId}/status`).set(status);
    }
  }
}
