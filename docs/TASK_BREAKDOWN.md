# Carry My Parcel ZW — Phased Development Task Breakdown

This document tracks the concrete engineering tasks across Phases 1–10.

## Phase 1 — Requirements & Architecture
- [x] Inspect local development environment & toolchain
- [x] System architecture (`docs/ARCHITECTURE.md`) & Monorepo layout
- [x] Database ERD & table specifications (`docs/DATABASE_DOCUMENTATION.md`)
- [x] REST & WebSocket API specification (`docs/API_DOCUMENTATION.md`)
- [x] Brand design system & navigation map (`docs/DESIGN_AND_NAVIGATION.md`)
- [x] External services, credentials & Zimbabwe regulatory compliance checklist (`docs/EXTERNAL_SERVICES_AND_COMPLIANCE.md`)
- [x] Azure deployment topology & monthly cost estimates (`docs/DEPLOYMENT_GUIDE.md`)
- [x] Security guide, Operations runbook, Environment variables reference

## Phase 2 — Monorepo Foundation, Database & Authentication
- [x] Initialize pnpm workspace, TypeScript base config, linting/formatting
- [x] Create shared packages: `@cmp/types`, `@cmp/shared`, `@cmp/ui`, `@cmp/config`
- [x] Author full Prisma schema (38+ normalized tables + PostGIS geography columns & spatial indexes) + SQL migration + Zimbabwe pilot corridor seed script
- [x] Local `docker-compose.yml` (PostgreSQL 16 + PostGIS, Redis 7, Azurite)
- [x] NestJS modular monolith scaffold with global validation, error filter, Swagger/OpenAPI, Helmet, CORS, Throttler, Idempotency interceptor
- [x] Auth module: Registration, Argon2id/scrypt hashing, JWT access + rotated refresh tokens, session revocation, Phone OTP, Admin TOTP MFA, RBAC guards
- [x] Users, Identity Verification, and Secure File Storage adapter (Azure Blob / Local signed dev storage)

## Phase 3 — Marketplace Core & Route-Matching Engine
- [x] Vehicle management & document upload + verification history
- [x] Business accounts, 6-role RBAC, employee invitations, bulk CSV parcel import
- [x] Locations & Routing service (Mapbox/Google adapter + Zimbabwe corridor hub lookup + Haversine road-factor fallback)
- [x] Journey publishing, intermediate stop sequencing, capacity meter
- [x] Parcel creation, permitted categories, prohibited-items enforcement, photos
- [x] Route-aware Matching Engine (hard constraints + configurable weighted ranking: 35% route, 25% detour, 15% time, 15% capacity, 10% category)
- [x] Multi-parcel stop sequencing & aggregate detour/capacity recalculation

## Phase 4 — Transactions, Pricing, Payments, Ledger & OTP Verification
- [x] Configurable Hybrid Pricing Engine (base, distance, weight, volume, detour, urgency, commission, min/max caps, traveller counter-offers)
- [x] Strict 18-state Booking State Machine + `BookingStatusHistory` + transactional capacity reservation (`SELECT ... FOR UPDATE`)
- [x] Payment Provider Abstraction (`SANDBOX`, `ECOCASH`, `ONEMONEY`, `INNBUCKS`, `CARD`, `BANK_TRANSFER`) with signed idempotent webhooks
- [x] Immutable Financial Ledger (`CUSTOMER_PAYMENT`, `PLATFORM_COMMISSION`, `TRAVELLER_EARNING`, `REFUND`, `PAYOUT`, `ADJUSTMENT`)
- [x] Hashed, short-lived, rate-limited Pickup OTP & Delivery OTP + fallback proof-of-delivery procedure
- [x] Refunds, Traveller Earnings & Payout workflows

## Phase 5 — Applications (Web, Business Portal, Admin Dashboard, Mobile)
- [x] Tracking, Notifications (Push/SMS/Email/In-app templates & preferences), Masked Messaging, Reviews, Disputes, Support Tickets, Incident Reports, Analytics & Admin API modules
- [x] Public website (`apps/web`): Home, How It Works, Send Parcel, Become a Traveller, Business Solutions, Safety, About, Contact, FAQs, Legal Policies
- [x] Sender & Traveller Web Workspace (`apps/web/app`): Full real API integration, dual-mode switcher, parcel wizard, instant matching, booking/payment/OTP/tracking flows, journey publisher, multi-parcel manifest, earnings
- [x] Business Portal (`apps/web/business`): Dashboard, single/bulk CSV dispatch, orders, customers, team RBAC, billing, reports, settings
- [x] Dedicated Admin Dashboard (`apps/admin`): KPIs, KYC/Vehicle/Business approval queues, bookings, payments/ledger, disputes, pricing rules, categories/prohibited items, audit logs
- [x] Unified Android & iOS Mobile App (`apps/mobile`, Expo Router): Auth, Sender tabs, Traveller tabs, OTP handoff, offline-resilient query layer, privacy-compliant GPS tracking permissions, EAS build configs

## Phase 6 — Testing, Hardening & Quality Assurance
- [x] Comprehensive unit tests (Pricing, Route Matching, Multi-Parcel Sequencing & Capacity, Booking State Machine, OTP Security, Commission/Ledger math)
- [x] Integration & Full 16-Step End-to-End Lifecycle test suite + edge cases (concurrent bookings, expired OTP, duplicate webhook, prohibited item, unauthorized admin action, map provider fallback)
- [x] TypeScript typechecks & production builds across all apps and packages

## Phase 7–10 — Infrastructure, CI/CD, Staging & Production Readiness
- [x] Azure Terraform & Bicep Infrastructure-as-Code (`infrastructure/`)
- [x] GitHub Actions CI & Staging/Production CD pipelines (`.github/workflows/`)
- [x] Dockerfiles for API, Web, Admin
- [ ] Live Azure provisioning & staging/prod deployment *(Blocked: requires Azure subscription, domain `.co.zw`, live payment/SMS/Mapbox credentials & legal sign-off)*
- [ ] Store submission & controlled Harare–Bulawayo pilot launch *(Blocked: requires EAS/Play/Apple developer accounts & regulatory approvals)*
