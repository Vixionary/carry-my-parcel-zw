import { Injectable } from '@nestjs/common';
import crypto from 'node:crypto';
import type { LiveGpsUpdatePayload, TrackingSessionStatus } from '@cmp/types';
import {
  MarketplaceStoreService,
  type TrackingSyncOutboxEntity,
} from '../../database/store.service';
import {
  FirebaseRealtimeService,
  type FirebaseAccessRecord,
} from './firebase-realtime.service';

/**
 * Reliable PostgreSQL <-> Firebase Realtime Database outbox synchroniser.
 * Never assumes cross-system atomicity: records outbox entries and retries failed writes.
 */
@Injectable()
export class TrackingOutboxService {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly firebase: FirebaseRealtimeService,
  ) {}

  async enqueueAndDispatch(
    deliveryId: string,
    operation: TrackingSyncOutboxEntity['operation'],
    payload: Record<string, unknown>,
  ): Promise<TrackingSyncOutboxEntity> {
    const entry: TrackingSyncOutboxEntity = {
      id: crypto.randomUUID(),
      deliveryId,
      operation,
      payload,
      status: 'PENDING',
      retryCount: 0,
      createdAt: new Date().toISOString(),
    };
    this.store.trackingOutbox.push(entry);
    await this.dispatchEntry(entry);
    return entry;
  }

  async dispatchEntry(entry: TrackingSyncOutboxEntity): Promise<boolean> {
    try {
      if (entry.operation === 'SYNC_ACCESS') {
        await this.firebase.syncTrackingAccess(
          entry.deliveryId,
          entry.payload as unknown as FirebaseAccessRecord,
        );
      } else if (entry.operation === 'SYNC_LIVE_POINT') {
        await this.firebase.syncLiveLocation(
          entry.deliveryId,
          entry.payload as unknown as LiveGpsUpdatePayload,
        );
      } else if (entry.operation === 'STOP_SESSION') {
        await this.firebase.markSessionEnded(
          entry.deliveryId,
          entry.payload.status as TrackingSessionStatus,
        );
      }
      entry.status = 'PROCESSED';
      entry.processedAt = new Date().toISOString();
      entry.lastError = undefined;
      return true;
    } catch (err) {
      entry.retryCount += 1;
      entry.status = entry.retryCount >= 5 ? 'FAILED' : 'PENDING';
      entry.lastError = err instanceof Error ? err.message : 'Firebase sync error';
      return false;
    }
  }

  async reconcilePending(): Promise<{ attempted: number; succeeded: number; remaining: number }> {
    const pending = this.store.trackingOutbox.filter((e) => e.status === 'PENDING');
    let succeeded = 0;
    for (const entry of pending) {
      const ok = await this.dispatchEntry(entry);
      if (ok) succeeded += 1;
    }
    const remaining = this.store.trackingOutbox.filter((e) => e.status === 'PENDING').length;
    return { attempted: pending.length, succeeded, remaining };
  }
}
