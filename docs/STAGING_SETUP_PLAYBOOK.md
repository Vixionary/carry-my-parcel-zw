# Carry My Parcel ZW — Step-by-Step Staging & Pilot Setup Playbook

This operational playbook walks QuvaQa Technologies through moving from a verified local build to a live Staging & Controlled Harare–Bulawayo Pilot environment.

---

## Step 1: Initialize Git & Connect GitHub Actions
1. Install Git for Windows (`winget install --id Git.Git -e`).
2. Inside the project folder:
   ```powershell
   git init -b main
   git add .
   git commit -m "feat: initial Carry My Parcel ZW full-stack monorepo"
   git remote add origin https://github.com/quvaqa-technologies/carry-my-parcel-zw.git
   git push -u origin main
   ```
3. Confirm `.github/workflows/ci.yml` passes green on GitHub Actions.

## Step 2: Provision Azure Staging (`southafricanorth`)
1. Install Azure CLI (`winget install Microsoft.AzureCLI`) & Terraform (`winget install Hashicorp.Terraform`).
2. Run `az login` and verify SKU availability:
   ```powershell
   .\infrastructure\scripts\verify-azure-skus.ps1
   ```
3. Run the guided staging deployment:
   ```powershell
   .\infrastructure\scripts\deploy-staging.ps1 -PostgresAdminPassword "<STRONG_PASSWORD>"
   ```
4. Store real staging secrets in the created **Azure Key Vault** (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_HMAC_SECRET`, `DATA_ENCRYPTION_KEY`, `DATABASE_URL`, `REDIS_URL`). Keep `ENABLE_LIVE_PAYMENTS=false`.
5. Run database migrations against staging PostgreSQL:
   ```powershell
   $env:DATABASE_URL="postgresql://cmpadmin:<PASS>@<POSTGRES_FQDN>:5432/carry_my_parcel_zw?sslmode=require"
   pnpm db:migrate
   pnpm db:seed
   ```

## Step 3: Verify & Point `.co.zw` Domains
1. Check `carrymyparcel.co.zw` availability via a ZISPA-accredited registrar (fallbacks: `carrymyparcel.zw`, `carrymyparcelzw.co.zw`, `carrymyparcel.africa`).
2. Create DNS records pointing to **Azure Front Door**:
   - `carrymyparcel.co.zw` → `cmp-web`
   - `app.carrymyparcel.co.zw` → `cmp-web`
   - `admin.carrymyparcel.co.zw` → `cmp-admin`
   - `api.carrymyparcel.co.zw` → `cmp-api`
3. Enable Azure Front Door managed TLS 1.3 certificates and WAF policy.

## Step 4: Connect External Providers (Staging Sandbox → Live)
1. **Maps & Routing:** Add `MAPBOX_ACCESS_TOKEN` (set `ROUTING_PROVIDER=mapbox`). Automatic fallback stays active if Mapbox times out.
2. **Zimbabwe SMS OTPs:** Add Africa's Talking / local Zim SMS aggregator credentials (`SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER_ID=CMPZW`).
3. **Push & Email:** Add Firebase service account credentials for FCM and configure verified SPF/DKIM domain for `no-reply@carrymyparcel.co.zw`.
4. **Payments:** Run full UAT on `SANDBOX` first. Only after **POTRAZ**, **RBZ/aggregator settlement**, and **Goods-in-Transit insurance** sign-off, add EcoCash/OneMoney/Card secrets and flip `ENABLE_LIVE_PAYMENTS=true`.

## Step 5: Build Staging Mobile Apps (Expo EAS)
```powershell
npx eas-cli login
pnpm --filter @cmp/mobile build:staging
```
Distribute the staging Android APK and iOS TestFlight build to pilot drivers along **Harare → Chegutu → Kadoma → Kwekwe → Gweru → Bulawayo**.
