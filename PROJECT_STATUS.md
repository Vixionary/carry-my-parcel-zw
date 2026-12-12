# Carry My Parcel ZW — Project Status

> **Owner:** QuvaQa Industries | **Engineering:** QuvaQa Technologies  
> **Tagline:** Your Journey. Their Delivery.  
> **Last Updated:** 2026-12-12

---

## Completed Tasks
- **Phase 1 — Requirements & Architecture:** Complete (`docs/ARCHITECTURE.md`, `docs/DATABASE_DOCUMENTATION.md`, `docs/API_DOCUMENTATION.md`, `docs/DESIGN_AND_NAVIGATION.md`, `docs/EXTERNAL_SERVICES_AND_COMPLIANCE.md`, `docs/DEPLOYMENT_GUIDE.md`, `docs/TASK_BREAKDOWN.md`, `docs/SECURITY_GUIDE.md`, `docs/OPERATIONS_RUNBOOK.md`, `ENVIRONMENT_VARIABLES.md`, `.env.example`).
- **Phase 2 — Monorepo Foundation, Database & Auth:** Complete (pnpm 10-workspace monorepo, `@cmp/types`, `@cmp/shared`, `@cmp/ui`, `@cmp/config`, 46-table Prisma PostgreSQL + PostGIS schema validated & client generated, Docker Compose stack, NestJS security/auth with scrypt, JWT, refresh token rotation + replay detection, Phone OTP, Admin TOTP MFA, RBAC).
- **Phase 3 — Marketplace Core & Route Matching:** Complete (Vehicles, Traveller KYC, Business 6-role RBAC & Bulk CSV, Zimbabwe corridor locations + Mapbox/Google/Fallback routing, Journey publishing, Parcel creation + Prohibited items screening, Route-aware weighted matching engine, Multi-parcel stop sequencing & capacity reuse).
- **Phase 4 — Transactions, Pricing, Payments, Ledger & OTP:** Complete (Configurable Hybrid Pricing Engine, Strict 18-state Booking Lifecycle with per-trip concurrency lock, Payment Provider Registry with Sandbox + ZW interfaces, HMAC-signed idempotent webhooks, Immutable Financial Ledger, Hashed Pickup/Delivery OTPs + Fallback evidence, Refunds & Payouts).
- **Phase 5 — Applications:** Complete (`apps/web` Public Site + Dual-Mode Sender/Traveller Workspace + Business Portal PWA; `apps/admin` Dedicated RBAC Administration Console; `apps/mobile` Unified React Native + Expo Router Android/iOS app with EAS configs).
- **Phase 6 — Testing & Verification:** Complete (`prisma validate` PASS, `pnpm build` PASS across all 10 workspaces, `pnpm typecheck` PASS across all 10 workspaces, `@cmp/shared` 10/10 unit tests PASS, `@cmp/api` 11/11 full 16-step E2E & edge-case tests PASS).
- **Phase 7 — Infrastructure-as-Code & CI/CD:** Complete (Azure Terraform & Bicep IaC, Staging/Prod tfvars, Dockerfiles, GitHub Actions CI & Staging/Production CD with manual approval gate, `docs/HANDOVER_REPORT.md`).
- **Dual Email & SMS OTP Registration Upgrade:** Complete (`email_verified_at`, `phone_verified_at`, `account_status`, `account_otp_codes` Prisma schema + SQL migration; `OtpService`, `EmailVerificationService`, `SmsVerificationService`, `RegistrationService`, `AccountVerificationService`; swappable Email & SMS provider adapters with zero OTP leakage in responses/logs; Web & Mobile dual-channel registration, 60s resend countdown, 5-min expiry, second-contact recommendation screen, and Account Verification Status dashboard; 18-scenario automated E2E suite).
- **Real-Time Courier Tracking Upgrade:** Complete (Reversible PostgreSQL migration adding `delivery_tracking_sessions` with single-active-session unique index, `delivery_location_history`, `tracking_sync_outbox`; `infrastructure/firebase/database.rules.json`; `FirebaseRealtimeService` custom token minting & `TrackingOutboxService`; `/auth/firebase-token` & `/deliveries/:id/tracking/*` & `/admin/tracking/active` endpoints with auto-stop on delivery completion/cancellation; Mobile foreground/background 5s GPS tracker with offline queue flush; Customer inDrive-style live Google Maps tracking UI with 9 states & `LIVE/DELAYED/UNSTABLE/UNAVAILABLE` badges; Admin multi-delivery live fleet tracking tab with filters & stale GPS alerts; full automated tracking test suite).

## Current / Pending Tasks (Awaiting External Credentials & Approvals)
- **Azure Staging (`southafricanorth`) — LIVE & HEALTH-CHECKED:**
  - **Public Web / Sender / Business Portal:** `https://ca-cmpzw-staging-web.bluesmoke-c7b44698.southafricanorth.azurecontainerapps.io` (`HTTP 200`)
  - **Admin Console:** `https://ca-cmpzw-staging-admin.bluesmoke-c7b44698.southafricanorth.azurecontainerapps.io` (`HTTP 200`)
  - **Backend API & Swagger:** `https://ca-cmpzw-staging-api.bluesmoke-c7b44698.southafricanorth.azurecontainerapps.io/api/v1` & `/api/docs` (`HTTP 200`, `dataStore: prisma`, PostgreSQL 16 + PostGIS connected, Azure Managed Redis `Balanced_B0` connected, 15 secrets in Azure Key Vault `kv-cmpzw-stg-quvaqa`, `ENABLE_LIVE_PAYMENTS=false`)
- **Live Cloud Providers Verified:** Firebase Admin SDK + US RTDB + Web/Mobile client SDKs, Google Maps Web + Google Routes API v2, Resend Transactional Email (`EMAIL_PROVIDER=resend`), Africa's Talking Live Zimbabwe SMS (`carrymyparcelzw`).
- **GitHub & Expo EAS (Connected):** Monorepo pushed to `https://github.com/Vixionary/carry-my-parcel-zw`; Expo EAS project `@quvaqa/carry-my-parcel-zw` linked with Android Google Maps + Firebase RTDB keys synced and signed staging Android APK built.
- **Custom `.co.zw` Domains & Production Provisioning:** Confirm `carrymyparcel.co.zw` availability via ZISPA registrar, enable Azure Front Door (`enable_front_door=true`), and run production deployment after Phase 8 sign-off.
- **Mobile Store Releases:** Rebuild staging APK pointing to the live Azure Staging API URL (with Firebase RTDB keys baked in) for physical device testing, then supply Google Play Console & Apple Developer accounts for production store submissions.
- **Legal & Regulatory Sign-Off (Phase 8 Gate):** Confirm POTRAZ courier licensing determination, Cyber & Data Protection Act registration, RBZ-compliant payment settlement, Goods-in-Transit insurance, and ZIMRA VAT clearance before setting `ENABLE_LIVE_PAYMENTS=true`.

## Known Issues / Notes
- Next.js `output: 'standalone'` is gated behind `NEXT_OUTPUT_STANDALONE=true` (enabled inside Linux Dockerfiles) to prevent Windows non-admin symlink EPERM errors during local development builds.
- Local `.env` and Firebase Admin SDK JSON keys are strictly git-ignored and must never be committed.
