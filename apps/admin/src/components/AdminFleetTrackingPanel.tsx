'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookingStatus,
  TrackingConnectionStatus,
  type AdminActiveDeliveryTrackingItem,
} from '@cmp/types';
import { AlertTriangle, MapPin, Radio, RefreshCw, Square } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

interface Props {
  token: string;
}

interface GoogleMapsGlobal {
  maps?: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => {
      panTo: (pos: { lat: number; lng: number }) => void;
    };
    Marker: new (opts: Record<string, unknown>) => {
      setPosition: (pos: { lat: number; lng: number }) => void;
      setMap: (map: unknown) => void;
      addListener: (event: string, cb: () => void) => void;
    };
  };
}

const FRESHNESS_STYLE: Record<TrackingConnectionStatus, { bg: string; fg: string }> = {
  LIVE: { bg: '#DCFCE7', fg: '#15803D' },
  DELAYED: { bg: '#FEF3C7', fg: '#B45309' },
  UNSTABLE: { bg: '#FFEDD5', fg: '#C2410C' },
  UNAVAILABLE: { bg: '#FEE2E2', fg: '#B91C1C' },
};

export function AdminFleetTrackingPanel({ token }: Props) {
  const [deliveries, setDeliveries] = useState<AdminActiveDeliveryTrackingItem[]>([]);
  const [staleCount, setStaleCount] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [courierFilter, setCourierFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [gmapsReady, setGmapsReady] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<InstanceType<NonNullable<GoogleMapsGlobal['maps']>['Map']> | null>(null);
  const markersRef = useRef<Map<string, InstanceType<NonNullable<GoogleMapsGlobal['maps']>['Marker']>>>(new Map());

  const googleMapsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_WEB_API_KEY || '';

  const loadFleet = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (courierFilter) params.set('courierId', courierFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (dateFilter) params.set('date', dateFilter);

      const res = await fetch(`${API_URL}/admin/tracking/active?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok || json.success === false) {
        throw new Error(json?.error?.message || `HTTP ${res.status}`);
      }
      const data = json.data as {
        totalActive: number;
        staleCount: number;
        deliveries: AdminActiveDeliveryTrackingItem[];
      };
      setDeliveries(data.deliveries);
      setStaleCount(data.staleCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load active deliveries.');
    } finally {
      setLoading(false);
    }
  }, [token, courierFilter, statusFilter, dateFilter]);

  // Throttled 8-second refresh avoids excessive browser re-rendering & DB pressure
  useEffect(() => {
    loadFleet();
    const timer = setInterval(loadFleet, 8000);
    return () => clearInterval(timer);
  }, [loadFleet]);

  useEffect(() => {
    if (!googleMapsKey || typeof window === 'undefined') return;
    const win = window as unknown as { google?: GoogleMapsGlobal };
    if (win.google?.maps) {
      setGmapsReady(true);
      return;
    }
    const existing = document.getElementById('cmp-admin-google-maps');
    if (existing) return;
    const script = document.createElement('script');
    script.id = 'cmp-admin-google-maps';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(googleMapsKey)}`;
    script.async = true;
    script.onload = () => setGmapsReady(true);
    document.head.appendChild(script);
  }, [googleMapsKey]);

  // Update Google Map markers efficiently without recreating the Map instance
  useEffect(() => {
    if (!gmapsReady || !mapContainerRef.current) return;
    const g = (window as unknown as { google?: GoogleMapsGlobal }).google?.maps;
    if (!g) return;

    if (!mapRef.current) {
      mapRef.current = new g.Map(mapContainerRef.current, {
        center: { lat: -19.0154, lng: 29.1549 }, // Center of Zimbabwe
        zoom: 6,
      });
    }

    const activeIds = new Set<string>();
    for (const d of deliveries) {
      if (!d.currentLocation) continue;
      activeIds.add(d.deliveryId);
      const pos = { lat: d.currentLocation.latitude, lng: d.currentLocation.longitude };
      const existing = markersRef.current.get(d.deliveryId);
      if (existing) {
        existing.setPosition(pos);
      } else {
        const marker = new g.Marker({
          map: mapRef.current,
          position: pos,
          title: `${d.bookingRef} — ${d.courier.fullName}`,
          label: d.courier.fullName.slice(0, 1).toUpperCase(),
        });
        marker.addListener('click', () => setSelectedId(d.deliveryId));
        markersRef.current.set(d.deliveryId, marker);
      }
    }

    for (const [id, marker] of markersRef.current.entries()) {
      if (!activeIds.has(id)) {
        marker.setMap(null);
        markersRef.current.delete(id);
      }
    }
  }, [gmapsReady, deliveries]);

  const couriers = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of deliveries) map.set(d.courier.id, d.courier.fullName);
    return Array.from(map.entries());
  }, [deliveries]);

  const selected = deliveries.find((d) => d.deliveryId === selectedId) ?? deliveries[0] ?? null;

  async function adminStopSession(deliveryId: string) {
    setNotice(null);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/deliveries/${deliveryId}/tracking/stop`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: 'Stopped by Operations Administrator' }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setNotice('Tracking session stopped and logged to audit trail.');
      await loadFleet();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to stop session.');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Top Fleet KPIs & Filters */}
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: '0.78rem', color: '#64748B' }}>Active Trackable Deliveries</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800 }}>{deliveries.length}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.78rem', color: '#64748B' }}>Stale / Unavailable GPS</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: staleCount > 0 ? '#B91C1C' : '#15803D' }}>
              {staleCount}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="input"
            style={{ width: 170 }}
            value={courierFilter}
            onChange={(e) => setCourierFilter(e.target.value)}
          >
            <option value="">All Couriers</option>
            {couriers.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>

          <select
            className="input"
            style={{ width: 180 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Active Statuses</option>
            <option value={BookingStatus.PAYMENT_CONFIRMED}>PAYMENT_CONFIRMED</option>
            <option value={BookingStatus.PICKUP_CONFIRMED}>PICKUP_CONFIRMED</option>
            <option value={BookingStatus.IN_TRANSIT}>IN_TRANSIT</option>
            <option value={BookingStatus.ARRIVED}>ARRIVED</option>
          </select>

          <input
            className="input"
            type="date"
            style={{ width: 155 }}
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />

          <button className="btn btn-outline" onClick={loadFleet} disabled={loading}>
            <RefreshCw size={14} style={{ display: 'inline', marginRight: 4 }} /> Refresh
          </button>
        </div>
      </div>

      {error && <div className="card" style={{ borderColor: '#FCA5A5', color: '#B91C1C' }}>{error}</div>}
      {notice && <div className="card" style={{ borderColor: '#86EFAC', color: '#15803D' }}>{notice}</div>}

      {/* Multi-Delivery Map + Selected Delivery Inspector */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16 }}>
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Radio size={17} color="#0B6E4F" /> Live Multi-Delivery Fleet Map (Zimbabwe)
          </h2>
          {googleMapsKey ? (
            <div ref={mapContainerRef} style={{ width: '100%', height: 340, borderRadius: 10, border: '1px solid #CBD5E1' }} />
          ) : (
            <div style={{ padding: 20, borderRadius: 10, background: '#0F172A', color: '#E2E8F0', minHeight: 220 }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Google Maps Fleet Canvas Ready</div>
              <p style={{ fontSize: '0.84rem', color: '#94A3B8', marginTop: 0 }}>
                Configure <code>NEXT_PUBLIC_GOOGLE_MAPS_WEB_API_KEY</code> to render live interactive Google Maps
                markers. Active delivery coordinates are streaming below:
              </p>
              {deliveries.length === 0 ? (
                <div style={{ color: '#64748B', fontSize: '0.86rem' }}>No active deliveries right now.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {deliveries.map((d) => (
                    <div
                      key={d.deliveryId}
                      onClick={() => setSelectedId(d.deliveryId)}
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        background: selected?.deliveryId === d.deliveryId ? '#1E293B' : '#132238',
                        cursor: 'pointer',
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.82rem',
                      }}
                    >
                      <span>
                        <MapPin size={13} style={{ display: 'inline' }} /> <strong>{d.bookingRef}</strong> ({d.courier.fullName})
                      </span>
                      <span>
                        {d.currentLocation
                          ? `${d.currentLocation.latitude.toFixed(4)}, ${d.currentLocation.longitude.toFixed(4)}`
                          : 'No GPS yet'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Selected Delivery Detail Panel */}
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>Selected Delivery Telemetry</h2>
          {!selected ? (
            <p style={{ color: '#64748B', fontSize: '0.88rem' }}>Select an active delivery to inspect live GPS details.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.86rem' }}>
              <div><strong>Ref:</strong> {selected.bookingRef}</div>
              <div><strong>Parcel:</strong> {selected.parcelTitle}</div>
              <div><strong>Sender:</strong> {selected.senderName}</div>
              <div><strong>Courier:</strong> {selected.courier.fullName}</div>
              <div><strong>Status:</strong> {selected.trackingState.replace(/_/g, ' ')}</div>
              <div>
                <strong>Connection:</strong>{' '}
                <span
                  className="badge"
                  style={{
                    background: FRESHNESS_STYLE[selected.connectionStatus].bg,
                    color: FRESHNESS_STYLE[selected.connectionStatus].fg,
                  }}
                >
                  {selected.connectionStatus}
                </span>
              </div>
              <div>
                <strong>Last GPS:</strong>{' '}
                {selected.lastUpdatedAt
                  ? `${new Date(selected.lastUpdatedAt).toLocaleTimeString()} (${selected.secondsSinceLastUpdate ?? 0}s ago)`
                  : 'No updates received'}
              </div>
              {selected.remainingDistanceKm !== null && (
                <div>
                  <strong>ETA / Remaining:</strong> {selected.etaMinutes} min ({selected.remainingDistanceKm} km)
                </div>
              )}
              {selected.isStale && (
                <div style={{ padding: 8, borderRadius: 8, background: '#FEF2F2', color: '#B91C1C', fontSize: '0.8rem', display: 'flex', gap: 6, alignItems: 'center' }}>
                  <AlertTriangle size={15} /> Stale or unavailable GPS telemetry — follow up with courier.
                </div>
              )}
              {selected.session?.status === 'ACTIVE' && (
                <button
                  className="btn btn-danger"
                  style={{ marginTop: 8 }}
                  onClick={() => adminStopSession(selected.deliveryId)}
                >
                  <Square size={13} style={{ display: 'inline', marginRight: 5 }} /> Stop Tracking Session
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Active Deliveries Table */}
      <div className="card">
        <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>Active Deliveries Monitor</h2>
        {deliveries.length === 0 ? (
          <p style={{ color: '#64748B', fontSize: '0.88rem' }}>No active deliveries match the selected filters.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Booking</th>
                <th>Courier</th>
                <th>Route</th>
                <th>Status</th>
                <th>GPS Freshness</th>
                <th>Last Update</th>
              </tr>
            </thead>
            <tbody>
              {deliveries.map((d) => (
                <tr
                  key={d.deliveryId}
                  onClick={() => setSelectedId(d.deliveryId)}
                  style={{
                    cursor: 'pointer',
                    background: selected?.deliveryId === d.deliveryId ? '#F0FDF4' : undefined,
                  }}
                >
                  <td><strong>{d.bookingRef}</strong></td>
                  <td>{d.courier.fullName}</td>
                  <td>{d.pickup.city} → {d.destination.city}</td>
                  <td><span className="badge">{d.bookingStatus}</span></td>
                  <td>
                    <span
                      className="badge"
                      style={{
                        background: FRESHNESS_STYLE[d.connectionStatus].bg,
                        color: FRESHNESS_STYLE[d.connectionStatus].fg,
                      }}
                    >
                      {d.connectionStatus}
                    </span>
                  </td>
                  <td>{d.lastUpdatedAt ? new Date(d.lastUpdatedAt).toLocaleTimeString() : 'Unavailable'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
