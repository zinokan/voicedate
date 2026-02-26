import React, { useEffect, useRef, useState } from 'react'
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native'
import { Audio } from 'expo-av'
import { useDiscover, IntroCard } from '../../src/hooks/useDiscover'

export default function DiscoverScreen() {
  const { intros, loading, listenCount, dailyLimit, recordListen } = useDiscover()
  const [isPlaying, setIsPlaying] = useState(false)
  const [acting, setActing] = useState(false)
  const soundRef = useRef<Audio.Sound | null>(null)

  useEffect(() => {
    return () => { soundRef.current?.unloadAsync() }
  }, [])

  async function playIntro(url: string) {
    await soundRef.current?.unloadAsync()
    const { sound } = await Audio.Sound.createAsync({ uri: url }, { shouldPlay: true })
    soundRef.current = sound
    setIsPlaying(true)
    sound.setOnPlaybackStatusUpdate((status: any) => {
      if (status.didJustFinish) setIsPlaying(false)
    })
  }

  async function handleAction(card: IntroCard, optedIn: boolean) {
    if (acting) return
    setActing(true)
    await soundRef.current?.stopAsync()
    setIsPlaying(false)
    await recordListen(card.users.id, optedIn)
    setActing(false)
  }

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#E91E8C" />

  if (listenCount >= dailyLimit || intros.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTitle}>
          {listenCount >= dailyLimit ? `That's your ${dailyLimit} for today` : 'No more intros right now'}
        </Text>
        <Text style={styles.emptyBody}>Come back tomorrow for more voices</Text>
      </View>
    )
  }

  const current = intros[0]

  return (
    <View style={styles.container}>
      <Text style={styles.counter}>{listenCount}/{dailyLimit} today</Text>
      <View style={styles.card}>
        <Text style={styles.name}>{current.users.name}, {current.users.age}</Text>
        <Text style={styles.city}>{current.users.city}</Text>
        <Pressable style={styles.playButton} onPress={() => playIntro(current.audio_url)}>
          <Text style={styles.playText}>{isPlaying ? '⏸ Playing...' : '▶ Play intro'}</Text>
        </Pressable>
        <View style={styles.actions}>
          <Pressable style={[styles.actionBtn, styles.skip]} onPress={() => handleAction(current, false)} disabled={acting}>
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
          <Pressable style={[styles.actionBtn, styles.optin]} onPress={() => handleAction(current, true)} disabled={acting}>
            <Text style={styles.optinText}>I'm interested</Text>
          </Pressable>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  counter: { textAlign: 'right', color: '#999', marginBottom: 16 },
  card: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  name: { fontSize: 28, fontWeight: 'bold' },
  city: { fontSize: 16, color: '#666', marginBottom: 32 },
  playButton: { backgroundColor: '#f5f5f5', borderRadius: 50, width: 100, height: 100, justifyContent: 'center', alignItems: 'center', marginBottom: 48 },
  playText: { fontSize: 16, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 16, width: '100%' },
  actionBtn: { flex: 1, padding: 16, borderRadius: 8, alignItems: 'center' },
  skip: { backgroundColor: '#eee' },
  optin: { backgroundColor: '#E91E8C' },
  skipText: { fontWeight: 'bold', color: '#333' },
  optinText: { fontWeight: 'bold', color: 'white' },
  emptyTitle: { fontSize: 22, fontWeight: 'bold', marginBottom: 8, textAlign: 'center' },
  emptyBody: { color: '#666', textAlign: 'center' },
})
