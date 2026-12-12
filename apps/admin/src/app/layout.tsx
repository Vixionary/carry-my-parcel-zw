import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Carry My Parcel ZW — Administration Console',
  description: 'RBAC & Audit-logged administration console for Carry My Parcel ZW (QuvaQa Industries)',
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
