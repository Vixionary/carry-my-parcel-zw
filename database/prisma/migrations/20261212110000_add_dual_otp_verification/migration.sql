-- Carry My Parcel ZW — Dual Email & SMS OTP Verification Migration
-- Safely extends existing users table without duplicating user records and adds account_otp_codes.

DO $$ BEGIN
  CREATE TYPE "AccountStatus" AS ENUM ('PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "OtpChannel" AS ENUM ('EMAIL', 'SMS');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS account_status "AccountStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION';

-- Backfill existing verified users cleanly
UPDATE users
SET account_status = 'ACTIVE'
WHERE (email_verified = TRUE OR phone_verified = TRUE)
  AND account_status = 'PENDING_VERIFICATION';

UPDATE users
SET account_status = 'SUSPENDED'
WHERE is_suspended = TRUE;

CREATE TABLE IF NOT EXISTS account_otp_codes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel "OtpChannel" NOT NULL,
  target_contact TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  otp_salt TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  cooldown_until TIMESTAMPTZ NOT NULL,
  attempts_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  invalidated_at TIMESTAMPTZ,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_account_otp_codes_user_channel
  ON account_otp_codes (user_id, channel, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_account_otp_codes_expires_at
  ON account_otp_codes (expires_at);
