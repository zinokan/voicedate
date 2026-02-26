import React, { useEffect, useRef, useState } from 'react'
import { View, FlatList, Pressable, Text, StyleSheet, ActivityIndicator, Alert } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { Audio } from 'expo-av'
import { supabase } from '../../src/lib/supabase'
import { useAudioRecorder } from '../../src/hooks/useAudioRecorder'

type Message = {
  id: string
  sender_id: string
  audio_url: string
  duration: number
  listened_at: string | null
  created_at: string
}

const MAX_MESSAGE_DURATION = 90

export default function ConversationScreen() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>()
  const [messages, setMessages] = useState<Message[]>([])
  const [myId, setMyId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const { isRecording, startRecording, stopRecording } = useAudioRecorder()
  const soundRef = useRef<Audio.Sound | null>(null)
  const listRef = useRef<FlatList>(null)

  useEffect(() => {
    loadMessages()
    const channel = supabase
      .channel(`conversation-${matchId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `match_id=eq.${matchId}`,
      }, (payload) => {
        setMessages(prev => [...prev, payload.new as Message])
      })
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'messages',
        filter: `match_id=eq.${matchId}`,
      }, (payload) => {
        setMessages(prev => prev.map(m => m.id === payload.new.id ? { ...m, ...payload.new } : m))
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
      soundRef.current?.unloadAsync()
    }
  }, [matchId])

  async function loadMessages() {
    const { data: { user } } = await supabase.auth.getUser()
    setMyId(user!.id)
    const { data, error } = await supabase
      .from('messages')
      .select('id, sender_id, audio_url, duration, listened_at, created_at')
      .eq('match_id', matchId)
      .order('created_at', { ascending: true })
    setLoading(false)
    if (!error && data) setMessages(data)
  }

  async function playMessage(msg: Message) {
    await soundRef.current?.unloadAsync()
    const { sound } = await Audio.Sound.createAsync({ uri: msg.audio_url }, { shouldPlay: true })
    soundRef.current = sound
    // Mark as listened if received message not yet listened to
    if (msg.sender_id !== myId && !msg.listened_at) {
      await supabase
        .from('messages')
        .update({ listened_at: new Date().toISOString() })
        .eq('id', msg.id)
    }
  }

  async function handleSend() {
    const file = await stopRecording()
    if (!file) return
    if (file.duration > MAX_MESSAGE_DURATION) {
      Alert.alert('Too long', 'Maximum 90 seconds per message')
      return
    }
    setUploading(true)
    const { data: { user } } = await supabase.auth.getUser()
    const filename = `${user!.id}-msg-${Date.now()}.m4a`
    const response = await fetch(file.uri)
    const blob = await response.blob()
    const { error: storageError } = await supabase.storage
      .from('audio')
      .upload(filename, blob, { contentType: 'audio/m4a' })
    if (storageError) {
      Alert.alert('Upload failed', storageError.message)
      setUploading(false)
      return
    }
    const { data: { publicUrl } } = supabase.storage.from('audio').getPublicUrl(filename)
    await supabase.from('messages').insert({
      match_id: matchId,
      sender_id: user!.id,
      audio_url: publicUrl,
      duration: file.duration,
    })
    setUploading(false)
  }

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#E91E8C" />

  return (
    <View style={styles.container}>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={m => m.id}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ padding: 16 }}
        renderItem={({ item }) => (
          <Pressable
            style={[styles.bubble, item.sender_id === myId ? styles.mine : styles.theirs]}
            onPress={() => playMessage(item)}
          >
            <Text style={item.sender_id === myId ? styles.bubbleTextMine : styles.bubbleTextTheirs}>
              ▶ {item.duration}s voice note
            </Text>
            {item.sender_id === myId && item.listened_at && (
              <Text style={styles.receipt}>Listened</Text>
            )}
          </Pressable>
        )}
      />
      <View style={styles.recorder}>
        <Pressable
          style={[styles.recordBtn, isRecording && styles.recordingActive]}
          onPress={isRecording ? handleSend : startRecording}
          disabled={uploading}
        >
          <Text style={styles.recordBtnText}>
            {uploading ? 'Sending...' : isRecording ? '⏹ Send' : '🎙 Hold to record'}
          </Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  bubble: { maxWidth: '75%', marginVertical: 4, padding: 12, borderRadius: 16 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#E91E8C' },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#f0f0f0' },
  bubbleTextMine: { color: 'white', fontSize: 14 },
  bubbleTextTheirs: { color: '#333', fontSize: 14 },
  receipt: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 4, alignSelf: 'flex-end' },
  recorder: { padding: 16, borderTopWidth: 1, borderColor: '#eee', backgroundColor: '#fff' },
  recordBtn: { backgroundColor: '#E91E8C', borderRadius: 8, padding: 16, alignItems: 'center' },
  recordingActive: { backgroundColor: '#c0175e' },
  recordBtnText: { color: 'white', fontWeight: 'bold', fontSize: 16 },
})
