# Carry My Parcel ZW — Environment Variables Reference

Never commit real secrets into `.env` files. Use `.env.example` as a template locally and store Staging/Production secrets in **Azure Key Vault**.

| Variable | Required | Default (Dev) | Description |
|---|---|---|---|
| `NODE_ENV` | Yes | `development` | `development`, `staging`, `production`, or `test` |
| `API_PORT` | Yes | `4000` | NestJS HTTP/WebSocket listening port |
| `API_BASE_URL` | Yes | `http://localhost:4000` | Public API URL |
| `WEB_APP_URL` | Yes | `http://localhost:3000` | Public/Sender/Business web URL |
| `ADMIN_APP_URL` | Yes | `http://localhost:3001` | Admin dashboard URL |
| `CORS_ORIGINS` | Yes | `http://localhost:3000,http://localhost:3001` | Comma-separated allowed origins |
| `DATABASE_URL` | Yes | Local PG URL | PostgreSQL 16 + PostGIS connection string |
| `REDIS_URL` | Yes | `redis://localhost:6379` | Redis connection string for cache/BullMQ/rate-limits |
| `JWT_ACCESS_SECRET` | Yes | Dev placeholder | >=32-byte random secret for JWT access tokens |
| `JWT_REFRESH_SECRET` | Yes | Dev placeholder | >=32-byte random secret for refresh token signing |
| `JWT_ACCESS_EXPIRES_IN` | No | `15m` | Access token lifetime |
| `JWT_REFRESH_EXPIRES_DAYS` | No | `30` | Refresh token lifetime in days |
| `OTP_HMAC_SECRET` | Yes | Dev placeholder | >=32-byte secret for HMAC-SHA256 OTP hashing |
| `DATA_ENCRYPTION_KEY` | Yes | Dev placeholder | 32-byte hex key for AES-256-GCM encryption (MFA secrets, payout details) |
| `ENABLE_LIVE_PAYMENTS` | Yes | `false` | Safety gate: must remain `false` until legal/RBZ/merchant approval |
| `PAYMENT_DEFAULT_CURRENCY` | No | `USD` | Default marketplace currency (`USD` or `ZiG`) |
| `ECOCASH_MERCHANT_CODE` | Live Only | — | EcoCash merchant code |
| `ECOCASH_API_KEY` | Live Only | — | EcoCash API key |
| `ECOCASH_WEBHOOK_SECRET` | Live Only | — | EcoCash webhook HMAC secret |
| `ONEMONEY_MERCHANT_ID` | Live Only | — | OneMoney merchant identifier |
| `ONEMONEY_API_KEY` | Live Only | — | OneMoney API key |
| `ONEMONEY_WEBHOOK_SECRET` | Live Only | — | OneMoney webhook secret |
| `INNBUCKS_CLIENT_ID` | Live Only | — | InnBucks client ID (if merchant API granted) |
| `INNBUCKS_CLIENT_SECRET` | Live Only | — | InnBucks client secret |
| `CARD_GATEWAY_API_KEY` | Live Only | — | Tokenized Visa/Mastercard gateway key |
| `CARD_GATEWAY_WEBHOOK_SECRET` | Live Only | — | Card gateway webhook HMAC secret |
| `SANDBOX_WEBHOOK_SECRET` | Dev/Stage | `sandbox-webhook-secret` | Sandbox payment webhook HMAC secret |
| `ROUTING_PROVIDER` | No | `fallback` | `mapbox`, `google`, or `fallback` |
| `MAPBOX_ACCESS_TOKEN` | Optional | — | Mapbox Directions & Geocoding token |
| `GOOGLE_MAPS_API_KEY` | Optional | — | Google Maps Directions & Places key |
| `GOOGLE_ROUTES_API_KEY` | Tracking | — | Restricted backend Google Routes API v2 key |
| `GPS_HISTORY_RETENTION_DAYS` | No | `90` | Days to retain `delivery_location_history` records |
| `FIREBASE_DATABASE_URL` | Tracking | — | Firebase Realtime Database URL (`https://...-rtdb...`) |
| `NEXT_PUBLIC_GOOGLE_MAPS_WEB_API_KEY` | Web/Admin | — | HTTP-referrer-restricted Google Maps JS API key |
| `NEXT_PUBLIC_FIREBASE_*` | Web/Admin | — | Public Firebase client config (`API_KEY`, `AUTH_DOMAIN`, `DATABASE_URL`, `PROJECT_ID`, `APP_ID`) |
| `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY` | Mobile | — | Package/SHA1-restricted Android Google Maps key |
| `EXPO_PUBLIC_FIREBASE_*` | Mobile | — | Public Firebase client config for mobile RTDB |
| `STORAGE_PROVIDER` | No | `local` | `azure` or `local` |
| `AZURE_STORAGE_CONNECTION_STRING` | Azure Only | — | Azure Blob Storage connection string |
| `AZURE_STORAGE_CONTAINER_PRIVATE` | Azure Only | `cmp-private-docs` | Private container for KYC/vehicle docs |
| `AZURE_STORAGE_CONTAINER_PUBLIC` | Azure Only | `cmp-public-media` | Parcel photo assets container |
| `SMS_PROVIDER` | No | `dev_sandbox` | `africastalking`, `twilio`, or `dev_sandbox` (never fabricates delivery in production) |
| `SMS_USERNAME` | Live Only | — | Africa's Talking username (when using `africastalking`) |
| `SMS_API_KEY` | Live Only | — | SMS gateway API key |
| `SMS_SENDER_ID` | No | `CMPZW` | Approved alphanumeric sender ID |
| `EMAIL_PROVIDER` | No | `dev_sandbox` | `resend`, `smtp`, or `dev_sandbox` (never fabricates delivery in production) |
| `EMAIL_API_KEY` | Live Only | — | Transactional email API key (e.g. Resend) |
| `EMAIL_FROM` | No | `no-reply@carrymyparcel.co.zw` | Verified outbound sender address |
| `FIREBASE_PROJECT_ID` | Push Only | — | FCM project ID |
| `FIREBASE_CLIENT_EMAIL` | Push Only | — | FCM service account email |
| `FIREBASE_PRIVATE_KEY` | Push Only | — | FCM service account private key |
| `NEXT_PUBLIC_API_URL` | Web/Admin | `http://localhost:4000/api/v1` | Client-side API endpoint |
| `NEXT_PUBLIC_WS_URL` | Web/Admin | `http://localhost:4000` | Client-side WebSocket endpoint |
| `EXPO_PUBLIC_API_URL` | Mobile | `http://localhost:4000/api/v1` | Mobile client API endpoint |
