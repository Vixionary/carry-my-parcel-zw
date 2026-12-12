# Carry My Parcel ZW — Database Documentation & ERD

## 1. Database Platform & Design Standards

- **Engine:** PostgreSQL 16+ with **PostGIS 3.4+** extension enabled.
- **ORM / Migration Tool:** Prisma ORM with explicit SQL migrations for PostGIS `geography(Point, 4326)`, `geography(LineString, 4326)`, `GIST` spatial indexes, and partial unique indexes.
- **Primary Keys:** UUIDv4 (`@id @default(uuid())`) across all domain tables.
- **Timestamps:** Strictly UTC (`timestamptz`) with `created_at` and `updated_at` on mutable entities, and append-only immutability on `ledger_entries`, `booking_status_history`, `audit_logs`, and `payment_webhooks`.
- **Concurrency Safety:** Pessimistic row-level locking (`SELECT ... FOR UPDATE`) on `trips` during booking acceptance/capacity reservation and unique `idempotency_key` constraints on financial operations.

---

## 2. Entity-Relationship Diagram (Mermaid)

```mermaid
erDiagram
    users ||--o{ user_roles : has
    roles ||--o{ user_roles : grants
    roles ||--o{ role_permissions : includes
    permissions ||--o{ role_permissions : mapped_to
    users ||--o{ user_sessions : opens
    users ||--o{ refresh_tokens : holds
    users ||--o{ verification_checks : undergoes

    users ||--o{ vehicles : owns
    vehicles ||--o{ vehicle_documents : attaches
    vehicles ||--o{ vehicle_verification_history : audited_by

    businesses ||--o{ business_members : employs
    users ||--o{ business_members : joins
    businesses ||--o{ business_invitations : sends
    businesses ||--o{ business_subscriptions : subscribes

    users ||--o{ trips : publishes
    vehicles ||--o{ trips : assigned_to
    locations ||--o{ trips : origin_or_dest
    trips ||--o{ trip_stops : contains
    locations ||--o{ trip_stops : located_at
    trips ||--o{ trip_capacity_reservations : reserves

    users ||--o{ parcels : sends
    businesses ||--o{ parcels : dispatches
    parcel_categories ||--o{ parcels : categorizes
    parcels ||--o{ parcel_images : displays
    parcels ||--|| parcel_recipients : addressed_to
    locations ||--o{ parcels : pickup_or_dropoff

    trips ||--o{ matches : candidate_for
    parcels ||--o{ matches : matched_with
    matches ||--o| bookings : converts_to
    trips ||--o{ bookings : carries
    parcels ||--o{ bookings : booked_as
    bookings ||--o{ booking_status_history : logs
    bookings ||--o{ booking_stop_assignments : maps_stops
    bookings ||--o{ trip_capacity_reservations : locks

    bookings ||--o{ payments : paid_by
    payments ||--o{ payment_webhooks : notifies
    payments ||--o{ refunds : refunded_via
    users ||--o{ payouts : receives
    bookings ||--o{ ledger_entries : records

    bookings ||--o{ tracking_events : emits
    bookings ||--o| pickup_confirmations : verified_pickup
    bookings ||--o| delivery_confirmations : verified_delivery

    users ||--o{ notifications : receives
    users ||--|| notification_preferences : configures
    bookings ||--o{ conversations : discusses
    conversations ||--o{ messages : contains

    bookings ||--o{ reviews : rated_by
    bookings ||--o{ disputes : contested_in
    users ||--o{ support_tickets : opens
    bookings ||--o{ incident_reports : reports

    users ||--o{ audit_logs : triggers
    users ||--o{ admin_actions : executes
```

---

## 3. Domain Table Inventory (38+ Normalized Tables)

| Domain | Tables | Key Constraints & Spatial/Performance Indexes |
|---|---|---|
| **Identity & Access** | `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_sessions`, `refresh_tokens`, `verification_checks` | Unique `email`, unique `phone_e164`, Argon2id `password_hash`, hashed refresh token family tracking for replay detection, TOTP MFA secret (encrypted) for admins. |
| **Vehicles** | `vehicles`, `vehicle_documents`, `vehicle_verification_history` | Unique `registration_number`, weight (`max_weight_kg`) & volume (`max_volume_cm3`) capacities, verification status enum (`PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED`), insurance/roadworthiness expiry dates. |
| **Business Accounts** | `businesses`, `business_members`, `business_invitations`, `business_subscriptions` | Business roles (`OWNER`, `ADMIN`, `OPERATIONS_MANAGER`, `DISPATCH_OFFICER`, `FINANCE_OFFICER`, `READ_ONLY`), unique `(business_id, user_id)`, expiry tokens for invites. |
| **Geography & Journeys** | `locations`, `trips`, `trip_stops`, `trip_capacity_reservations` | PostGIS `geom` Point(4326) & `route_geom` LineString(4326) with `GIST` indexes; `trip_stops` ordered by `sequence_order`; `trip_capacity_reservations` stores `reserved_weight_kg`, `reserved_volume_cm3`, `from_stop_order`, `to_stop_order`, and status (`HELD`, `COMMITTED`, `RELEASED`). |
| **Parcel Management** | `parcels`, `parcel_categories`, `parcel_images`, `parcel_recipients`, `prohibited_items` | Declared value, weight/dimensions (`length_cm`, `width_cm`, `height_cm`, computed `volume_cm3`), declaration acceptance timestamp, prohibited keyword/category validation. |
| **Marketplace** | `matches`, `bookings`, `booking_status_history`, `booking_stop_assignments` | `matches` stores component scores (route 35%, detour 25%, time 15%, capacity 15%, category 10%) and estimated detour km/minutes; `bookings` stores agreed pricing snapshot, currency (`USD`/`ZiG`), status enum (18 states), and optimistic version. |
| **Financial** | `pricing_rules`, `payments`, `payment_webhooks`, `refunds`, `payouts`, `ledger_entries` | Immutable `ledger_entries` (`CUSTOMER_PAYMENT`, `PLATFORM_COMMISSION`, `TRAVELLER_EARNING`, `REFUND`, `PAYOUT`, `ADJUSTMENT`), unique `idempotency_key` on `payments`, `refunds`, `payouts`, and `ledger_entries`; webhook signature & raw payload audit log. |
| **Delivery & OTP** | `tracking_events`, `pickup_confirmations`, `delivery_confirmations` | OTPs stored exclusively as `otp_hash` (HMAC-SHA256 with per-confirmation salt), `expires_at`, `attempts_count`, `max_attempts`, `used_at`, optional fallback confirmation reason & photo evidence URL. |
| **Communication** | `notifications`, `notification_preferences`, `conversations`, `messages` | Per-channel delivery status (`PUSH`, `SMS`, `EMAIL`, `IN_APP`), retry count, masked conversation rooms linked to booking/parcel without exposing raw personal phone numbers. |
| **Trust & Support** | `reviews`, `disputes`, `support_tickets`, `incident_reports` | 1–5 star ratings with uniqueness `(booking_id, reviewer_id)`, dispute freeze flag blocking premature payout release, evidence attachments. |
| **Administration** | `audit_logs`, `system_settings`, `admin_actions` | Append-only audit logs with actor, IP, user-agent, entity type/ID, before/after JSON diff; `system_settings` stores configurable matching weights, OTP TTLs, and feature flags. |

---

## 4. Data Retention & Privacy Controls

Aligned with Zimbabwe's **Cyber and Data Protection Act [Chapter 12:07]**:
- **GPS Tracking Points (`tracking_events`):** High-frequency traveller telemetry is collected only during `PICKUP_CONFIRMED` → `ARRIVED` states and pruned/anonymized after 90 days (retained longer only if linked to an open dispute or incident).
- **KYC & Vehicle Documents:** Stored privately in Azure Blob Storage with short-lived SAS URLs; never publicly addressable.
- **OTPs:** Plaintext OTPs are never persisted; hashes expire automatically within 15 minutes (pickup) / 30 minutes (delivery).
- **Account Deletion / Erasure:** Personal profile fields are pseudonymized while retaining legally required tax and financial ledger references for statutory retention periods.
