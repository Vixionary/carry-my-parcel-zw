import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useAppStore } from './store/useAppStore';
import { CourierGpsTrackerController } from './services/courier-gps-tracker';

describe('Carry My Parcel ZW Mobile Store, Offline Queue & Courier GPS Tracker', () => {
  beforeEach(() => {
    useAppStore.getState().clearSession();
    useAppStore.getState().setActiveMode('sender');
    useAppStore.getState().setLocationConsent(false);
    vi.restoreAllMocks();
  });

  it('manages dual-role sender/traveller session and location privacy consent', () => {
    const store = useAppStore.getState();
    store.setSession({
      accessToken: 'jwt-access',
      refreshToken: 'jwt-refresh',
      userName: 'Tendai Moyo',
    });
    expect(useAppStore.getState().accessToken).toBe('jwt-access');
    expect(useAppStore.getState().activeMode).toBe('sender');

    store.setActiveMode('traveller');
    store.setLocationConsent(true);
    expect(useAppStore.getState().activeMode).toBe('traveller');
    expect(useAppStore.getState().locationConsentGranted).toBe(true);
  });

  it('queues and dequeues offline OTP/status mutations safely with idempotency keys', () => {
    const store = useAppStore.getState();
    store.enqueueOffline({
      id: 'q-1',
      endpoint: '/bookings/b1/pickup-otp/verify',
      method: 'POST',
      body: { otp: '482910' },
      idempotencyKey: 'idem-otp-1',
      createdAt: new Date().toISOString(),
    });
    expect(useAppStore.getState().offlineQueue).toHaveLength(1);
    store.dequeueOffline('q-1');
    expect(useAppStore.getState().offlineQueue).toHaveLength(0);
  });

  it('refuses GPS tracking outside an authorised session, rejects inaccurate GPS, and buffers offline updates', async () => {
    const tracker = new CourierGpsTrackerController();

    // Must refuse tracking when no session is active
    const noSession = await tracker.handleLocationSample({
      latitude: -17.8292,
      longitude: 31.0522,
      accuracy: 10,
    });
    expect(noSession.accepted).toBe(false);

    // Mock API start session success, then network failure on GPS push -> offline buffer
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { session: { id: 'sess-1' } } }), { status: 201 }),
    );
    await tracker.startSession('del-1', 'courier-1');

    // Wildly inaccurate GPS (400m) rejected locally
    const badAcc = await tracker.handleLocationSample({
      latitude: -17.8292,
      longitude: 31.0522,
      accuracy: 400,
    });
    expect(badAcc.accepted).toBe(false);

    // Network drops -> valid GPS point buffered offline cleanly
    fetchMock.mockRejectedValueOnce(new Error('Network offline'));
    const offlineSample = await tracker.handleLocationSample({
      latitude: -17.8292,
      longitude: 31.0522,
      accuracy: 12,
      speed: 15,
      heading: 230,
    });
    expect(offlineSample.accepted).toBe(true);
    expect(offlineSample.queuedOffline).toBe(true);
    expect(tracker.getBufferedCount()).toBe(1);

    // Connectivity returns -> batch flush empties offline buffer
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { acceptedCount: 1 } }), { status: 201 }),
    );
    const flushed = await tracker.flushOfflineBuffer();
    expect(flushed.synced).toBe(1);
    expect(tracker.getBufferedCount()).toBe(0);
  });
});
