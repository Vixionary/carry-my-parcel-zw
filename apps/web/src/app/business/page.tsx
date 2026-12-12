'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Building2, Upload, Users, FileSpreadsheet } from 'lucide-react';
import { BusinessRole } from '@cmp/types';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { apiRequest, getAccessToken, ApiClientError } from '@/lib/api';

interface BusinessMembership {
  role: BusinessRole;
  business: {
    id: string;
    name: string;
    city: string;
    billingEmail: string;
    verificationStatus: string;
  };
}

interface ReportSummary {
  businessName: string;
  totalParcels: number;
  totalBookings: number;
  activeDeliveries: number;
  completedDeliveries: number;
  totalExpenditureUsd: number;
}

const SAMPLE_CSV = `title,description,categoryCode,pickupCity,dropoffCity,recipientName,recipientPhone,weightKg,declaredValueUsd
Solar Inverter Kit,5kVA inverter box,ELECTRONICS,Harare,Gweru,Tatenda Moyo,+263772111222,12,450
Wholesale Spare Parts,Alternator & belts,BUSINESS_SUPPLIES,Harare,Bulawayo,Nomsa Ndlovu,+263773222333,9,180`;

export default function BusinessPortalPage() {
  const [memberships, setMemberships] = useState<BusinessMembership[]>([]);
  const [selectedBizId, setSelectedBizId] = useState<string | null>(null);
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<BusinessRole>(BusinessRole.DISPATCH_OFFICER);
  const [bizName, setBizName] = useState('');
  const [bizEmail, setBizEmail] = useState('');
  const [bizPhone, setBizPhone] = useState('');
  const [bizCity, setBizCity] = useState('Harare');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [authed, setAuthed] = useState(false);

  const loadBusinesses = useCallback(async () => {
    if (!getAccessToken()) {
      setAuthed(false);
      return;
    }
    setAuthed(true);
    try {
      const list = await apiRequest<BusinessMembership[]>('/businesses');
      setMemberships(list);
      if (list[0]?.business?.id) {
        const activeId = selectedBizId || list[0].business.id;
        setSelectedBizId(activeId);
        const summary = await apiRequest<ReportSummary>(`/businesses/${activeId}/reports/summary`);
        setReport(summary);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load business portal.');
    }
  }, [selectedBizId]);

  useEffect(() => {
    loadBusinesses();
  }, [loadBusinesses]);

  async function handleCreateBusiness(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/businesses', {
        method: 'POST',
        body: {
          name: bizName,
          billingEmail: bizEmail,
          phone: bizPhone,
          address: `${bizCity} CBD`,
          city: bizCity,
        },
      });
      setNotice('Business account registered! You are assigned the OWNER role.');
      setBizName('');
      await loadBusinesses();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Business creation failed.');
    }
  }

  async function handleBulkImport(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBizId) return;
    setError(null);
    try {
      const res = await apiRequest<{ createdCount: number; rejectedCount: number }>(
        `/businesses/${selectedBizId}/parcels/bulk`,
        {
          method: 'POST',
          body: { csvContent: csvText },
        },
      );
      setNotice(
        `Bulk dispatch processed: ${res.createdCount} parcel(s) created, ${res.rejectedCount} rejected by validation/safety checks.`,
      );
      await loadBusinesses();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Bulk import failed.');
    }
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBizId) return;
    setError(null);
    try {
      const res = await apiRequest<{ invitationToken: string }>(
        `/businesses/${selectedBizId}/invitations`,
        {
          method: 'POST',
          body: { email: inviteEmail, role: inviteRole },
        },
      );
      setNotice(`Invited ${inviteEmail} as ${inviteRole}. Token: ${res.invitationToken}`);
      setInviteEmail('');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Invitation failed.');
    }
  }

  return (
    <div>
      <Navbar />
      <main className="container" style={{ paddingTop: 32, paddingBottom: 48 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
          <div>
            <span className="badge badge-emerald">SMEs · Wholesalers · Retailers · Corporates</span>
            <h1 style={{ margin: '8px 0 4px' }}>Carry My Parcel ZW Business Portal</h1>
            <p style={{ margin: 0, color: 'var(--slate)' }}>
              Multi-employee dispatch with 6-role RBAC, bulk CSV imports, live tracking, and downloadable billing summaries.
            </p>
          </div>
          {!authed && (
            <Link href="/auth" className="btn btn-primary">Sign In to Manage Business</Link>
          )}
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {notice && <div className="alert alert-success">{notice}</div>}

        {report && (
          <div className="grid-4" style={{ marginBottom: 24 }}>
            <div className="card">
              <div style={{ fontSize: '0.82rem', color: 'var(--slate)' }}>Total Business Parcels</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 800 }}>{report.totalParcels}</div>
            </div>
            <div className="card">
              <div style={{ fontSize: '0.82rem', color: 'var(--slate)' }}>Active Deliveries</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--info)' }}>{report.activeDeliveries}</div>
            </div>
            <div className="card">
              <div style={{ fontSize: '0.82rem', color: 'var(--slate)' }}>Completed Deliveries</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--success)' }}>{report.completedDeliveries}</div>
            </div>
            <div className="card">
              <div style={{ fontSize: '0.82rem', color: 'var(--slate)' }}>Total Expenditure</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 800 }}>${report.totalExpenditureUsd.toFixed(2)}</div>
            </div>
          </div>
        )}

        <div className="grid-2" style={{ alignItems: 'start' }}>
          {/* Register Business / Switch */}
          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Building2 size={20} color="#0B6E4F" /> Register a Business Account
            </h2>
            {memberships.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <label className="label">Active Business</label>
                <select
                  className="select"
                  value={selectedBizId || ''}
                  onChange={(e) => setSelectedBizId(e.target.value)}
                >
                  {memberships.map((m) => (
                    <option key={m.business.id} value={m.business.id}>
                      {m.business.name} ({m.role}) — {m.business.verificationStatus}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <form onSubmit={handleCreateBusiness} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input className="input" placeholder="Registered Company Name" value={bizName} onChange={(e) => setBizName(e.target.value)} required />
              <input className="input" type="email" placeholder="Billing Email" value={bizEmail} onChange={(e) => setBizEmail(e.target.value)} required />
              <div className="grid-2" style={{ gap: 10 }}>
                <input className="input" placeholder="ZW Phone (+26377...)" value={bizPhone} onChange={(e) => setBizPhone(e.target.value)} required />
                <input className="input" placeholder="City (Harare)" value={bizCity} onChange={(e) => setBizCity(e.target.value)} required />
              </div>
              <button className="btn btn-primary" disabled={!authed}>Register Business</button>
            </form>

            {selectedBizId && (
              <div style={{ marginTop: 24, borderTop: '1px solid var(--border)', paddingTop: 16 }}>
                <h3 style={{ marginTop: 0, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Users size={17} /> Invite Employee (6-Role RBAC)
                </h3>
                <form onSubmit={handleInvite} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <input className="input" type="email" placeholder="Employee email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required />
                  <select className="select" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as BusinessRole)}>
                    {Object.values(BusinessRole).map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                  <button className="btn btn-outline">Send Role Invitation</button>
                </form>
              </div>
            )}
          </div>

          {/* Bulk CSV Parcel Dispatch */}
          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileSpreadsheet size={20} color="#0B6E4F" /> Bulk CSV Parcel Dispatch
            </h2>
            <p style={{ fontSize: '0.86rem', color: 'var(--slate)' }}>
              Paste CSV rows to dispatch multiple parcels across Zimbabwe in one batch. Every row is
              automatically screened against our Prohibited Goods Policy.
            </p>
            <form onSubmit={handleBulkImport} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <textarea
                className="textarea mono"
                rows={8}
                style={{ fontSize: '0.78rem' }}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
              />
              <button className="btn btn-primary" disabled={!selectedBizId}>
                <Upload size={16} /> Import & Dispatch Batch
              </button>
            </form>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
