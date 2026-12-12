'use client';

import Link from 'next/link';
import { Package, Truck, Building2, ShieldCheck } from 'lucide-react';

export function Navbar() {
  return (
    <header
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 40,
        background: 'rgba(255,255,255,0.95)',
        backdropFilter: 'blur(10px)',
        borderBottom: '1px solid var(--border)',
      }}
    >
      <div
        className="container"
        style={{
          height: 68,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: 'var(--brand-emerald)',
              color: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Package size={20} />
          </span>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.05rem', letterSpacing: '-0.02em' }}>
              Carry My Parcel <span style={{ color: 'var(--brand-emerald)' }}>ZW</span>
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
              Your Journey. Their Delivery.
            </div>
          </div>
        </Link>

        <nav style={{ display: 'flex', alignItems: 'center', gap: 20, fontSize: '0.9rem', fontWeight: 500 }}>
          <Link href="/how-it-works">How It Works</Link>
          <Link href="/send-parcel">Send Parcel</Link>
          <Link href="/become-traveller" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Truck size={15} /> Travellers
          </Link>
          <Link href="/business" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Building2 size={15} /> Business Portal
          </Link>
          <Link href="/safety" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <ShieldCheck size={15} /> Safety
          </Link>
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link href="/auth" className="btn btn-outline" style={{ padding: '8px 14px' }}>
            Sign In
          </Link>
          <Link href="/app" className="btn btn-primary" style={{ padding: '8px 16px' }}>
            Open App
          </Link>
        </div>
      </div>
    </header>
  );
}
