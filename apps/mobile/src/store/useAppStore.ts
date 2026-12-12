import { create } from 'zustand';

export type ActiveMobileMode = 'sender' | 'traveller';

export interface QueuedOfflineMutation {
  id: string;
  endpoint: string;
  method: 'POST' | 'PATCH';
  body: Record<string, unknown>;
  idempotencyKey: string;
  createdAt: string;
}

interface MobileAppState {
  accessToken: string | null;
  refreshToken: string | null;
  userName: string | null;
  activeMode: ActiveMobileMode;
  locationConsentGranted: boolean;
  offlineQueue: QueuedOfflineMutation[];
  setSession: (params: { accessToken: string; refreshToken: string; userName: string }) => void;
  clearSession: () => void;
  setActiveMode: (mode: ActiveMobileMode) => void;
  setLocationConsent: (granted: boolean) => void;
  enqueueOffline: (item: QueuedOfflineMutation) => void;
  dequeueOffline: (id: string) => void;
}

export const useAppStore = create<MobileAppState>((set) => ({
  accessToken: null,
  refreshToken: null,
  userName: null,
  activeMode: 'sender',
  locationConsentGranted: false,
  offlineQueue: [],
  setSession: ({ accessToken, refreshToken, userName }) =>
    set({ accessToken, refreshToken, userName }),
  clearSession: () =>
    set({ accessToken: null, refreshToken: null, userName: null, offlineQueue: [] }),
  setActiveMode: (activeMode) => set({ activeMode }),
  setLocationConsent: (locationConsentGranted) => set({ locationConsentGranted }),
  enqueueOffline: (item) =>
    set((s) => ({ offlineQueue: [...s.offlineQueue, item] })),
  dequeueOffline: (id) =>
    set((s) => ({ offlineQueue: s.offlineQueue.filter((q) => q.id !== id) })),
}));
