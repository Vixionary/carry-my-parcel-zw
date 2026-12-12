# Carry My Parcel ZW — System Architecture

> **Product:** Carry My Parcel ZW  
> **Tagline:** Your Journey. Their Delivery.  
> **Owner:** QuvaQa Industries (Technical Engineering & Maintenance: QuvaQa Technologies)  
> **Initial Market:** Zimbabwe (Pilot Corridor: Harare → Chegutu → Kadoma → Kwekwe → Gweru → Bulawayo)  
> **Long-Term Vision:** Pan-African route-based peer-to-peer parcel logistics marketplace  

---

## 1. Architectural Overview

Carry My Parcel ZW is engineered as a **modular monolith** backend paired with four integrated client experiences (Public/Web App + Business Portal, Admin Dashboard, and unified React Native Expo Mobile App for Android & iOS) backed by PostgreSQL + PostGIS, Redis + BullMQ, and Azure cloud infrastructure.

Starting with a modular monolith ensures:
- Strong transactional consistency across booking acceptance, vehicle capacity reservations, and immutable financial ledger entries.
- Low operational complexity during the controlled Zimbabwean pilot.
- Strict internal module boundaries (`apps/api/src/modules/*`) so high-throughput domains (e.g., matching, tracking, notifications, or payments) can be extracted into independent services later if traffic justifies it.

```mermaid
flowchart TB
    subgraph Clients["Client Applications"]
        WEB["Public Website & Sender/Traveller/Business Web\n(Next.js 15 + React 19 + PWA)\ncarrymyparcel.co.zw / app.carrymyparcel.co.zw"]
        ADMIN["Admin Dashboard\n(Next.js 15 + RBAC + Audit)\nadmin.carrymyparcel.co.zw"]
        MOBILE["Mobile App (Android & iOS)\n(React Native + Expo Router)\nUnified Sender + Traveller Mode"]
    end

    subgraph Edge["Edge & Security (Azure)"]
        AFD["Azure Front Door / WAF / TLS 1.3"]
        KV["Azure Key Vault"]
    end

    subgraph Core["Backend Modular Monolith (NestJS + TypeScript)\napi.carrymyparcel.co.zw"]
        REST["REST API (/api/v1) + OpenAPI/Swagger"]
        WS["WebSocket Gateway (Socket.IO)\nLive Tracking, Chat, Booking Updates"]
        AUTH["Auth & RBAC Module\n(Argon2id, JWT, Refresh Rotation, Admin MFA)"]
        MARKET["Marketplace & Route-Matching Engine\n(PostGIS Corridor + Detour + Ranking)"]
        BOOK["Booking State Machine & OTP Verification"]
        PRICE["Configurable Hybrid Pricing Engine"]
        FIN["Payments Abstraction & Immutable Ledger"]
        NOTIF["Notification & Messaging Orchestrator"]
        WORKERS["BullMQ Background Workers\n(Matching Fanout, Webhooks, Notifications, Expiry)"]
    end

    subgraph Data["Data & Storage Layer"]
        PG["PostgreSQL 16 + PostGIS\n(Transactional Store + Spatial Index)"]
        REDIS["Redis\n(Cache, Rate Limits, Queues, Socket Adapter)"]
        BLOB["Azure Blob Storage\n(KYC Docs, Vehicle Docs, Parcel Photos, Proof of Delivery)"]
    end

    subgraph External["External Providers (Adapter Interfaces)"]
        MAPS["Routing & Geocoding\n(Mapbox / Google Maps + Haversine Fallback)"]
        PAY["Zimbabwean & Card Payments\n(EcoCash, OneMoney, InnBucks, Visa/MC, Sandbox)"]
        COMM["Communications\n(FCM Push, SMS Gateway, SMTP/Email)"]
        OBS["Observability\n(Azure Monitor / App Insights / Structured Logs)"]
    end

    Clients --> AFD --> REST
    Clients --> AFD --> WS
    REST --> AUTH & MARKET & BOOK & PRICE & FIN & NOTIF
    WS --> REDIS
    MARKET & BOOK & PRICE & FIN & NOTIF --> PG
    WORKERS --> REDIS & PG
    FIN --> PAY
    MARKET --> MAPS
    NOTIF --> COMM
    Core --> BLOB & KV & OBS
```

---

## 2. Monorepo Structure

Managed with **pnpm workspaces** and TypeScript project references.

```text
carry-my-parcel-zw/
├── apps/
│   ├── api/                        # NestJS modular monolith REST + WebSocket API & BullMQ workers
│   │   ├── src/
│   │   │   ├── common/             # Guards, decorators, filters, interceptors, idempotency, crypto, logger
│   │   │   ├── config/             # Typed environment validation
│   │   │   ├── database/           # Prisma service & PostGIS spatial query helpers
│   │   │   └── modules/
│   │   │       ├── auth/           # Registration, login, phone verification, JWT/refresh rotation, MFA
│   │   │       ├── users/          # Dual-role profiles (sender + traveller), KYC checks
│   │   │       ├── vehicles/       # Vehicle onboarding, documents, admin verification history
│   │   │       ├── businesses/     # Business accounts, multi-employee RBAC, invitations, bulk CSV
│   │   │       ├── locations/      # Geocoding, Zimbabwe corridor locations, routing provider adapter
│   │   │       ├── journeys/       # Trip publishing, intermediate stops, stop sequencing, capacity
│   │   │       ├── parcels/        # Parcel requests, categories, prohibited-items enforcement, photos
│   │   │       ├── matching/       # Route-aware PostGIS matching engine & configurable ranking
│   │   │       ├── pricing/        # Hybrid pricing rules engine, traveller counter-offers, commissions
│   │   │       ├── bookings/       # Strict 18-state booking lifecycle, transactional capacity reservation
│   │   │       ├── confirmations/  # Hashed short-lived Pickup & Delivery OTPs + fallback evidence
│   │   │       ├── payments/       # Payment provider abstraction, EcoCash/OneMoney/Card/Sandbox, webhooks
│   │   │       ├── ledger/         # Immutable double-entry financial ledger, refunds, traveller payouts
│   │   │       ├── tracking/       # Live GPS updates (privacy-scoped), stop ETAs, WebSocket gateway
│   │   │       ├── notifications/  # Multi-channel templates (Push/SMS/Email/In-app) + preferences
│   │   │       ├── messaging/      # Masked in-app conversations between sender & traveller
│   │   │       ├── trust/          # Reviews, disputes, support tickets, incident reports
│   │   │       ├── admin/          # RBAC admin console API, verifications, settings, audit logs
│   │   │       ├── analytics/      # Pilot corridor KPIs, real operational aggregates
│   │   │       ├── storage/        # Azure Blob / Local dev secure signed upload adapter
│   │   │       └── health/         # Liveness, readiness, DB/Redis health checks
│   │   ├── test/                   # Unit, integration, and full lifecycle E2E test suites (Vitest)
│   │   └── Dockerfile
│   ├── web/                        # Next.js 15 App Router: Public website, Sender/Traveller web app, Business Portal
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── (public)/       # Home, How It Works, Send, Traveller, Business, Safety, About, Contact, FAQ, Legal
│   │   │   │   ├── (auth)/         # Login, Register, Verify Phone
│   │   │   │   ├── (app)/          # Sender & Traveller authenticated workspace (app.carrymyparcel.co.zw)
│   │   │   │   └── business/       # Multi-employee Business Portal (Bulk CSV, Team RBAC, Billing, Reports)
│   │   │   ├── components/         # App-specific views, route visualizer, booking flow
│   │   │   └── lib/                # Typed API client, auth session, WebSocket client, offline-tolerant TanStack Query
│   │   └── Dockerfile
│   ├── admin/                      # Dedicated Next.js 15 Administration Portal (admin.carrymyparcel.co.zw)
│   │   ├── src/
│   │   │   ├── app/                # Overview, Users, Travellers, Vehicles, Businesses, Parcels, Journeys,
│   │   │   │                       # Bookings, Payments, Disputes, Support, Pricing/Categories, Audit, Settings
│   │   │   └── lib/                # Admin API client with MFA & RBAC guards
│   │   └── Dockerfile
│   └── mobile/                     # Unified React Native + Expo Router mobile app (Android & iOS)
│       ├── app/
│       │   ├── (auth)/             # Auth & phone verification
│       │   ├── (sender)/           # Sender tabs: Dashboard, Create Parcel, Matches, Tracking, History, Messages, Profile
│       │   └── (traveller)/        # Traveller tabs: Dashboard, Publish Journey, Offers, Active Route/OTP, Earnings, Vehicles
│       ├── src/                    # API client, Zustand store, offline queue, location permission manager
│       ├── app.json
│       └── eas.json                # Staging & Production Android/iOS build profiles
├── packages/
│   ├── types/                      # Shared TypeScript enums, DTOs, booking state transitions, API response envelopes
│   ├── shared/                     # Pure domain logic: Zimbabwe corridor defaults, route geometry/Haversine, pricing math, validation
│   ├── ui/                         # Shared Design System tokens & accessible web UI primitives
│   └── config/                     # Shared ESLint, TypeScript, Prettier configs
├── database/
│   ├── prisma/
│   │   ├── schema.prisma           # Normalized PostgreSQL + PostGIS schema (38 tables)
│   │   ├── migrations/             # Versioned SQL migrations including PostGIS extension & GIST spatial indexes
│   │   └── seed.ts                 # Idempotent system seed + dev/staging Zimbabwe corridor test fixtures
│   └── docker-compose.yml          # Local PostgreSQL/PostGIS + Redis + Azurite (Blob emulator)
├── infrastructure/
│   ├── terraform/                  # Azure IaC (App/Container Apps, PostgreSQL Flexible, Redis, Blob, Key Vault, Front Door, App Insights)
│   ├── bicep/                      # Alternative Azure-native Bicep templates
│   └── scripts/                    # Deployment, backup verification, migration safety checks
├── docs/                           # Complete technical, security, legal, and operations documentation
├── scripts/                        # Monorepo helper scripts
├── .github/workflows/              # CI (lint, typecheck, test, security scan) & Staging/Production CD with manual approval
├── .env.example                    # Fully documented environment variable placeholders
├── PROJECT_STATUS.md               # Live phase and blocker tracker
├── README.md
└── CONTRIBUTING.md
```

---

## 3. Core Architectural Principles

1. **Dual-Role Account Model:** Every `User` has one identity and can act as both a `SENDER` and a verified `TRAVELLER` (and optionally belong to one or more `Business` accounts via `BusinessMember` roles).
2. **Strict Server-Side State Machine:** All 18 booking states (`REQUESTED` through `COMPLETED` and exception states) are enforced exclusively on the backend in `BookingStateMachineService`. Every transition requires actor authorization and writes an immutable `BookingStatusHistory` row inside a database transaction.
3. **Transactional Capacity Reservation:** When a traveller accepts a booking, PostgreSQL locks the `Trip` row (`SELECT ... FOR UPDATE`), recalculates aggregate stop-by-stop weight/volume usage and aggregate route detour across all active bookings, verifies hard limits, inserts a `TripCapacityReservation`, and updates `TripStop` ordering atomically.
4. **Immutable Financial Ledger:** Every payment confirmation, commission split, refund, payout, and adjustment appends balanced `LedgerEntry` records with unique `idempotencyKey` constraints. Raw payment card numbers never touch Carry My Parcel ZW servers.
5. **Regulatory & Money-Movement Safety:** Live money movement and escrow are gated behind feature flags (`ENABLE_LIVE_PAYMENTS=false` by default) until legal, POTRAZ, insurance, and payment-provider settlement approvals are confirmed. Sandbox adapters allow complete end-to-end testing immediately.
6. **Resilience for Zimbabwean Connectivity:** Mobile and web clients support TanStack Query retry/backoff, idempotent mutation headers (`Idempotency-Key`), optimistic UI only for non-financial actions, offline-safe OTP submission queueing, and automatic fallback from live routing APIs (Mapbox/Google) to PostGIS corridor + road-factor Haversine calculations.
