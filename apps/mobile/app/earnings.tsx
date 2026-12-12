import React, { useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { PaymentProvider } from '@cmp/types';
import { mobileApiRequest } from '../src/lib/api';

export default function EarningsScreen() {
  const [ecocashPhone, setEcocashPhone] = useState('+26377');
  const [amount, setAmount] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const earnings = useQuery({
    queryKey: ['mobile-earnings'],
    queryFn: () =>
      mobileApiRequest<{ totalEarnedUsd: number; availableBalanceUsd: number }>('/payouts/earnings'),
  });

  async function requestPayout() {
    setMsg(null);
    try {
      await mobileApiRequest('/payouts/request', {
        method: 'POST',
        idempotencyKey: `mob-payout-${Date.now()}`,
        body: {
          amount: Number(amount),
          provider: PaymentProvider.ECOCASH,
          destinationAccount: ecocashPhone,
        },
      });
      setMsg('Payout request submitted for QuvaQa Finance approval.');
      earnings.refetch();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Payout request failed.');
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>Available Balance</Text>
          <Text style={styles.balanceValue}>
            ${(earnings.data?.availableBalanceUsd ?? 0).toFixed(2)} USD
          </Text>
          <Text style={styles.balanceSub}>
            Lifetime Earned: ${(earnings.data?.totalEarnedUsd ?? 0).toFixed(2)} USD
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.heading}>Request EcoCash Payout</Text>
          {msg && <Text style={styles.note}>{msg}</Text>}
          <TextInput style={styles.input} placeholder="Amount (USD)" keyboardType="numeric" value={amount} onChangeText={setAmount} />
          <TextInput style={styles.input} placeholder="EcoCash Number (+26377...)" value={ecocashPhone} onChangeText={setEcocashPhone} />
          <TouchableOpacity style={styles.btn} onPress={requestPayout}>
            <Text style={styles.btnText}>Submit Payout Request</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { padding: 18, gap: 14 },
  balanceCard: { backgroundColor: '#0B6E4F', borderRadius: 14, padding: 20 },
  balanceLabel: { color: '#D1FAE5', fontSize: 13 },
  balanceValue: { color: '#FFFFFF', fontSize: 30, fontWeight: '800', marginVertical: 4 },
  balanceSub: { color: '#A7F3D0', fontSize: 12 },
  card: { backgroundColor: '#FFF', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#E2E8F0', gap: 10 },
  heading: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 11 },
  btn: { backgroundColor: '#0B6E4F', padding: 14, borderRadius: 10, alignItems: 'center' },
  btnText: { color: '#FFF', fontWeight: '700' },
  note: { color: '#0369A1', fontWeight: '600' },
});
