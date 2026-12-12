-- Carry My Parcel ZW — Real-Time Courier Tracking Migration (Reversible)
-- Reuses existing bookings, users, and tracking_events tables without destructive changes.

DO $$ BEGIN
  CREATE TYPE "TrackingSessionStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ENDED', 'TERMINATED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "OutboxSyncStatus" AS ENUM ('PENDING', 'PROCESSED', 'FAILED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE tracking_events
  ADD COLUMN IF NOT EXISTS metadata JSONB;

CREATE TABLE IF NOT EXISTS delivery_tracking_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  courier_id UUID NOT NULL REFERENCES users(id),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ,
  last_sequence INTEGER NOT NULL DEFAULT 0,
  status "TrackingSessionStatus" NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enforce strictly at most ONE simultaneous ACTIVE tracking session per delivery
CREATE UNIQUE INDEX IF NOT EXISTS ux_delivery_tracking_sessions_one_active
  ON delivery_tracking_sessions (booking_id)
  WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_delivery_tracking_sessions_courier_status
  ON delivery_tracking_sessions (courier_id, status);

CREATE TABLE IF NOT EXISTS delivery_location_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tracking_session_id UUID NOT NULL REFERENCES delivery_tracking_sessions(id) ON DELETE CASCADE,
  latitude DECIMAL(9,6) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL,
  geom geography(Point, 4326),
  accuracy DECIMAL(8,2) NOT NULL,
  speed DECIMAL(8,2),
  heading DECIMAL(6,2),
  sequence INTEGER NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_delivery_location_history_session_seq UNIQUE (tracking_session_id, sequence)
);

CREATE INDEX IF NOT EXISTS idx_delivery_location_history_session_time
  ON delivery_location_history (tracking_session_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_delivery_location_history_recorded_at
  ON delivery_location_history (recorded_at);

CREATE INDEX IF NOT EXISTS idx_delivery_location_history_geom_gist
  ON delivery_location_history USING GIST (geom);

CREATE TABLE IF NOT EXISTS tracking_sync_outbox (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  delivery_id UUID NOT NULL,
  operation TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  status "OutboxSyncStatus" NOT NULL DEFAULT 'PENDING',
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tracking_sync_outbox_status_created
  ON tracking_sync_outbox (status, created_at);

-- Reversible rollback reference (run manually ONLY if reverting):
-- DROP TABLE IF EXISTS tracking_sync_outbox;
-- DROP TABLE IF EXISTS delivery_location_history;
-- DROP TABLE IF EXISTS delivery_tracking_sessions;
-- ALTER TABLE tracking_events DROP COLUMN IF EXISTS metadata;
-- DROP TYPE IF EXISTS "OutboxSyncStatus";
-- DROP TYPE IF EXISTS "TrackingSessionStatus";
