# Carry My Parcel ZW — Operations & Incident Response Runbook

## 1. Health Checks & Monitoring Endpoints

| Endpoint | Purpose | Expected Healthy Output |
|---|---|---|
| `GET /api/v1/health` | Process liveness | `200 OK` `{ status: "ok", uptimeSeconds }` |
| `GET /api/v1/health/ready` | Dependencies readiness (PostgreSQL + PostGIS + Redis) | `200 OK` `{ status: "ready", database: "up", postgis: "up", redis: "up" }` |

## 2. Alert Thresholds (Azure Monitor / Application Insights)

| Metric | Warning | Critical (Page On-Call) |
|---|---|---|
| API 5xx Error Rate | > 1% over 5 min | > 3% over 5 min |
| API p95 Latency | > 800 ms | > 2,000 ms |
| PostgreSQL CPU / Connections | > 75% | > 90% |
| BullMQ Failed Jobs / DLQ | > 10 jobs/hr | > 50 jobs/hr |
| Payment Webhook Verification Failures | > 3 in 10 min | > 10 in 10 min |
| Auth Brute-Force / MFA Lockouts | > 20 / 5 min | > 100 / 5 min |
| Map Routing Provider Fallback Rate | > 10% | > 50% |

## 3. Incident Response Procedures

### 3.1 Payment Webhook Failure / Reconciliation Drift
1. Inspect `payment_webhooks` table for `processing_status = 'FAILED'` or invalid signatures.
2. Verify provider status page (EcoCash / Paynow / OneMoney / Card gateway) and confirm webhook secret rotation in Azure Key Vault.
3. Never manually mark a booking `PAYMENT_CONFIRMED` without cross-checking the provider settlement console.
4. Re-queue verified webhooks using the provider reference; idempotency keys guarantee zero double-crediting.

### 3.2 Routing Provider Outage (Mapbox / Google Maps)
1. System automatically degrades to `HaversineRoadFallbackProvider` (1.22x Zimbabwe highway road factor + PostGIS corridor waypoints).
2. Matching and pricing remain operational; monitor `routing.fallback_active` logs and verify API key quota/billing.

### 3.3 Suspected Prohibited Item / Safety Incident
1. Traveller triggers `POST /api/v1/incidents` or refuses parcel at pickup.
2. Compliance Admin reviews incident in Admin Dashboard (`/disputes` & `/parcels`).
3. Freeze associated booking and payout; preserve parcel photos, chat logs, and audit trail; escalate to law enforcement if illegal contraband is suspected.

### 3.4 Database Backup & Restoration Verification
- Automated daily backups + Point-in-Time Restore (PITR, 35-day retention) enabled on Azure PostgreSQL Flexible Server.
- **Monthly Restore Drill:** Restore latest production backup into an isolated staging server, verify PostGIS extension (`SELECT PostGIS_Version();`), validate `ledger_entries` balance checksums, and destroy the drill instance.

### 3.5 Deployment Rollback
1. Shift Azure Container Apps traffic 100% back to the previous healthy revision (`az containerapp ingress traffic set ...`).
2. Confirm `/api/v1/health/ready` returns `200 OK`.
3. Only apply forward-fixing database migrations; never run destructive `DROP` scripts during incident recovery.
