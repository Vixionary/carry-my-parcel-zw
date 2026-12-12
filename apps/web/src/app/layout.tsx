import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Carry My Parcel ZW — Your Journey. Their Delivery.',
  description:
    'Peer-to-peer route-based parcel delivery marketplace connecting Zimbabwean senders and businesses with verified travellers along Harare–Bulawayo and beyond.',
  manifest: '/manifest.json',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
