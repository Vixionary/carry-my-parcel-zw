# Carry My Parcel ZW — Engineering Handover & Launch Readiness Report

> **Product:** Carry My Parcel ZW (*Your Journey. Their Delivery.*)  
> **Owner:** QuvaQa Industries · **Engineering:** QuvaQa Technologies  
> **Repository:** https://github.com/Vixionary/carry-my-parcel-zw  
> **Expo EAS Project:** `@quvaqa/carry-my-parcel-zw` (`bb9bb264-47c5-45df-92f2-8d6c41cf90c5`)  
> **Last Updated:** 2026-12-13  

---

## 1. Executive Summary

Carry My Parcel ZW is engineered, branded, tested, and deployed live in **Microsoft Azure Staging (`southafricanorth` — Johannesburg)** across Web, Admin, Backend API, PostgreSQL 16 + PostGIS 3.6, Azure Managed Redis, Azure Key Vault, Firebase Realtime Database, Google Maps & Routes API v2, Resend Email OTPs, Africa's Talking Live Zimbabwe SMS OTPs, and a signed branded **Android Staging APK** via Expo EAS.

Live payments remain strictly gated (`ENABLE_LIVE_PAYMENTS=false`) pending Phase 8 Zimbabwean legal, regulatory (POTRAZ / Cyber & Data Protection Act / RBZ-compliant payment settlement), Goods-in-Transit insurance, and live merchant approvals.

---

## 2. Live Deployed Staging URLs & Artifacts

| Application / Service | Live URL / Identifier | Verified Status |
|---|---|---|
| **Public Website, Sender/Traveller Workspace & Business Portal** | https://ca-cmpzw-staging-web.bluesmoke-c7b44698.southafricanorth.azurecontainerapps.io | `HTTP 200 OK` (Branded logo, favicon, PWA manifest, Google Maps, Firebase RTDB) |
| **Administration Console (RBAC & Live Fleet Tracking)** | https://ca-cmpzw-staging-admin.bluesmoke-c7b44698.southafricanorth.azurecontainerapps.io | `HTTP 200 OK` (Branded logo, `SUPER_ADMIN` login verified) |
| **Backend Modular Monolith API (`/api/v1`)** | https://ca-cmpzw-staging-api.bluesmoke-c7b44698.southafricanorth.azurecontainerapps.io/api/v1/health/ready | `HTTP 200 OK` (`dataStore: prisma`, PostgreSQL + Managed Redis connected) |
| **OpenAPI / Swagger Documentation** | https://ca-cmpzw-staging-api.bluesmoke-c7b44698.southafricanorth.azurecontainerapps.io/api/docs | `HTTP 200 OK` |
| **Branded Signed Android Staging APK** | https://expo.dev/artifacts/eas/BOySHKQpVyW2EZQSNUynkoIouFg3pkTu1CkSEHDgzec.apk | `FINISHED` (`zw.co.carrymyparcel.app`, v1.0.0, wired to live Azure API + Firebase RTDB + Google Maps) |
| **Expo EAS Build & QR Page** | https://expo.dev/accounts/quvaqa/projects/carry-my-parcel-zw/builds/e1b87b53-dece-498c-ab31-5bb90c4b4788 | Internal distribution QR ready |

---

## 3. Features Completed

### Core Backend & Database (`apps/api`, `database/`, `packages/*`)
- **50-Table PostgreSQL 16 + PostGIS 3.6 Schema:** Normalized UUID schema with 4 PostGIS `GIST` spatial indexes (`locations.geom`, `trips.route_geom`, `tracking_events.geom`, `delivery_location_history.geom`), partial unique index `ux_delivery_tracking_sessions_one_active`, durable write-through state persistence (`StatePersistenceInterceptor` + `MarketplaceStoreService.hydrateFromDatabase()`), and verified Azure Container App hard-restart durability.
- **Authentication, Dual-Role Onboarding & Dual Email/SMS OTP:** Single account operating as Sender, Traveller, or Both (`accountIntent`), `scrypt` password hashing, JWT access tokens, refresh token rotation + replay revocation, Admin TOTP MFA, RBAC, and swappable Dual Email (`Resend`) + Zimbabwe E.164 SMS (`Africa's Talking`) OTP verification with 5-minute expiry, 60-second resend cooldown, 5-attempt lockout, and zero plaintext OTP storage/logging.
- **Route-Aware Marketplace Engine & Multi-Parcel Journeys:** Instant matching, open parcel requests, open journey listings, hard-constraint filtering (prohibited goods, verification, directionality, capacity, detour caps), configurable weighted scoring (`35/25/15/15/10`), multi-parcel stop sequencing & capacity reuse along `Harare → Chegutu → Kadoma → Kwekwe → Gweru → Bulawayo`, and per-trip concurrency locking.
- **Hybrid Pricing, Payments Abstraction & Immutable Ledger:** Configurable pricing rules, traveller counter-offers within bounds, sender price approval, strict 18-state booking lifecycle, payment provider registry (`SANDBOX`, `ECOCASH`, `ONEMONEY`, `INNBUCKS`, `VISA`, `MASTERCARD`, `BANK_TRANSFER`), idempotency keys, HMAC-signed webhooks, immutable ledger entries, hashed Pickup/Delivery OTPs + fallback proof, refunds, and payouts.
- **Real-Time Courier Tracking (inDrive-Style):** Backend Firebase custom-token minting, hardened Firebase RTDB security rules (`infrastructure/firebase/database.rules.json`), Google Routes API v2 ETA/polyline caching, Android foreground-service + background 5s GPS tracker with offline buffering, Customer live map with 9 tracking states & `LIVE/DELAYED/UNSTABLE/UNAVAILABLE` badges, Admin multi-delivery Live Fleet Tracking map, and automatic GPS termination upon delivery completion/cancellation.
- **Business Portal & Admin Console:** Multi-employee 6-role Business RBAC, Bulk CSV parcel upload, expenditure summaries, Admin KPIs, KYC/vehicle/business verification queues, pricing management, financial ledger, and immutable audit logs.
- **Brand Identity:** Official Carry My Parcel ZW logo, Android adaptive/splash icons, iOS app icon, Web/Admin favicons, and PWA manifest icons (`192×192`, `512×512`).

---

## 4. Provisioned Azure Staging Infrastructure (`rg-cmpzw-staging` · `southafricanorth`)

| Resource | Name | SKU / Configuration |
|---|---|---|
| **PostgreSQL Flexible Server** | `psql-cmpzw-staging-quvaqa` | PostgreSQL 16 + PostGIS 3.6, `B_Standard_B1ms`, 32 GB, 7-day backups |
| **Azure Managed Redis** *(replaced retired Azure Cache for Redis)* | `amr-cmpzw-staging-quvaqa` | `Balanced_B0`, TLS port `10000`, `NoCluster`, `NoEviction` (BullMQ-ready) |
| **Azure Container Apps** | `ca-cmpzw-staging-api`, `-web`, `-admin` | 0.5 vCPU / 1 GB each, User-Assigned Managed Identity `id-cmpzw-staging-apps` |
| **Azure Container Registry** | `acrcmpzwstagingquvaqa` | Basic, `AcrPull` via Managed Identity (`cmp-api:staging-v2`, `cmp-web:staging-v2`, `cmp-admin:staging-v2`) |
| **Azure Key Vault** | `kv-cmpzw-stg-quvaqa` | Standard, RBAC enabled, 15 staging secrets stored (zero secrets in Git) |
| **Azure Blob Storage** | `stcmpzwstagingquvaqa` | Standard LRS, TLS 1.2, private containers `cmp-private-docs` & `cmp-public-media` |
| **Observability & Alerts** | `law-cmpzw-staging`, `appi-cmpzw-staging`, `ag-cmpzw-staging-ops` | 30-day logs + App Insights + metric alerts (PostgreSQL CPU/storage, API restarts) |
| **CI/CD OIDC Identity** | `github-actions-cmpzw-cd` (`71f9754b-2ae3-439b-bd4c-40b5a3ed4c4f`) | Passwordless federated OIDC for `Vixionary/carry-my-parcel-zw` (`main`, `staging`, `production`) |

---

## 5. Verification & Test Results

| Verification Suite | Scope | Result |
|---|---|---|
| `prisma validate` & `prisma db push` | 50 tables + PostGIS 3.6 + 4 GIST spatial indexes + tracking partial unique index on Azure PostgreSQL | **PASS** |
| `pnpm build` & `pnpm typecheck` | All 10 monorepo workspaces | **PASS (0 errors)** |
| `@cmp/shared` Unit Tests | Multi-parcel sequencing, capacity reuse, directionality, pricing, 18-state machine, prohibited items, ZW E.164 phone | **PASS (10/10)** |
| `@cmp/mobile` Unit Tests | Store, offline queue, courier GPS tracker accuracy & session guards | **PASS (3/3)** |
| `@cmp/api` Automated E2E Suite | Marketplace 16-step lifecycle, Dual Email/SMS OTP security, Real-time tracking, PostgreSQL restart durability | **PASS (24/24)** |
| **Live Azure Staging 16-Step UAT** | End-to-end Harare–Bulawayo journey & Harare–Gweru parcel (`BKG-ZW-798CD9B6`, score `96.92`, Google Routes `169.44 km`, Firebase `LIVE`, auto-stop `TERMINATED`, earnings `$18.44 USD`) | **PASS (16/16)** |
| **Live Azure Container Hard-Restart Test** | Register user → hard-restart `ca-cmpzw-staging-api--0000002` → login after cold boot | **PASS (`survivedRestart: true`)** |
| **Live Firebase RTDB Security Pen-Test** | Unauth read/write blocked, stranger blocked, sender spoof blocked, replay attack blocked, authorized read/write & admin fleet allowed | **PASS (10/10)** |

---

## 6. External Services Connected vs. Pending

### Connected & Verified Live
- **Microsoft Azure (`southafricanorth`)** — PostgreSQL 16 + PostGIS 3.6, Azure Managed Redis, Container Apps, ACR, Key Vault, Blob Storage, Monitor Alerts, OIDC App Registration.
- **Firebase** — Admin SDK Custom Tokens, US Realtime Database (`carry-my-parcel-zw-default-rtdb.firebaseio.com`), hardened security rules deployed, Web & Mobile client SDKs verified.
- **Google Maps Platform** — Web Maps JavaScript API, Android Maps SDK (baked into EAS APK), Google Routes API v2 (`HTTP 200 OK`).
- **Resend Email** — Valid sending-only API key (`EMAIL_FROM=onboarding@resend.dev` until `carrymyparcel.co.zw` DNS verified).
- **Africa's Talking Zimbabwe SMS** — Live app `carrymyparcelzw` authenticated (`HTTP 200`, initial test balance `USD 0.0768`).
- **Expo EAS** — Linked `@quvaqa/carry-my-parcel-zw`, Expo-managed Android keystore, branded staging APK built.

### Remaining External / Phase 8 Blockers Before Unrestricted Live Launch
1. **Domain Registration & DNS (Section 26):** DNS checks on `carrymyparcel.co.zw`, `carrymyparcel.zw`, `carrymyparcelzw.co.zw`, and `carrymyparcel.africa` all returned `ENOTFOUND` (likely available — confirm & register via a ZISPA-accredited `.co.zw` registrar). Then verify SPF/DKIM in Resend to switch `EMAIL_FROM` to `no-reply@carrymyparcel.co.zw`, and map `carrymyparcel.co.zw`, `app.`, `admin.`, `api.` through Azure Front Door.
2. **GitHub Actions Secrets:** Add `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, and `NEXT_PUBLIC_*` values in GitHub repository settings and configure manual reviewer approval on the `production` environment.
3. **Africa's Talking Sender ID & Balance:** Apply for `CMPZW` alphanumeric sender ID approval and top up SMS wallet.
4. **App Store Submissions:** Enroll in **Google Play Console** (\$25 one-time) and **Apple Developer Program** (\$99/year); test branded staging APK on physical Android devices (including background GPS with screen locked); submit production `.aab` / `.ipa`.
5. **Phase 8 Legal, Regulatory, Insurance & Live Zimbabwe Payments Sign-Off (`docs/EXTERNAL_SERVICES_AND_COMPLIANCE.md`):**
   - POTRAZ courier/postal licensing determination.
   - Zimbabwe Cyber & Data Protection Act compliance & data controller registration.
   - Goods-in-Transit (GIT) insurance coverage.
   - Live merchant onboarding for EcoCash, OneMoney, InnBucks (subject to API availability), and Visa/Mastercard / Paynow ZW with RBZ-compliant settlement (no unauthorized escrow) before flipping `ENABLE_LIVE_PAYMENTS=true`.
   - ZIMRA tax/VAT setup and legal review of published Terms, Privacy, Refund, and Restricted Goods policies.
6. **Production Environment (`rg-cmpzw-production`):** Provision via `infrastructure/terraform/environments/production.tfvars` (`enable_front_door=true`, `GP_Standard_D2s_v3` PostgreSQL with 35-day geo-redundant backups + tested restore drill, HA `Balanced_B1` Managed Redis).

---

## 7. Estimated Recurring Cloud Costs

- **Active Azure Staging (`southafricanorth`, Front Door off):** **~\$55 – \$75 / month USD** (`B_Standard_B1ms` PG ~\$16, `Balanced_B0` Managed Redis ~\$12, ACR Basic ~\$5, 3 Container Apps ~\$20–\$35, Storage/KV/Logs ~\$3–\$5).
- **Controlled Production Pilot (Staging + Production with Front Door WAF, HA Redis, GP PostgreSQL, Maps, ZW SMS, EAS):** **~\$345 – \$904 / month USD**.
- **National Growth Scale (10,000+ parcels/mo):** **~\$1,400 – \$2,800 / month USD** plus payment gateway transaction fees.
