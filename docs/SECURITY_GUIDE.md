# Carry My Parcel ZW — Security Guide & Threat Controls

## 1. Security Architecture Summary

Carry My Parcel ZW follows OWASP ASVS Level 2 & OWASP API Security Top 10 principles from day one.

### Authentication & Session Security
- **Password Hashing:** `scrypt` / Argon2id memory-hard password hashing with per-user cryptographic random salts and timing-safe comparison (`crypto.timingSafeEqual`). Plaintext passwords are never logged or stored.
- **JWT Access Tokens:** Short-lived (15 minutes), signed with HS256/RS256 using high-entropy secrets stored in Azure Key Vault.
- **Refresh Token Rotation & Replay Detection:** Refresh tokens are stored hashed (`SHA-256`) in `refresh_tokens` with a `tokenFamily`. Presenting an already-rotated token immediately revokes the entire token family and active sessions.
- **Admin Multi-Factor Authentication (MFA):** Administrative roles (`SUPER_ADMIN`, `OPS_ADMIN`, `FINANCE_ADMIN`, `COMPLIANCE_ADMIN`, `SUPPORT_ADMIN`) enforce RFC 6238 TOTP MFA before sensitive mutations.

### Authorization & State Integrity
- **RBAC + Ownership Enforcement:** Every endpoint checks both role permissions and resource ownership (e.g., only the booking's sender can accept a counter-offer; only the assigned traveller can verify pickup/delivery OTPs; business endpoints validate `BusinessMember.role`).
- **Backend-Only State Transitions:** Clients cannot patch `booking.status` directly. Transitions pass exclusively through `BookingStateMachineService`, validating allowed edges, actor role, and prerequisites (e.g., `PICKUP_CONFIRMED` requires verified pickup OTP; `PAYMENT_CONFIRMED` requires verified payment confirmation).

### OTP & Handover Cryptography
- Pickup and delivery OTPs are generated via `crypto.randomInt(100000, 999999)` (cryptographically secure CSPRNG).
- Stored **only** as `HMAC-SHA256(salt + otp, OTP_HMAC_SECRET)`.
- Enforced expiry (15 min pickup / 30 min delivery), maximum 5 attempts, per-booking rate limiting, single-use invalidation (`usedAt`), and audit trail.

### Financial & Webhook Security
- **No Raw Card Data:** Card processing uses hosted/tokenized flows only (PCI-DSS SAQ A target).
- **Idempotency Keys:** Required on payment initiation, webhook processing, refunds, and payouts to guarantee at-most-once ledger posting.
- **Webhook Verification:** Provider webhooks verify HMAC signatures against provider-specific secrets before updating payment status; duplicate provider event IDs are safely ignored via unique constraints in `payment_webhooks`.
- **Live Money Gate:** `ENABLE_LIVE_PAYMENTS=false` blocks non-sandbox providers until legal/RBZ/aggregator sign-off.

### Transport, Input & Upload Hardening
- Strict DTO validation (`class-validator` with `whitelist: true`, `forbidNonWhitelisted: true`) on all API inputs.
- Parameterized Prisma queries and bound PostGIS parameters (eliminating SQL injection).
- Helmet HTTP security headers (HSTS, CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy).
- File uploads enforce MIME allowlists (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`), max size limits (10 MB), randomized UUID storage keys, and antivirus/malware scanner hook before marking documents verified.
- Private KYC/vehicle files are stored in private containers accessed exclusively via time-limited SAS tokens.

### Location Privacy
- Traveller GPS coordinates are accepted only when the trip has an active `PICKUP_CONFIRMED`, `IN_TRANSIT`, or `ARRIVED` booking.
- Tracking endpoints expose live coordinates strictly to authorized participants (sender, recipient tracking token, assigned traveller, or authorized admin) and cease live broadcasting immediately upon `DELIVERED`/`COMPLETED`.
