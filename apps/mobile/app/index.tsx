import React, { useState } from 'react';
import {
  Image,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { BookingStatus, type AccountIntent, type AccountVerificationStatusDto } from '@cmp/types';
import { BOOKING_STATUS_META, BRAND_TOKENS, formatMoney } from '@cmp/ui';
import { useAppStore } from '../src/store/useAppStore';
import { mobileApiRequest } from '../src/lib/api';

interface MobileBooking {
  id: string;
  bookingRef: string;
  status: BookingStatus;
  agreedPrice: number;
  currency: 'USD' | 'ZiG';
  parcel?: { title: string; pickup: { city?: string }; dropoff: { city?: string } };
}

export default function MobileHomeScreen() {
  const router = useRouter();
  const {
    accessToken,
    userName,
    activeMode,
    locationConsentGranted,
    setSession,
    clearSession,
    setActiveMode,
    setLocationConsent,
  } = useAppStore();

  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [accountIntent, setAccountIntent] = useState<AccountIntent>('SENDER');
  const [otpInput, setOtpInput] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const bookingsQuery = useQuery({
    queryKey: ['mobile-bookings', activeMode, accessToken],
    enabled: Boolean(accessToken),
    queryFn: () => mobileApiRequest<MobileBooking[]>(`/bookings?role=${activeMode}`),
  });

  const verificationQuery = useQuery({
    queryKey: ['mobile-verification-banner', accessToken],
    enabled: Boolean(accessToken),
    queryFn: () => mobileApiRequest<AccountVerificationStatusDto>('/auth/verification-status'),
  });

  async function handleLogin() {
    setErrorMessage(null);
    try {
      const res = await mobileApiRequest<{
        accessToken: string;
        refreshToken: string;
        user: { firstName: string; lastName: string; accountIntent?: AccountIntent };
      }>('/auth/login', {
        method: 'POST',
        auth: false,
        body: { identifier, password },
      });
      setActiveMode(res.user.accountIntent === 'TRAVELLER' ? 'traveller' : 'sender');
      setSession({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        userName: `${res.user.firstName} ${res.user.lastName}`,
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to sign in');
    }
  }

  async function handleRegister() {
    setErrorMessage(null);
    if (password !== confirmPassword) {
      setErrorMessage('Password and confirmation do not match.');
      return;
    }
    try {
      const res = await mobileApiRequest<{
        accessToken: string;
        refreshToken: string;
        user: { firstName: string; lastName: string };
      }>('/auth/register', {
        method: 'POST',
        auth: false,
        body: {
          fullName,
          email: identifier,
          phone,
          password,
          confirmPassword,
          accountIntent,
        },
      });
      setActiveMode(accountIntent === 'TRAVELLER' ? 'traveller' : 'sender');
      setSession({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        userName: `${res.user.firstName} ${res.user.lastName}`,
      });
      router.push('/verify-account');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to create account');
    }
  }

  async function handleVerifyOtp(bookingId: string, kind: 'pickup' | 'delivery') {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await mobileApiRequest(`/bookings/${bookingId}/${kind}-otp/verify`, {
        method: 'POST',
        body: { otp: otpInput },
      });
      setOtpInput('');
      setStatusMessage(`${kind === 'pickup' ? 'Pickup' : 'Delivery'} OTP verified!`);
      bookingsQuery.refetch();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'OTP verification failed');
    }
  }

  if (!accessToken) {
    return (
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.brandHeader}>
            <Image source={require('../assets/icon.png')} style={styles.authLogo} resizeMode="contain" />
            <Text style={styles.brandTitle}>{BRAND_TOKENS.name}</Text>
            <Text style={styles.tagline}>{BRAND_TOKENS.tagline}</Text>
          </View>
          <View style={styles.card}>
            <View style={[styles.modeRow, { marginBottom: 14 }]}>
              <TouchableOpacity
                style={[styles.modeBtn, authTab === 'login' && styles.modeBtnActive]}
                onPress={() => { setAuthTab('login'); setErrorMessage(null); }}
              >
                <Text style={[styles.modeBtnText, authTab === 'login' && styles.modeBtnTextActive]}>Sign In</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeBtn, authTab === 'register' && styles.modeBtnActive]}
                onPress={() => { setAuthTab('register'); setErrorMessage(null); }}
              >
                <Text style={[styles.modeBtnText, authTab === 'register' && styles.modeBtnTextActive]}>Create Account</Text>
              </TouchableOpacity>
            </View>

            {errorMessage && <Text style={styles.error}>{errorMessage}</Text>}

            {authTab === 'register' && (
              <>
                <Text style={[styles.subtext, { fontWeight: '700', marginBottom: 6 }]}>
                  Choose how you want to start:
                </Text>
                <View style={[styles.modeRow, { marginBottom: 12 }]}>
                  {(['SENDER', 'TRAVELLER', 'BOTH'] as AccountIntent[]).map((intent) => (
                    <TouchableOpacity
                      key={intent}
                      style={[styles.modeBtn, accountIntent === intent && styles.modeBtnActive]}
                      onPress={() => setAccountIntent(intent)}
                    >
                      <Text style={[styles.modeBtnText, accountIntent === intent && styles.modeBtnTextActive]}>
                        {intent === 'SENDER' ? 'Sender' : intent === 'TRAVELLER' ? 'Traveller' : 'Both'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput style={styles.input} placeholder="Full Name" value={fullName} onChangeText={setFullName} />
                <TextInput style={styles.input} placeholder="ZW Phone (+26377...)" value={phone} onChangeText={setPhone} />
              </>
            )}

            <TextInput
              style={styles.input}
              placeholder={authTab === 'login' ? 'Email or +26377...' : 'Email Address'}
              autoCapitalize="none"
              value={identifier}
              onChangeText={setIdentifier}
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            {authTab === 'register' && (
              <TextInput
                style={styles.input}
                placeholder="Confirm Password"
                secureTextEntry
                value={confirmPassword}
                onChangeText={setConfirmPassword}
              />
            )}
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={authTab === 'login' ? handleLogin : handleRegister}
            >
              <Text style={styles.primaryBtnText}>
                {authTab === 'login'
                  ? 'Sign In'
                  : accountIntent === 'TRAVELLER'
                    ? 'Create Traveller Account'
                    : 'Create Account'}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <View style={styles.homeBrandRow}>
            <Image source={require('../assets/icon.png')} style={styles.headerLogo} resizeMode="contain" />
            <View>
              <Text style={styles.heading}>Hi, {userName}</Text>
              <Text style={styles.subtext}>Harare ↔ Bulawayo Pilot Corridor</Text>
            </View>
          </View>
          <TouchableOpacity onPress={clearSession}>
            <Text style={styles.linkText}>Sign Out</Text>
          </TouchableOpacity>
        </View>

        {/* Dual-Role Switcher */}
        <View style={styles.modeRow}>
          <TouchableOpacity
            style={[styles.modeBtn, activeMode === 'sender' && styles.modeBtnActive]}
            onPress={() => setActiveMode('sender')}
          >
            <Text style={[styles.modeBtnText, activeMode === 'sender' && styles.modeBtnTextActive]}>
              Sender Mode
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeBtn, activeMode === 'traveller' && styles.modeBtnActive]}
            onPress={() => setActiveMode('traveller')}
          >
            <Text style={[styles.modeBtnText, activeMode === 'traveller' && styles.modeBtnTextActive]}>
              Traveller Mode
            </Text>
          </TouchableOpacity>
        </View>

        {/* Verification Reminder Banner until BOTH email and phone are verified */}
        {verificationQuery.data && !verificationQuery.data.bothVerified && (
          <View style={[styles.card, { borderColor: '#FCD34D', backgroundColor: '#FFFBEB' }]}>
            <Text style={styles.heading}>Verify Email & Phone</Text>
            <Text style={styles.subtext}>
              Email: {verificationQuery.data.emailVerified ? 'Verified ✓' : 'Not verified'} · Phone:{' '}
              {verificationQuery.data.phoneVerified ? 'Verified ✓' : 'Not verified'}
            </Text>
            <TouchableOpacity
              style={[styles.primaryBtn, { marginTop: 10 }]}
              onPress={() => router.push('/verify-account')}
            >
              <Text style={styles.primaryBtnText}>Open Verification Settings</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Quick Action Navigation */}
        <View style={styles.modeRow}>
          {activeMode === 'sender' ? (
            <TouchableOpacity style={styles.primaryBtn} onPress={() => router.push('/create-parcel')}>
              <Text style={styles.primaryBtnText}>+ Create New Parcel</Text>
            </TouchableOpacity>
          ) : (
            <>
              <TouchableOpacity style={[styles.primaryBtn, { flex: 1 }]} onPress={() => router.push('/publish-journey')}>
                <Text style={styles.primaryBtnText}>+ Publish Journey</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modeBtn, { flex: 1 }]} onPress={() => router.push('/earnings')}>
                <Text style={styles.modeBtnText}>Earnings & Payouts</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Privacy-Compliant Location Disclosure for Travellers */}
        {activeMode === 'traveller' && !locationConsentGranted && (
          <View style={styles.card}>
            <Text style={styles.heading}>Location Privacy Disclosure</Text>
            <Text style={styles.subtext}>
              Carry My Parcel ZW collects live GPS coordinates ONLY while you are actively carrying a
              picked-up parcel so senders see accurate arrival ETAs. Location sharing stops
              automatically when delivery is verified.
            </Text>
            <TouchableOpacity
              style={[styles.primaryBtn, { marginTop: 12 }]}
              onPress={() => setLocationConsent(true)}
            >
              <Text style={styles.primaryBtnText}>Allow Active-Delivery Tracking</Text>
            </TouchableOpacity>
          </View>
        )}

        {errorMessage && <Text style={styles.error}>{errorMessage}</Text>}
        {statusMessage && <Text style={styles.success}>{statusMessage}</Text>}

        <View style={styles.card}>
          <Text style={styles.heading}>
            {activeMode === 'sender' ? 'My Parcel Bookings' : 'Assigned Route Parcels'}
          </Text>
          {bookingsQuery.isLoading ? (
            <Text style={styles.subtext}>Loading latest bookings...</Text>
          ) : (bookingsQuery.data?.length ?? 0) === 0 ? (
            <Text style={styles.subtext}>No active bookings in {activeMode} mode yet.</Text>
          ) : (
            bookingsQuery.data?.map((b) => {
              const meta = BOOKING_STATUS_META[b.status];
              return (
                <View key={b.id} style={styles.bookingRow}>
                  <Text style={styles.bookingRef}>{b.bookingRef} · {meta.label}</Text>
                  <Text style={styles.subtext}>
                    {b.parcel?.title} ({b.parcel?.pickup.city} → {b.parcel?.dropoff.city}) ·{' '}
                    {formatMoney(b.agreedPrice, b.currency)}
                  </Text>
                  <TouchableOpacity
                    style={[styles.modeBtn, { marginTop: 8 }]}
                    onPress={() => router.push(`/live-tracking?deliveryId=${b.id}`)}
                  >
                    <Text style={styles.modeBtnText}>
                      {activeMode === 'traveller' ? 'Open GPS Tracking Controls' : 'Track Parcel Live'}
                    </Text>
                  </TouchableOpacity>
                  {activeMode === 'traveller' &&
                    (b.status === BookingStatus.PAYMENT_CONFIRMED ||
                      b.status === BookingStatus.IN_TRANSIT ||
                      b.status === BookingStatus.ARRIVED) && (
                      <View style={{ marginTop: 8 }}>
                        <TextInput
                          style={styles.input}
                          placeholder="Enter 6-digit handoff OTP"
                          keyboardType="number-pad"
                          value={otpInput}
                          onChangeText={setOtpInput}
                        />
                        <TouchableOpacity
                          style={styles.primaryBtn}
                          onPress={() =>
                            handleVerifyOtp(
                              b.id,
                              b.status === BookingStatus.PAYMENT_CONFIRMED ? 'pickup' : 'delivery',
                            )
                          }
                        >
                          <Text style={styles.primaryBtnText}>
                            Verify {b.status === BookingStatus.PAYMENT_CONFIRMED ? 'Pickup' : 'Delivery'} OTP
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { padding: 18, gap: 14 },
  brandHeader: { alignItems: 'center', marginBottom: 6 },
  authLogo: { width: 96, height: 96, borderRadius: 20, marginBottom: 8 },
  homeBrandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerLogo: { width: 42, height: 42, borderRadius: 10 },
  brandTitle: { fontSize: 26, fontWeight: '800', color: '#0B6E4F' },
  tagline: { fontSize: 14, color: '#475569', marginBottom: 12 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#E2E8F0' },
  heading: { fontSize: 17, fontWeight: '700', color: '#0F172A', marginBottom: 8 },
  subtext: { fontSize: 13, color: '#475569', lineHeight: 19 },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    padding: 11,
    marginBottom: 10,
    backgroundColor: '#FFF',
  },
  primaryBtn: { backgroundColor: '#0B6E4F', padding: 13, borderRadius: 10, alignItems: 'center' },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  linkText: { color: '#0B6E4F', fontWeight: '700' },
  modeRow: { flexDirection: 'row', gap: 10 },
  modeBtn: {
    flex: 1,
    padding: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFF',
    alignItems: 'center',
  },
  modeBtnActive: { backgroundColor: '#0B6E4F', borderColor: '#0B6E4F' },
  modeBtnText: { fontWeight: '700', color: '#0F172A' },
  modeBtnTextActive: { color: '#FFFFFF' },
  bookingRow: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  bookingRef: { fontWeight: '700', color: '#0F172A', marginBottom: 3 },
  error: { color: '#B91C1C', fontWeight: '600', marginBottom: 8 },
  success: { color: '#15803D', fontWeight: '600', marginBottom: 8 },
});
