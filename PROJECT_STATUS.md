# Carry My Parcel ZW — Project Status

> **Owner:** QuvaQa Industries | **Engineering:** QuvaQa Technologies  
> **Tagline:** Your Journey. Their Delivery.  
> **Repository:** https://github.com/Vixionary/carry-my-parcel-zw  
> **Last Updated:** 2026-12-13  

---

## Completed Phases (Phases 1–7 + Hardening Stages 1–4)
- **Phase 1 — Requirements & Architecture:** Complete (`docs/ARCHITECTURE.md`, `docs/DATABASE_DOCUMENTATION.md`, `docs/API_DOCUMENTATION.md`, `docs/DESIGN_AND_NAVIGATION.md`, `docs/EXTERNAL_SERVICES_AND_COMPLIANCE.md`, `docs/DEPLOYMENT_GUIDE.md`, `docs/TASK_BREAKDOWN.md`, `docs/SECURITY_GUIDE.md`, `docs/OPERATIONS_RUNBOOK.md`, `ENVIRONMENT_VARIABLES.md`, `.env.example`).
- **Phase 2 — Monorepo Foundation, Database & Auth:** Complete (10-workspace pnpm monorepo, 50-table PostgreSQL 16 + PostGIS 3.6 Prisma schema, Dual-Role `SENDER`/`TRAVELLER`/`BOTH` registration, `scrypt`, JWT, refresh token rotation + replay revocation, Admin TOTP MFA, RBAC).
- **Phase 3 — Marketplace Core & Route Matching:** Complete (Vehicles, Traveller KYC, Business 6-role RBAC & Bulk CSV, Zimbabwe corridor hubs, Route-aware weighted matching engine, Multi-parcel stop sequencing & capacity reuse).
- **Phase 4 — Transactions, Pricing, Payments, Ledger & OTP:** Complete (Configurable Hybrid Pricing Engine, Strict 18-state Booking Lifecycle with per-trip lock, Payment Provider Registry with Sandbox + ZW interfaces, HMAC-signed idempotent webhooks, Immutable Ledger, Hashed Pickup/Delivery OTPs + Fallback evidence, Refunds & Payouts).
- **Phase 5 — Applications & Brand Identity:** Complete (`apps/web`, `apps/admin`, `apps/mobile` with official Carry My Parcel ZW logo, Android adaptive/splash icons, iOS icon, Web/Admin favicons, and PWA manifest icons).
- **Dual Email & SMS OTP Registration Upgrade:** Complete & verified live with **Resend** (`EMAIL_PROVIDER=resend`) and **Africa's Talking Live Zimbabwe SMS** (`carrymyparcelzw`).
- **Real-Time Courier Tracking Upgrade:** Complete & verified live with **Firebase Admin + Client RTDB** (hardened security rules deployed & 10/10 penetration tests passed), **Google Maps Web & Android**, and **Google Routes API v2**.
- **Phase 6 & 7 — Testing, Hardening & Live Azure Staging Deployment (`southafricanorth`):**
  - Automated Tests: **37/37 PASS** (`@cmp/shared` 10/10, `@cmp/mobile` 3/3, `@cmp/api` 24/24).
  - Live Azure Staging (`rg-cmpzw-staging`): PostgreSQL 16 + PostGIS 3.6, Azure Managed Redis (`Balanced_B0`), Azure Key Vault (`kv-cmpzw-stg-quvaqa`, 15 secrets), Blob Storage, ACR, 3 Container Apps (`api`, `web`, `admin`), Azure Monitor Alerts (`ag-cmpzw-staging-ops`), and passwordless GitHub Actions Azure OIDC (`github-actions-cmpzw-cd`).
  - **Stage 1 (PostgreSQL Durability):** Verified live Azure Container App hard-restart durability (`survivedRestart: true`) & seeded `SUPER_ADMIN` login.
  - **Stage 2 (Firebase RTDB Hardening):** Deployed `infrastructure/firebase/database.rules.json` & passed **10/10** live unauthorized/replay penetration tests.
  - **Stage 3 (Live 16-Step Azure Staging UAT & OIDC CI/CD):** Passed **16/16** live end-to-end marketplace + GPS tracking steps on Azure; aligned `.github/workflows/deploy.yml`.
  - **Stage 4 (Observability, Domain Check & Handover):** Configured Azure Monitor alerts, checked `carrymyparcel.co.zw` DNS (`ENOTFOUND` — confirm via ZISPA registrar), and updated `docs/HANDOVER_REPORT.md`.
  - **Branded Android Staging APK:** Built & signed via Expo EAS (`BOySHKQpVyW2EZQSNUynkoIouFg3pkTu1CkSEHDgzec.apk`), wired directly to live Azure Staging API + Firebase RTDB + Google Maps.

## Pending (Phase 8–9 — External Accounts, Legal & Production Launch)
- **Physical Device Android QA:** Install the branded APK on an Android handset and run live background GPS + Dual Email/SMS OTP walkthrough.
- **GitHub Repository Secrets:** Add the 3 Azure OIDC IDs + public Google Maps/Firebase values to GitHub Actions settings and set a required reviewer on the `production` environment.
- **Domain Registration & Resend DNS:** Register `carrymyparcel.co.zw` via a ZISPA-accredited registrar, verify SPF/DKIM in Resend (`EMAIL_FROM=no-reply@carrymyparcel.co.zw`), and request Africa's Talking `CMPZW` sender ID approval.
- **App Store Accounts:** Enroll Google Play Console & Apple Developer Program for production `.aab` / `.ipa` store releases.
- **Phase 8 Legal & Regulatory Gate:** Obtain POTRAZ licensing determination, Cyber & Data Protection Act registration, Goods-in-Transit insurance, RBZ-compliant live ZW payment merchant onboarding (EcoCash/OneMoney/InnBucks/Card), and ZIMRA VAT clearance before setting `ENABLE_LIVE_PAYMENTS=true`.
- **Phase 9 Production Provisioning:** Deploy `rg-cmpzw-production` (`production.tfvars`, Azure Front Door WAF, HA Redis, GP PostgreSQL with 35-day backups + restore drill) and launch the controlled Harare–Bulawayo pilot.

## Known Notes
- Legacy `azurerm_redis_cache` is retiring on Azure; Terraform uses Microsoft's official replacement `azurerm_managed_redis` (`Balanced_B0` staging / `Balanced_B1` production with `NoCluster` + `NoEviction` for BullMQ).
- Local `.env` and Firebase service account JSON files are strictly git-ignored and must never be committed.
