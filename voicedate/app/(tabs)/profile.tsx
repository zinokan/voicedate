import React, { useRef, useState } from 'react'
import {
  View, Text, TextInput, Pressable, StyleSheet,
  ScrollView, ActivityIndicator, Alert,
} from 'react-native'
import { router } from 'expo-router'
import { Audio } from 'expo-av'
import { useProfile } from '../../src/hooks/useProfile'

const GENDER_OPTIONS = [
  { value: 'man',               label: 'Man' },
  { value: 'woman',             label: 'Woman' },
  { value: 'nonbinary',         label: 'Nonbinary' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
]

const PREF_OPTIONS = [
  { value: 'man',      label: 'Men' },
  { value: 'woman',    label: 'Women' },
  { value: 'nonbinary', label: 'Nonbinary people' },
]

const STATUS_LABEL: Record<string, { text: string; color: string }> = {
  pending:     { text: 'Under review', color: '#f59e0b' },
  clean:       { text: 'Active',       color: '#10b981' },
  reviewed_ok: { text: 'Active',       color: '#10b981' },
  flagged:     { text: 'Flagged',      color: '#ef4444' },
}

export default function ProfileScreen() {
  const { profile, intro, matchCount, loading, saving, updateProfile, signOut } = useProfile()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ name: '', age: '', city: '', bio: '', gender: '', preferences: [] as string[] })
  const soundRef = useRef<Audio.Sound | null>(null)
  const [playing, setPlaying] = useState(false)

  function startEdit() {
    if (!profile) return
    setDraft({ name: profile.name, age: String(profile.age), city: profile.city, bio: profile.bio, gender: profile.gender, preferences: profile.preferences })
    setEditing(true)
  }

  function togglePref(value: string) {
    setDraft(d => ({
      ...d,
      preferences: d.preferences.includes(value)
        ? d.preferences.filter(p => p !== value)
        : [...d.preferences, value],
    }))
  }

  async function saveEdit() {
    if (!draft.name || !draft.age || !draft.city) {
      Alert.alert('Required', 'Name, age, and city are required')
      return
    }
    const ok = await updateProfile({
      name: draft.name.trim(),
      age: parseInt(draft.age, 10),
      city: draft.city.trim(),
      bio: draft.bio.trim(),
      gender: draft.gender,
      preferences: draft.preferences,
    })
    if (ok) setEditing(false)
    else Alert.alert('Error', 'Could not save changes')
  }

  async function playIntro() {
    if (!intro) return
    await soundRef.current?.unloadAsync()
    const { sound } = await Audio.Sound.createAsync({ uri: intro.audio_url }, { shouldPlay: true })
    soundRef.current = sound
    setPlaying(true)
    sound.setOnPlaybackStatusUpdate((status: any) => {
      if (status.didJustFinish) setPlaying(false)
    })
  }

  async function handleSignOut() {
    Alert.alert('Sign out', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: signOut },
    ])
  }

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#E91E8C" />

  const status = intro ? (STATUS_LABEL[intro.moderation_status] ?? STATUS_LABEL.pending) : null

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{profile?.name?.[0]?.toUpperCase() ?? '?'}</Text>
        </View>
        {!editing ? (
          <>
            <Text style={styles.name}>{profile?.name}, {profile?.age}</Text>
            <Text style={styles.city}>{profile?.city}</Text>
            {profile?.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
          </>
        ) : null}
      </View>

      {/* Stats row */}
      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={styles.statNum}>{matchCount}</Text>
          <Text style={styles.statLabel}>matches</Text>
        </View>
      </View>

      {/* Voice intro card */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Your voice intro</Text>
        {intro ? (
          <View style={styles.introCard}>
            <View style={styles.introMeta}>
              <Text style={styles.introDuration}>{intro.duration}s</Text>
              <View style={[styles.statusBadge, { backgroundColor: status!.color + '20' }]}>
                <Text style={[styles.statusText, { color: status!.color }]}>{status!.text}</Text>
              </View>
            </View>
            <Pressable style={styles.playBtn} onPress={playIntro}>
              <Text style={styles.playBtnText}>{playing ? '⏸ Playing...' : '▶ Play my intro'}</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={styles.noIntro}>No active intro</Text>
        )}
        <Pressable style={styles.rerecordBtn} onPress={() => router.push('/(onboarding)/record-intro')}>
          <Text style={styles.rerecordText}>🎙 Record new intro</Text>
        </Pressable>
      </View>

      {/* Edit profile */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Profile</Text>
        {!editing ? (
          <Pressable style={styles.editBtn} onPress={startEdit}>
            <Text style={styles.editBtnText}>Edit profile</Text>
          </Pressable>
        ) : (
          <View>
            <TextInput
              style={styles.input}
              value={draft.name}
              onChangeText={t => setDraft(d => ({ ...d, name: t }))}
              placeholder="Name"
            />
            <TextInput
              style={styles.input}
              value={draft.age}
              onChangeText={t => setDraft(d => ({ ...d, age: t }))}
              placeholder="Age"
              keyboardType="number-pad"
            />
            <TextInput
              style={styles.input}
              value={draft.city}
              onChangeText={t => setDraft(d => ({ ...d, city: t }))}
              placeholder="City"
            />
            <TextInput
              style={[styles.input, styles.bioInput]}
              value={draft.bio}
              onChangeText={t => setDraft(d => ({ ...d, bio: t }))}
              placeholder="Short bio (optional)"
              multiline
              numberOfLines={3}
            />
            <Text style={styles.fieldLabel}>I am</Text>
            <View style={styles.toggleRow}>
              {GENDER_OPTIONS.map(opt => (
                <Pressable
                  key={opt.value}
                  style={[styles.toggleBtn, draft.gender === opt.value && styles.toggleSelected]}
                  onPress={() => setDraft(d => ({ ...d, gender: opt.value }))}
                >
                  <Text style={[styles.toggleText, draft.gender === opt.value && styles.toggleTextSelected]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.fieldLabel}>Looking for <Text style={styles.optional}>(optional)</Text></Text>
            <View style={[styles.toggleRow, { marginBottom: 16 }]}>
              {PREF_OPTIONS.map(opt => (
                <Pressable
                  key={opt.value}
                  style={[styles.toggleBtn, draft.preferences.includes(opt.value) && styles.toggleSelected]}
                  onPress={() => togglePref(opt.value)}
                >
                  <Text style={[styles.toggleText, draft.preferences.includes(opt.value) && styles.toggleTextSelected]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable style={styles.saveBtn} onPress={saveEdit} disabled={saving}>
              <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save changes'}</Text>
            </Pressable>
            <Pressable style={styles.cancelBtn} onPress={() => setEditing(false)}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Sign out */}
      <Pressable style={styles.signOutBtn} onPress={handleSignOut}>
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 24, paddingBottom: 48 },

  header: { alignItems: 'center', marginBottom: 24 },
  avatar: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: '#E91E8C', justifyContent: 'center', alignItems: 'center',
    marginBottom: 12,
  },
  avatarText: { color: 'white', fontSize: 32, fontWeight: 'bold' },
  name: { fontSize: 24, fontWeight: 'bold', marginBottom: 4 },
  city: { fontSize: 16, color: '#666', marginBottom: 8 },
  bio: { fontSize: 14, color: '#888', textAlign: 'center' },

  statsRow: { flexDirection: 'row', justifyContent: 'center', marginBottom: 24 },
  stat: { alignItems: 'center', paddingHorizontal: 24 },
  statNum: { fontSize: 28, fontWeight: 'bold', color: '#E91E8C' },
  statLabel: { fontSize: 12, color: '#999', marginTop: 2 },

  section: { marginBottom: 28 },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: '#999', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 },

  introCard: { backgroundColor: '#f9f9f9', borderRadius: 12, padding: 16, marginBottom: 12 },
  introMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  introDuration: { fontSize: 16, fontWeight: '600', color: '#333' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  statusText: { fontSize: 12, fontWeight: '600' },
  playBtn: { backgroundColor: '#E91E8C', borderRadius: 8, padding: 12, alignItems: 'center' },
  playBtnText: { color: 'white', fontWeight: '600' },
  noIntro: { color: '#999', marginBottom: 12 },

  rerecordBtn: { borderWidth: 1, borderColor: '#E91E8C', borderRadius: 8, padding: 12, alignItems: 'center' },
  rerecordText: { color: '#E91E8C', fontWeight: '600' },

  editBtn: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, alignItems: 'center' },
  editBtnText: { color: '#333', fontWeight: '600' },

  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, marginBottom: 12, fontSize: 15 },
  bioInput: { minHeight: 80, textAlignVertical: 'top' },
  saveBtn: { backgroundColor: '#E91E8C', borderRadius: 8, padding: 14, alignItems: 'center', marginBottom: 10 },
  saveBtnText: { color: 'white', fontWeight: 'bold', fontSize: 15 },
  cancelBtn: { alignItems: 'center', padding: 10 },
  cancelBtnText: { color: '#999', fontSize: 15 },

  signOutBtn: { marginTop: 8, alignItems: 'center', padding: 16 },
  signOutText: { color: '#ef4444', fontWeight: '600', fontSize: 15 },

  fieldLabel: { fontSize: 14, fontWeight: '600', color: '#333', marginBottom: 10 },
  optional: { fontWeight: '400', color: '#999' },
  toggleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  toggleBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderWidth: 1, borderColor: '#ccc' },
  toggleSelected: { backgroundColor: '#E91E8C', borderColor: '#E91E8C' },
  toggleText: { fontSize: 14, color: '#333' },
  toggleTextSelected: { color: 'white', fontWeight: '600' },
})
