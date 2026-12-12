'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, MapPin, ShieldCheck, Truck, Package, Building2 } from 'lucide-react';
import { ZIMBABWE_HUBS, calculateSuggestedPrice, estimateRoadDistanceKm } from '@cmp/shared';
import { UrgencyLevel, type PriceBreakdown } from '@cmp/types';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { CorridorMap } from '@/components/CorridorMap';
import { apiRequest } from '@/lib/api';

const PILOT_STOPS = ZIMBABWE_HUBS.filter((h) => h.isPilotCorridor).sort(
  (a, b) => (a.corridorOrder ?? 0) - (b.corridorOrder ?? 0),
);

export default function HomePage() {
  const [originCode, setOriginCode] = useState('HRE');
  const [destCode, setDestCode] = useState('BYO');
  const [weightKg, setWeightKg] = useState(5);
  const [urgency, setUrgency] = useState<UrgencyLevel>(UrgencyLevel.STANDARD);
  const [quote, setQuote] = useState<PriceBreakdown | null>(null);
  const [quoteSource, setQuoteSource] = useState<'api' | 'local' | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);

  async function handleEstimate(e: React.FormEvent) {
    e.preventDefault();
    const pickup = ZIMBABWE_HUBS.find((h) => h.code === originCode)!;
    const dropoff = ZIMBABWE_HUBS.find((h) => h.code === destCode)!;
    setLoadingQuote(true);
    try {
      const res = await apiRequest<{ breakdown: PriceBreakdown }>('/pricing/quote', {
        method: 'POST',
        auth: false,
        body: {
          pickup,
          dropoff,
          weightKg,
          lengthCm: 35,
          widthCm: 25,
          heightCm: 20,
          urgency,
        },
      });
      setQuote(res.breakdown);
      setQuoteSource('api');
    } catch {
      const dist = estimateRoadDistanceKm(pickup, dropoff);
      setQuote(
        calculateSuggestedPrice({
          distanceKm: dist,
          weightKg,
          lengthCm: 35,
          widthCm: 25,
          heightCm: 20,
          urgency,
        }),
      );
      setQuoteSource('local');
    } finally {
      setLoadingQuote(false);
    }
  }

  return (
    <div>
      <Navbar />

      {/* Hero Section */}
      <section
        style={{
          background: 'linear-gradient(135deg, #074B36 0%, #0B6E4F 55%, #0F172A 100%)',
          color: '#fff',
          padding: '64px 0 72px',
        }}
      >
        <div className="container grid-2" style={{ alignItems: 'center', gap: 36 }}>
          <div>
            <span className="badge badge-gold" style={{ marginBottom: 16 }}>
              Zimbabwe Pilot Corridor · Harare ↔ Bulawayo
            </span>
            <h1 style={{ fontSize: '2.75rem', lineHeight: 1.12, margin: '0 0 16px', fontWeight: 800 }}>
              Your Journey. <span style={{ color: '#F3C677' }}>Their Delivery.</span>
            </h1>
            <p style={{ fontSize: '1.08rem', lineHeight: 1.65, color: '#E2E8F0', margin: '0 0 28px' }}>
              Connect with verified Zimbabwean travellers already driving your route. Send parcels
              faster and more affordably across Harare, Chegutu, Kadoma, Kwekwe, Gweru and Bulawayo —
              protected by KYC verification, OTP handoffs, and live tracking.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <Link href="/app" className="btn btn-gold">
                Send a Parcel <ArrowRight size={17} />
              </Link>
              <Link href="/app?mode=traveller" className="btn btn-outline">
                Publish a Journey
              </Link>
              <Link href="/business" className="btn btn-outline" style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.28)' }}>
                Business Portal
              </Link>
            </div>
          </div>

          {/* Interactive Live Price Estimator */}
          <div className="card" style={{ color: 'var(--ink)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: '1.18rem' }}>Instant Route Price Estimator</h2>
              <span className="badge badge-emerald">USD / ZiG Ready</span>
            </div>
            <form onSubmit={handleEstimate} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="grid-2" style={{ gap: 12 }}>
                <div>
                  <label className="label">Pickup City</label>
                  <select className="select" value={originCode} onChange={(e) => setOriginCode(e.target.value)}>
                    {ZIMBABWE_HUBS.map((h) => (
                      <option key={h.code} value={h.code}>
                        {h.city} ({h.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Destination City</label>
                  <select className="select" value={destCode} onChange={(e) => setDestCode(e.target.value)}>
                    {ZIMBABWE_HUBS.map((h) => (
                      <option key={h.code} value={h.code}>
                        {h.city} ({h.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid-2" style={{ gap: 12 }}>
                <div>
                  <label className="label">Parcel Weight (kg)</label>
                  <input
                    className="input"
                    type="number"
                    min={0.5}
                    max={250}
                    step={0.5}
                    value={weightKg}
                    onChange={(e) => setWeightKg(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="label">Delivery Urgency</label>
                  <select
                    className="select"
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as UrgencyLevel)}
                  >
                    <option value={UrgencyLevel.STANDARD}>Standard</option>
                    <option value={UrgencyLevel.EXPRESS}>Express (+25%)</option>
                    <option value={UrgencyLevel.SAME_DAY}>Same Day (+45%)</option>
                  </select>
                </div>
              </div>

              <button type="submit" className="btn btn-primary" disabled={loadingQuote || originCode === destCode}>
                {loadingQuote ? 'Calculating...' : 'Calculate Suggested Price'}
              </button>
            </form>

            {quote && (
              <div
                style={{
                  marginTop: 16,
                  padding: 14,
                  borderRadius: 10,
                  background: 'var(--brand-emerald-soft)',
                  border: '1px solid #B7E4D3',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--brand-emerald-dark)' }}>
                    Suggested Marketplace Price
                  </span>
                  <strong style={{ fontSize: '1.5rem', color: 'var(--brand-emerald-dark)' }}>
                    ${quote.suggestedTotal.toFixed(2)} {quote.currency}
                  </strong>
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--slate)', marginTop: 6 }}>
                  Negotiable band: ${quote.minAllowedOffer.toFixed(2)} – ${quote.maxAllowedOffer.toFixed(2)} ·
                  Traveller earns ${quote.travellerNetPayout.toFixed(2)} · Calculated via{' '}
                  {quoteSource === 'api' ? 'Live Pricing API' : 'Shared Pricing Engine'}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Pilot Corridor Strip */}
      <section className="container" style={{ marginTop: 48 }}>
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
            <div>
              <h2 style={{ margin: '0 0 4px', fontSize: '1.3rem' }}>A5 Multi-Stop Pilot Corridor</h2>
              <p style={{ margin: 0, color: 'var(--slate)', fontSize: '0.92rem' }}>
                One verified journey carries multiple parcels with automatic stop sequencing and freed capacity reuse.
              </p>
            </div>
            <Link href="/app" className="btn btn-outline">Browse Active Journeys</Link>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 18 }}>
            {PILOT_STOPS.map((stop, idx) => (
              <div key={stop.code} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className="badge badge-emerald" style={{ padding: '8px 14px', fontSize: '0.86rem' }}>
                  <MapPin size={14} /> {stop.city}
                </span>
                {idx < PILOT_STOPS.length - 1 && <span style={{ color: 'var(--muted)', fontWeight: 700 }}>→</span>}
              </div>
            ))}
          </div>
          <CorridorMap
            originCode={originCode}
            destinationCode={destCode}
            onSelectCity={(code) => setDestCode(code)}
          />
        </div>
      </section>

      {/* Three Pillars */}
      <section className="container" style={{ marginTop: 40 }}>
        <div className="grid-3">
          <div className="card">
            <Package size={26} color="#0B6E4F" />
            <h3 style={{ margin: '12px 0 8px' }}>For Individuals & Senders</h3>
            <p style={{ color: 'var(--slate)', fontSize: '0.92rem', lineHeight: 1.6 }}>
              Post parcel details, compare verified travellers already on your route, pay via EcoCash,
              OneMoney, or Card (sandbox in pilot), and verify handoff with secure 6-digit OTPs.
            </p>
            <Link href="/send-parcel" style={{ color: 'var(--brand-emerald)', fontWeight: 600, fontSize: '0.9rem' }}>
              Learn how sending works →
            </Link>
          </div>
          <div className="card">
            <Truck size={26} color="#0B6E4F" />
            <h3 style={{ margin: '12px 0 8px' }}>For Verified Travellers</h3>
            <p style={{ color: 'var(--slate)', fontSize: '0.92rem', lineHeight: 1.6 }}>
              Offset fuel and tollgate costs on trips you are already making. Verify your ID, licence,
              and vehicle, publish spare boot space, accept compatible parcels, and track earnings.
            </p>
            <Link href="/become-traveller" style={{ color: 'var(--brand-emerald)', fontWeight: 600, fontSize: '0.9rem' }}>
              Start traveller onboarding →
            </Link>
          </div>
          <div className="card">
            <Building2 size={26} color="#0B6E4F" />
            <h3 style={{ margin: '12px 0 8px' }}>For Zimbabwean Businesses</h3>
            <p style={{ color: 'var(--slate)', fontSize: '0.92rem', lineHeight: 1.6 }}>
              Manage multiple employees with 6 role permissions, upload bulk CSV dispatches, track
              inter-city deliveries live, and download monthly expenditure & invoice reports.
            </p>
            <Link href="/business" style={{ color: 'var(--brand-emerald)', fontWeight: 600, fontSize: '0.9rem' }}>
              Open Business Portal →
            </Link>
          </div>
        </div>
      </section>

      {/* Trust Bar */}
      <section className="container" style={{ marginTop: 40 }}>
        <div className="card" style={{ background: '#F0FDF4', borderColor: '#BBF7D0' }}>
          <h3 style={{ margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={22} color="#0B6E4F" /> Built for Trust & Zimbabwean Safety
          </h3>
          <div className="grid-4">
            {[
              'National ID, Driving Licence & Vehicle Document Verification',
              'Hashed Single-Use Pickup & Recipient Delivery OTPs',
              'Strict Prohibited Goods Screening & Parcel Declarations',
              'Privacy-Scoped Live Tracking & Immutable Financial Ledger',
            ].map((item) => (
              <div key={item} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '0.88rem' }}>
                <CheckCircle2 size={18} color="#15803D" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
