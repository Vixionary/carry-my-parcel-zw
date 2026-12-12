-- Carry My Parcel ZW — Initial PostGIS Extension & Spatial Index Migration
-- Run via: pnpm --filter @cmp/database prisma:migrate

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS postgis;

-- PostGIS GIST spatial indexes are created after table creation (prisma migrate dev/deploy)
-- Spatial helper view & index guards (safe to re-apply):
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'locations' AND column_name = 'geom') THEN
    CREATE INDEX IF NOT EXISTS idx_locations_geom_gist ON locations USING GIST (geom);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'trips' AND column_name = 'route_geom') THEN
    CREATE INDEX IF NOT EXISTS idx_trips_route_geom_gist ON trips USING GIST (route_geom);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tracking_events' AND column_name = 'geom') THEN
    CREATE INDEX IF NOT EXISTS idx_tracking_events_geom_gist ON tracking_events USING GIST (geom);
  END IF;
END $$;
