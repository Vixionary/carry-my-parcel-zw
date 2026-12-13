'use client';

import { useCallback, useEffect, useState } from 'react';
import { Shield, Users, Truck, FileText, BarChart3, Scale, Settings, RefreshCw, Radio } from 'lucide-react';
import { VerificationStatus, type PricingRuleConfig } from '@cmp/types';
import { AdminFleetTrackingPanel } from '@/components/AdminFleetTrackingPanel';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

async function adminFetch<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    throw new Error(json?.error?.message || `HTTP ${res.status}`);
  }
  return (json.data ?? json) as T;
}

interface DashboardData {
  users: { total: number; activeSenders: number; activeTravellers: number; pendingTravellerVerifications: number };
  businesses: { total: number; pendingVerification: number };
  vehicles: { total: number; pendingVerification: number };
  marketplace: {
    totalJourneys: number;
    totalParcelRequests: number;
    completedDeliveries: number;
    pendingDeliveries: number;
    cancelledDeliveries: number;
    openDisputes: number;
  };
  financials: { grossPaymentVolumeUsd: number; platformCommissionUsd: number; travellerEarningsUsd: number };
}

export default function AdminDashboardPage() {
  const [token, setToken] = useState<string>('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [activeTab, setActiveTab] = useState<'overview' | 'tracking' | 'verifications' | 'financials' | 'settings' | 'audit'>('overview');

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [verifications, setVerifications] = useState<{
    travellers: Array<{ id: string; firstName: string; lastName: string; email: string; travellerStatus: string }>;
    vehicles: Array<{ id: string; make: string; model: string; registrationNumber: string; verificationStatus: string }>;
    businesses: Array<{ id: string; name: string; city: string; verificationStatus: string }>;
  } | null>(null);
  const [pricingRules, setPricingRules] = useState<PricingRuleConfig[]>([]);
  const [ledger, setLedger] = useState<Array<{ id: string; entryType: string; direction: string; amount: number; description: string; createdAt: string }>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; action: string; entityType: string; entityId?: string; createdAt: string }>>([]);
  const [pilot, setPilot] = useState<{
    corridor: string;
    pilotTargets: Record<string, number>;
    actualMetrics: Record<string, number>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async (authToken: string) => {
    setError(null);
    try {
      const [dash, ver, rules, led, logs, analytics] = await Promise.all([
        adminFetch<DashboardData>('/admin/dashboard', authToken),
        adminFetch<typeof verifications>('/admin/verifications', authToken),
        adminFetch<PricingRuleConfig[]>('/admin/pricing-rules', authToken),
        adminFetch<typeof ledger>('/admin/ledger', authToken),
        adminFetch<typeof auditLogs>('/admin/audit-logs', authToken),
        adminFetch<typeof pilot>('/analytics/pilot', authToken),
      ]);
      setDashboard(dash);
      setVerifications(ver);
      setPricingRules(rules);
      setLedger(led);
      setAuditLogs(logs);
      setPilot(analytics);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin console.');
    }
  }, []);

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? window.sessionStorage.getItem('cmp_admin_token') : null;
    if (saved) {
      setToken(saved);
      loadAll(saved);
    }
  }, [loadAll]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await adminFetch<{ accessToken: string }>('/auth/login', '', {
        method: 'POST',
        body: JSON.stringify({ identifier: email, password, ...(mfaCode ? { mfaCode } : {}) }),
      });
      window.sessionStorage.setItem('cmp_admin_token', res.accessToken);
      setToken(res.accessToken);
      await loadAll(res.accessToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin authentication failed.');
    }
  }

  async function decide(kind: 'travellers' | 'vehicles' | 'businesses', id: string, decision: VerificationStatus) {
    setError(null);
    setNotice(null);
    const path =
      kind === 'travellers'
        ? `/admin/verifications/travellers/${id}/decision`
        : kind === 'vehicles'
          ? `/admin/vehicles/${id}/decision`
          : `/admin/businesses/${id}/decision`;
    try {
      await adminFetch(path, token, {
        method: 'POST',
        body: JSON.stringify({ decision, notes: `Reviewed in Admin Console (${decision})` }),
      });
      setNotice(`Updated ${kind} ${id} -> ${decision} (audit logged).`);
      await loadAll(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  }

  async function savePricingRule(rule: PricingRuleConfig) {
    try {
      await adminFetch('/admin/pricing-rules', token, {
        method: 'PUT',
        body: JSON.stringify(rule),
      });
      setNotice(`Pricing rule "${rule.name}" updated and audit logged.`);
      await loadAll(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save pricing rule.');
    }
  }

  if (!token) {
    return (
      <main style={{ maxWidth: 440, margin: '80px auto', padding: 20 }}>
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <img
              src="/logo.png"
              alt="Carry My Parcel ZW"
              width={48}
              height={48}
              style={{ width: 48, height: 48, borderRadius: 10, objectFit: 'contain' }}
            />
            <div>
              <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Carry My Parcel ZW Admin</h1>
              <div style={{ fontSize: '0.8rem', color: '#64748B' }}>QuvaQa Industries · RBAC + Audit Logged</div>
            </div>
          </div>
          {error && <div style={{ color: '#B91C1C', marginBottom: 12, fontSize: '0.88rem' }}>{error}</div>}
          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input className="input" type="email" placeholder="Admin email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input className="input" type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <input className="input" placeholder="TOTP MFA Code (if enabled)" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} />
            <button className="btn btn-primary">Authenticate Administrator</button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      {/* Sidebar */}
      <aside style={{ width: 240, background: '#0F172A', color: '#E2E8F0', padding: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <img
            src="/logo.png"
            alt="Carry My Parcel ZW"
            width={36}
            height={36}
            style={{ width: 36, height: 36, borderRadius: 8, background: '#fff', padding: 2, objectFit: 'contain' }}
          />
          <div style={{ fontWeight: 800, fontSize: '1.02rem', color: '#fff' }}>
            CMP ZW <span style={{ color: '#E09F3E' }}>ADMIN</span>
          </div>
        </div>
        {[
          { id: 'overview', label: 'Overview & Pilot KPIs', icon: BarChart3 },
          { id: 'tracking', label: 'Live Fleet Tracking', icon: Radio },
          { id: 'verifications', label: 'KYC, Vehicles & Business', icon: Truck },
          { id: 'financials', label: 'Financial Ledger', icon: Scale },
          { id: 'settings', label: 'Pricing & Commission', icon: Settings },
          { id: 'audit', label: 'Immutable Audit Logs', icon: FileText },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id as typeof activeTab)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 12px',
              borderRadius: 8,
              border: 'none',
              cursor: 'pointer',
              background: activeTab === id ? '#0B6E4F' : 'transparent',
              color: '#fff',
              textAlign: 'left',
              fontSize: '0.88rem',
              fontWeight: 600,
            }}
          >
            <Icon size={16} /> {label}
          </button>
        ))}

        <div style={{ marginTop: 'auto' }}>
          <button
            className="btn btn-outline"
            style={{ width: '100%' }}
            onClick={() => {
              window.sessionStorage.removeItem('cmp_admin_token');
              setToken('');
            }}
          >
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main style={{ flex: 1, padding: 28 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Platform Governance Console</h1>
          <button className="btn btn-outline" onClick={() => loadAll(token)}>
            <RefreshCw size={14} style={{ display: 'inline', marginRight: 6 }} /> Refresh
          </button>
        </div>

        {error && <div className="card" style={{ borderColor: '#FCA5A5', color: '#B91C1C', marginBottom: 16 }}>{error}</div>}
        {notice && <div className="card" style={{ borderColor: '#86EFAC', color: '#15803D', marginBottom: 16 }}>{notice}</div>}

        {activeTab === 'overview' && dashboard && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 16 }}>
              <div className="card">
                <div style={{ fontSize: '0.8rem', color: '#64748B' }}><Users size={14} /> Registered Users</div>
                <div style={{ fontSize: '1.8rem', fontWeight: 800 }}>{dashboard.users.total}</div>
                <div style={{ fontSize: '0.78rem', color: '#475569' }}>Verified Travellers: {dashboard.users.activeTravellers}</div>
              </div>
              <div className="card">
                <div style={{ fontSize: '0.8rem', color: '#64748B' }}>Journeys / Parcels</div>
                <div style={{ fontSize: '1.8rem', fontWeight: 800 }}>
                  {dashboard.marketplace.totalJourneys} / {dashboard.marketplace.totalParcelRequests}
                </div>
                <div style={{ fontSize: '0.78rem', color: '#475569' }}>Completed: {dashboard.marketplace.completedDeliveries}</div>
              </div>
              <div className="card">
                <div style={{ fontSize: '0.8rem', color: '#64748B' }}>Gross Volume (USD)</div>
                <div style={{ fontSize: '1.8rem', fontWeight: 800 }}>${dashboard.financials.grossPaymentVolumeUsd.toFixed(2)}</div>
                <div style={{ fontSize: '0.78rem', color: '#0B6E4F' }}>Commission: ${dashboard.financials.platformCommissionUsd.toFixed(2)}</div>
              </div>
              <div className="card">
                <div style={{ fontSize: '0.8rem', color: '#64748B' }}>Pending Compliance / Disputes</div>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#B45309' }}>
                  {dashboard.users.pendingTravellerVerifications + dashboard.vehicles.pendingVerification} / {dashboard.marketplace.openDisputes}
                </div>
              </div>
            </div>

            {pilot && (
              <div className="card">
                <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Pilot Corridor Live Telemetry ({pilot.corridor})</h2>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Metric</th>
                      <th>Actual (Live DB)</th>
                      <th>Pilot Target</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td>Verified Travellers</td><td>{pilot.actualMetrics.verifiedTravellers}</td><td>{pilot.pilotTargets.verifiedTravellers}</td></tr>
                    <tr><td>Parcel Requests</td><td>{pilot.actualMetrics.parcelRequests}</td><td>{pilot.pilotTargets.parcelRequests}</td></tr>
                    <tr><td>Completed Deliveries</td><td>{pilot.actualMetrics.completedDeliveries}</td><td>{pilot.pilotTargets.completedDeliveries}</td></tr>
                    <tr><td>Match Rate (%)</td><td>{pilot.actualMetrics.matchRatePct}%</td><td>≥ {pilot.pilotTargets.matchRatePct}%</td></tr>
                    <tr><td>Delivery Success Rate (%)</td><td>{pilot.actualMetrics.deliverySuccessRatePct}%</td><td>≥ {pilot.pilotTargets.deliverySuccessRatePct}%</td></tr>
                    <tr><td>Dispute Rate (%)</td><td>{pilot.actualMetrics.disputeRatePct}%</td><td>&lt; {pilot.pilotTargets.maxDisputeRatePct}%</td></tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'tracking' && <AdminFleetTrackingPanel token={token} />}

        {activeTab === 'verifications' && verifications && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="card">
              <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Pending Traveller Identity & Licence Verifications</h2>
              {verifications.travellers.length === 0 ? (
                <p style={{ color: '#64748B' }}>No pending traveller KYC requests.</p>
              ) : (
                <table className="table">
                  <thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>
                    {verifications.travellers.map((t) => (
                      <tr key={t.id}>
                        <td>{t.firstName} {t.lastName}</td>
                        <td>{t.email}</td>
                        <td><span className="badge">{t.travellerStatus}</span></td>
                        <td style={{ display: 'flex', gap: 8 }}>
                          <button className="btn btn-primary" onClick={() => decide('travellers', t.id, VerificationStatus.APPROVED)}>Approve</button>
                          <button className="btn btn-danger" onClick={() => decide('travellers', t.id, VerificationStatus.REJECTED)}>Reject</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="card">
              <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Vehicles Registry & Verification Queue</h2>
              <table className="table">
                <thead><tr><th>Vehicle</th><th>Plate</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {verifications.vehicles.map((v) => (
                    <tr key={v.id}>
                      <td>{v.make} {v.model}</td>
                      <td><strong>{v.registrationNumber}</strong></td>
                      <td><span className="badge">{v.verificationStatus}</span></td>
                      <td style={{ display: 'flex', gap: 8 }}>
                        <button className="btn btn-primary" onClick={() => decide('vehicles', v.id, VerificationStatus.APPROVED)}>Approve</button>
                        <button className="btn btn-danger" onClick={() => decide('vehicles', v.id, VerificationStatus.REJECTED)}>Reject</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'financials' && (
          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Immutable Financial Ledger ({ledger.length} entries)</h2>
            <table className="table">
              <thead><tr><th>Timestamp</th><th>Type</th><th>Direction</th><th>Amount (USD)</th><th>Description</th></tr></thead>
              <tbody>
                {ledger.map((e) => (
                  <tr key={e.id}>
                    <td>{new Date(e.createdAt).toLocaleString()}</td>
                    <td><span className="badge">{e.entryType}</span></td>
                    <td>{e.direction}</td>
                    <td><strong>${e.amount.toFixed(2)}</strong></td>
                    <td>{e.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'settings' && pricingRules.length > 0 && (
          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Configurable Pricing & Commission Rules</h2>
            {pricingRules.map((rule) => (
              <div key={rule.id} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Base Fee (USD)</label>
                  <input
                    className="input"
                    type="number"
                    step="0.5"
                    defaultValue={rule.baseFee}
                    onBlur={(e) => savePricingRule({ ...rule, baseFee: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Per Km Rate (USD)</label>
                  <input
                    className="input"
                    type="number"
                    step="0.005"
                    defaultValue={rule.perKmRate}
                    onBlur={(e) => savePricingRule({ ...rule, perKmRate: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Platform Commission Rate (0.15 = 15%)</label>
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    defaultValue={rule.commissionRate}
                    onBlur={(e) => savePricingRule({ ...rule, commissionRate: Number(e.target.value) })}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'audit' && (
          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Immutable Administrative Audit Trail</h2>
            <table className="table">
              <thead><tr><th>Time</th><th>Action</th><th>Entity</th><th>Entity ID</th></tr></thead>
              <tbody>
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td>{new Date(l.createdAt).toLocaleString()}</td>
                    <td><strong>{l.action}</strong></td>
                    <td>{l.entityType}</td>
                    <td>{l.entityId || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
