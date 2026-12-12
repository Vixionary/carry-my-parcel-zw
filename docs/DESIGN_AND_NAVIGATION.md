# Carry My Parcel ZW — Design System & Application Navigation Structure

## 1. Brand Identity (QuvaQa Industries)

**Brand Name:** Carry My Parcel ZW  
**Tagline:** *Your Journey. Their Delivery.*  
**Personality:** Trustworthy, modern Zimbabwean logistics innovation — crisp, high-contrast, mobile-first, resilient on low-bandwidth screens, and immediately legible in bright sunlight for travellers on the road.

### Color Palette
| Token | Hex | Usage |
|---|---|---|
| `--brand-emerald` (Primary) | `#0B6E4F` | Primary CTAs, verified trust badges, active route line |
| `--brand-emerald-dark` | `#074B36` | Hover states, deep navigation accents |
| `--brand-savanna-gold` (Accent) | `#E09F3E` | Earnings highlights, corridor markers, subtle Zimbabwean warmth |
| `--brand-obsidian` (Ink) | `#0F172A` | Primary headings and high-contrast text |
| `--brand-slate` (Body) | `#475569` | Secondary labels and metadata |
| `--surface-canvas` | `#F8FAFC` | App background |
| `--surface-card` | `#FFFFFF` | Elevated cards and forms |
| `--status-success` | `#15803D` | Delivered, verified, payment confirmed |
| `--status-warning` | `#B45309` | Pending verification, payment pending, detour warning |
| `--status-danger` | `#B91C1C` | Prohibited items, disputes, cancellations |
| `--status-info` | `#0369A1` | In transit, matched |

### Typography
- **Display & Headings:** `Plus Jakarta Sans` (700/800) — clean modern geometric legibility.
- **Body & UI:** `Inter` (400/500/600) — crisp numbers (`tabular-nums`) for prices, weights, ETAs, and OTPs.
- **Monospace:** `JetBrains Mono` — tracking codes (`CMP-ZW-XXXXXX`), OTP inputs, ledger references.

### Reusable Component System (`packages/ui`)
- Buttons (`primary`, `secondary`, `outline`, `danger`, `ghost`, with loading spinner)
- Inputs, Selectors, File Dropzones, OTP 6-digit input boxes
- Cards, Metric Stat Tiles, Status Badges (mapped to all 18 booking states)
- Interactive Route Timeline (Harare → Chegutu → Kadoma → Kwekwe → Gweru → Bulawayo)
- Data Tables with pagination, search, sorting, empty states, skeletons, and error banners
- Confirmation Modals & Slide-over Drawers

---

## 2. Application Navigation Architecture

### A. Public Website (`carrymyparcel.co.zw` — `apps/web`)
- `/` — Home (Hero, instant route price estimator, Harare–Bulawayo pilot corridor showcase, trust pillars, dual CTA)
- `/how-it-works` — Step-by-step Sender, Traveller, and OTP handoff walkthrough
- `/send-parcel` — Sender benefits, parcel categories, prohibited items guide, quick start
- `/become-traveller` — Traveller verification checklist, earnings estimator, multi-parcel route example
- `/business` — SME/wholesaler/retailer logistics solutions & bulk CSV dispatch overview
- `/safety` — KYC verification, vehicle checks, OTP custody chain, prohibited goods, dispute resolution
- `/about` — QuvaQa Industries & QuvaQa Technologies mission
- `/contact` — Support channels & Zimbabwe pilot office inquiry form
- `/faq` — Categorized FAQs for senders, travellers, businesses, and payments
- `/legal/terms`, `/legal/privacy`, `/legal/refunds`, `/legal/restricted-goods` — Policies & compliance notices

### B. Sender & Traveller Unified Web Workspace (`app.carrymyparcel.co.zw` — `apps/web`)
Users switch seamlessly between **Sender Mode** and **Traveller Mode** from the top bar using the same account:

**Sender Views:**
- `/app/sender` — Dashboard (active deliveries, pending bookings, quick create)
- `/app/sender/parcels/new` — Guided multi-step Create Parcel flow (locations, recipient, dimensions, category, declaration, photos, instant quote)
- `/app/sender/parcels/[id]` — Parcel detail + Instant Traveller Matches comparison & Booking Request
- `/app/sender/bookings/[id]` — Booking detail, counter-offer acceptance, payment checkout, pickup OTP display, live tracking, rating, dispute
- `/app/sender/history` — Completed & cancelled deliveries
- `/app/messages` — Masked in-app messaging
- `/app/profile` — Profile, phone verification, notifications, security

**Traveller Views:**
- `/app/traveller` — Dashboard (verification gate banner, upcoming trips, pending offers, earnings summary)
- `/app/traveller/verification` — Identity, driving licence & vehicle onboarding + document uploads
- `/app/traveller/journeys/new` — Publish Journey (origin, destination, intermediate stops, departure, available kg/volume, accepted categories)
- `/app/traveller/journeys` — My Journeys & active stop sequence manager
- `/app/traveller/journeys/[id]` — Stop-by-stop manifest, compatible parcel offers, capacity meter, pickup/delivery OTP entry, GPS share toggle
- `/app/traveller/earnings` — Earnings ledger & payout requests
- `/app/traveller/ratings` — Received reviews & performance metrics

### C. Business Portal (`apps/web/business`)
Protected by Business Member RBAC (`OWNER`, `ADMIN`, `OPERATIONS_MANAGER`, `DISPATCH_OFFICER`, `FINANCE_OFFICER`, `READ_ONLY`):
- `/business` — Overview KPIs & active dispatches
- `/business/create` — Single business parcel dispatch
- `/business/bulk` — CSV/spreadsheet template download, upload, validation preview, and batch dispatch
- `/business/orders` — Filterable orders & live tracking dashboard
- `/business/customers` — Saved recipients directory
- `/business/team` — Employee invitations & role assignments
- `/business/billing` — Monthly expenditure summary, invoices & payment history
- `/business/reports` — Delivery success & spend analytics
- `/business/settings` — Business profile, verification docs, API key readiness

### D. Administrative Dashboard (`admin.carrymyparcel.co.zw` — `apps/admin`)
Protected by Admin RBAC + MFA:
- `/` — Executive Overview (users, active senders/travellers, businesses, journeys, parcels, revenue, commission, disputes, pilot corridor health)
- `/users` — User directory, suspension/reinstatement
- `/travellers` — Traveller KYC verification queue (ID + Driving Licence)
- `/vehicles` — Vehicle & document verification queue (reg book, insurance, roadworthiness)
- `/businesses` — Business verification queue
- `/parcels` — Parcel monitoring & category/prohibited items manager
- `/journeys` — Live & scheduled journey monitoring
- `/bookings` — Booking lifecycle oversight & intervention
- `/payments` — Payments, webhooks, refunds, payouts & immutable ledger viewer
- `/disputes` — Dispute resolution & incident reports
- `/support` — Support ticket triage
- `/analytics` — Pilot corridor metrics & financial reports
- `/settings` — Pricing rules, commissions, matching weights, platform flags, audit logs

### E. Unified Mobile App (Android & iOS — `apps/mobile`, Expo Router)
- **Auth Stack:** Welcome → Login / Register → Phone OTP Verification
- **Mode Switcher:** One tap in header toggles between **Sender** and **Traveller** tab bars
- **Sender Tabs:** Home, Send Parcel, Track, Messages, Profile
- **Traveller Tabs:** Home, Trips (Publish & Manage Stops), Offers (Accept/Counter-Offer), Scan/OTP Handoff, Earnings & Vehicles
