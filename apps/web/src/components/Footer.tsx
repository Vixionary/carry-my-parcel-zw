import Link from 'next/link';

export function Footer() {
  return (
    <footer style={{ background: '#0F172A', color: '#CBD5E1', marginTop: 64, padding: '48px 0 32px' }}>
      <div className="container">
        <div className="grid-4" style={{ marginBottom: 36 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <img
                src="/logo.png"
                alt="Carry My Parcel ZW logo"
                width={42}
                height={42}
                style={{ width: 42, height: 42, borderRadius: 10, background: '#fff', padding: 2, objectFit: 'contain' }}
              />
              <div style={{ color: '#fff', fontWeight: 800, fontSize: '1.1rem' }}>
                Carry My Parcel ZW
              </div>
            </div>
            <p style={{ fontSize: '0.86rem', lineHeight: 1.6, margin: 0 }}>
              Your Journey. Their Delivery. Peer-to-peer, route-based parcel logistics for Zimbabwe and
              Africa. Owned by <strong>QuvaQa Industries</strong>; engineered by{' '}
              <strong>QuvaQa Technologies</strong>.
            </p>
          </div>
          <div>
            <div style={{ color: '#fff', fontWeight: 700, marginBottom: 10 }}>Marketplace</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.86rem' }}>
              <Link href="/how-it-works">How It Works</Link>
              <Link href="/send-parcel">Send a Parcel</Link>
              <Link href="/become-traveller">Become a Traveller</Link>
              <Link href="/business">Business Solutions</Link>
            </div>
          </div>
          <div>
            <div style={{ color: '#fff', fontWeight: 700, marginBottom: 10 }}>Trust & Compliance</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.86rem' }}>
              <Link href="/safety">Safety & Verification</Link>
              <Link href="/faq">FAQs</Link>
              <Link href="/legal">Terms, Privacy & Prohibited Goods</Link>
              <Link href="/about">About QuvaQa Industries</Link>
            </div>
          </div>
          <div>
            <div style={{ color: '#fff', fontWeight: 700, marginBottom: 10 }}>Pilot Corridor</div>
            <p style={{ fontSize: '0.84rem', lineHeight: 1.6, margin: 0 }}>
              Harare → Chegutu → Kadoma → Kwekwe → Gweru → Bulawayo
            </p>
            <div style={{ marginTop: 12 }}>
              <Link href="/contact" className="btn btn-gold" style={{ padding: '7px 14px', fontSize: '0.82rem' }}>
                Contact Pilot Support
              </Link>
            </div>
          </div>
        </div>
        <div
          style={{
            borderTop: '1px solid #1E293B',
            paddingTop: 20,
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            fontSize: '0.8rem',
            color: '#94A3B8',
          }}
        >
          <span>© {new Date().getFullYear()} QuvaQa Industries (Pvt) Ltd. All rights reserved.</span>
          <span>Live money movement subject to Zimbabwean regulatory, POTRAZ & payment provider approvals.</span>
        </div>
      </div>
    </footer>
  );
}
