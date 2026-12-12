# Carry My Parcel ZW

**Your Journey. Their Delivery.**  
*Owned by QuvaQa Industries · Engineered by QuvaQa Technologies*

Carry My Parcel ZW is a production-ready, route-based peer-to-peer parcel delivery marketplace built for Zimbabwe and architected for pan-African expansion.

## Pilot Corridor
`Harare → Chegutu → Kadoma → Kwekwe → Gweru → Bulawayo`

## Monorepo Layout
- `apps/api` — NestJS modular monolith (REST `/api/v1`, Swagger `/api/docs`, Socket.IO WebSockets, BullMQ workers, Prisma + PostGIS)
- `apps/web` — Next.js 15 Public Website, Sender/Traveller Workspace & Multi-Employee Business Portal (PWA-ready)
- `apps/admin` — Dedicated Next.js 15 Administration & Compliance Dashboard (RBAC + MFA)
- `apps/mobile` — Unified React Native + Expo Router Android & iOS Mobile App (Sender + Traveller modes)
- `packages/types` — Shared TypeScript enums, DTOs, and booking transition definitions
- `packages/shared` — Route-matching engine, multi-parcel stop sequencer, pricing calculator, prohibited items checker
- `packages/ui` — Brand design system tokens & accessible UI components
- `database/` — PostgreSQL 16 + PostGIS Prisma schema (38+ tables), SQL migrations, seed scripts, Docker Compose
- `infrastructure/` — Microsoft Azure Terraform & Bicep IaC
- `docs/` — Complete architecture, ERD, API, security, compliance, deployment, and operations documentation

## Quick Start (Local Development)

1. **Copy environment template:**
   ```bash
   cp .env.example .env
   ```
2. **Start local PostgreSQL (PostGIS), Redis, and Azurite:**
   ```bash
   pnpm db:up
   ```
3. **Install dependencies:**
   ```bash
   pnpm install
   ```
4. **Generate Prisma client, run migrations, and seed dev Zimbabwe corridor data:**
   ```bash
   pnpm db:generate
   pnpm db:migrate
   pnpm db:seed
   ```
5. **Run applications:**
   ```bash
   pnpm dev:api      # http://localhost:4000 (Swagger at /api/docs)
   pnpm dev:web      # http://localhost:3000 (Public, Sender/Traveller, Business Portal)
   pnpm dev:admin    # http://localhost:3001 (Admin Dashboard)
   pnpm dev:mobile   # Expo Metro bundler for Android & iOS
   ```
6. **Run tests & type checks:**
   ```bash
   pnpm typecheck
   pnpm test
   ```

## Documentation
- [System Architecture](docs/ARCHITECTURE.md)
- [Database Documentation & ERD](docs/DATABASE_DOCUMENTATION.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [Design System & Navigation](docs/DESIGN_AND_NAVIGATION.md)
- [External Services & Regulatory Compliance](docs/EXTERNAL_SERVICES_AND_COMPLIANCE.md)
- [Deployment Architecture & Cost Estimate](docs/DEPLOYMENT_GUIDE.md)
- [Security Guide](docs/SECURITY_GUIDE.md)
- [Operations Runbook](docs/OPERATIONS_RUNBOOK.md)
- [Environment Variables](ENVIRONMENT_VARIABLES.md)
- [Project Status](PROJECT_STATUS.md)
