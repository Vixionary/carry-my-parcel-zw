# Carry My Parcel ZW — REST & WebSocket API Specification

## 1. Conventions

- **Base Path:** `/api/v1`
- **Interactive Documentation:** `/api/docs` (Swagger/OpenAPI 3.1, auto-generated from NestJS DTOs & decorators)
- **Authentication:** `Authorization: Bearer <jwt_access_token>` (15-minute TTL) + HTTP-only / secure rotated Refresh Token (30-day TTL).
- **Idempotency:** Sensitive `POST` endpoints (bookings, payments, refunds, payouts, OTP confirmations) support `Idempotency-Key: <uuid>` cached in Redis/PostgreSQL for 24 hours.
- **Standard Success Envelope:**
  ```json
  {
    "success": true,
    "data": {},
    "meta": { "page": 1, "limit": 20, "total": 100, "requestId": "uuid" }
  }
  ```
- **Standard Error Envelope:**
  ```json
  {
    "success": false,
    "error": {
      "code": "CAPACITY_EXCEEDED",
      "message": "Remaining vehicle capacity cannot accommodate this parcel.",
      "details": [],
      "requestId": "uuid"
    }
  }
  ```
- **Rate Limiting:** Tiered via Redis-backed NestJS Throttler (Auth: 10 req/min, OTP verify: 5 req/15min per booking, General API: 120 req/min, Admin: 240 req/min).

---

## 2. REST Endpoint Specification

### 2.1 Health & System
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/v1/health` | Public | Liveness check |
| GET | `/api/v1/health/ready` | Public | Readiness check (PostgreSQL, PostGIS, Redis) |

### 2.2 Authentication & Dual-Channel OTP Verification (`/auth`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Public | Register dual-role account (fullName, email, Zimbabwe E.164 phone, password, confirmPassword, optional accountIntent) |
| POST | `/api/v1/auth/login` | Public | Authenticate with email/phone + password (returns MFA challenge if enabled) |
| POST | `/api/v1/auth/otp/send` | Bearer | Send 6-digit hashed OTP via `EMAIL` or `SMS` (5-min expiry, 60-sec cooldown, never returns OTP in response) |
| POST | `/api/v1/auth/otp/resend` | Bearer | Resend 6-digit OTP after 60-sec cooldown (invalidates previous codes) |
| POST | `/api/v1/auth/otp/verify` | Bearer | Verify `EMAIL` or `SMS` OTP (max 5 attempts, marks channel verified, activates account) |
| POST | `/api/v1/auth/verify-email` | Bearer | Shorthand to verify Email OTP |
| POST | `/api/v1/auth/verify-phone` | Bearer | Shorthand to verify SMS OTP |
| GET | `/api/v1/auth/verification-status` | Bearer | Return email/phone verification statuses, timestamps, cooldowns & account status |
| PATCH | `/api/v1/auth/contact` | Bearer | Update email or phone (resets verification state & invalidates old OTPs) |
| POST | `/api/v1/auth/refresh` | Public | Rotate refresh token and issue new access/refresh pair |
| POST | `/api/v1/auth/logout` | Bearer | Revoke current session and refresh token family |
| POST | `/api/v1/auth/mfa/setup` | Bearer | Generate TOTP MFA secret (required for Admin roles) |
| POST | `/api/v1/auth/mfa/verify` | Bearer | Activate or verify TOTP MFA token |
| GET | `/api/v1/auth/me` | Bearer | Return authenticated user profile, roles, verification statuses, businesses |

### 2.3 Users & Identity Verification (`/users`, `/verifications`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/v1/users/profile` | Bearer | Get current user profile |
| PATCH | `/api/v1/users/profile` | Bearer | Update name, avatar, emergency contact, preferred currency |
| POST | `/api/v1/verifications/identity` | Bearer | Submit National ID / Passport & Driver's Licence verification evidence |
| GET | `/api/v1/verifications/status` | Bearer | View verification history and approval status |

### 2.4 Vehicles (`/vehicles`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/v1/vehicles` | Bearer | Register a vehicle (make, model, plate, weight/volume capacity) |
| GET | `/api/v1/vehicles` | Bearer | List current traveller's vehicles |
| GET | `/api/v1/vehicles/:id` | Bearer | Get vehicle details and document status |
| PATCH | `/api/v1/vehicles/:id` | Bearer | Update vehicle details (resets approval if critical fields change) |
| POST | `/api/v1/vehicles/:id/documents` | Bearer | Upload registration book, insurance, roadworthiness, or owner authorization |

### 2.5 Businesses (`/businesses`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/v1/businesses` | Bearer | Register business account (creator becomes `OWNER`) |
| GET | `/api/v1/businesses` | Bearer | List businesses user belongs to |
| GET | `/api/v1/businesses/:id` | Business Member | Get business profile & verification status |
| PATCH | `/api/v1/businesses/:id` | Owner/Admin | Update business details |
| GET | `/api/v1/businesses/:id/members` | Business Member | List employees and roles |
| POST | `/api/v1/businesses/:id/invitations` | Owner/Admin | Invite employee with role (`ADMIN`, `OPERATIONS_MANAGER`, `DISPATCH_OFFICER`, `FINANCE_OFFICER`, `READ_ONLY`) |
| POST | `/api/v1/businesses/invitations/accept` | Bearer | Accept business invitation |
| PATCH | `/api/v1/businesses/:id/members/:memberId` | Owner/Admin | Update employee role or deactivate member |
| POST | `/api/v1/businesses/:id/parcels/bulk` | Dispatch+ | Create bulk parcels via JSON array or CSV import |
| GET | `/api/v1/businesses/:id/reports/summary` | Finance/Ops+ | Monthly spend, volume, success rate, downloadable invoice summaries |

### 2.6 Locations & Routing (`/locations`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/v1/locations/search?q=` | Public | Search Zimbabwe towns/corridor hubs & geocoding autocomplete |
| POST | `/api/v1/locations/reverse` | Bearer | Reverse geocode lat/lng |
| POST | `/api/v1/locations/route-preview` | Bearer | Compute polyline, distance, duration via Mapbox/Google or fallback |

### 2.7 Journeys / Trips (`/journeys`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/v1/journeys` | Verified Traveller | Publish journey with origin, destination, intermediate stops, departure, capacity, accepted categories |
| GET | `/api/v1/journeys` | Public/Bearer | Browse open journeys (filter by origin, destination, date, min weight) |
| GET | `/api/v1/journeys/mine` | Bearer | List traveller's own journeys |
| GET | `/api/v1/journeys/:id` | Public/Bearer | Get journey details, stop sequence, remaining capacity |
| PATCH | `/api/v1/journeys/:id` | Owner Traveller | Update journey details/availability |
| POST | `/api/v1/journeys/:id/start` | Owner Traveller | Mark journey active/departed |
| POST | `/api/v1/journeys/:id/stops/:stopId/arrive` | Owner Traveller | Mark arrival at an intermediate/final stop |
| GET | `/api/v1/journeys/:id/matching-parcels` | Owner Traveller | Mechanism 3: Discover compatible open parcels along this route |

### 2.8 Parcels (`/parcels`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/v1/parcels/categories` | Public | List active parcel categories & prohibited items list |
| POST | `/api/v1/parcels` | Bearer | Create parcel request (pickup, dropoff, recipient, weight/dims, category, declaration) |
| GET | `/api/v1/parcels/mine` | Bearer | List sender's parcels |
| GET | `/api/v1/parcels/:id` | Authorized | Get parcel details, images, recipient, matches |
| PATCH | `/api/v1/parcels/:id` | Owner Sender | Edit parcel before booking confirmation |
| POST | `/api/v1/parcels/:id/images` | Owner Sender | Attach parcel photo URL |
| GET | `/api/v1/parcels/:id/matches` | Owner Sender | Mechanism 1: Instant matching journeys ranked by compatibility score |

### 2.9 Pricing (`/pricing`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/v1/pricing/quote` | Bearer | Calculate suggested price breakdown (base, distance, weight, volume, detour, urgency, commission) |

### 2.10 Bookings & Lifecycle (`/bookings`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/v1/bookings` | Bearer | Request booking for a `(parcelId, tripId)` pair (`Idempotency-Key` supported) |
| GET | `/api/v1/bookings` | Bearer | List bookings (filter by role=sender/traveller, status, businessId) |
| GET | `/api/v1/bookings/:id` | Participant/Admin | Full booking detail, status history, price breakdown, stops |
| POST | `/api/v1/bookings/:id/counter-offer` | Traveller | Propose revised price within configurable min/max platform bounds |
| POST | `/api/v1/bookings/:id/accept-offer` | Sender | Accept traveller's revised price |
| POST | `/api/v1/bookings/:id/accept` | Traveller | Explicitly accept parcel; transactionally reserves capacity & sequences stops |
| POST | `/api/v1/bookings/:id/reject` | Traveller | Reject booking request with reason |
| POST | `/api/v1/bookings/:id/cancel` | Sender/Traveller | Cancel booking according to cancellation rules; releases reserved capacity |
| POST | `/api/v1/bookings/:id/status` | Traveller/Admin | Advance allowed operational statuses (`IN_TRANSIT`, `ARRIVED`, `DELIVERY_FAILED`, `RETURN_IN_PROGRESS`) |

### 2.11 Pickup & Delivery OTP Confirmation (`/confirmations`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/v1/bookings/:id/pickup-otp/generate` | Sender/Traveller | Generate short-lived hashed pickup OTP & notify sender |
| POST | `/api/v1/bookings/:id/pickup-otp/verify` | Traveller | Verify pickup OTP + optional photo evidence → `PICKUP_CONFIRMED` |
| POST | `/api/v1/bookings/:id/delivery-otp/generate` | Traveller | Generate short-lived hashed delivery OTP & notify recipient |
| POST | `/api/v1/bookings/:id/delivery-otp/verify` | Traveller | Verify delivery OTP + proof photo → `DELIVERED` |
| POST | `/api/v1/bookings/:id/delivery-fallback` | Traveller | Submit alternative proof of delivery (ID/photo/recipient signature) for review when OTP unavailable |
| POST | `/api/v1/bookings/:id/complete` | Sender/System | Finalize `DELIVERED` → `COMPLETED` and post traveller earnings |

### 2.12 Payments, Refunds & Payouts (`/payments`, `/refunds`, `/payouts`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/v1/payments/providers` | Bearer | List enabled providers (`SANDBOX`, `ECOCASH`, `ONEMONEY`, `INNBUCKS`, `CARD`, `BANK_TRANSFER`) |
| POST | `/api/v1/payments/initiate` | Sender | Initiate payment (`Idempotency-Key` required) → `PAYMENT_PENDING` |
| GET | `/api/v1/payments/:id/status` | Participant | Poll payment status |
| POST | `/api/v1/payments/sandbox/:id/simulate` | Dev/Staging Only | Simulate `SUCCEEDED` or `FAILED` sandbox webhook callback |
| POST | `/api/v1/payments/webhooks/:provider` | Signed Webhook | Verified provider webhook receiver (idempotent, HMAC verified) |
| POST | `/api/v1/refunds` | Sender/Admin | Request refund |
| POST | `/api/v1/refunds/:id/process` | Admin | Approve & process refund via provider + ledger entry |
| GET | `/api/v1/payouts/earnings` | Traveller | View traveller earnings balance, pending vs available, ledger history |
| POST | `/api/v1/payouts/request` | Traveller | Request payout to configured EcoCash/bank account |
| POST | `/api/v1/payouts/:id/approve` | Admin | Approve/disburse payout + ledger entry |

### 2.13 Tracking, Notifications, Messaging & Trust
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/v1/auth/firebase-token` | Bearer | Mint Firebase Custom Auth Token with verified server-side RBAC claims (`isAdmin`, `roles`) |
| POST | `/api/v1/deliveries/:id/tracking/start` | Assigned Courier | Start authorised live GPS tracking session (prevents duplicate active sessions) & sync Firebase access |
| POST | `/api/v1/deliveries/:id/tracking/stop` | Courier/Admin | Stop active tracking session & revoke live Firebase writes |
| POST | `/api/v1/deliveries/:id/tracking/location` | Assigned Courier | Validated GPS update (checks session, monotonic sequence, accuracy <= 250m, speed jump) |
| POST | `/api/v1/deliveries/:id/tracking/locations/batch` | Assigned Courier | Flush buffered offline GPS updates in ascending sequence order on reconnect |
| GET | `/api/v1/deliveries/:id/tracking` | Participant/Admin | Live snapshot (9 tracking states, `LIVE/DELAYED/UNSTABLE/UNAVAILABLE`, ETA, remaining km, courier card) |
| GET | `/api/v1/deliveries/:id/tracking/route` | Participant/Admin | Cached Google Routes API v2 / fallback route (recalculated periodically / >250m deviation) |
| GET | `/api/v1/deliveries/:id/tracking/history` | Participant/Admin | Session & GPS history within configured retention window |
| GET | `/api/v1/admin/tracking/active` | Admin (RBAC+MFA) | Fleet overview of all active deliveries with courier/status/date filters & stale GPS alerts |
| POST | `/api/v1/tracking/trips/:tripId/location` | Active Traveller | Legacy trip-level GPS update endpoint (preserved for compatibility) |
| GET | `/api/v1/tracking/bookings/:bookingId` | Participant/Admin | Legacy booking tracking timeline endpoint (preserved for compatibility) |
| GET | `/api/v1/notifications` | Bearer | List in-app notifications |
| PATCH | `/api/v1/notifications/:id/read` | Bearer | Mark notification read |
| PUT | `/api/v1/notifications/preferences` | Bearer | Update Push/SMS/Email preferences |
| GET | `/api/v1/conversations` | Bearer | List booking conversations |
| GET/POST | `/api/v1/conversations/:id/messages` | Participant | Read/send masked in-app messages |
| POST | `/api/v1/reviews` | Participant | Submit rating & review after completion |
| POST | `/api/v1/disputes` | Participant | Open dispute (freezes payout) |
| POST | `/api/v1/support/tickets` | Bearer | Open customer support ticket |
| POST | `/api/v1/incidents` | Bearer | Report safety/restricted-item incident |

### 2.14 Administration & Analytics (`/admin`, `/analytics`)
| Method | Endpoint | Auth (RBAC + MFA) | Description |
|---|---|---|---|
| GET | `/api/v1/admin/dashboard` | Admin | Platform KPIs (users, active senders/travellers, businesses, journeys, parcels, revenue, disputes) |
| GET/PATCH | `/api/v1/admin/users` | Admin | Search, inspect, suspend/reinstate users |
| GET/POST | `/api/v1/admin/verifications/:id/decision` | Compliance Admin | Approve/reject traveller identity or business verification |
| GET/POST | `/api/v1/admin/vehicles/:id/decision` | Compliance Admin | Approve/reject vehicle & document verification |
| GET/PUT | `/api/v1/admin/pricing-rules` | Finance/Super Admin | Manage pricing rates, min/max caps, commission %, business tiers |
| GET/POST/PATCH | `/api/v1/admin/categories` | Ops Admin | Manage permitted parcel categories & prohibited items |
| GET/PATCH | `/api/v1/admin/disputes/:id` | Support/Super Admin | Resolve disputes, trigger refunds or release payouts |
| GET/PUT | `/api/v1/admin/settings` | Super Admin | Manage matching algorithm weights, OTP limits, feature flags |
| GET | `/api/v1/admin/audit-logs` | Auditor/Super Admin | Query immutable administrative audit trail |
| GET | `/api/v1/analytics/pilot` | Admin | Corridor analytics: conversion, match rate, acceptance, delivery success, AOV, repeat rate |

---

## 3. WebSocket Events (`/ws` — Socket.IO)

- **Authentication:** JWT verified during handshake.
- **Rooms:** `user:{userId}`, `booking:{bookingId}`, `trip:{tripId}`, `conversation:{conversationId}`.
- **Events:**
  - `booking:status_changed` — real-time status progression
  - `tracking:location_updated` — live traveller coordinates (broadcast only to authorized booking participants while `PICKUP_CONFIRMED`/`IN_TRANSIT`/`ARRIVED`)
  - `match:new_offer` — instant notification of a new compatible journey or parcel
  - `chat:message_received` — new in-app message
  - `notification:created` — in-app alert banner
