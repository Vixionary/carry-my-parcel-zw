import { Injectable } from '@nestjs/common';
import crypto from 'node:crypto';
import { NotificationChannel } from '@cmp/types';
import { MarketplaceStoreService, type NotificationEntity } from '../../database/store.service';
import { QueueService } from '../queue/queue.service';

@Injectable()
export class NotificationDispatcherService {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly queue: QueueService,
  ) {}

  send(params: {
    userId: string;
    eventType: string;
    title: string;
    body: string;
    channels?: NotificationChannel[];
    payload?: Record<string, unknown>;
  }): NotificationEntity[] {
    const prefs = this.store.notificationPreferences.get(params.userId) ?? {
      userId: params.userId,
      pushEnabled: true,
      smsEnabled: true,
      emailEnabled: true,
      marketingOptIn: false,
    };

    const requested = params.channels ?? [NotificationChannel.IN_APP, NotificationChannel.PUSH];
    const results: NotificationEntity[] = [];

    for (const channel of requested) {
      // Respect user preferences except for mandatory security/OTP events
      const isSecurityCritical = params.eventType.includes('OTP') || params.eventType.includes('VERIFICATION');
      if (!isSecurityCritical) {
        if (channel === NotificationChannel.PUSH && !prefs.pushEnabled) continue;
        if (channel === NotificationChannel.SMS && !prefs.smsEnabled) continue;
        if (channel === NotificationChannel.EMAIL && !prefs.emailEnabled) continue;
      }

      const entity: NotificationEntity = {
        id: crypto.randomUUID(),
        userId: params.userId,
        channel,
        eventType: params.eventType,
        title: params.title,
        body: params.body,
        payload: params.payload,
        deliveryStatus: 'SENT',
        createdAt: new Date().toISOString(),
      };
      this.store.notifications.push(entity);
      void this.queue.enqueue('notifications', `dispatch:${channel}`, {
        notificationId: entity.id,
        userId: params.userId,
        eventType: params.eventType,
      });
      results.push(entity);
    }

    return results;
  }
}
