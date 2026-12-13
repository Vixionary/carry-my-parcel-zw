'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Package, Truck, Layers, Mail, Smartphone, CheckCircle2, ShieldCheck, RefreshCw } from 'lucide-react';
import { OtpChannel, type AccountIntent } from '@cmp/types';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { apiRequest, setAuthTokens, ApiClientError } from '@/lib/api';

type AuthFlowStep = 'form' | 'choose_channel' | 'enter_otp' | 'success_recommend';

const ROLE_OPTIONS: Array<{
  value: AccountIntent;
  title: string;
  desc: string;
  icon: typeof Package;
}> = [
  { value: 'SENDER', title: 'Sender', desc: 'Send parcels along verified Zimbabwe routes', icon: Package },
  { value: 'TRAVELLER', title: 'Traveller', desc: 'Verify vehicle, publish trips & earn money', icon: Truck },
  { value: 'BOTH', title: 'Both', desc: 'Send & carry parcels from one account', icon: Layers },
];

export default function AuthPage() {
  const router = useRouter();
  const [tab, setTab] = useState<'login' | 'register'>('register');
  const [step, setStep] = useState<AuthFlowStep>('form');

  // Login / Register fields
  const [identifier, setIdentifier] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [accountIntent, setAccountIntent] = useState<AccountIntent>('SENDER');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);

  // Dual OTP state
  const [activeChannel, setActiveChannel] = useState<OtpChannel>(OtpChannel.EMAIL);
  const [maskedTarget, setMaskedTarget] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [emailVerified, setEmailVerified] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [devTestOtp, setDevTestOtp] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const dashboardTarget = accountIntent === 'TRAVELLER' ? '/app?mode=traveller' : '/app';

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  async function fetchDevSandboxOtp(channel: OtpChannel) {
    try {
      const res = await apiRequest<{ code?: string } | null>(`/auth/dev/test-otp?channel=${channel}`);
      setDevTestOtp(res?.code ?? null);
    } catch {
      setDevTestOtp(null);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        accessToken?: string;
        refreshToken?: string;
        user?: { accountIntent?: AccountIntent };
        mfaRequired?: boolean;
        message?: string;
      }>('/auth/login', {
        method: 'POST',
        auth: false,
        body: { identifier, password, ...(mfaCode ? { mfaCode } : {}) },
      });
      if (res.mfaRequired) {
        setMfaRequired(true);
        setInfo(res.message || 'Enter your 6-digit authenticator code.');
        return;
      }
      if (res.accessToken) {
        setAuthTokens(res.accessToken, res.refreshToken);
        router.push(res.user?.accountIntent === 'TRAVELLER' ? '/app?mode=traveller' : '/app');
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (password !== confirmPassword) {
      setError('Password and password confirmation do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{
        accessToken: string;
        refreshToken: string;
        user: { email: string; phoneE164: string };
      }>('/auth/register', {
        method: 'POST',
        auth: false,
        body: {
          fullName,
          email,
          phone,
          password,
          confirmPassword,
          accountIntent,
        },
      });
      setAuthTokens(res.accessToken, res.refreshToken);
      setEmail(res.user.email);
      setPhone(res.user.phoneE164);
      setStep('choose_channel');
      setInfo('Registration details saved! Choose Email OTP or SMS OTP to verify your account.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSendChannelOtp(channel: OtpChannel, isResend = false) {
    setError(null);
    setInfo(null);
    setDevTestOtp(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        destinationMasked: string;
        resendCooldownSeconds: number;
      }>(isResend ? '/auth/otp/resend' : '/auth/otp/send', {
        method: 'POST',
        body: { channel },
      });
      setActiveChannel(channel);
      setMaskedTarget(res.destinationMasked);
      setCountdown(res.resendCooldownSeconds || 60);
      setOtpInput('');
      setStep('enter_otp');
      setInfo(
        `A 6-digit verification code has been sent to ${res.destinationMasked}. It expires in 5 minutes.`,
      );
      await fetchDevSandboxOtp(channel);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not send verification code.');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        emailVerified: boolean;
        phoneVerified: boolean;
        bothVerified: boolean;
      }>('/auth/otp/verify', {
        method: 'POST',
        body: { channel: activeChannel, otp: otpInput.trim() },
      });
      setEmailVerified(res.emailVerified);
      setPhoneVerified(res.phoneVerified);
      setDevTestOtp(null);
      setOtpInput('');
      if (res.bothVerified) {
        router.push(dashboardTarget);
      } else {
        setStep('success_recommend');
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <Navbar />
      <main className="container" style={{ maxWidth: 580, paddingTop: 42, paddingBottom: 56 }}>
        <div className="card">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 18 }}>
            <img
              src="/logo.png"
              alt="Carry My Parcel ZW"
              width={76}
              height={76}
              style={{ width: 76, height: 76, borderRadius: 16, objectFit: 'contain', marginBottom: 6 }}
            />
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              Your Journey. Their Delivery.
            </div>
          </div>
          {step === 'form' && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
              <button
                type="button"
                className={`btn ${tab === 'login' ? 'btn-primary' : 'btn-outline'}`}
                style={{ flex: 1 }}
                onClick={() => { setTab('login'); setError(null); setInfo(null); }}
              >
                Sign In
              </button>
              <button
                type="button"
                className={`btn ${tab === 'register' ? 'btn-primary' : 'btn-outline'}`}
                style={{ flex: 1 }}
                onClick={() => { setTab('register'); setError(null); setInfo(null); }}
              >
                Create Account
              </button>
            </div>
          )}

          {error && <div className="alert alert-error">{error}</div>}
          {info && <div className="alert alert-info">{info}</div>}

          {/* STEP 1: REGISTRATION OR SIGN IN FORM */}
          {step === 'form' && tab === 'login' && (
            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="label">Email or Zimbabwe Mobile Number</label>
                <input
                  className="input"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="you@example.co.zw or +263772123456"
                  required
                />
              </div>
              <div>
                <label className="label">Password</label>
                <input
                  className="input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              {mfaRequired && (
                <div>
                  <label className="label">Authenticator MFA Code</label>
                  <input
                    className="input mono"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="000000"
                    required
                  />
                </div>
              )}
              <button className="btn btn-primary" disabled={loading}>
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          {step === 'form' && tab === 'register' && (
            <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="label">How would you like to start using Carry My Parcel ZW?</label>
                <div className="grid-3" style={{ gap: 10 }}>
                  {ROLE_OPTIONS.map(({ value, title, desc, icon: Icon }) => {
                    const selected = accountIntent === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setAccountIntent(value)}
                        style={{
                          textAlign: 'left',
                          padding: 12,
                          borderRadius: 12,
                          cursor: 'pointer',
                          border: selected ? '2px solid var(--brand-emerald)' : '1px solid var(--border)',
                          background: selected ? 'var(--brand-emerald-soft)' : '#FFFFFF',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: selected ? 'var(--brand-emerald-dark)' : 'var(--ink)' }}>
                          <Icon size={16} /> {title}
                        </div>
                        <span style={{ fontSize: '0.74rem', color: 'var(--slate)', lineHeight: 1.35 }}>
                          {desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="label">Full Name</label>
                <input
                  className="input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Rudo Chikwanda"
                  required
                />
              </div>
              <div>
                <label className="label">Email Address (Required)</label>
                <input
                  className="input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="rudo@example.co.zw"
                  required
                />
              </div>
              <div>
                <label className="label">Zimbabwe Mobile Number (Required · +263)</label>
                <input
                  className="input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0772 123 456 or +263772123456"
                  required
                />
              </div>
              <div className="grid-2" style={{ gap: 10 }}>
                <div>
                  <label className="label">Password (min 8 chars)</label>
                  <input
                    className="input"
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="label">Confirm Password</label>
                  <input
                    className="input"
                    type="password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
              </div>
              <button className="btn btn-primary" disabled={loading}>
                {loading ? 'Creating Account...' : 'Continue to Verification'}
              </button>
              <p style={{ fontSize: '0.78rem', color: 'var(--muted)', margin: 0 }}>
                By creating an account, you agree to QuvaQa Industries&apos;{' '}
                <Link href="/legal" style={{ textDecoration: 'underline' }}>
                  Terms, Privacy & Prohibited Goods Policies
                </Link>
                .
              </p>
            </form>
          )}

          {/* STEP 2: CHOOSE VERIFICATION METHOD (EMAIL OTP OR SMS OTP) */}
          {step === 'choose_channel' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <span className="badge badge-emerald">Step 2 of 2 · Verify Account</span>
                <h2 style={{ margin: '10px 0 6px', fontSize: '1.3rem' }}>Choose Your Verification Method</h2>
                <p style={{ margin: 0, color: 'var(--slate)', fontSize: '0.9rem' }}>
                  Complete registration using either Email OTP or SMS OTP. You can verify the second
                  contact method right after or later from Account Settings.
                </p>
              </div>

              <div className="grid-2" style={{ gap: 14 }}>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleSendChannelOtp(OtpChannel.EMAIL)}
                  className="card"
                  style={{
                    textAlign: 'left',
                    cursor: 'pointer',
                    border: '2px solid var(--border)',
                    padding: 18,
                  }}
                >
                  <Mail size={24} color="#0B6E4F" />
                  <h3 style={{ margin: '10px 0 4px', fontSize: '1.05rem' }}>Verify using Email OTP</h3>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--slate)' }}>
                    Send a 6-digit code to <strong>{email}</strong>
                  </p>
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleSendChannelOtp(OtpChannel.SMS)}
                  className="card"
                  style={{
                    textAlign: 'left',
                    cursor: 'pointer',
                    border: '2px solid var(--border)',
                    padding: 18,
                  }}
                >
                  <Smartphone size={24} color="#0B6E4F" />
                  <h3 style={{ margin: '10px 0 4px', fontSize: '1.05rem' }}>Verify using SMS OTP</h3>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--slate)' }}>
                    Send a 6-digit SMS to <strong>{phone}</strong>
                  </p>
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: EMAIL OR SMS OTP ENTRY WITH 60s COUNTDOWN */}
          {step === 'enter_otp' && (
            <form onSubmit={handleVerifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {activeChannel === OtpChannel.EMAIL ? <Mail size={22} color="#0B6E4F" /> : <Smartphone size={22} color="#0B6E4F" />}
                <h2 style={{ margin: 0, fontSize: '1.22rem' }}>
                  {activeChannel === OtpChannel.EMAIL ? 'Enter Email Verification Code' : 'Enter SMS Verification Code'}
                </h2>
              </div>
              <p style={{ margin: 0, color: 'var(--slate)', fontSize: '0.88rem' }}>
                Enter the 6-digit code sent to <strong>{maskedTarget}</strong>. Codes expire after 5 minutes.
              </p>

              {devTestOtp && (
                <div className="alert alert-success" style={{ marginBottom: 0 }}>
                  Development Sandbox Test Code (disabled in production):{' '}
                  <strong className="mono">{devTestOtp}</strong>
                </div>
              )}

              <div>
                <label className="label">6-Digit Verification Code</label>
                <input
                  className="input mono"
                  style={{ fontSize: '1.35rem', letterSpacing: '0.28em', textAlign: 'center' }}
                  maxLength={6}
                  inputMode="numeric"
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  required
                />
              </div>

              <button className="btn btn-primary" disabled={loading || otpInput.length !== 6}>
                {loading ? 'Verifying...' : `Verify ${activeChannel === OtpChannel.EMAIL ? 'Email' : 'Phone'}`}
              </button>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={loading || countdown > 0}
                  onClick={() => handleSendChannelOtp(activeChannel, true)}
                  style={{ padding: '7px 12px', fontSize: '0.84rem' }}
                >
                  <RefreshCw size={14} />{' '}
                  {countdown > 0 ? `Resend code in ${countdown}s` : 'Resend Code'}
                </button>

                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={loading}
                  onClick={() =>
                    handleSendChannelOtp(
                      activeChannel === OtpChannel.EMAIL ? OtpChannel.SMS : OtpChannel.EMAIL,
                    )
                  }
                  style={{ padding: '7px 12px', fontSize: '0.84rem' }}
                >
                  Switch to {activeChannel === OtpChannel.EMAIL ? 'SMS OTP' : 'Email OTP'}
                </button>
              </div>
            </form>
          )}

          {/* STEP 4: SUCCESS + ENCOURAGE VERIFYING SECOND CONTACT METHOD */}
          {step === 'success_recommend' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <CheckCircle2 size={30} color="#15803D" />
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.28rem', color: '#15803D' }}>
                    Your account has been successfully created!
                  </h2>
                  <div style={{ fontSize: '0.84rem', color: 'var(--slate)' }}>
                    {emailVerified ? 'Email: Verified ✓' : 'Email: Not verified'} ·{' '}
                    {phoneVerified ? 'Phone: Verified ✓' : 'Phone: Not verified'}
                  </div>
                </div>
              </div>

              <div className="card" style={{ background: '#F0FDF4', borderColor: '#BBF7D0', padding: 16 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <ShieldCheck size={22} color="#0B6E4F" style={{ flexShrink: 0, marginTop: 2 }} />
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink)', lineHeight: 1.55 }}>
                    Secure your Carry My Parcel account by verifying both your email address and phone
                    number. This helps us keep you informed about your deliveries and makes account
                    recovery easier.
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {!emailVerified && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={loading}
                    onClick={() => handleSendChannelOtp(OtpChannel.EMAIL)}
                  >
                    <Mail size={16} /> Verify Email Address ({email})
                  </button>
                )}
                {!phoneVerified && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={loading}
                    onClick={() => handleSendChannelOtp(OtpChannel.SMS)}
                  >
                    <Smartphone size={16} /> Verify Phone Number ({phone})
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => router.push(dashboardTarget)}
                >
                  Skip for Now & Continue to Dashboard
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
