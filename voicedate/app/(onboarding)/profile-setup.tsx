import React, { useState } from 'react'
import { View, TextInput, Pressable, Text, StyleSheet, Alert, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { supabase } from '../../src/lib/supabase'

const GENDER_OPTIONS = [
  { value: 'man',              label: 'Man' },
  { value: 'woman',            label: 'Woman' },
  { value: 'nonbinary',        label: 'Nonbinary' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
]

const PREF_OPTIONS = [
  { value: 'man',      label: 'Men' },
  { value: 'woman',    label: 'Women' },
  { value: 'nonbinary', label: 'Nonbinary people' },
]

export default function ProfileSetupScreen() {
  const [name, setName] = useState('')
  const [age, setAge] = useState('')
  const [city, setCity] = useState('')
  const [bio, setBio] = useState('')
  const [gender, setGender] = useState('')
  const [preferences, setPreferences] = useState<string[]>([])
  const [loading, setLoading] = useState(false)

  function togglePref(value: string) {
    setPreferences(prev =>
      prev.includes(value) ? prev.filter(p => p !== value) : [...prev, value]
    )
  }

  async function handleContinue() {
    if (!name || !age || !city || !gender) {
      Alert.alert('Required', 'Please fill in name, age, city, and gender')
      return
    }
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    const { error } = await supabase.from('users').upsert({
      id: user!.id,
      name,
      age: parseInt(age, 10),
      city,
      bio,
      gender,
      preferences,
    })
    setLoading(false)
    if (error) {
      Alert.alert('Error', error.message)
    } else {
      router.replace('/(onboarding)/record-intro')
    }
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      <Text style={styles.title}>Tell us about you</Text>
      <TextInput
        style={styles.input}
        placeholder="Your name"
        value={name}
        onChangeText={setName}
      />
      <TextInput
        style={styles.input}
        placeholder="Age"
        value={age}
        onChangeText={setAge}
        keyboardType="number-pad"
      />
      <TextInput
        style={styles.input}
        placeholder="City"
        value={city}
        onChangeText={setCity}
      />
      <TextInput
        style={styles.input}
        placeholder="Short bio (optional)"
        value={bio}
        onChangeText={setBio}
        multiline
        numberOfLines={3}
      />

      <Text style={styles.label}>I am</Text>
      <View style={styles.toggleRow}>
        {GENDER_OPTIONS.map(opt => (
          <Pressable
            key={opt.value}
            style={[styles.toggleBtn, gender === opt.value && styles.toggleSelected]}
            onPress={() => setGender(opt.value)}
          >
            <Text style={[styles.toggleText, gender === opt.value && styles.toggleTextSelected]}>
              {opt.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Looking for <Text style={styles.optional}>(optional)</Text></Text>
      <View style={styles.toggleRow}>
        {PREF_OPTIONS.map(opt => (
          <Pressable
            key={opt.value}
            style={[styles.toggleBtn, preferences.includes(opt.value) && styles.toggleSelected]}
            onPress={() => togglePref(opt.value)}
          >
            <Text style={[styles.toggleText, preferences.includes(opt.value) && styles.toggleTextSelected]}>
              {opt.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <Pressable style={styles.button} onPress={handleContinue} disabled={loading}>
        <Text style={styles.buttonText}>{loading ? 'Saving...' : 'Continue'}</Text>
      </Pressable>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  container: { padding: 24, paddingTop: 60, paddingBottom: 48 },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 24 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, marginBottom: 16 },
  label: { fontSize: 14, fontWeight: '600', color: '#333', marginBottom: 10 },
  optional: { fontWeight: '400', color: '#999' },
  toggleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 24 },
  toggleBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderWidth: 1, borderColor: '#ccc' },
  toggleSelected: { backgroundColor: '#E91E8C', borderColor: '#E91E8C' },
  toggleText: { fontSize: 14, color: '#333' },
  toggleTextSelected: { color: 'white', fontWeight: '600' },
  button: { backgroundColor: '#E91E8C', borderRadius: 8, padding: 16, alignItems: 'center', marginTop: 8 },
  buttonText: { color: 'white', fontWeight: 'bold', fontSize: 16 },
})
