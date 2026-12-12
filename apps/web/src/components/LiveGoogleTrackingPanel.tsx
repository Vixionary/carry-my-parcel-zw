'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CustomerTrackingState,
  TrackingConnectionStatus,
  TrackingSessionStatus,
  type DeliveryTrackingSnapshot,
  type GeoPoint,
  type LiveGpsUpdatePayload,
} from '@cmp/types';
import { computeTrackingConnectionStatus } from '@cmp/shared';
import { MapPin, Navigation, Radio, MessageSquare, Clock, Play, Square, AlertCircle } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api';
import { subscribeWebDeliveryTracking } from '@/lib/firebase-web';
import { CorridorMap } from './CorridorMap';

interface Props {
  deliveryId: string;
  role: 'sender' | 'traveller';
  onOpenChat?: (deliveryId: string) => void;
}

const STATE_LABELS: Record<CustomerTrackingState, string> = {
  [CustomerTrackingState.WAITING_FOR_COURIER]: 'Waiting for courier',
  [CustomerTrackingState.COURIER_ASSIGNED]: 'Courier assigned',
  [CustomerTrackingState.COURIER_HEADING_TO_PICKUP]: 'Courier heading to pickup',
  [CustomerTrackingState.PARCEL_COLLECTED]: 'Parcel collected',
  [CustomerTrackingState.PARCEL_IN_TRANSIT]: 'Parcel in transit',
  [CustomerTrackingState.APPROACHING_DESTINATION]: 'Approaching destination',
  [CustomerTrackingState.DELIVERED]: 'Delivered',
  [CustomerTrackingState.CANCELLED]: 'Cancelled',
  [CustomerTrackingState.TRACKING_UNAVAILABLE]: 'Tracking unavailable',
};

const FRESHNESS_BADGE: Record<TrackingConnectionStatus, { bg: string; fg: string; label: string }> = {
  LIVE: { bg: '#DCFCE7', fg: '#15803D', label: 'LIVE' },
  DELAYED: { bg: '#FEF3C7', fg: '#B45309', label: 'DELAYED (11–20s)' },
  UNSTABLE: { bg: '#FFEDD5', fg: '#C2410C', label: 'UNSTABLE (21–60s)' },
  UNAVAILABLE: { bg: '#F1F5F9', fg: '#475569', label: 'UNAVAILABLE' },
};

interface GoogleMapsGlobal {
  maps?: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => {
      panTo: (pos: { lat: number; lng: number }) => void;
      fitBounds: (bounds: unknown) => void;
    };
    Marker: new (opts: Record<string, unknown>) => {
      setPosition: (pos: { lat: number; lng: number }) => void;
      setMap: (map: unknown) => void;
    };
    Polyline: new (opts: Record<string, unknown>) => {
      setPath: (path: Array<{ lat: number; lng: number }>) => void;
      setMap: (map: unknown) => void;
    };
    LatLngBounds: new () => { extend: (pos: { lat: number; lng: number }) => void };
  };
}

export function LiveGoogleTrackingPanel({ deliveryId, role, onOpenChat }: Props) {
  const [snapshot, setSnapshot] = useState<DeliveryTrackingSnapshot | null>(null);
  const [livePoint, setLivePoint] = useState<LiveGpsUpdatePayload | null>(null);
  const [routePoints, setRoutePoints] = useState<GeoPoint[]>([]);
  const [nowTick, setNowTick] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [gmapsReady, setGmapsReady] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<InstanceType<NonNullable<GoogleMapsGlobal['maps']>['Map']> | null>(null);
  const courierMarkerRef = useRef<InstanceType<NonNullable<GoogleMapsGlobal['maps']>['Marker']> | null>(null);
  const seqRef = useRef(0);

  const googleMapsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_WEB_API_KEY || '';

  const loadSnapshot = useCallback(async () => {
    try {
      const [snap, route] = await Promise.all([
        apiRequest<DeliveryTrackingSnapshot>(`/deliveries/${deliveryId}/tracking`),
        apiRequest<{ polyline: GeoPoint[] }>(`/deliveries/${deliveryId}/tracking/route`).catch(() => ({
          polyline: [],
        })),
      ]);
      setSnapshot(snap);
      if (snap.currentLocation) {
        setLivePoint(snap.currentLocation);
        seqRef.current = Math.max(seqRef.current, snap.currentLocation.sequence);
      }
      if (route.polyline?.length) setRoutePoints(route.polyline);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load live tracking.');
    }
  }, [deliveryId]);

  // Initial fetch + periodic sync fallback (5s) + 1s freshness ticker
  useEffect(() => {
    loadSnapshot();
    const poll = setInterval(loadSnapshot, 5000);
    const ticker = setInterval(() => setNowTick(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(ticker);
    };
  }, [loadSnapshot]);

  // Direct Firebase Realtime Database subscription with automatic cleanup
  useEffect(() => {
    let active = true;
    let unsub: (() => void) | null = null;
    subscribeWebDeliveryTracking(deliveryId, (pt) => {
      if (active && pt) setLivePoint(pt);
    })
      .then((fn) => {
        if (active) unsub = fn;
        else if (fn) fn();
      })
      .catch(() => undefined);

    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, [deliveryId]);

  // Load Google Maps JavaScript SDK when NEXT_PUBLIC_GOOGLE_MAPS_WEB_API_KEY is configured
  useEffect(() => {
    if (!googleMapsKey || typeof window === 'undefined') return;
    const win = window as unknown as { google?: GoogleMapsGlobal };
    if (win.google?.maps) {
      setGmapsReady(true);
      return;
    }
    const existing = document.getElementById('cmp-google-maps-sdk');
    if (existing) return;

    const script = document.createElement('script');
    script.id = 'cmp-google-maps-sdk';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(googleMapsKey)}`;
    script.async = true;
    script.onload = () => setGmapsReady(true);
    document.head.appendChild(script);
  }, [googleMapsKey]);

  // Render / smoothly update Google Map markers & polyline
  useEffect(() => {
    if (!gmapsReady || !mapContainerRef.current || !snapshot) return;
    const g = (window as unknown as { google?: GoogleMapsGlobal }).google?.maps;
    if (!g) return;

    const center = livePoint
      ? { lat: livePoint.latitude, lng: livePoint.longitude }
      : { lat: snapshot.pickup.lat, lng: snapshot.pickup.lng };

    if (!mapRef.current) {
      const map = new g.Map(mapContainerRef.current, {
        center,
        zoom: 9,
        mapTypeControl: false,
        streetViewControl: false,
      });
      mapRef.current = map;

      new g.Marker({ map, position: { lat: snapshot.pickup.lat, lng: snapshot.pickup.lng }, label: 'P', title: 'Pickup' });
      new g.Marker({ map, position: { lat: snapshot.destination.lat, lng: snapshot.destination.lng }, label: 'D', title: 'Destination' });

      if (routePoints.length >= 2) {
        new g.Polyline({
          map,
          path: routePoints.map((p) => ({ lat: p.lat, lng: p.lng })),
          strokeColor: '#0B6E4F',
          strokeWeight: 4,
        });
      }

      const bounds = new g.LatLngBounds();
      bounds.extend({ lat: snapshot.pickup.lat, lng: snapshot.pickup.lng });
      bounds.extend({ lat: snapshot.destination.lat, lng: snapshot.destination.lng });
      if (livePoint) bounds.extend({ lat: livePoint.latitude, lng: livePoint.longitude });
      map.fitBounds(bounds);
    }

    if (livePoint && mapRef.current) {
      const pos = { lat: livePoint.latitude, lng: livePoint.longitude };
      if (!courierMarkerRef.current) {
        courierMarkerRef.current = new g.Marker({
          map: mapRef.current,
          position: pos,
          label: 'C',
          title: snapshot.courier.fullName,
        });
      } else {
        courierMarkerRef.current.setPosition(pos);
      }
      mapRef.current.panTo(pos);
    }
  }, [gmapsReady, snapshot, livePoint, routePoints]);

  async function handleStartSession() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ session: { id: string } }>(`/deliveries/${deliveryId}/tracking/start`, {
        method: 'POST',
      });
      seqRef.current = 0;
      setNotice(`Live GPS session ${res.session.id.slice(0, 8)} started!`);
      await loadSnapshot();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to start tracking.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStopSession() {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/deliveries/${deliveryId}/tracking/stop`, {
        method: 'POST',
        body: { reason: 'Stopped by courier from web workspace' },
      });
      setNotice('Live tracking session stopped.');
      await loadSnapshot();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to stop tracking.');
    } finally {
      setBusy(false);
    }
  }

  async function handleShareBrowserGpsOnce() {
    if (!snapshot?.session || snapshot.session.status !== TrackingSessionStatus.ACTIVE) {
      setError('Start a live tracking session first.');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Browser geolocation is unavailable on this device.');
      return;
    }
    setBusy(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const nextSeq = seqRef.current + 1;
          await apiRequest(`/deliveries/${deliveryId}/tracking/location`, {
            method: 'POST',
            body: {
              sessionId: snapshot.session!.id,
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: Math.min(200, Math.round(pos.coords.accuracy || 20)),
              speed: pos.coords.speed ?? null,
              heading: pos.coords.heading ?? null,
              timestamp: Date.now(),
              sequence: nextSeq,
            },
          });
          seqRef.current = nextSeq;
          setNotice('Published verified GPS coordinates.');
          await loadSnapshot();
        } catch (err) {
          setError(err instanceof ApiClientError ? err.message : 'GPS update failed.');
        } finally {
          setBusy(false);
        }
      },
      (geoErr) => {
        setError(`Location permission error: ${geoErr.message}`);
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  if (!snapshot) {
    return (
      <div className="card" style={{ marginTop: 16 }}>
        <p style={{ margin: 0, color: 'var(--muted)' }}>Loading live tracking telemetry...</p>
      </div>
    );
  }

  const effectivePoint = livePoint ?? snapshot.currentLocation;
  const freshness = computeTrackingConnectionStatus(effectivePoint?.timestamp ?? null, nowTick);
  const badge = FRESHNESS_BADGE[freshness.status];

  return (
    <div className="card" style={{ marginTop: 16, border: '1px solid #B7E4D3' }}>
      {/* Header: Booking Ref + Status + Live Freshness Indicator */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Radio size={18} color={badge.fg} />
            <strong style={{ fontSize: '1.05rem' }}>Live Tracking · {snapshot.bookingRef}</strong>
          </div>
          <div style={{ fontSize: '0.84rem', color: 'var(--brand-emerald-dark)', fontWeight: 700, marginTop: 2 }}>
            {STATE_LABELS[snapshot.trackingState]}
          </div>
        </div>
        <span
          style={{
            background: badge.bg,
            color: badge.fg,
            padding: '5px 12px',
            borderRadius: 999,
            fontSize: '0.76rem',
            fontWeight: 800,
          }}
        >
          ● {badge.label}
        </span>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {/* Google Map Container (or Zimbabwe Corridor Fallback when Maps Key is not yet configured) */}
      {googleMapsKey ? (
        <div
          ref={mapContainerRef}
          style={{ width: '100%', height: 320, borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)' }}
        />
      ) : (
        <div>
          <CorridorMap
            liveCoords={effectivePoint ? { lat: effectivePoint.latitude, lng: effectivePoint.longitude } : null}
            compact
          />
          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertCircle size={13} /> Set <code className="mono">NEXT_PUBLIC_GOOGLE_MAPS_WEB_API_KEY</code> to render interactive Google Maps street tiles.
          </div>
        </div>
      )}

      {/* ETA, Remaining Distance, Last Update & Courier Info */}
      <div className="grid-2" style={{ marginTop: 14, gap: 12 }}>
        <div style={{ padding: 12, borderRadius: 10, background: '#F8FAFC', border: '1px solid var(--border)' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--slate)', display: 'flex', alignItems: 'center', gap: 5 }}>
            <Clock size={14} /> ETA & Route Progress
          </div>
          <div style={{ fontWeight: 800, fontSize: '1.15rem', marginTop: 4 }}>
            {snapshot.etaMinutes !== null ? `${snapshot.etaMinutes} min ETA` : 'Awaiting GPS'}
            {snapshot.remainingDistanceKm !== null ? ` · ${snapshot.remainingDistanceKm} km` : ''}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--muted)', marginTop: 4 }}>
            <MapPin size={12} style={{ display: 'inline' }} /> {snapshot.pickup.city || 'Pickup'} → {snapshot.destination.city || 'Destination'}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: 3 }}>
            Last GPS update:{' '}
            {effectivePoint ? `${new Date(effectivePoint.timestamp).toLocaleTimeString()} (${freshness.ageSeconds ?? 0}s ago)` : 'None yet'}
          </div>
        </div>

        <div style={{ padding: 12, borderRadius: 10, background: '#F8FAFC', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--slate)' }}>Assigned Courier</div>
            <div style={{ fontWeight: 700, fontSize: '1rem', marginTop: 2 }}>{snapshot.courier.fullName}</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--slate)' }}>
              {snapshot.courier.vehicleSummary || 'Verified Vehicle'} · ★ {snapshot.courier.ratingAvg.toFixed(1)}
            </div>
          </div>
          {snapshot.courier.canContactInApp && onOpenChat && (
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: '7px 11px', fontSize: '0.8rem' }}
              onClick={() => onOpenChat(deliveryId)}
            >
              <MessageSquare size={14} /> Contact
            </button>
          )}
        </div>
      </div>

      {/* Courier Session Controls (shown in Traveller Mode) */}
      {role === 'traveller' && (
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {snapshot.session?.status !== TrackingSessionStatus.ACTIVE ? (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={handleStartSession}>
              <Play size={14} /> Start Live GPS Session
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-gold" disabled={busy} onClick={handleShareBrowserGpsOnce}>
                <Navigation size={14} /> Publish Current GPS
              </button>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={handleStopSession}>
                <Square size={14} /> Stop Tracking
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
