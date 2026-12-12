# External Services, Credentials & Zimbabwe Regulatory Compliance Checklist

## 1. External Services & Credentials Checklist

> **Engineering Policy:** No external credentials are fabricated or committed to source control. Every external provider is implemented behind a clean TypeScript adapter interface with a working **Sandbox / Local Development adapter** so the full platform can be developed, tested, and verified while live merchant/cloud credentials are provisioned.

| Service Category | Recommended Provider(s) | Purpose | Required Credentials / Env Vars | Status |
|---|---|---|---|---|
| **Cloud Hosting** | Microsoft Azure (`southafricanorth` primary; `westeurope` fallback) | Container Apps / App Service, PostgreSQL Flexible, Redis, Blob Storage, Key Vault, Front Door, App Insights | `AZURE_SUBSCRIPTION_ID`, `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` (OIDC in GitHub Actions) | **Awaiting Azure Subscription** |
| **Maps & Routing** | Mapbox Directions & Geocoding API (primary) or Google Maps Platform | Autocomplete, geocoding, road polylines, detour distance/time | `MAPBOX_ACCESS_TOKEN` or `GOOGLE_MAPS_API_KEY` | **Fallback Haversine + ZW Corridor DB active; awaiting live API key** |
| **Zimbabwe Mobile Money — EcoCash** | EcoCash Merchant API / Paynow ZW / Pesepay (approved aggregator) | Customer USD/ZiG mobile money checkout & webhook confirmation | `ECOCASH_MERCHANT_CODE`, `ECOCASH_API_KEY`, `ECOCASH_WEBHOOK_SECRET` (or `PAYNOW_INTEGRATION_ID`, `PAYNOW_INTEGRATION_KEY`) | **Sandbox adapter ready; awaiting merchant onboarding** |
| **Zimbabwe Mobile Money — OneMoney** | NetOne OneMoney Merchant API / approved ZW aggregator | OneMoney checkout & payout | `ONEMONEY_MERCHANT_ID`, `ONEMONEY_API_KEY`, `ONEMONEY_WEBHOOK_SECRET` | **Sandbox adapter ready; awaiting merchant onboarding** |
| **Zimbabwe Mobile Money — InnBucks** | InnBucks Merchant API *(subject to merchant API availability)* | InnBucks payment collection | `INNBUCKS_CLIENT_ID`, `INNBUCKS_CLIENT_SECRET`, `INNBUCKS_WEBHOOK_SECRET` | **Interface ready; confirm direct merchant API availability** |
| **Cards (Visa / Mastercard)** | Paynow / EcoCash Gateway / Stripe (if regional entity) / DPO / Paystack | Tokenized card payments (zero raw PAN storage) | `CARD_GATEWAY_API_KEY`, `CARD_GATEWAY_WEBHOOK_SECRET` | **Sandbox adapter ready; awaiting acquirer approval** |
| **Push Notifications** | Firebase Cloud Messaging (FCM) + Expo Push | Mobile real-time alerts | `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | **Console/DB adapter active; awaiting Firebase service account** |
| **SMS Gateway (ZW)** | Africa's Talking, Twilio, Infobip, or local Zim SMS aggregator (Econet/NetOne/Telecel routing) | Phone verification OTPs, Pickup OTPs, Recipient Delivery OTPs | `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER_ID` | **Console/DB adapter active; awaiting live SMS account** |
| **Email Service** | Azure Communication Services Email, Resend, or Postmark | Invoices, business invitations, receipts, dispute notices | `SMTP_HOST` / `EMAIL_API_KEY`, `EMAIL_FROM` | **Console/DB adapter active; awaiting verified domain** |
| **Object Storage** | Azure Blob Storage (Azurite locally) | KYC IDs, vehicle documents, parcel photos, proof-of-delivery photos | `AZURE_STORAGE_CONNECTION_STRING`, `AZURE_STORAGE_CONTAINER_PRIVATE`, `AZURE_STORAGE_CONTAINER_PUBLIC` | **Local disk/Azurite adapter active; awaiting Azure Blob** |
| **Mobile App Distribution** | Expo EAS, Google Play Console, Apple Developer Program | Staging & Production Android APK/AAB and iOS IPA builds | `EXPO_TOKEN`, Google Play Service Account JSON, Apple App Store Connect API key | **EAS config ready; awaiting store developer accounts** |
| **Domain & DNS** | `.co.zw` Registrar (ZISPA-accredited registrar) + Azure DNS | `carrymyparcel.co.zw`, `app.`, `admin.`, `api.` | Registrar ownership verification & TLS certificates | **Pending domain availability check & registration** |

---

## 2. Legal & Regulatory Compliance Readiness Checklist (Zimbabwe)

> [!CAUTION]
> **Compliance Gate:** Software completion does **NOT** constitute legal authorization to run unrestricted live parcel deliveries or live customer money movement in Zimbabwe. `ENABLE_LIVE_PAYMENTS` and `ENABLE_OPEN_REGISTRATION` must remain controlled until QuvaQa Industries confirms the approvals below with qualified Zimbabwean legal counsel.

### 2.1 Postal & Courier Licensing (POTRAZ)
- [ ] Obtain formal written legal opinion and/or engagement with **POTRAZ** (Postal and Telecommunications Regulatory Authority of Zimbabwe) under the Postal and Telecommunications Act [Chapter 12:05] determining whether:
  - Carry My Parcel ZW requires a **Commercial Courier Licence** as a technology marketplace facilitator, and/or
  - Individual travellers require any carrier permit or fall under private incidental carriage exemptions.
- [ ] Document licence numbers, renewal dates, and reporting obligations in the Admin Compliance registry.

### 2.2 Financial Services, RBZ & Payment Settlement
- [ ] **Do NOT hold unregulated customer escrow funds.** Confirm with the chosen licensed Zimbabwean payment aggregator/bank/mobile-money operator (e.g., EcoCash/Paynow/local acquiring bank) an RBZ-compliant merchant settlement or split-settlement flow.
- [ ] Verify whether holding traveller payout balances requires a trust account arrangement or Payment System Provider partnership under the **National Payment Systems Act [Chapter 24:23]**.
- [ ] Implement AML/KYC checks on travellers receiving payouts (National ID verification, proof of residence, payout account name matching).

### 2.3 Cyber and Data Protection Act [Chapter 12:07]
- [ ] Register QuvaQa Industries / Carry My Parcel ZW as a **Data Controller** with POTRAZ (Data Protection Authority) and appoint a Data Protection Officer (DPO).
- [ ] Enforce explicit user consent for KYC documents, vehicle papers, and active-trip GPS tracking.
- [ ] Document cross-border data transfer safeguards if cloud hosting uses South Africa North or West Europe regions.
- [ ] Support data subject access, correction, and erasure requests (`PATCH /users/profile`, account pseudonymization workflow).

### 2.4 Transport, Road Traffic & Insurance
- [ ] Verify Zimbabwe Road Motor Transportation Act & ZINARA requirements for private vs commercial vehicles carrying compensated parcels.
- [ ] Verify motor insurance policy terms (confirm whether private comprehensive/third-party policies cover goods-in-transit for reward, or procure a platform **Goods-in-Transit (GIT) umbrella policy** for pilot parcels up to a declared-value cap).
- [ ] Require travellers to upload valid Zimbabwe Vehicle Registration Book, ZINARA licence disc, valid Insurance certificate, and (if not owner) signed Owner Authorization letter.

### 2.5 Consumer Protection, Tax & Corporate Governance
- [ ] Confirm QuvaQa Industries company registration (CR14/CR6/Certificate of Incorporation) and **ZIMRA** Tax Clearance (ITF263) + VAT registration threshold compliance (issue compliant tax invoices on platform commission fees).
- [ ] Publish legally reviewed policies accessible on the public website and in-app before onboarding:
  - Terms of Service (Sender Agreement & Traveller Independent Carrier Agreement)
  - Privacy Policy & Data Processing Notice
  - Refund & Cancellation Policy
  - Prohibited & Restricted Goods Policy (aligned with Zimbabwe customs, firearms, narcotics, hazardous materials, and wildlife protection laws)
  - Dispute Resolution & Liability Cap Policy (Consumer Protection Act [Chapter 14:44])
