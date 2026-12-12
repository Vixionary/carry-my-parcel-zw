# Carry My Parcel ZW — Engineering Handover Report

> **Product:** Carry My Parcel ZW (*Your Journey. Their Delivery.*)  
> **Owner:** QuvaQa Industries · **Engineering:** QuvaQa Technologies  
> **Date:** 2026-12-12  

---

## 1. Executive Summary

Carry My Parcel ZW has been engineered, built, and verified across its complete monorepo: backend modular monolith API (NestJS + TypeScript + Swagger/OpenAPI + Socket.IO WebSockets + Prisma/PostGIS), Public Website + Sender/Traveller Workspace + Business Portal (Next.js 15 PWA), Dedicated Administration Console (Next.js 15 RBAC), Unified Mobile App (React Native + Expo Router for Android & iOS), Microsoft Azure Infrastructure-as-Code (Terraform + Bicep), and GitHub Actions CI/CD pipelines.

All 10 workspace projects compile, pass strict TypeScript checks, and pass all automated domain unit tests and full 16-step end-to-end marketplace lifecycle integration tests.

---

## 2. Features Completed

### Core Architecture & Database
- Complete 46-table normalized PostgreSQL 16 + PostGIS Prisma schema (`database/prisma/schema.prisma`) with UUID primary keys, UTC timestamps, PostGIS `geography(Point/LineString, 4326)` columns, GIST spatial index SQL migration, and idempotent Zimbabwe pilot corridor seed script (`database/prisma/seed.ts`).
- Local development container stack (`database/docker-compose.yml`: PostgreSQL 16 + PostGIS 3.4, Redis 7, Azurite).

### Backend Modular Monolith (`apps/api`, `/api/v1` + Swagger `/api/docs`)
- **Authentication & Security:** Dual-role user registration with Zimbabwe E.164 phone normalization (`+2637...`), `scrypt` memory-hard password hashing, JWT access tokens, refresh token rotation with automatic token-family replay revocation, Phone OTP verification, TOTP MFA for privileged admin accounts, RBAC guards, Helmet headers, CORS, rate limiting, and AES-256-GCM encryption for sensitive fields.
- **Vehicles & Traveller KYC:** Identity/Driving Licence submission, vehicle registration & document uploads (registration book, insurance, roadworthiness, owner authorization), and compliance verification history.
- **Route-Aware Marketplace Engine (`packages/shared` + `apps/api`):**
  - Mechanism 1 (Instant Matching), Mechanism 2 (Open Parcel Requests with proactive notifications), and Mechanism 3 (Open Journey Listings).
  - Hard constraints filter (prohibited items, self-booking, traveller/vehicle verification, category support, directionality, capacity, detour caps) + configurable weighted ranking (35% route compatibility, 25% detour, 15% time, 15% capacity, 10% category).
  - **Multi-Parcel Journey Sequencing:** Automatically sequences stops across multiple parcels on one trip (e.g., Harare → Chegutu → Kadoma → Kwekwe → Gweru → Bulawayo), reuses capacity freed at earlier dropoffs, and enforces aggregate detour limits.
- **Configurable Hybrid Pricing Engine:** Calculates suggested delivery price from distance, actual vs volumetric weight, detour, urgency, demand, category multiplier, and business discounts, with configurable min/max caps, traveller counter-offers, sender price approval, and commission splits.
- **Strict 18-State Booking Lifecycle:** Backend-enforced state transitions, immutable `booking_status_history`, and per-trip locked transactional capacity reservations preventing concurrent overbooking.
- **Hashed Pickup & Delivery OTPs + Fallback Evidence:** CSPRNG 6-digit OTPs stored exclusively as salted `HMAC-SHA256` hashes with expiry, 5-attempt lockout, single-use invalidation, audit logs, and approved alternative delivery proof flow.
- **Payments Abstraction & Immutable Ledger:** Provider adapter registry (`SANDBOX`, `ECOCASH`, `ONEMONEY`, `INNBUCKS`, `VISA`, `MASTERCARD`, `BANK_TRANSFER`), idempotency keys, HMAC-verified idempotent webhooks, duplicate-event protection, refunds, traveller earnings & payouts, and `ENABLE_LIVE_PAYMENTS=false` regulatory safety gate.
- **Business Portal API:** Business registration, 6-role RBAC (`OWNER`, `ADMIN`, `OPERATIONS_MANAGER`, `DISPATCH_OFFICER`, `FINANCE_OFFICER`, `READ_ONLY`), employee invitations, Bulk CSV parcel import with prohibited-items screening, and expenditure/invoice summaries.
- **Tracking, Communication, Trust & Admin:** Privacy-scoped GPS tracking (active only during picked-up/in-transit states, denied to unrelated users), multi-channel notifications, masked in-app messaging, reviews, disputes (freezes payout), support tickets, incident reports, RBAC admin governance, immutable audit logs, and real-time pilot corridor analytics.

### Client Applications
- **Public Website, Sender/Traveller Workspace & Business Portal (`apps/web`):** Responsive Next.js 15 App Router app with live Route Price Estimator, Harare–Bulawayo pilot corridor showcase, Auth + Phone OTP flow, dual-role Sender/Traveller mode switcher, full booking/payment/OTP workflow, multi-employee Business Portal with Bulk CSV import, and PWA manifest.
- **Dedicated Administration Console (`apps/admin`):** Next.js 15 RBAC dashboard for KPIs, pilot targets vs actuals, KYC/vehicle/business verification queues, financial ledger viewer, live pricing rule updates, and audit logs.
- **Unified Android & iOS Mobile App (`apps/mobile`):** React Native + Expo Router + Zustand + TanStack Query with retry/backoff networking, dual Sender/Traveller mode, OTP verification, privacy-compliant location disclosures, and EAS staging/production build profiles (`app.json`, `eas.json`).

### Cloud Infrastructure & CI/CD
- **Microsoft Azure IaC:** Complete Terraform (`infrastructure/terraform/`) and Bicep (`infrastructure/bicep/main.bicep`) templates targeting `southafricanorth` (fallback `westeurope`) with staging & production tfvars.
- **CI/CD:** GitHub Actions CI (`ci.yml`) and Staging → Approved Production CD (`deploy.yml`) + Dockerfiles for API, Web, and Admin.

---

## 3. Verification & Test Results

| Verification Check | Scope | Result |
|---|---|---|
| `prisma validate` | 46 normalized tables + PostGIS extensions | **PASS** |
| `pnpm build` | All 10 monorepo workspaces (`api`, `web`, `admin`, `mobile`, `types`, `shared`, `ui`, `config`, `database`) | **PASS (0 errors)** |
| `pnpm typecheck` | Strict TypeScript across all 10 workspaces | **PASS (0 errors)** |
| `@cmp/shared` Unit Tests | Multi-parcel sequencing, capacity reuse, directionality, corridor matching, pricing, 18-state machine, prohibited items, ZW phone validation | **PASS (10/10 tests)** |
| `@cmp/api` E2E Suite | Full 16-step marketplace lifecycle + concurrent booking race prevention + forged/duplicate webhooks + hashed OTP security + privacy tracking + Business bulk CSV + refresh token replay detection + admin RBAC & audit logs | **PASS (11/11 suites)** |

---

## 4. Features Not Yet Executed Live & External Blockers

The following items are fully architected/coded and ready to execute, but require external accounts, credentials, or human/legal approvals not available in the local environment:

| Item | Current State | Exact Action Required to Unblock |
|---|---|---|
| **Local Git Commits** | Codebase & `.gitignore` ready; `git` CLI not installed in local PATH | Install Git for Windows, run `git init`, `git add .`, and push to QuvaQa's private repository. |
| **Live PostgreSQL/PostGIS Container** | `database/docker-compose.yml` & migrations ready; Docker Desktop daemon is currently stopped | Start Docker Desktop, then run `pnpm db:up && pnpm db:migrate && pnpm db:seed`. |
| **Azure Staging & Production Deployment** | Terraform, Bicep, Dockerfiles & GitHub Actions ready; no Azure subscription/OIDC credentials supplied | Provision Azure subscription, verify SKUs in `southafricanorth`, configure GitHub OIDC secrets, and run `terraform apply`. |
| **Domain Registration (`carrymyparcel.co.zw`)** | Target subdomains documented (`carrymyparcel.co.zw`, `app.`, `admin.`, `api.`) | Verify `.co.zw` availability via a ZISPA-accredited registrar (alternatives: `carrymyparcel.zw`, `carrymyparcelzw.co.zw`, `carrymyparcel.africa`) and point DNS to Azure Front Door. |
| **Live Zimbabwean Payment Gateways** | Provider interfaces & Sandbox adapter tested; `ENABLE_LIVE_PAYMENTS=false` | Complete EcoCash, OneMoney, InnBucks (subject to API availability) & Visa/Mastercard acquirer onboarding and set credentials in Azure Key Vault. |
| **Live Maps, SMS, Email & Push** | Fallback corridor routing & console/DB notification adapters operational | Supply `MAPBOX_ACCESS_TOKEN` (or `GOOGLE_MAPS_API_KEY`), Zimbabwe SMS aggregator credentials, verified email domain, and Firebase FCM service account. |
| **Mobile Store Builds & Submissions** | Expo EAS `staging` and `production` profiles configured | Enroll QuvaQa Industries in Expo EAS, Google Play Console, and Apple Developer Program; run `eas build` & physical device QA. |
| **Legal, POTRAZ & Insurance Sign-Off** | Compliance checklist documented (`docs/EXTERNAL_SERVICES_AND_COMPLIANCE.md`) | Obtain Zimbabwean legal counsel confirmation on POTRAZ licensing, RBZ-compliant payment settlement, Cyber & Data Protection Act registration, Goods-in-Transit insurance, and ZIMRA VAT before enabling live money movement. |

---

## 5. Estimated Recurring Cloud & Third-Party Costs

- **Controlled Zimbabwean Pilot (Staging + Production, 100 travellers / 300–1,000 parcels/mo):** **\$345 – \$904 / month USD** (Azure Container Apps, PostgreSQL Flexible + PostGIS, Redis, Blob Storage, Front Door, App Insights, Mapbox, ZW SMS OTPs, Expo EAS).
- **National Growth Scale (10,000+ parcels/mo):** **\$1,400 – \$2,800 / month USD** plus payment gateway transaction fees.

---

## 6. Recommended Immediate Next Steps

1. Install Git and push this monorepo to QuvaQa Technologies' version-controlled repository.
2. Start Docker Desktop locally and run `pnpm db:up`, `pnpm db:migrate`, `pnpm db:seed`, then launch `pnpm dev:api`, `pnpm dev:web`, and `pnpm dev:admin` for stakeholder walkthroughs.
3. Supply Azure OIDC credentials and deploy the **Staging** environment with Sandbox payments for closed internal QA along the Harare–Bulawayo route.
4. Parallelize legal/regulatory clearance (POTRAZ, Data Protection registration, GIT insurance) and EcoCash/Paynow merchant onboarding prior to enabling `ENABLE_LIVE_PAYMENTS=true`.
