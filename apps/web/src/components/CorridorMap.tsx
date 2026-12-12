'use client';

import { useEffect, useRef, useState } from 'react';
import { ZIMBABWE_HUBS, estimateRoadDistanceKm } from '@cmp/shared';

interface CorridorMapProps {
  originCode?: string;
  destinationCode?: string;
  liveCoords?: { lat: number; lng: number } | null;
  onSelectCity?: (code: string) => void;
  compact?: boolean;
}

interface GoogleMapsGlobal {
  maps?: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => {
      fitBounds: (bounds: unknown, padding?: number) => void;
      panTo: (pos: { lat: number; lng: number }) => void;
    };
    Marker: new (opts: Record<string, unknown>) => {
      setMap: (map: unknown) => void;
      addListener: (event: string, cb: () => void) => void;
    };
    Polyline: new (opts: Record<string, unknown>) => {
      setMap: (map: unknown) => void;
    };
    LatLngBounds: new () => { extend: (pos: { lat: number; lng: number }) => void };
  };
}

const PILOT_ORDER = ['HRE', 'NRT', 'CGT', 'KDM', 'KKW', 'GWR', 'BYO'];
const MIN_LAT = -22.6;
const MAX_LAT = -16.8;
const MIN_LNG = 25.4;
const MAX_LNG = 33.2;

function project(lat: number, lng: number, width: number, height: number) {
  const x = ((lng - MIN_LNG) / (MAX_LNG - MIN_LNG)) * (width - 80) + 40;
  const y = ((MAX_LAT - lat) / (MAX_LAT - MIN_LAT)) * (height - 64) + 32;
  return { x, y };
}

export function CorridorMap({
  originCode = 'HRE',
  destinationCode = 'BYO',
  liveCoords = null,
  onSelectCity,
  compact = false,
}: CorridorMapProps) {
  const googleMapsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_WEB_API_KEY || '';
  const [gmapsReady, setGmapsReady] = useState(false);

  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<InstanceType<NonNullable<GoogleMapsGlobal['maps']>['Map']> | null>(null);
  const overlaysRef = useRef<Array<{ setMap: (m: unknown) => void }>>([]);

  const originHub = ZIMBABWE_HUBS.find((h) => h.code === originCode) ?? ZIMBABWE_HUBS[0];
  const destHub = ZIMBABWE_HUBS.find((h) => h.code === destinationCode) ?? ZIMBABWE_HUBS[6];
  const estKm =
    originHub && destHub && originHub.code !== destHub.code
      ? estimateRoadDistanceKm(originHub, destHub)
      : 0;

  // Load Google Maps JavaScript SDK once
  useEffect(() => {
    if (!googleMapsKey || typeof window === 'undefined') return;
    const win = window as unknown as { google?: GoogleMapsGlobal };
    if (win.google?.maps) {
      setGmapsReady(true);
      return;
    }
    const existing = document.getElementById('cmp-google-maps-sdk');
    if (existing) {
      const check = setInterval(() => {
        if ((window as unknown as { google?: GoogleMapsGlobal }).google?.maps) {
          setGmapsReady(true);
          clearInterval(check);
        }
      }, 200);
      return () => clearInterval(check);
    }

    const script = document.createElement('script');
    script.id = 'cmp-google-maps-sdk';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(googleMapsKey)}`;
    script.async = true;
    script.onload = () => setGmapsReady(true);
    document.head.appendChild(script);
  }, [googleMapsKey]);

  // Render live interactive Google Map for the selected Zimbabwe route
  useEffect(() => {
    if (!gmapsReady || !mapElRef.current) return;
    const g = (window as unknown as { google?: GoogleMapsGlobal }).google?.maps;
    if (!g) return;

    if (!mapRef.current) {
      mapRef.current = new g.Map(mapElRef.current, {
        center: { lat: -19.0154, lng: 29.1549 },
        zoom: 6,
        mapTypeControl: false,
        streetViewControl: false,
      });
    }

    // Clear previous markers/polylines cleanly
    for (const item of overlaysRef.current) {
      item.setMap(null);
    }
    overlaysRef.current = [];

    const map = mapRef.current;

    // Subtle A5 Pilot Corridor polyline
    const pilotPath = PILOT_ORDER.map((c) => ZIMBABWE_HUBS.find((h) => h.code === c)!)
      .filter(Boolean)
      .map((h) => ({ lat: h.lat, lng: h.lng }));

    const corridorLine = new g.Polyline({
      map,
      path: pilotPath,
      strokeColor: '#94A3B8',
      strokeOpacity: 0.5,
      strokeWeight: 3,
    });
    overlaysRef.current.push(corridorLine);

    // Highlighted selected route polyline (following corridor hubs if both are on A5)
    let activePath: Array<{ lat: number; lng: number }> = [
      { lat: originHub.lat, lng: originHub.lng },
      { lat: destHub.lat, lng: destHub.lng },
    ];
    const oIdx = PILOT_ORDER.indexOf(originHub.code);
    const dIdx = PILOT_ORDER.indexOf(destHub.code);
    if (oIdx >= 0 && dIdx >= 0 && oIdx !== dIdx) {
      const slice =
        oIdx < dIdx
          ? PILOT_ORDER.slice(oIdx, dIdx + 1)
          : PILOT_ORDER.slice(dIdx, oIdx + 1).reverse();
      activePath = slice
        .map((c) => ZIMBABWE_HUBS.find((h) => h.code === c)!)
        .filter(Boolean)
        .map((h) => ({ lat: h.lat, lng: h.lng }));
    }

    const activeLine = new g.Polyline({
      map,
      path: activePath,
      strokeColor: '#0B6E4F',
      strokeOpacity: 0.95,
      strokeWeight: 5,
    });
    overlaysRef.current.push(activeLine);

    // Pickup & Destination markers
    const pickupMarker = new g.Marker({
      map,
      position: { lat: originHub.lat, lng: originHub.lng },
      label: 'P',
      title: `Pickup: ${originHub.city}`,
    });
    const destMarker = new g.Marker({
      map,
      position: { lat: destHub.lat, lng: destHub.lng },
      label: 'D',
      title: `Destination: ${destHub.city}`,
    });
    overlaysRef.current.push(pickupMarker, destMarker);

    // Optional clickable corridor hub pins
    if (onSelectCity) {
      for (const h of ZIMBABWE_HUBS) {
        if (h.code === originHub.code || h.code === destHub.code) continue;
        const m = new g.Marker({
          map,
          position: { lat: h.lat, lng: h.lng },
          title: `${h.city} (click to set destination)`,
          opacity: 0.65,
        });
        m.addListener('click', () => onSelectCity(h.code));
        overlaysRef.current.push(m);
      }
    }

    // Live courier marker if present
    if (liveCoords) {
      const courierMarker = new g.Marker({
        map,
        position: { lat: liveCoords.lat, lng: liveCoords.lng },
        label: 'C',
        title: 'Live Courier Position',
      });
      overlaysRef.current.push(courierMarker);
    }

    const bounds = new g.LatLngBounds();
    bounds.extend({ lat: originHub.lat, lng: originHub.lng });
    bounds.extend({ lat: destHub.lat, lng: destHub.lng });
    if (liveCoords) bounds.extend({ lat: liveCoords.lat, lng: liveCoords.lng });
    map.fitBounds(bounds, 48);
  }, [gmapsReady, originHub, destHub, liveCoords, onSelectCity]);

  if (googleMapsKey) {
    return (
      <div style={{ borderRadius: 14, overflow: 'hidden', border: '1px solid var(--border)', background: '#fff' }}>
        <div
          style={{
            padding: '10px 14px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            borderBottom: '1px solid var(--border)',
            background: '#F8FAFC',
          }}
        >
          <div>
            <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--ink)' }}>
              Live Google Map · {originHub.city} → {destHub.city}
            </div>
            <div style={{ fontSize: '0.76rem', color: 'var(--slate)' }}>
              {estKm > 0 ? `Est. ~${estKm} km highway corridor` : 'Select pickup and destination cities'}
              {onSelectCity ? ' · Click any city pin to change destination' : ''}
            </div>
          </div>
          <span className="badge badge-emerald">Google Maps Live</span>
        </div>
        <div ref={mapElRef} style={{ width: '100%', height: compact ? 300 : 370 }} />
      </div>
    );
  }

  // Fallback SVG corridor preview only when NEXT_PUBLIC_GOOGLE_MAPS_WEB_API_KEY is not configured
  const width = 680;
  const height = compact ? 290 : 360;
  const pilotPoints = PILOT_ORDER.map((c) => ZIMBABWE_HUBS.find((h) => h.code === c)!)
    .filter(Boolean)
    .map((h) => {
      const p = project(h.lat, h.lng, width, height);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');
  const originPt = project(originHub.lat, originHub.lng, width, height);
  const destPt = project(destHub.lat, destHub.lng, width, height);
  const livePt = liveCoords ? project(liveCoords.lat, liveCoords.lng, width, height) : null;

  return (
    <div style={{ background: '#0F172A', borderRadius: 14, padding: 16, color: '#E2E8F0' }}>
      <div style={{ marginBottom: 10, fontSize: '0.85rem', fontWeight: 700 }}>
        Zimbabwe Corridor Preview ({originHub.city} → {destHub.city})
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', borderRadius: 10, background: '#0B1324' }}>
        <polyline points={pilotPoints} fill="none" stroke="#0B6E4F" strokeWidth={5} strokeLinecap="round" />
        <line x1={originPt.x} y1={originPt.y} x2={destPt.x} y2={destPt.y} stroke="#E09F3E" strokeWidth={3} strokeDasharray="7 5" />
        {livePt && <circle cx={livePt.x} cy={livePt.y} r={7} fill="#38BDF8" stroke="#FFF" strokeWidth={2} />}
      </svg>
    </div>
  );
}
