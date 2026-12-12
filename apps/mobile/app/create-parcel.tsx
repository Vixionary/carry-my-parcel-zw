import React, { useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ZIMBABWE_HUBS } from '@cmp/shared';
import { UrgencyLevel } from '@cmp/types';
import { mobileApiRequest } from '../src/lib/api';

export default function CreateParcelScreen() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [pickupCode, setPickupCode] = useState('HRE');
  const [dropoffCode, setDropoffCode] = useState('GWR');
  const [weightKg, setWeightKg] = useState('5');
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('+26377');
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handlePublish() {
    setErrorMsg(null);
    setResultMsg(null);
    try {
      const pickup = ZIMBABWE_HUBS.find((h) => h.code === pickupCode)!;
      const dropoff = ZIMBABWE_HUBS.find((h) => h.code === dropoffCode)!;
      const res = await mobileApiRequest<{
        parcel: { trackingCode: string };
        instantMatchesCount: number;
      }>('/parcels', {
        method: 'POST',
        body: {
          categoryId: 'cat-electronics',
          pickup,
          dropoff,
          recipient: { fullName: recipientName, phone: recipientPhone },
          title,
          description,
          weightKg: Number(weightKg) || 2,
          lengthCm: 30,
          widthCm: 25,
          heightCm: 20,
          declaredValueUsd: 100,
          urgency: UrgencyLevel.STANDARD,
          preferredDeliveryDate: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          declarationAccepted: true,
        },
      });
      setResultMsg(
        `Parcel ${res.parcel.trackingCode} created! Found ${res.instantMatchesCount} compatible traveller(s).`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create parcel.');
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.heading}>Send a Parcel Across Zimbabwe</Text>
        {errorMsg && <Text style={styles.error}>{errorMsg}</Text>}
        {resultMsg && <Text style={styles.success}>{resultMsg}</Text>}

        <View style={styles.card}>
          <Text style={styles.label}>Pickup Hub</Text>
          <View style={styles.chipRow}>
            {['HRE', 'CGT', 'KDM', 'KKW', 'GWR', 'BYO'].map((code) => (
              <TouchableOpacity
                key={`p-${code}`}
                style={[styles.chip, pickupCode === code && styles.chipActive]}
                onPress={() => setPickupCode(code)}
              >
                <Text style={pickupCode === code ? styles.chipTextActive : styles.chipText}>{code}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Destination Hub</Text>
          <View style={styles.chipRow}>
            {['HRE', 'CGT', 'KDM', 'KKW', 'GWR', 'BYO'].map((code) => (
              <TouchableOpacity
                key={`d-${code}`}
                style={[styles.chip, dropoffCode === code && styles.chipActive]}
                onPress={() => setDropoffCode(code)}
              >
                <Text style={dropoffCode === code ? styles.chipTextActive : styles.chipText}>{code}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TextInput style={styles.input} placeholder="Parcel Title" value={title} onChangeText={setTitle} />
          <TextInput style={styles.input} placeholder="Contents Description" value={description} onChangeText={setDescription} />
          <TextInput style={styles.input} placeholder="Weight (kg)" keyboardType="numeric" value={weightKg} onChangeText={setWeightKg} />
          <TextInput style={styles.input} placeholder="Recipient Name" value={recipientName} onChangeText={setRecipientName} />
          <TextInput style={styles.input} placeholder="Recipient Phone (+26377...)" value={recipientPhone} onChangeText={setRecipientPhone} />

          <TouchableOpacity style={styles.btn} onPress={handlePublish}>
            <Text style={styles.btnText}>Publish Parcel & Find Travellers</Text>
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
  label: { fontSize: 13, fontWeight: '700', color: '#475569' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: '#CBD5E1' },
  chipActive: { backgroundColor: '#0B6E4F', borderColor: '#0B6E4F' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#0F172A' },
  chipTextActive: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 11 },
  btn: { backgroundColor: '#0B6E4F', padding: 14, borderRadius: 10, alignItems: 'center' },
  btnText: { color: '#FFF', fontWeight: '700' },
  error: { color: '#B91C1C', fontWeight: '600' },
  success: { color: '#15803D', fontWeight: '600' },
});
