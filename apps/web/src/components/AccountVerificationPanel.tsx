'use client';

import { useEffect, useState, useCallback } from 'react';
import { CheckCircle2, AlertTriangle, Mail, Smartphone, RefreshCw, ShieldCheck } from 'lucide-react';
import { OtpChannel, type AccountVerificationStatusDto } from '@cmp/types';
import { apiRequest, ApiClientError } from '@/lib/api';

interface Props {
  onUpdated?: () => void;
}

export function AccountVerificationPanel({ onUpdated }: Props) {
  const [status, setStatus] = useState<AccountVerificationStatusDto | null>(null);
  const [activeChannel, setActiveChannel] = useState<OtpChannel | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [editingContact, setEditingContact] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const data = await apiRequest<AccountVerificationStatusDto>('/auth/verification-status');
      setStatus(data);
      setNewEmail(data.email);
      setNewPhone(data.phoneE164);
    } catch {
      // Ignore if unauthenticated
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [countdown]);

  async function sendOtp(channel: OtpChannel, resend = false) {
    setError(null);
    setNotice(null);
    setDevCode(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ destinationMasked: string; resendCooldownSeconds: number }>(
        resend ? '/auth/otp/resend' : '/auth/otp/send',
        { method: 'POST', body: { channel } },
      );
      setActiveChannel(channel);
      setCountdown(res.resendCooldownSeconds || 60);
      setOtpInput('');
      setNotice(`6-digit code sent to ${res.destinationMasked}. Expires in 5 minutes.`);
      try {
        const dev = await apiRequest<{ code?: string } | null>(`/auth/dev/test-otp?channel=${channel}`);
        setDevCode(dev?.code ?? null);
      } catch {
        setDevCode(null);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to send verification code.');
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!activeChannel) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await apiRequest('/auth/otp/verify', {
        method: 'POST',
        body: { channel: activeChannel, otp: otpInput.trim() },
      });
      setNotice(`${activeChannel === OtpChannel.EMAIL ? 'Email address' : 'Phone number'} verified successfully!`);
      setActiveChannel(null);
      setOtpInput('');
      setDevCode(null);
      await loadStatus();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  }

  async function saveContactChanges(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        changedChannels: OtpChannel[];
        verificationStatus: AccountVerificationStatusDto;
      }>('/auth/contact', {
        method: 'PATCH',
        body: { email: newEmail, phone: newPhone },
      });
      setStatus(res.verificationStatus);
      setEditingContact(false);
      setNotice(
        res.changedChannels.length > 0
          ? `Contact details updated. Please verify your updated ${res.changedChannels.join(' & ')}.`
          : 'No contact changes detected.',
      );
      onUpdated?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not update contact details.');
    } finally {
      setLoading(false);
    }
  }

  if (!status) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 24 }}>
      {/* Verification Reminder Banner until BOTH email and phone are verified */}
      {!status.bothVerified && (
        <div
          className="card"
          style={{
            background: '#FFFBEB',
            borderColor: '#FCD34D',
            padding: 16,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', maxWidth: 680 }}>
            <AlertTriangle size={20} color="#B45309" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong style={{ fontSize: '0.92rem', color: '#92400E' }}>
                Verify both your email address and phone number
              </strong>
              <p style={{ margin: '3px 0 0', fontSize: '0.83rem', color: '#78350F' }}>
                Secure your Carry My Parcel account for faster delivery updates and easy account recovery.
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {!status.emailVerified && (
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: '7px 12px', fontSize: '0.82rem' }}
                disabled={loading}
                onClick={() => sendOtp(OtpChannel.EMAIL)}
              >
                <Mail size={14} /> Verify Email
              </button>
            )}
            {!status.phoneVerified && (
              <button
                type="button"
                className="btn btn-gold"
                style={{ padding: '7px 12px', fontSize: '0.82rem' }}
                disabled={loading}
                onClick={() => sendOtp(OtpChannel.SMS)}
              >
                <Smartphone size={14} /> Verify Phone
              </button>
            )}
          </div>
        </div>
      )}

      {/* Account Verification Status Card */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={20} color="#0B6E4F" />
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Account Verification Status</h2>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className={`badge ${status.accountStatus === 'ACTIVE' ? 'badge-emerald' : 'badge-gold'}`}>
              Account: {status.accountStatus}
            </span>
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: '5px 10px', fontSize: '0.78rem' }}
              onClick={() => setEditingContact((v) => !v)}
            >
              {editingContact ? 'Cancel' : 'Edit Email / Phone'}
            </button>
          </div>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {notice && <div className="alert alert-success">{notice}</div>}

        <div className="grid-2" style={{ gap: 14 }}>
          {/* Email Status */}
          <div style={{ padding: 14, borderRadius: 10, border: '1px solid var(--border)', background: '#F8FAFC' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: '0.92rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Mail size={16} /> Email
              </span>
              {status.emailVerified ? (
                <span className="badge badge-emerald">
                  <CheckCircle2 size={13} /> Verified ✓
                </span>
              ) : (
                <span className="badge badge-gold">Not verified</span>
              )}
            </div>
            <div style={{ fontSize: '0.84rem', color: 'var(--slate)', marginTop: 6 }}>{status.email}</div>
            <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginTop: 4 }}>
              {status.emailVerifiedAt
                ? `Verified on ${new Date(status.emailVerifiedAt).toLocaleString()}`
                : 'Verify to receive receipts, invoices, and recovery links.'}
            </div>
            {!status.emailVerified && (
              <button
                type="button"
                className="btn btn-primary"
                style={{ marginTop: 10, padding: '6px 12px', fontSize: '0.8rem' }}
                disabled={loading}
                onClick={() => sendOtp(OtpChannel.EMAIL)}
              >
                Verify Email Address
              </button>
            )}
          </div>

          {/* Phone Status */}
          <div style={{ padding: 14, borderRadius: 10, border: '1px solid var(--border)', background: '#F8FAFC' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: '0.92rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Smartphone size={16} /> Phone
              </span>
              {status.phoneVerified ? (
                <span className="badge badge-emerald">
                  <CheckCircle2 size={13} /> Verified ✓
                </span>
              ) : (
                <span className="badge badge-gold">Not verified</span>
              )}
            </div>
            <div style={{ fontSize: '0.84rem', color: 'var(--slate)', marginTop: 6 }}>{status.phoneE164}</div>
            <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginTop: 4 }}>
              {status.phoneVerifiedAt
                ? `Verified on ${new Date(status.phoneVerifiedAt).toLocaleString()}`
                : 'Verify for SMS delivery alerts and faster support.'}
            </div>
            {!status.phoneVerified && (
              <button
                type="button"
                className="btn btn-primary"
                style={{ marginTop: 10, padding: '6px 12px', fontSize: '0.8rem' }}
                disabled={loading}
                onClick={() => sendOtp(OtpChannel.SMS)}
              >
                Verify Phone Number
              </button>
            )}
          </div>
        </div>

        {/* Inline OTP verification box */}
        {activeChannel && (
          <form
            onSubmit={verifyOtp}
            style={{
              marginTop: 14,
              padding: 14,
              borderRadius: 10,
              background: '#EFF6FF',
              border: '1px solid #BFDBFE',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <strong style={{ fontSize: '0.88rem' }}>
              Enter 6-digit {activeChannel === OtpChannel.EMAIL ? 'Email' : 'SMS'} OTP
            </strong>
            {devCode && (
              <div style={{ fontSize: '0.8rem', color: '#15803D' }}>
                Dev Sandbox OTP: <strong className="mono">{devCode}</strong>
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                className="input mono"
                style={{ maxWidth: 200 }}
                maxLength={6}
                placeholder="000000"
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                required
              />
              <button className="btn btn-primary" disabled={loading || otpInput.length !== 6}>
                Confirm Code
              </button>
              <button
                type="button"
                className="btn btn-outline"
                disabled={loading || countdown > 0}
                onClick={() => sendOtp(activeChannel, true)}
              >
                <RefreshCw size={14} /> {countdown > 0 ? `Resend in ${countdown}s` : 'Resend'}
              </button>
            </div>
          </form>
        )}

        {/* Edit Email / Phone Contact Form */}
        {editingContact && (
          <form onSubmit={saveContactChanges} style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <div className="grid-2" style={{ gap: 10, marginBottom: 10 }}>
              <div>
                <label className="label">Email Address</label>
                <input className="input" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required />
              </div>
              <div>
                <label className="label">Zimbabwe Phone (+263)</label>
                <input className="input" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} required />
              </div>
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--muted)', margin: '0 0 10px' }}>
              Changing an email or phone number resets its verification status until re-verified with a new OTP.
            </p>
            <button className="btn btn-primary" disabled={loading}>Save Contact Changes</button>
          </form>
        )}
      </div>
    </div>
  );
}
