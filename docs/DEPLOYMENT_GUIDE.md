# Carry My Parcel ZW — Deployment Architecture & Cost Estimate

## 1. Azure Cloud Deployment Architecture

### 1.1 Region Selection & Availability Notes
- **Primary Target Region:** **South Africa North (`southafricanorth`, Johannesburg)** — lowest network latency to Harare/Bulawayo (~25–45 ms RTT), optimal for Zimbabwean mobile users and compliance alignment within SADC.
- **Fallback / Secondary Region:** **West Europe (`westeurope`)** — used for geo-redundant backups or if any specific Azure SKU (e.g., certain Azure Container Apps consumption profiles or Azure Managed Redis tiers) hits quota or regional availability limits in `southafricanorth`. Always verify live SKU availability with `az provider show` and `az postgres flexible-server list-skus --location southafricanorth` before running `terraform apply`.

```mermaid
flowchart LR
    DNS["DNS (.co.zw)\ncarrymyparcel.co.zw\napp / admin / api"] --> AFD["Azure Front Door Standard\nTLS 1.3 + WAF + Edge Cache"]
    AFD --> WEB["Azure Container Apps\ncmp-web (Next.js)"]
    AFD --> ADM["Azure Container Apps\ncmp-admin (Next.js)"]
    AFD --> API["Azure Container Apps\ncmp-api (NestJS + WS)"]
    API --> WRK["Azure Container Apps\ncmp-worker (BullMQ)"]
    API & WRK --> PG["Azure Database for PostgreSQL\nFlexible Server 16 + PostGIS"]
    API & WRK --> RDS["Azure Cache for Redis\nBasic/Standard C1"]
    API & WRK --> BLOB["Azure Blob Storage\n(Private KYC + Public Assets)"]
    API & WRK --> KV["Azure Key Vault\n(Managed Identity Secrets)"]
    API & WRK & WEB & ADM --> MON["Azure Monitor +\nApplication Insights"]
```

### 1.2 Environment Topology
| Environment | Purpose | Data & Payments | Scale Profile |
|---|---|---|---|
| **Development** | Local developer machines (`docker compose`) | Seeded Zimbabwe corridor test fixtures + Sandbox payment adapter | Local Docker (PG 16/PostGIS, Redis 7, Azurite) |
| **Staging** | Pre-production QA, pilot UAT, EAS staging mobile builds | Anonymized/test data + Sandbox payment gateways | 1 replica each, Burstable B1ms DB, C0 Redis |
| **Production** | Controlled Zimbabwean pilot → national launch | Real users, approved live payment providers only after legal sign-off | 2+ API replicas (autoscale), General Purpose DB with automated daily backups & PITR (35 days), C1 Redis, Front Door WAF |

---

## 2. Domain Structure & Verification

Target domains (subject to ZISPA `.co.zw` availability and QuvaQa Industries ownership verification):
- `carrymyparcel.co.zw` → Public marketing website (`apps/web`)
- `app.carrymyparcel.co.zw` → Sender, Traveller & Business portal (`apps/web`)
- `admin.carrymyparcel.co.zw` → Administration dashboard (`apps/admin`, IP/MFA hardened)
- `api.carrymyparcel.co.zw` → Backend REST API & WebSockets (`apps/api`)

**If `carrymyparcel.co.zw` is unavailable**, verify and consider alternatives:
- `carrymyparcel.zw`
- `carrymyparcelzw.co.zw`
- `cmpzw.co.zw`
- `carrymyparcel.africa` (aligned with future pan-African expansion)

---

## 3. Infrastructure & External Service Cost Estimates (USD/Month)

> **Note:** Prices are directional Azure list-price estimates for planning (actual billing depends on Azure subscription currency, reserved instances, and real usage). Confirm via the Azure Pricing Calculator before provisioning.

### 3.1 Controlled Pilot Phase (100 Travellers, 300–1,000 Parcels/Month)

| Component | Staging Spec | Production Pilot Spec | Est. Monthly USD (Staging + Prod) |
|---|---|---|---|
| **Azure Container Apps** (API, Worker, Web, Admin) | Scale-to-zero / 0.5 vCPU | Min 1–2 replicas (0.5–1 vCPU each) | \$65 – \$130 |
| **Azure Database for PostgreSQL Flexible Server (PostGIS)** | Burstable B1ms (32 GB) | Burstable B2s / GP D2ds_v4 (64 GB + 35-day backup) | \$75 – \$185 |
| **Azure Cache for Redis** | Basic C0 (250 MB) | Standard C1 (1 GB, HA) | \$40 – \$115 |
| **Azure Blob Storage + Container Registry (ACR Basic)** | LRS 50 GB | GRS/ZRS 100 GB + ACR Basic | \$15 – \$30 |
| **Azure Front Door Standard + Key Vault + DNS** | Shared / Basic | Standard Front Door + TLS + Key Vault | \$40 – \$65 |
| **Azure Monitor & Application Insights** | <5 GB/mo | 10–20 GB/mo logs & telemetry | \$20 – \$45 |
| **Maps & Routing (Mapbox)** | Free tier (<100k req) | Pilot volume (~15k–40k req) | \$0 – \$35 |
| **SMS OTPs (Zimbabwe mobile termination ~\$0.03–\$0.06/SMS)** | Testing | ~3,000 SMS/mo (auth + pickup + delivery OTPs) | \$90 – \$180 |
| **Email & Push (FCM)** | Free | FCM Free + Transactional Email | \$0 – \$20 |
| **Expo EAS Build (Mobile CI)** | Free/Starter | Starter/Production build plan | \$0 – \$99 |
| **Total Estimated Recurring Monthly Cost (Pilot)** | | | **\$345 – \$904 / month** |

### 3.2 National Growth Phase (10,000+ Parcels/Month)
- Azure compute autoscale + PostgreSQL HA General Purpose (4 vCPU) + Redis C2 + SMS/Maps scaling: **~\$1,400 – \$2,800 / month** (excluding payment gateway transaction fees, typically 1.5%–3.5% per checkout depending on EcoCash/Card merchant tier).

---

## 4. Deployment Workflow & Rollback

1. **Provision Infrastructure:** Run `terraform init`, `terraform plan -var-file=environments/staging.tfvars`, review diff, then `terraform apply` inside `infrastructure/terraform/`.
2. **Database Migrations:** Always run `pnpm --filter @cmp/database prisma migrate deploy` against a verified backup snapshot. Never execute destructive schema drops without an expand-and-contract migration plan.
3. **CI/CD Pipeline (`.github/workflows/`):**
   - `ci.yml` runs on every PR/push: lint → typecheck → unit tests → integration tests → build → `pnpm audit` dependency vulnerability scan.
   - `deploy.yml` builds Docker images → pushes to ACR → deploys to Staging → runs `/api/v1/health/ready` smoke check → waits for **manual GitHub Environment approval** → deploys Production → runs post-deploy health checks.
4. **Rollback:** Azure Container Apps retains immutable revisions; roll back instantly via `az containerapp revision set-mode` / traffic shifting to the previous healthy revision while maintaining backward-compatible database migrations.

---

## 5. Mobile App Deployment (Expo EAS)

1. Configure `EXPO_TOKEN`, Android keystore, and Apple Distribution certificates via `eas credentials`.
2. Build staging binaries: `pnpm --filter @cmp/mobile build:staging`.
3. Test on physical Android and iOS devices (including weak 3G/Edge reconnection, GPS permissions, and camera uploads).
4. Build production binaries: `pnpm --filter @cmp/mobile build:production`.
5. Submit via `eas submit` once Google Play Store and Apple App Store listings, privacy declarations (background location disclosure), and QuvaQa Industries DUNS/organization verifications are approved.
