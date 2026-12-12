'use client';

import { ZIMBABWE_HUBS, estimateRoadDistanceKm } from '@cmp/shared';

interface CorridorMapProps {
  originCode?: string;
  destinationCode?: string;
  liveCoords?: { lat: number; lng: number } | null;
  onSelectCity?: (code: string) => void;
  compact?: boolean;
}

// Geographic bounding box for Zimbabwe
const MIN_LAT = -22.6;
const MAX_LAT = -16.8;
const MIN_LNG = 25.4;
const MAX_LNG = 33.2;

function project(lat: number, lng: number, width: number, height: number) {
  const x = ((lng - MIN_LNG) / (MAX_LNG - MIN_LNG)) * (width - 80) + 40;
  const y = ((MAX_LAT - lat) / (MAX_LAT - MIN_LAT)) * (height - 64) + 32;
  return { x, y };
}

const PILOT_ORDER = ['HRE', 'NRT', 'CGT', 'KDM', 'KKW', 'GWR', 'BYO'];

export function CorridorMap({
  originCode = 'HRE',
  destinationCode = 'BYO',
  liveCoords = null,
  onSelectCity,
  compact = false,
}: CorridorMapProps) {
  const width = 680;
  const height = compact ? 290 : 360;

  const pilotHubs = PILOT_ORDER.map((c) => ZIMBABWE_HUBS.find((h) => h.code === c)!).filter(Boolean);
  const pilotPoints = pilotHubs
    .map((h) => {
      const p = project(h.lat, h.lng, width, height);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  const originHub = ZIMBABWE_HUBS.find((h) => h.code === originCode);
  const destHub = ZIMBABWE_HUBS.find((h) => h.code === destinationCode);
  const originPt = originHub ? project(originHub.lat, originHub.lng, width, height) : null;
  const destPt = destHub ? project(destHub.lat, destHub.lng, width, height) : null;
  const livePt = liveCoords ? project(liveCoords.lat, liveCoords.lng, width, height) : null;

  const estKm =
    originHub && destHub && originHub.code !== destHub.code
      ? estimateRoadDistanceKm(originHub, destHub)
      : 0;

  return (
    <div
      style={{
        background: 'linear-gradient(180deg, #0F172A 0%, #132238 100%)',
        borderRadius: 14,
        padding: 16,
        color: '#E2E8F0',
        border: '1px solid #1E293B',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
          marginBottom: 10,
        }}
      >
        <div>
          <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#FFFFFF' }}>
            Zimbabwe Interactive Corridor Map
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94A3B8' }}>
            {originHub?.city} → {destHub?.city}
            {estKm > 0 ? ` · ~${estKm} km highway corridor` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, fontSize: '0.72rem' }}>
          <span style={{ color: '#34D399' }}>● A5 Pilot Corridor</span>
          <span style={{ color: '#FBBF24' }}>● Selected Route</span>
          {livePt && <span style={{ color: '#38BDF8' }}>◉ Live Traveller GPS</span>}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 10, background: '#0B1324' }}
      >
        {/* Subtle coordinate grid */}
        {[1, 2, 3, 4].map((i) => (
          <line
            key={`h-${i}`}
            x1={0}
            y1={(height / 5) * i}
            x2={width}
            y2={(height / 5) * i}
            stroke="#1E293B"
            strokeWidth={1}
          />
        ))}
        {[1, 2, 3, 4, 5].map((i) => (
          <line
            key={`v-${i}`}
            x1={(width / 6) * i}
            y1={0}
            x2={(width / 6) * i}
            y2={height}
            stroke="#1E293B"
            strokeWidth={1}
          />
        ))}

        {/* A5 Pilot Corridor polyline */}
        <polyline
          points={pilotPoints}
          fill="none"
          stroke="#0B6E4F"
          strokeWidth={5}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.9}
        />

        {/* Active selected route arc */}
        {originPt && destPt && (
          <line
            x1={originPt.x}
            y1={originPt.y}
            x2={destPt.x}
            y2={destPt.y}
            stroke="#E09F3E"
            strokeWidth={3}
            strokeDasharray="7 5"
          />
        )}

        {/* City hubs */}
        {ZIMBABWE_HUBS.map((h) => {
          const p = project(h.lat, h.lng, width, height);
          const isOrigin = h.code === originCode;
          const isDest = h.code === destinationCode;
          const fill = isOrigin
            ? '#34D399'
            : isDest
              ? '#FBBF24'
              : h.isPilotCorridor
                ? '#10B981'
                : '#64748B';
          const r = isOrigin || isDest ? 7 : h.isPilotCorridor ? 5 : 3.8;

          return (
            <g
              key={h.code}
              style={{ cursor: onSelectCity ? 'pointer' : 'default' }}
              onClick={() => onSelectCity?.(h.code)}
            >
              {(isOrigin || isDest) && (
                <circle cx={p.x} cy={p.y} r={13} fill={fill} opacity={0.22} />
              )}
              <circle cx={p.x} cy={p.y} r={r} fill={fill} stroke="#0F172A" strokeWidth={1.5} />
              <text
                x={p.x + 8}
                y={p.y + 4}
                fill={isOrigin || isDest ? '#FFFFFF' : '#CBD5E1'}
                fontSize={isOrigin || isDest ? 12 : 10.5}
                fontWeight={isOrigin || isDest ? 700 : 500}
              >
                {h.city}
              </text>
            </g>
          );
        })}

        {/* Live Traveller GPS Ping */}
        {livePt && (
          <g>
            <circle cx={livePt.x} cy={livePt.y} r={15} fill="#38BDF8" opacity={0.25} />
            <circle cx={livePt.x} cy={livePt.y} r={6} fill="#38BDF8" stroke="#FFFFFF" strokeWidth={2} />
            <text x={livePt.x + 10} y={livePt.y - 8} fill="#38BDF8" fontSize={11} fontWeight={700}>
              Traveller Live
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
