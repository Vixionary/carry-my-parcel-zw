import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { loadConfig } from '../config/env';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly cfg = loadConfig();
  public isConnected = false;

  async onModuleInit(): Promise<void> {
    if (this.cfg.dataStore === 'memory') {
      return;
    }
    try {
      await this.$connect();
      this.isConnected = true;
    } catch (err) {
      this.isConnected = false;
      if (this.cfg.nodeEnv === 'production') {
        throw err;
      }
      console.warn(
        '[PrismaService] PostgreSQL not reachable on startup; verify docker compose is running or set DATA_STORE=memory for offline testing.',
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.isConnected) {
      await this.$disconnect();
    }
  }

  /**
   * PostGIS spatial query helper: finds published trips whose route_geom corridor
   * passes within bufferMeters of both pickup and dropoff points in the right order.
   */
  async findSpatialCorridorTripIds(params: {
    pickupLat: number;
    pickupLng: number;
    dropoffLat: number;
    dropoffLng: number;
    bufferMeters?: number;
  }): Promise<string[]> {
    if (!this.isConnected) return [];
    const buffer = params.bufferMeters ?? 35000;
    const rows = await this.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM trips
      WHERE status IN ('PUBLISHED', 'IN_PROGRESS')
        AND route_geom IS NOT NULL
        AND ST_DWithin(
          route_geom,
          ST_SetSRID(ST_MakePoint(${params.pickupLng}, ${params.pickupLat}), 4326)::geography,
          ${buffer}
        )
        AND ST_DWithin(
          route_geom,
          ST_SetSRID(ST_MakePoint(${params.dropoffLng}, ${params.dropoffLat}), 4326)::geography,
          ${buffer}
        )
        AND ST_LineLocatePoint(
          route_geom::geometry,
          ST_SetSRID(ST_MakePoint(${params.pickupLng}, ${params.pickupLat}), 4326)
        ) < ST_LineLocatePoint(
          route_geom::geometry,
          ST_SetSRID(ST_MakePoint(${params.dropoffLng}, ${params.dropoffLat}), 4326)
        )
    `;
    return rows.map((r) => r.id);
  }
}
