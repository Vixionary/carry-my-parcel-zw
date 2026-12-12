'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Package, Truck, ShieldCheck, LogOut, MapPin, CreditCard, KeyRound, Wallet, RefreshCw } from 'lucide-react';
import { ZIMBABWE_HUBS } from '@cmp/shared';
import { BookingStatus, PaymentProvider, UrgencyLevel, VerificationStatus, type AccountIntent } from '@cmp/types';
import { BOOKING_STATUS_META, formatMoney } from '@cmp/ui';
import { Navbar } from '@/components/Navbar';
import { CorridorMap } from '@/components/CorridorMap';
import { AccountVerificationPanel } from '@/components/AccountVerificationPanel';
import { LiveGoogleTrackingPanel } from '@/components/LiveGoogleTrackingPanel';
import { apiRequest, clearAuthTokens, getAccessToken, ApiClientError } from '@/lib/api';

interface UserProfile {
  id: string;
  email: string;
  phoneE164: string;
  firstName: string;
  lastName: string;
  phoneVerified: boolean;
  accountIntent?: AccountIntent;
  travellerStatus: VerificationStatus;
  ratingAvg: number;
  ratingCount: number;
}

interface Category {
  id: string;
  code: string;
  name: string;
}

interface Vehicle {
  id: string;
  make: string;
  model: string;
  year: number;
  registrationNumber: string;
  maxWeightKg: number;
  maxVolumeCm3: number;
  verificationStatus: VerificationStatus;
}

interface ParcelMatch {
  tripId: string;
  totalScore: number;
  incrementalDetourKm: number;
  quote: { suggestedTotal: number; currency: 'USD' | 'ZiG'; travellerNetPayout: number };
  trip: { origin: { city?: string }; destination: { city?: string }; departureTime: string };
  traveller: { firstName: string; lastName: string; ratingAvg: number } | null;
  vehicle: { make: string; model: string; vehicleType: string } | null;
}

interface BookingItem {
  id: string;
  bookingRef: string;
  parcelId: string;
  tripId: string;
  senderId: string;
  travellerId: string;
  agreedPrice: number;
  suggestedPrice: number;
  currency: 'USD' | 'ZiG';
  status: BookingStatus;
  priceAcceptedBySender: boolean;
  parcel?: { title: string; trackingCode: string; pickup: { city?: string }; dropoff: { city?: string }; weightKg: number };
}

export default function UnifiedWorkspacePage() {
  const [mode, setMode] = useState<'sender' | 'traveller'>('sender');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [earnings, setEarnings] = useState<{ totalEarnedUsd: number; availableBalanceUsd: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Sender parcel creation form state
  const [parcelTitle, setParcelTitle] = useState('');
  const [parcelDesc, setParcelDesc] = useState('');
  const [categoryId, setCategoryId] = useState('cat-electronics');
  const [pickupCode, setPickupCode] = useState('HRE');
  const [dropoffCode, setDropoffCode] = useState('GWR');
  const [weightKg, setWeightKg] = useState(5);
  const [declaredValue, setDeclaredValue] = useState(120);
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [createdParcelId, setCreatedParcelId] = useState<string | null>(null);
  const [matches, setMatches] = useState<ParcelMatch[]>([]);

  // Traveller forms state
  const [nationalIdNum, setNationalIdNum] = useState('');
  const [licenceNum, setLicenceNum] = useState('');
  const [vehMake, setVehMake] = useState('Toyota');
  const [vehModel, setVehModel] = useState('Hilux');
  const [vehPlate, setVehPlate] = useState('');
  const [vehWeight, setVehWeight] = useState(80);
  const [tripVehicleId, setTripVehicleId] = useState('');
  const [tripOrigin, setTripOrigin] = useState('HRE');
  const [tripDest, setTripDest] = useState('BYO');
  const [tripWeight, setTripWeight] = useState(50);

  // OTP handoff, photo upload, & live tracking state
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null);
  const [selectedTrackingDeliveryId, setSelectedTrackingDeliveryId] = useState<string | null>(null);
  const [liveTrackCoords, setLiveTrackCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [trackEvents, setTrackEvents] = useState<Array<{ id: string; description: string; recordedAt: string }>>([]);
  const [activeChatBookingId, setActiveChatBookingId] = useState<string | null>(null);
  const [chatConvoId, setChatConvoId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<Array<{ id: string; senderId: string; body: string; createdAt: string }>>([]);
  const [chatInput, setChatInput] = useState('');

  const loadWorkspace = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [me, catData, bkgData, vehData, earnData] = await Promise.all([
        apiRequest<UserProfile>('/auth/me'),
        apiRequest<{ categories: Category[] }>('/parcels/categories', { auth: false }),
        apiRequest<BookingItem[]>('/bookings'),
        apiRequest<Vehicle[]>('/vehicles'),
        apiRequest<{ totalEarnedUsd: number; availableBalanceUsd: number }>('/payouts/earnings'),
      ]);
      setUser(me);
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const queryMode = params.get('mode');
        if (queryMode === 'traveller' || queryMode === 'sender') {
          setMode(queryMode);
        } else if (me.accountIntent === 'TRAVELLER') {
          setMode('traveller');
        }
      }
      setCategories(catData.categories);
      if (catData.categories[0]) setCategoryId((prev) => prev || catData.categories[0].id);
      setBookings(bkgData);
      setVehicles(vehData);
      if (vehData[0]) setTripVehicleId((prev) => prev || vehData[0].id);
      setEarnings(earnData);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  async function handlePhotoUpload(file: File) {
    setError(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiRequest<{ accessUrl: string }>('/storage/upload', {
          method: 'POST',
          body: {
            scope: 'parcel',
            mimeType: file.type || 'image/jpeg',
            base64Data: String(reader.result || ''),
          },
        });
        setUploadedPhotoUrl(res.accessUrl);
        setNotice('Parcel photo uploaded securely.');
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Photo upload failed.');
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleInspectTracking(bookingId: string) {
    setSelectedTrackingDeliveryId(bookingId);
    setError(null);
    try {
      const data = await apiRequest<{
        currentLocation: { lat: number; lng: number } | null;
        timeline: Array<{ id: string; description: string; recordedAt: string }>;
      }>(`/tracking/bookings/${bookingId}`);
      setLiveTrackCoords(data.currentLocation);
      setTrackEvents(data.timeline);
      setNotice(`Loaded ${data.timeline.length} tracking event(s).`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Tracking fetch failed.');
    }
  }

  async function handleOpenChat(bookingId: string) {
    setError(null);
    try {
      const convos = await apiRequest<Array<{ id: string; bookingId: string }>>('/conversations');
      const match = convos.find((c) => c.bookingId === bookingId);
      if (!match) {
        setNotice('No conversation found for this booking yet.');
        return;
      }
      const msgs = await apiRequest<Array<{ id: string; senderId: string; body: string; createdAt: string }>>(
        `/conversations/${match.id}/messages`,
      );
      setActiveChatBookingId(bookingId);
      setChatConvoId(match.id);
      setChatMessages(msgs);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not load messages.');
    }
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatConvoId || !chatInput.trim()) return;
    try {
      await apiRequest(`/conversations/${chatConvoId}/messages`, {
        method: 'POST',
        body: { body: chatInput.trim() },
      });
      setChatInput('');
      if (activeChatBookingId) await handleOpenChat(activeChatBookingId);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Message send failed.');
    }
  }

  async function handleCreateParcel(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const pickup = ZIMBABWE_HUBS.find((h) => h.code === pickupCode)!;
      const dropoff = ZIMBABWE_HUBS.find((h) => h.code === dropoffCode)!;
      const res = await apiRequest<{
        parcel: { id: string; trackingCode: string };
        instantMatches: ParcelMatch[];
      }>('/parcels', {
        method: 'POST',
        body: {
          categoryId,
          pickup,
          dropoff,
          recipient: { fullName: recipientName, phone: recipientPhone },
          title: parcelTitle,
          description: parcelDesc,
          weightKg,
          lengthCm: 35,
          widthCm: 25,
          heightCm: 20,
          declaredValueUsd: declaredValue,
          urgency: UrgencyLevel.STANDARD,
          preferredDeliveryDate: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          declarationAccepted,
        },
      });
      setCreatedParcelId(res.parcel.id);
      if (uploadedPhotoUrl) {
        await apiRequest(`/parcels/${res.parcel.id}/images`, {
          method: 'POST',
          body: { url: uploadedPhotoUrl },
        }).catch(() => undefined);
      }
      setMatches(res.instantMatches);
      setNotice(
        `Parcel ${res.parcel.trackingCode} published! Found ${res.instantMatches.length} compatible verified traveller(s).`,
      );
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to publish parcel.');
    }
  }

  async function handleRequestBooking(tripId: string) {
    if (!createdParcelId) return;
    setError(null);
    try {
      const b = await apiRequest<{ bookingRef: string }>('/bookings', {
        method: 'POST',
        idempotencyKey: `ui-bkg-${createdParcelId}-${tripId}`,
        body: { parcelId: createdParcelId, tripId },
      });
      setNotice(`Booking ${b.bookingRef} requested! Awaiting traveller acceptance.`);
      setMatches([]);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Booking request failed.');
    }
  }

  async function handleSandboxPay(bookingId: string) {
    setError(null);
    try {
      const init = await apiRequest<{ payment: { id: string } }>('/payments/initiate', {
        method: 'POST',
        idempotencyKey: `ui-pay-${bookingId}`,
        body: { bookingId, provider: PaymentProvider.SANDBOX },
      });
      await apiRequest(`/payments/sandbox/${init.payment.id}/simulate`, {
        method: 'POST',
        body: { outcome: 'SUCCEEDED' },
      });
      setNotice('Sandbox payment confirmed via signed webhook! You can now generate the Pickup OTP.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Payment failed.');
    }
  }

  async function handleGeneratePickupOtp(bookingId: string) {
    setError(null);
    try {
      const res = await apiRequest<{ otpForSender?: string }>(`/bookings/${bookingId}/pickup-otp/generate`, {
        method: 'POST',
      });
      setNotice(
        `Pickup OTP generated! Share code ${res.otpForSender || '(sent via SMS)'} with the traveller ONLY at parcel handoff.`,
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to generate Pickup OTP.');
    }
  }

  async function handleVerifyOtp(bookingId: string, type: 'pickup' | 'delivery') {
    const otp = otpInputs[bookingId] || '';
    setError(null);
    try {
      await apiRequest(`/bookings/${bookingId}/${type}-otp/verify`, {
        method: 'POST',
        body: { otp },
      });
      setNotice(`${type === 'pickup' ? 'Pickup' : 'Delivery'} verified via OTP!`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'OTP verification failed.');
    }
  }

  async function handleTravellerAccept(bookingId: string) {
    setError(null);
    try {
      await apiRequest(`/bookings/${bookingId}/accept`, { method: 'POST' });
      setNotice('Booking accepted and vehicle capacity reserved transactionally!');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not accept booking.');
    }
  }

  async function handleGenerateDeliveryOtp(bookingId: string) {
    setError(null);
    try {
      const res = await apiRequest<{ devRecipientOtp?: string }>(
        `/bookings/${bookingId}/delivery-otp/generate`,
        { method: 'POST' },
      );
      setNotice(
        `Delivery OTP dispatched to recipient${res.devRecipientOtp ? ` (Dev Sandbox OTP: ${res.devRecipientOtp})` : ''}.`,
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to generate delivery OTP.');
    }
  }

  async function handleCompleteBooking(bookingId: string) {
    setError(null);
    try {
      const res = await apiRequest<{ travellerEarningRecorded: number }>(`/bookings/${bookingId}/complete`, {
        method: 'POST',
      });
      setNotice(`Delivery completed! Traveller earned $${res.travellerEarningRecorded.toFixed(2)} USD.`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not complete booking.');
    }
  }

  async function handleSubmitTravellerKyc(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/verifications/identity', {
        method: 'POST',
        body: {
          checkType: 'NATIONAL_ID',
          documentNumber: nationalIdNum,
          documentUrl: 'kyc/national-id-submitted.jpg',
        },
      });
      await apiRequest('/verifications/identity', {
        method: 'POST',
        body: {
          checkType: 'DRIVING_LICENCE',
          documentNumber: licenceNum,
          documentUrl: 'kyc/driving-licence-submitted.jpg',
        },
      });
      setNationalIdNum('');
      setLicenceNum('');
      setNotice('Identity & Driving Licence submitted for QuvaQa Compliance verification!');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'KYC submission failed.');
    }
  }

  async function handleAddVehicle(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/vehicles', {
        method: 'POST',
        body: {
          make: vehMake,
          model: vehModel,
          year: 2021,
          color: 'Silver',
          vehicleType: 'PICKUP',
          registrationNumber: vehPlate,
          maxWeightKg: vehWeight,
          maxVolumeCm3: 450000,
        },
      });
      setVehPlate('');
      setNotice('Vehicle submitted for QuvaQa Compliance verification.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Vehicle creation failed.');
    }
  }

  async function handlePublishJourney(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const origin = ZIMBABWE_HUBS.find((h) => h.code === tripOrigin)!;
      const destination = ZIMBABWE_HUBS.find((h) => h.code === tripDest)!;
      const mid =
        tripOrigin === 'HRE' && tripDest === 'BYO'
          ? ['CGT', 'KDM', 'KKW', 'GWR'].map((c) => ZIMBABWE_HUBS.find((h) => h.code === c)!)
          : [];
      const res = await apiRequest<{ matchingParcelsCount: number }>('/journeys', {
        method: 'POST',
        body: {
          vehicleId: tripVehicleId,
          origin,
          destination,
          intermediateStops: mid,
          departureTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          availableWeightKg: tripWeight,
          availableVolumeCm3: 300000,
        },
      });
      setNotice(`Journey published! Matched ${res.matchingParcelsCount} open parcel(s) along your route.`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to publish journey.');
    }
  }

  if (!loading && !user) {
    return (
      <div>
        <Navbar />
        <main className="container" style={{ maxWidth: 560, paddingTop: 64 }}>
          <div className="card" style={{ textAlign: 'center' }}>
            <h1 style={{ marginTop: 0 }}>Sign In to Carry My Parcel ZW</h1>
            <p style={{ color: 'var(--slate)' }}>
              Access both Sender Mode and Traveller Mode with your single QuvaQa account.
            </p>
            <Link href="/auth" className="btn btn-primary">
              Go to Sign In / Register
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div>
      <Navbar />
      <main className="container" style={{ paddingTop: 28, paddingBottom: 60 }}>
        {/* Top Bar with Dual-Role Mode Switcher */}
        <div
          className="card"
          style={{
            marginBottom: 24,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 14,
          }}
        >
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.15rem' }}>
              Welcome, {user?.firstName} {user?.lastName}
            </div>
            <div style={{ fontSize: '0.84rem', color: 'var(--slate)', display: 'flex', gap: 10, marginTop: 4 }}>
              <span>{user?.phoneE164}</span>
              <span className={`badge ${user?.travellerStatus === VerificationStatus.APPROVED ? 'badge-emerald' : 'badge-gold'}`}>
                Traveller KYC: {user?.travellerStatus}
              </span>
              {user && user.ratingCount > 0 && (
                <span className="badge badge-blue">★ {user.ratingAvg.toFixed(1)} ({user.ratingCount})</span>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn ${mode === 'sender' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setMode('sender')}
            >
              <Package size={16} /> Sender Mode
            </button>
            <button
              type="button"
              className={`btn ${mode === 'traveller' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setMode('traveller')}
            >
              <Truck size={16} /> Traveller Mode
            </button>
            <Link href="/business" className="btn btn-outline">
              Business Portal
            </Link>
            <button type="button" className="btn btn-outline" onClick={loadWorkspace} title="Refresh">
              <RefreshCw size={15} />
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                clearAuthTokens();
                window.location.href = '/auth';
              }}
            >
              <LogOut size={15} /> Sign Out
            </button>
          </div>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {notice && <div className="alert alert-success">{notice}</div>}

        <AccountVerificationPanel onUpdated={loadWorkspace} />

        {mode === 'sender' ? (
          <div className="grid-2" style={{ alignItems: 'start' }}>
            {/* Create Parcel Form */}
            <div className="card">
              <h2 style={{ marginTop: 0, fontSize: '1.2rem' }}>Create Parcel Delivery Request</h2>
              <form onSubmit={handleCreateParcel} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <label className="label">Parcel Title</label>
                  <input
                    className="input"
                    value={parcelTitle}
                    onChange={(e) => setParcelTitle(e.target.value)}
                    placeholder="e.g. Solar Inverter & Cables"
                    required
                  />
                </div>
                <div>
                  <label className="label">Description (screened against Prohibited Goods Policy)</label>
                  <textarea
                    className="textarea"
                    rows={2}
                    value={parcelDesc}
                    onChange={(e) => setParcelDesc(e.target.value)}
                    required
                  />
                </div>
                <div className="grid-2" style={{ gap: 10 }}>
                  <div>
                    <label className="label">Pickup City</label>
                    <select className="select" value={pickupCode} onChange={(e) => setPickupCode(e.target.value)}>
                      {ZIMBABWE_HUBS.map((h) => (
                        <option key={h.code} value={h.code}>{h.city}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label">Destination City</label>
                    <select className="select" value={dropoffCode} onChange={(e) => setDropoffCode(e.target.value)}>
                      {ZIMBABWE_HUBS.map((h) => (
                        <option key={h.code} value={h.code}>{h.city}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid-3" style={{ gap: 10 }}>
                  <div>
                    <label className="label">Category</label>
                    <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label">Weight (kg)</label>
                    <input className="input" type="number" step="0.5" min={0.5} value={weightKg} onChange={(e) => setWeightKg(Number(e.target.value))} />
                  </div>
                  <div>
                    <label className="label">Declared Value ($)</label>
                    <input className="input" type="number" min={1} value={declaredValue} onChange={(e) => setDeclaredValue(Number(e.target.value))} />
                  </div>
                </div>
                <div className="grid-2" style={{ gap: 10 }}>
                  <div>
                    <label className="label">Recipient Full Name</label>
                    <input className="input" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} required />
                  </div>
                  <div>
                    <label className="label">Recipient ZW Phone (for Delivery OTP)</label>
                    <input className="input" value={recipientPhone} onChange={(e) => setRecipientPhone(e.target.value)} placeholder="+263774222333" required />
                  </div>
                </div>
                <div>
                  <label className="label">Parcel Photo (Optional, JPEG/PNG/WebP up to 10MB)</label>
                  <input
                    className="input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handlePhotoUpload(f);
                    }}
                  />
                  {uploadedPhotoUrl && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--success)', marginTop: 4 }}>
                      Photo ready to attach to parcel.
                    </div>
                  )}
                </div>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.84rem', color: 'var(--slate)' }}>
                  <input
                    type="checkbox"
                    checked={declarationAccepted}
                    onChange={(e) => setDeclarationAccepted(e.target.checked)}
                    required
                  />
                  I declare this parcel contains no illegal, flammable, hazardous, or prohibited items.
                </label>
                <button className="btn btn-primary">Publish Parcel & Find Verified Travellers</button>
              </form>

              {matches.length > 0 && (
                <div style={{ marginTop: 22, borderTop: '1px solid var(--border)', paddingTop: 16 }}>
                  <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Instant Compatible Travellers ({matches.length})</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {matches.map((m) => (
                      <div key={m.tripId} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--border)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <strong>
                            {m.traveller?.firstName} {m.traveller?.lastName} ({m.vehicle?.make} {m.vehicle?.model})
                          </strong>
                          <span className="badge badge-emerald">Match {m.totalScore}%</span>
                        </div>
                        <div style={{ fontSize: '0.84rem', color: 'var(--slate)', margin: '6px 0' }}>
                          {m.trip.origin.city} → {m.trip.destination.city} · Est. detour {m.incrementalDetourKm} km ·{' '}
                          <strong>{formatMoney(m.quote.suggestedTotal, m.quote.currency)}</strong>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ padding: '7px 14px', fontSize: '0.84rem' }}
                          onClick={() => handleRequestBooking(m.tripId)}
                        >
                          Request Booking
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Sender Bookings & Tracking */}
            <div className="card">
              <h2 style={{ marginTop: 0, fontSize: '1.2rem' }}>My Bookings & Delivery Lifecycle</h2>
              {bookings.filter((b) => b.senderId === user?.id).length === 0 ? (
                <p style={{ color: 'var(--muted)' }}>No sender bookings yet. Create a parcel to discover travellers.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {bookings
                    .filter((b) => b.senderId === user?.id)
                    .map((b) => {
                      const meta = BOOKING_STATUS_META[b.status];
                      return (
                        <div key={b.id} style={{ padding: 14, borderRadius: 12, border: '1px solid var(--border)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <div>
                              <span className="mono" style={{ fontWeight: 700 }}>{b.bookingRef}</span>{' '}
                              <span>— {b.parcel?.title}</span>
                            </div>
                            <span className={`badge badge-${meta.tone}`}>{meta.label}</span>
                          </div>
                          <div style={{ fontSize: '0.84rem', color: 'var(--slate)', margin: '6px 0 10px' }}>
                            <MapPin size={13} style={{ display: 'inline' }} /> {b.parcel?.pickup.city} → {b.parcel?.dropoff.city} ·{' '}
                            {formatMoney(b.agreedPrice, b.currency)}
                          </div>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {b.status === BookingStatus.ACCEPTED && (
                              <button className="btn btn-gold" style={{ padding: '6px 12px', fontSize: '0.82rem' }} onClick={() => handleSandboxPay(b.id)}>
                                <CreditCard size={14} /> Pay Now (Sandbox)
                              </button>
                            )}
                            {b.status === BookingStatus.PAYMENT_CONFIRMED && (
                              <button className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '0.82rem' }} onClick={() => handleGeneratePickupOtp(b.id)}>
                                <KeyRound size={14} /> Generate Pickup OTP
                              </button>
                            )}
                            {b.status === BookingStatus.DELIVERED && (
                              <button className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '0.82rem' }} onClick={() => handleCompleteBooking(b.id)}>
                                Confirm Delivery & Complete
                              </button>
                            )}
                            <button className="btn btn-outline" style={{ padding: '6px 12px', fontSize: '0.82rem' }} onClick={() => handleInspectTracking(b.id)}>
                              Live Track
                            </button>
                            <button className="btn btn-outline" style={{ padding: '6px 12px', fontSize: '0.82rem' }} onClick={() => handleOpenChat(b.id)}>
                              Messages
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              {selectedTrackingDeliveryId ? (
                <LiveGoogleTrackingPanel
                  deliveryId={selectedTrackingDeliveryId}
                  role="sender"
                  onOpenChat={handleOpenChat}
                />
              ) : (
                <div style={{ marginTop: 20 }}>
                  <CorridorMap
                    originCode={pickupCode}
                    destinationCode={dropoffCode}
                    liveCoords={liveTrackCoords}
                    compact
                  />
                </div>
              )}

              {trackEvents.length > 0 && (
                <div style={{ marginTop: 14, padding: 12, background: '#F8FAFC', borderRadius: 10, border: '1px solid var(--border)' }}>
                  <strong style={{ fontSize: '0.86rem' }}>Tracking Timeline</strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                    {trackEvents.map((ev) => (
                      <div key={ev.id} style={{ fontSize: '0.8rem', color: 'var(--slate)' }}>
                        <span className="mono">{new Date(ev.recordedAt).toLocaleTimeString()}</span> — {ev.description}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {chatConvoId && (
                <div style={{ marginTop: 14, padding: 12, background: '#F8FAFC', borderRadius: 10, border: '1px solid var(--border)' }}>
                  <strong style={{ fontSize: '0.86rem' }}>Masked In-App Messaging</strong>
                  <div style={{ maxHeight: 150, overflowY: 'auto', margin: '8px 0', display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {chatMessages.length === 0 ? (
                      <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>No messages yet. Phone numbers remain private.</span>
                    ) : (
                      chatMessages.map((m) => (
                        <div key={m.id} style={{ fontSize: '0.82rem', padding: '6px 10px', borderRadius: 8, background: m.senderId === user?.id ? '#E6F4EF' : '#FFFFFF', border: '1px solid var(--border)' }}>
                          {m.body}
                        </div>
                      ))
                    )}
                  </div>
                  <form onSubmit={handleSendChat} style={{ display: 'flex', gap: 8 }}>
                    <input className="input" placeholder="Message traveller..." value={chatInput} onChange={(e) => setChatInput(e.target.value)} />
                    <button className="btn btn-primary" style={{ padding: '8px 14px' }}>Send</button>
                  </form>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* TRAVELLER MODE */
          <div className="grid-2" style={{ alignItems: 'start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Earnings tile */}
              <div className="card" style={{ background: 'linear-gradient(135deg, #074B36, #0B6E4F)', color: '#fff' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '0.84rem', opacity: 0.85 }}>Available Traveller Earnings</div>
                    <div style={{ fontSize: '2rem', fontWeight: 800 }}>
                      ${(earnings?.availableBalanceUsd ?? 0).toFixed(2)} USD
                    </div>
                  </div>
                  <Wallet size={32} />
                </div>
              </div>

              {/* Traveller KYC Onboarding Card (shown until approved) */}
              {user && user.travellerStatus !== VerificationStatus.APPROVED && (
                <div className="card" style={{ borderColor: '#FCD34D', background: '#FFFBEB' }}>
                  <h2 style={{ marginTop: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ShieldCheck size={18} color="#B45309" /> Step 1: Complete Traveller Identity Verification
                  </h2>
                  <p style={{ fontSize: '0.84rem', color: 'var(--slate)', marginTop: 0 }}>
                    Current KYC status: <strong>{user.travellerStatus}</strong>. Submit your Zimbabwe National ID
                    and Driver&apos;s Licence to unlock journey publishing.
                  </p>
                  <form onSubmit={handleSubmitTravellerKyc} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="grid-2" style={{ gap: 10 }}>
                      <input
                        className="input"
                        placeholder="National ID (e.g. 63-123456-A-63)"
                        value={nationalIdNum}
                        onChange={(e) => setNationalIdNum(e.target.value)}
                        required
                      />
                      <input
                        className="input"
                        placeholder="Driving Licence No."
                        value={licenceNum}
                        onChange={(e) => setLicenceNum(e.target.value)}
                        required
                      />
                    </div>
                    <button className="btn btn-gold">Submit Traveller KYC for Review</button>
                  </form>
                </div>
              )}

              {/* Publish Journey */}
              <div className="card">
                <h2 style={{ marginTop: 0, fontSize: '1.15rem' }}>Publish a Journey</h2>
                <form onSubmit={handlePublishJourney} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <label className="label">Approved Vehicle</label>
                    <select className="select" value={tripVehicleId} onChange={(e) => setTripVehicleId(e.target.value)} required>
                      <option value="">Select vehicle...</option>
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.year} {v.make} {v.model} ({v.registrationNumber}) — {v.verificationStatus}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid-2" style={{ gap: 10 }}>
                    <div>
                      <label className="label">Departure City</label>
                      <select className="select" value={tripOrigin} onChange={(e) => setTripOrigin(e.target.value)}>
                        {ZIMBABWE_HUBS.map((h) => <option key={h.code} value={h.code}>{h.city}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="label">Destination City</label>
                      <select className="select" value={tripDest} onChange={(e) => setTripDest(e.target.value)}>
                        {ZIMBABWE_HUBS.map((h) => <option key={h.code} value={h.code}>{h.city}</option>)}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="label">Available Spare Capacity (kg)</label>
                    <input className="input" type="number" min={5} value={tripWeight} onChange={(e) => setTripWeight(Number(e.target.value))} />
                  </div>
                  <button className="btn btn-primary">Publish Journey to Marketplace</button>
                </form>
              </div>

              {/* Add Vehicle */}
              <div className="card">
                <h3 style={{ marginTop: 0, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ShieldCheck size={18} color="#0B6E4F" /> Register Vehicle for Verification
                </h3>
                <form onSubmit={handleAddVehicle} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="grid-2" style={{ gap: 10 }}>
                    <input className="input" placeholder="Make (Toyota)" value={vehMake} onChange={(e) => setVehMake(e.target.value)} required />
                    <input className="input" placeholder="Model (Hilux)" value={vehModel} onChange={(e) => setVehModel(e.target.value)} required />
                  </div>
                  <div className="grid-2" style={{ gap: 10 }}>
                    <input className="input" placeholder="Plate (AFZ-4821)" value={vehPlate} onChange={(e) => setVehPlate(e.target.value)} required />
                    <input className="input" type="number" placeholder="Max kg" value={vehWeight} onChange={(e) => setVehWeight(Number(e.target.value))} required />
                  </div>
                  <button className="btn btn-outline">Submit Vehicle</button>
                </form>
              </div>
            </div>

            {/* Traveller Assigned Parcel Bookings & OTP Handoffs */}
            <div className="card">
              <h2 style={{ marginTop: 0, fontSize: '1.2rem' }}>Incoming Offers & Active Parcels</h2>
              {bookings.filter((b) => b.travellerId === user?.id).length === 0 ? (
                <p style={{ color: 'var(--muted)' }}>No parcel requests on your journeys yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {bookings
                    .filter((b) => b.travellerId === user?.id)
                    .map((b) => {
                      const meta = BOOKING_STATUS_META[b.status];
                      return (
                        <div key={b.id} style={{ padding: 14, borderRadius: 12, border: '1px solid var(--border)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <strong className="mono">{b.bookingRef}</strong>
                            <span className={`badge badge-${meta.tone}`}>{meta.label}</span>
                          </div>
                          <div style={{ fontSize: '0.85rem', color: 'var(--slate)', margin: '6px 0 10px' }}>
                            {b.parcel?.title} ({b.parcel?.weightKg} kg) · {b.parcel?.pickup.city} → {b.parcel?.dropoff.city} ·{' '}
                            <strong>{formatMoney(b.agreedPrice, b.currency)}</strong>
                          </div>

                          {b.status === BookingStatus.REQUESTED && (
                            <button className="btn btn-primary" style={{ padding: '7px 14px', fontSize: '0.84rem' }} onClick={() => handleTravellerAccept(b.id)}>
                              Accept Parcel & Reserve Capacity
                            </button>
                          )}

                          {[
                            BookingStatus.PAYMENT_CONFIRMED,
                            BookingStatus.PICKUP_CONFIRMED,
                            BookingStatus.IN_TRANSIT,
                            BookingStatus.ARRIVED,
                          ].includes(b.status) && (
                            <div style={{ marginBottom: 8 }}>
                              <button
                                type="button"
                                className="btn btn-outline"
                                style={{ padding: '6px 12px', fontSize: '0.82rem' }}
                                onClick={() => setSelectedTrackingDeliveryId(b.id)}
                              >
                                Live GPS Tracking Controls
                              </button>
                            </div>
                          )}

                          {b.status === BookingStatus.PAYMENT_CONFIRMED && (
                            <div style={{ display: 'flex', gap: 8 }}>
                              <input
                                className="input mono"
                                placeholder="Enter 6-digit Pickup OTP"
                                value={otpInputs[b.id] || ''}
                                onChange={(e) => setOtpInputs({ ...otpInputs, [b.id]: e.target.value })}
                              />
                              <button className="btn btn-primary" onClick={() => handleVerifyOtp(b.id, 'pickup')}>
                                Verify Pickup
                              </button>
                            </div>
                          )}

                          {(b.status === BookingStatus.PICKUP_CONFIRMED ||
                            b.status === BookingStatus.IN_TRANSIT ||
                            b.status === BookingStatus.ARRIVED) && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                              <button className="btn btn-outline" style={{ padding: '6px 12px', fontSize: '0.82rem' }} onClick={() => handleGenerateDeliveryOtp(b.id)}>
                                Send Recipient Delivery OTP
                              </button>
                              <div style={{ display: 'flex', gap: 8 }}>
                                <input
                                  className="input mono"
                                  placeholder="Enter Recipient Delivery OTP"
                                  value={otpInputs[b.id] || ''}
                                  onChange={(e) => setOtpInputs({ ...otpInputs, [b.id]: e.target.value })}
                                />
                                <button className="btn btn-gold" onClick={() => handleVerifyOtp(b.id, 'delivery')}>
                                  Verify Delivery
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}

              {selectedTrackingDeliveryId && (
                <LiveGoogleTrackingPanel
                  deliveryId={selectedTrackingDeliveryId}
                  role="traveller"
                  onOpenChat={handleOpenChat}
                />
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
