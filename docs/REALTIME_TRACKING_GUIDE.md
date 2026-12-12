# Carry My Parcel ZW — Real-Time Courier Tracking Setup & Deployment Guide

This guide documents how to configure **Firebase Realtime Database**, **Google Maps Platform & Routes API**, **PostgreSQL migrations**, and **Android Development Builds** for real-time courier tracking.

---

## 1. Firebase Project & Realtime Database Setup

1. Create a Firebase project (e.g. `carry-my-parcel-zw-staging` and `carry-my-parcel-zw-prod`) in the Firebase Console.
2. Enable **Authentication** (Custom Token sign-in works automatically once Firebase Auth is initialized).
3. Enable **Realtime Database** in a low-latency region (e.g. `europe-west1`). Copy the database URL (`https://<project-id>-default-rtdb.<region>.firebasedatabase.app`).
4. Deploy the production security rules from `infrastructure/firebase/database.rules.json`:
   ```bash
   firebase deploy --only database
   ```
   These rules enforce:
   - Default deny (`".read": false, ".write": false`).
   - Only the assigned courier (`trackingAccess/$deliveryId/courierUid`) with an `ACTIVE` session matching `sessionId` can write to `liveTracking/$deliveryId`, with monotonic `sequence`, non-decreasing `timestamp`, valid coordinates, and `accuracy <= 250m`.
   - Only the assigned courier, authorised customer/sender, or a server-verified administrator (`auth.token.isAdmin === true`) may read live coordinates.
5. Generate a **Service Account JSON** in Firebase Console → Project Settings → Service Accounts. Store `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, and `FIREBASE_DATABASE_URL` in **Azure Key Vault** (never commit or expose to frontend code).
6. Register Web and Mobile client apps in Firebase Console and copy public client config into `NEXT_PUBLIC_FIREBASE_*` and `EXPO_PUBLIC_FIREBASE_*`.

---

## 2. Google Maps Platform & Routes API Configuration

Create **three separate, restricted API keys** in Google Cloud Console:

| Key | Env Variable | Restrictions | Enabled APIs |
|---|---|---|---|
| **Web Key** | `NEXT_PUBLIC_GOOGLE_MAPS_WEB_API_KEY` | HTTP Referrers (`carrymyparcel.co.zw/*`, `app.carrymyparcel.co.zw/*`, `admin.carrymyparcel.co.zw/*`, `localhost:*`) | Maps JavaScript API |
| **Android Key** | `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY` (and `apps/mobile/app.json`) | Android App package `zw.co.carrymyparcel.app` + SHA-1 fingerprint | Maps SDK for Android |
| **Backend Routes Key** | `GOOGLE_ROUTES_API_KEY` | Server IP / Azure Container Apps outbound IP | Routes API (v2) |

**Cost Control:** Routes are cached per delivery and recalculated at most every 60 seconds or when the courier moves >250 m from the last route origin (`shouldRecalculateTrackingRoute`), never on every 5-second GPS tick.

---

## 3. PostgreSQL Migrations & Retention Policy

Run the reversible migration cleanly against PostgreSQL + PostGIS:
```powershell
pnpm --filter @cmp/database prisma:migrate
```
This adds:
- `delivery_tracking_sessions` (with partial unique index `ux_delivery_tracking_sessions_one_active` guaranteeing one active tracking session per delivery)
- `delivery_location_history` (with PostGIS `GIST` spatial index)
- `tracking_sync_outbox` (PostgreSQL ↔ Firebase outbox sync & retry table)
- `metadata JSONB` on existing `tracking_events`

Configure GPS history retention via `GPS_HISTORY_RETENTION_DAYS=90` (default 90 days).

---

## 4. Android Background Location & Expo Development Builds

> **Important:** Expo Go does **not** fully support Android foreground services or background location tasks. Always test background GPS tracking with an **Expo Development Build** on a physical Android device.

1. Replace placeholder `REPLACE_WITH_RESTRICTED_ANDROID_GOOGLE_MAPS_KEY` in `apps/mobile/app.json` via EAS secrets or app config.
2. Build an Android development client:
   ```powershell
   pnpm --filter @cmp/mobile build:staging
   ```
3. Install the APK on a physical Android device and grant **"Allow all the time"** location permission when starting a courier delivery tracking session. A persistent notification (`Carry My Parcel ZW — Live Delivery Tracking`) remains visible while tracking is active and disappears automatically when tracking stops or the delivery completes.
