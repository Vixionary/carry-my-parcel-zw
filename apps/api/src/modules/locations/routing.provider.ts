import { Injectable } from '@nestjs/common';
import type { GeoPoint } from '@cmp/types';
import {
  computePolylineDistanceKm,
  estimateDurationMinutes,
  ZIMBABWE_HUBS,
} from '@cmp/shared';
import { loadConfig } from '../../config/env';

export interface RoutePreviewResult {
  providerUsed: 'mapbox' | 'google' | 'fallback';
  fallbackTriggered: boolean;
  distanceKm: number;
  durationMinutes: number;
  waypoints: GeoPoint[];
}

@Injectable()
export class RoutingService {
  private readonly cfg = loadConfig();

  searchLocations(query: string) {
    const q = (query || '').trim().toLowerCase();
    if (!q) return ZIMBABWE_HUBS;
    return ZIMBABWE_HUBS.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.city.toLowerCase().includes(q) ||
        h.province.toLowerCase().includes(q) ||
        h.code.toLowerCase() === q,
    );
  }

  reverseGeocode(lat: number, lng: number): GeoPoint {
    let closest = ZIMBABWE_HUBS[0];
    let minDiff = Infinity;
    for (const h of ZIMBABWE_HUBS) {
      const diff = Math.hypot(h.lat - lat, h.lng - lng);
      if (diff < minDiff) {
        minDiff = diff;
        closest = h;
      }
    }
    return {
      lat,
      lng,
      city: closest.city,
      province: closest.province,
      label: `Near ${closest.name}, ${closest.province}, Zimbabwe`,
    };
  }

  /**
   * Computes route distance and duration using Mapbox or Google Maps when configured,
   * automatically falling back to PostGIS/Haversine highway factor estimation if the
   * external provider fails, times out, or lacks credentials.
   */
  async computeRoute(waypoints: GeoPoint[]): Promise<RoutePreviewResult> {
    if (this.cfg.routingProvider === 'mapbox' && this.cfg.mapboxAccessToken && waypoints.length >= 2) {
      try {
        const coords = waypoints.map((w) => `${w.lng},${w.lat}`).join(';');
        const url = `https://api.mapbox.com/directions/v5/mapbox/driving/${coords}?overview=simplified&access_token=${encodeURIComponent(this.cfg.mapboxAccessToken)}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
        if (res.ok) {
          const data = (await res.json()) as {
            routes?: Array<{ distance: number; duration: number }>;
          };
          if (data.routes?.[0]) {
            return {
              providerUsed: 'mapbox',
              fallbackTriggered: false,
              distanceKm: Number((data.routes[0].distance / 1000).toFixed(2)),
              durationMinutes: Math.round(data.routes[0].duration / 60),
              waypoints,
            };
          }
        }
      } catch {
        // Graceful degradation to fallback below
      }
    }

    if (this.cfg.routingProvider === 'google' && this.cfg.googleMapsApiKey && waypoints.length >= 2) {
      try {
        const origin = `${waypoints[0].lat},${waypoints[0].lng}`;
        const dest = `${waypoints[waypoints.length - 1].lat},${waypoints[waypoints.length - 1].lng}`;
        const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${origin}&destination=${dest}&key=${encodeURIComponent(this.cfg.googleMapsApiKey)}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
        if (res.ok) {
          const data = (await res.json()) as {
            routes?: Array<{ legs: Array<{ distance: { value: number }; duration: { value: number } }> }>;
          };
          if (data.routes?.[0]?.legs?.length) {
            const distM = data.routes[0].legs.reduce((sum, l) => sum + l.distance.value, 0);
            const durS = data.routes[0].legs.reduce((sum, l) => sum + l.duration.value, 0);
            return {
              providerUsed: 'google',
              fallbackTriggered: false,
              distanceKm: Number((distM / 1000).toFixed(2)),
              durationMinutes: Math.round(durS / 60),
              waypoints,
            };
          }
        }
      } catch {
        // Graceful degradation to fallback below
      }
    }

    const distanceKm = computePolylineDistanceKm(waypoints);
    const durationMinutes = estimateDurationMinutes(distanceKm);
    return {
      providerUsed: 'fallback',
      fallbackTriggered: this.cfg.routingProvider !== 'fallback',
      distanceKm,
      durationMinutes,
      waypoints,
    };
  }
}
