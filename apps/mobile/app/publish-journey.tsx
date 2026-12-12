import React, { useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ZIMBABWE_HUBS } from '@cmp/shared';
import { mobileApiRequest } from '../src/lib/api';

export default function PublishJourneyScreen() {
  const [vehicleId, setVehicleId] = useState('');
  const [originCode, setOriginCode] = useState('HRE');
  const [destCode, setDestCode] = useState('BYO');
  const [weightKg, setWeightKg] = useState('60');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handlePublish() {
    setError(null);
    setNotice(null);
    try {
      const origin = ZIMBABWE_HUBS.find((h) => h.code === originCode)!;
      const destination = ZIMBABWE_HUBS.find((h) => h.code === destCode)!;
      const res = await mobileApiRequest<{ matchingParcelsCount: number }>('/journeys', {
        method: 'POST',
        body: {
          vehicleId,
          origin,
          destination,
          intermediateStops:
            originCode === 'HRE' && destCode === 'BYO'
              ? ['CGT', 'KDM', 'KKW', 'GWR'].map((c) => ZIMBABWE_HUBS.find((h) => h.code === c)!)
              : [],
          departureTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          availableWeightKg: Number(weightKg) || 40,
          availableVolumeCm3: 300000,
        },
      });
      setNotice(`Journey live! Matched ${res.matchingParcelsCount} open parcel(s) along your route.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish journey.');
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.heading}>Publish Traveller Journey</Text>
        {error && <Text style={styles.error}>{error}</Text>}
        {notice && <Text style={styles.success}>{notice}</Text>}
        <View style={styles.card}>
          <TextInput style={styles.input} placeholder="Approved Vehicle ID" value={vehicleId} onChangeText={setVehicleId} />
          <TextInput style={styles.input} placeholder="Origin Code (HRE)" value={originCode} onChangeText={setOriginCode} />
          <TextInput style={styles.input} placeholder="Destination Code (BYO)" value={destCode} onChangeText={setDestCode} />
          <TextInput style={styles.input} placeholder="Available Capacity (kg)" keyboardType="numeric" value={weightKg} onChangeText={setWeightKg} />
          <TouchableOpacity style={styles.btn} onPress={handlePublish}>
            <Text style={styles.btnText}>Publish Route & Discover Parcels</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { padding: 18, gap: 12 },
  heading: { fontSize: 20, fontWeight: '800', color: '#0F172A' },
  card: { backgroundColor: '#FFF', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#E2E8F0', gap: 10 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 11 },
  btn: { backgroundColor: '#0B6E4F', padding: 14, borderRadius: 10, alignItems: 'center' },
  btnText: { color: '#FFF', fontWeight: '700' },
  error: { color: '#B91C1C', fontWeight: '600' },
  success: { color: '#15803D', fontWeight: '600' },
});
