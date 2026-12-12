import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';

const PAGES: Record<
  string,
  { badge: string; title: string; subtitle: string; sections: Array<{ heading: string; body: string }> }
> = {
  'how-it-works': {
    badge: 'Marketplace Workflow',
    title: 'How Carry My Parcel ZW Works',
    subtitle: 'Three discovery mechanisms connecting senders, businesses, and verified travellers.',
    sections: [
      { heading: '1. Publish a Parcel or Journey', body: 'Senders enter pickup/destination cities, parcel dimensions, declared value, and recipient details. Verified travellers publish upcoming trips along routes like Harare → Chegutu → Kadoma → Kwekwe → Gweru → Bulawayo.' },
      { heading: '2. Smart Route-Aware Matching', body: 'Our PostGIS matching engine evaluates directional compatibility, aggregate detour limits, vehicle capacity, timing, and accepted parcel categories to rank the best matches.' },
      { heading: '3. Agree Price & Pay Securely', body: 'Review the platform-calculated price (or accept a traveller counter-offer within configurable bounds) and pay via approved Zimbabwean payment rails (Sandbox in pilot).' },
      { heading: '4. OTP-Verified Pickup & Delivery', body: 'Parcels are never marked picked up or delivered automatically. Senders share a hashed 6-digit Pickup OTP at handoff, and recipients share a separate Delivery OTP upon arrival.' },
    ],
  },
  'send-parcel': {
    badge: 'For Senders',
    title: 'Send Parcels Across Zimbabwe With Confidence',
    subtitle: 'Faster inter-city delivery powered by verified travellers already making the journey.',
    sections: [
      { heading: 'Transparent Hybrid Pricing', body: 'Get an instant price quote calculated from route distance, billable weight, urgency, and detour — with clear minimum and maximum guardrails.' },
      { heading: 'Permitted Categories', body: 'Documents, Clothing, Electronics, Retail products, Household goods, Business supplies, Books, and other approved items.' },
      { heading: 'Live Custody & Tracking', body: 'Track your parcel status from payment through OTP pickup confirmation, route pings, and OTP recipient confirmation.' },
    ],
  },
  'become-traveller': {
    badge: 'For Travellers',
    title: 'Earn Money Along Journeys You Already Make',
    subtitle: 'Turn empty boot or pickup space into reliable income on Zimbabwean highway corridors.',
    sections: [
      { heading: 'Simple Verification', body: 'Submit your Zimbabwe National ID, valid Driving Licence, Vehicle Registration Book, Insurance, and Roadworthiness documents for QuvaQa Compliance approval.' },
      { heading: 'Multi-Parcel Optimization', body: 'Carry multiple parcels on one journey (for example Harare → Chegutu, Harare → Bulawayo, and Kadoma → Gweru). Capacity freed at earlier stops becomes available automatically.' },
      { heading: 'Transparent Earnings & Payouts', body: 'Every completed delivery credits your immutable earnings ledger immediately, ready for payout to EcoCash or bank transfer.' },
    ],
  },
  safety: {
    badge: 'Trust & Safety',
    title: 'Multi-Layer Safety, KYC & Compliance',
    subtitle: 'Designed for real-world Zimbabwean logistics trust.',
    sections: [
      { heading: 'Verified Identities & Vehicles', body: 'No unverified user can publish a journey. Travellers and vehicles are approved by Compliance Administrators with full audit logs.' },
      { heading: 'Prohibited Goods Policy', body: 'Firearms, explosives, flammables, narcotics, illegal wildlife products, counterfeit currency, and dangerous materials are strictly prohibited and automatically screened.' },
      { heading: 'Privacy-First Location Tracking', body: 'Traveller GPS is shared only during active picked-up deliveries with authorized booking participants and stops immediately upon delivery.' },
    ],
  },
  about: {
    badge: 'QuvaQa Industries',
    title: 'About Carry My Parcel ZW',
    subtitle: 'African logistics innovation built by QuvaQa Technologies under QuvaQa Industries.',
    sections: [
      { heading: 'Our Mission', body: 'Unlock affordable, trustworthy peer-to-peer parcel delivery across Zimbabwe starting with the Harare–Bulawayo pilot corridor and expanding regionally across Africa.' },
      { heading: 'Engineering Excellence', body: 'Built as a secure, auditable platform featuring PostGIS route matching, strict 18-state booking governance, hashed OTP custody chains, and an immutable financial ledger.' },
    ],
  },
  contact: {
    badge: 'Support',
    title: 'Contact QuvaQa Pilot Support',
    subtitle: 'Questions about onboarding, business accounts, or active deliveries?',
    sections: [
      { heading: 'Harare Pilot Operations Desk', body: 'Email: support@carrymyparcel.co.zw · Business Partnerships: business@carrymyparcel.co.zw · Compliance & Data Protection: compliance@carrymyparcel.co.zw' },
      { heading: 'In-App Support Tickets & Disputes', body: 'Signed-in users can open support tickets, report safety incidents, or raise booking disputes directly from their workspace.' },
    ],
  },
  faq: {
    badge: 'Frequently Asked Questions',
    title: 'Carry My Parcel ZW FAQs',
    subtitle: 'Answers for senders, travellers, and Zimbabwean businesses.',
    sections: [
      { heading: 'Can one account be both a sender and a traveller?', body: 'Yes! Every Carry My Parcel ZW account supports both Sender and Traveller modes. To publish journeys, simply complete traveller & vehicle verification.' },
      { heading: 'What happens if the recipient cannot receive an SMS OTP?', body: 'Travellers can use the approved Alternative Delivery Confirmation flow with recipient signed name and photo evidence, audited by Operations.' },
      { heading: 'Are live EcoCash/OneMoney/Card payments active right now?', body: 'Sandbox payments are active for pilot testing. Live money movement is enabled only after QuvaQa Industries confirms full POTRAZ, RBZ/aggregator, and insurance sign-off.' },
    ],
  },
  legal: {
    badge: 'Policies & Regulatory Notice',
    title: 'Terms, Privacy, Refunds & Prohibited Goods',
    subtitle: 'Aligned with Zimbabwean Cyber & Data Protection Act and Consumer Protection principles.',
    sections: [
      { heading: 'Regulatory Readiness Notice', body: 'Carry My Parcel ZW is operated by QuvaQa Industries. Unrestricted live parcel operations and live customer money movement are gated pending formal POTRAZ, payment-aggregator settlement, and Goods-in-Transit insurance approvals.' },
      { heading: 'Data Privacy & Retention', body: 'Personal identity documents are stored encrypted in private cloud containers. Active GPS telemetry is retained strictly for delivery verification and dispute resolution.' },
      { heading: 'Refunds & Disputes', body: 'Opening a dispute freezes traveller payout automatically until QuvaQa Support reviews evidence and issues either a refund or payout release.' },
    ],
  },
};

export default async function PublicInfoPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = PAGES[slug] ?? PAGES['how-it-works'];

  return (
    <div>
      <Navbar />
      <main className="container" style={{ maxWidth: 880, paddingTop: 40, paddingBottom: 56 }}>
        <span className="badge badge-emerald">{page.badge}</span>
        <h1 style={{ fontSize: '2.2rem', margin: '10px 0 8px' }}>{page.title}</h1>
        <p style={{ color: 'var(--slate)', fontSize: '1.05rem', marginBottom: 32 }}>{page.subtitle}</p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {page.sections.map((s) => (
            <div key={s.heading} className="card">
              <h2 style={{ margin: '0 0 8px', fontSize: '1.15rem' }}>{s.heading}</h2>
              <p style={{ margin: 0, color: 'var(--slate)', lineHeight: 1.65 }}>{s.body}</p>
            </div>
          ))}
        </div>

        <div style={{ marginTop: 28, display: 'flex', gap: 12 }}>
          <Link href="/app" className="btn btn-primary">Open Marketplace App</Link>
          <Link href="/auth" className="btn btn-outline">Create Free Account</Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
