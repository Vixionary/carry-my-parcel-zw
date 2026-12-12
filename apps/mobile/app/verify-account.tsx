import React, { useEffect, useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { OtpChannel, type AccountVerificationStatusDto } from '@cmp/types';
import { mobileApiRequest } from '../src/lib/api';

export default function VerifyAccountScreen() {
  const router = useRouter();
  const [channel, setChannel] = useState<OtpChannel | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [justVerified, setJustVerified] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: ['mobile-verification-status'],
    queryFn: () => mobileApiRequest<AccountVerificationStatusDto>('/auth/verification-status'),
  });

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [countdown]);

  async function sendOtp(target: OtpChannel, resend = false) {
    setError(null);
    setNotice(null);
    try {
      const res = await mobileApiRequest<{ destinationMasked: string; resendCooldownSeconds: number }>(
        resend ? '/auth/otp/resend' : '/auth/otp/send',
        { method: 'POST', body: { channel: target } },
      );
      setChannel(target);
      setCountdown(res.resendCooldownSeconds || 60);
      setOtpInput('');
      setNotice(`6-digit code sent to ${res.destinationMasked}. Expires in 5 minutes.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP');
    }
  }

  async function verifyOtp() {
    if (!channel) return;
    setError(null);
    setNotice(null);
    try {
      const res = await mobileApiRequest<{ bothVerified: boolean }>('/auth/otp/verify', {
        method: 'POST',
        body: { channel, otp: otpInput.trim() },
      });
      setChannel(null);
      setOtpInput('');
      setJustVerified(true);
      await statusQuery.refetch();
      if (res.bothVerified) {
        router.replace('/');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code');
    }
  }

  const st = statusQuery.data;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.heading}>Account Verification</Text>
        {error && <Text style={styles.error}>{error}</Text>}
        {notice && <Text style={styles.info}>{notice}</Text>}

        {justVerified && st && !st.bothVerified && (
          <View style={styles.successCard}>
            <Text style={styles.successTitle}>Your account has been successfully created!</Text>
            <Text style={styles.subtext}>
              Secure your Carry My Parcel account by verifying both your email address and phone
              number. This helps us keep you informed about your deliveries and makes account
              recovery easier.
            </Text>
            <TouchableOpacity style={[styles.outlineBtn, { marginTop: 10 }]} onPress={() => router.replace('/')}>
              <Text style={styles.outlineBtnText}>Skip & Continue to Dashboard</Text>
            </TouchableOpacity>
          </View>
        )}

        {st && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Verification Status · {st.accountStatus}</Text>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>
                  Email: {st.emailVerified ? 'Verified ✓' : 'Not verified'}
                </Text>
                <Text style={styles.subtext}>{st.email}</Text>
                {st.emailVerifiedAt && (
                  <Text style={styles.timestamp}>Verified {new Date(st.emailVerifiedAt).toLocaleString()}</Text>
                )}
              </View>
              {!st.emailVerified && (
                <TouchableOpacity style={styles.smallBtn} onPress={() => sendOtp(OtpChannel.EMAIL)}>
                  <Text style={styles.smallBtnText}>Verify Email</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>
                  Phone: {st.phoneVerified ? 'Verified ✓' : 'Not verified'}
                </Text>
                <Text style={styles.subtext}>{st.phoneE164}</Text>
                {st.phoneVerifiedAt && (
                  <Text style={styles.timestamp}>Verified {new Date(st.phoneVerifiedAt).toLocaleString()}</Text>
                )}
              </View>
              {!st.phoneVerified && (
                <TouchableOpacity style={styles.smallBtn} onPress={() => sendOtp(OtpChannel.SMS)}>
                  <Text style={styles.smallBtnText}>Verify Phone</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {channel && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              Enter {channel === OtpChannel.EMAIL ? 'Email' : 'SMS'} 6-Digit Code
            </Text>
            <TextInput
              style={styles.otpInput}
              keyboardType="number-pad"
              maxLength={6}
              placeholder="000000"
              value={otpInput}
              onChangeText={setOtpInput}
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={verifyOtp}>
              <Text style={styles.primaryBtnText}>Verify Code</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.outlineBtn, { marginTop: 8, opacity: countdown > 0 ? 0.5 : 1 }]}
              disabled={countdown > 0}
              onPress={() => sendOtp(channel, true)}
            >
              <Text style={styles.outlineBtnText}>
                {countdown > 0 ? `Resend code in ${countdown}s` : 'Resend Code'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity style={styles.outlineBtn} onPress={() => router.replace('/')}>
          <Text style={styles.outlineBtnText}>Return to Dashboard</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { padding: 18, gap: 14 },
  heading: { fontSize: 22, fontWeight: '800', color: '#0F172A' },
  card: { backgroundColor: '#FFF', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#E2E8F0', gap: 10 },
  successCard: { backgroundColor: '#F0FDF4', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#BBF7D0' },
  successTitle: { fontSize: 16, fontWeight: '800', color: '#15803D', marginBottom: 6 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, borderTopWidth: 1, borderTopColor: '#E2E8F0', gap: 10 },
  label: { fontWeight: '700', color: '#0F172A', fontSize: 14 },
  subtext: { fontSize: 13, color: '#475569' },
  timestamp: { fontSize: 11, color: '#64748B', marginTop: 2 },
  otpInput: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 12, fontSize: 22, textAlign: 'center', letterSpacing: 6 },
  primaryBtn: { backgroundColor: '#0B6E4F', padding: 13, borderRadius: 10, alignItems: 'center' },
  primaryBtnText: { color: '#FFF', fontWeight: '700' },
  smallBtn: { backgroundColor: '#0B6E4F', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  smallBtnText: { color: '#FFF', fontWeight: '700', fontSize: 12 },
  outlineBtn: { borderWidth: 1, borderColor: '#CBD5E1', padding: 12, borderRadius: 10, alignItems: 'center', backgroundColor: '#FFF' },
  outlineBtnText: { color: '#0F172A', fontWeight: '700' },
  error: { color: '#B91C1C', fontWeight: '600' },
  info: { color: '#0369A1', fontWeight: '600' },
});
