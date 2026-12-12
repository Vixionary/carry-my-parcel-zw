import React, { useEffect, useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  TrackingConnectionStatus,
  type DeliveryTrackingSnapshot,
  type LiveGpsUpdatePayload,
} from '@cmp/types';
import { computeTrackingConnectionStatus } from '@cmp/shared';
import { mobileApiRequest } from '../src/lib/api';
import { useAppStore } from '../src/store/useAppStore';
import { courierGpsTracker } from '../src/services/courier-gps-tracker';
import { subscribeToDeliveryLiveTracking } from '../src/services/firebase-mobile';

const CONNECTION_COLORS: Record<TrackingConnectionStatus, string> = {
  LIVE: '#15803D',
  DELAYED: '#B45309',
  UNSTABLE: '#C2410C',
  UNAVAILABLE: '#64748B',
};

export default function MobileLiveTrackingScreen() {
  const { deliveryId } = useLocalSearchParams<{ deliveryId?: string }>();
  const { activeMode } = useAppStore();
  const [liveOverride, setLiveOverride] = useState<LiveGpsUpdatePayload | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const trackingQuery = useQuery({
    queryKey: ['mobile-live-tracking', deliveryId],
    enabled: Boolean(deliveryId),
    refetchInterval: 5000,
    queryFn: () => mobileApiRequest<DeliveryTrackingSnapshot>(`/deliveries/${deliveryId}/tracking`),
  });

  useEffect(() => {
    if (!deliveryId) return;
    let unsub: (() => void) | null = null;
    subscribeToDeliveryLiveTracking(deliveryId, (pt) => {
      if (pt) setLiveOverride(pt);
    }).then((fn) => {
      unsub = fn;
    });
    return () => {
      if (unsub) unsub();
    };
  }, [deliveryId]);

  const snap = trackingQuery.data;
  const activePoint = liveOverride ?? snap?.currentLocation ?? null;
  const freshness = computeTrackingConnectionStatus(activePoint?.timestamp ?? null);

  async function handleStartCourierTracking() {
    if (!deliveryId || !snap) return;
    setErrorMsg(null);
    setActionMsg(null);
    try {
      await courierGpsTracker.startSession(deliveryId, snap.courier.id);
      setActionMsg('Live GPS session started (target: 5s updates with Android foreground notification).');
      trackingQuery.refetch();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start tracking.');
    }
  }

  async function handleStopCourierTracking() {
    setErrorMsg(null);
    setActionMsg(null);
    try {
      await courierGpsTracker.stopSession('Stopped from mobile app');
      setActionMsg('Live GPS tracking stopped cleanly.');
      trackingQuery.refetch();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to stop tracking.');
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.heading}>Live Parcel Tracking</Text>
        {!deliveryId && <Text style={styles.subtext}>Open a booking from Home to track it live.</Text>}
        {errorMsg && <Text style={styles.error}>{errorMsg}</Text>}
        {actionMsg && <Text style={styles.success}>{actionMsg}</Text>}

        {snap && (
          <>
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.bookingRef}>{snap.bookingRef}</Text>
                <View style={[styles.pill, { backgroundColor: CONNECTION_COLORS[freshness.status] }]}>
                  <Text style={styles.pillText}>{freshness.status}</Text>
                </View>
              </View>
              <Text style={styles.stateText}>Status: {snap.trackingState.replace(/_/g, ' ')}</Text>
              <Text style={styles.subtext}>
                Route: {snap.pickup.city || 'Pickup'} → {snap.destination.city || 'Destination'}
              </Text>
              {snap.remainingDistanceKm !== null && (
                <Text style={styles.etaText}>
                  {snap.remainingDistanceKm} km remaining · Est. {snap.etaMinutes} min ETA
                </Text>
              )}
              {activePoint ? (
                <Text style={styles.coords}>
                  GPS: {activePoint.latitude.toFixed(5)}, {activePoint.longitude.toFixed(5)} (±{activePoint.accuracy}m · seq #{activePoint.sequence})
                </Text>
              ) : (
                <Text style={styles.subtext}>Awaiting live courier GPS signal...</Text>
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Assigned Courier</Text>
              <Text style={styles.courierName}>{snap.courier.fullName}</Text>
              {snap.courier.vehicleSummary && <Text style={styles.subtext}>{snap.courier.vehicleSummary}</Text>}
              <Text style={styles.subtext}>Rating: ★ {snap.courier.ratingAvg.toFixed(1)}</Text>
            </View>

            {activeMode === 'traveller' && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Courier GPS Controls (Android Foreground Service)</Text>
                <Text style={styles.subtext}>
                  Buffered offline points: {courierGpsTracker.getBufferedCount()}
                </Text>
                <View style={styles.btnRow}>
                  <TouchableOpacity style={styles.primaryBtn} onPress={handleStartCourierTracking}>
                    <Text style={styles.primaryBtnText}>Start Live GPS</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.dangerBtn} onPress={handleStopCourierTracking}>
                    <Text style={styles.primaryBtnText}>Stop GPS</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { padding: 18, gap: 14 },
  heading: { fontSize: 22, fontWeight: '800', color: '#0F172A' },
  card: { backgroundColor: '#FFF', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#E2E8F0', gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bookingRef: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  pillText: { color: '#FFF', fontWeight: '700', fontSize: 11 },
  stateText: { fontSize: 15, fontWeight: '700', color: '#0B6E4F' },
  etaText: { fontSize: 15, fontWeight: '700', color: '#0F172A', marginTop: 4 },
  coords: { fontSize: 12, color: '#0369A1', fontFamily: 'monospace' },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  courierName: { fontSize: 16, fontWeight: '700', color: '#0B6E4F' },
  subtext: { fontSize: 13, color: '#475569' },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  primaryBtn: { flex: 1, backgroundColor: '#0B6E4F', padding: 12, borderRadius: 10, alignItems: 'center' },
  dangerBtn: { flex: 1, backgroundColor: '#B91C1C', padding: 12, borderRadius: 10, alignItems: 'center' },
  primaryBtnText: { color: '#FFF', fontWeight: '700' },
  error: { color: '#B91C1C', fontWeight: '600' },
  success: { color: '#15803D', fontWeight: '600' },
});
