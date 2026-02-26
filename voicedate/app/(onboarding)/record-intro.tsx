import React, { useState } from 'react'
import { View, Text, Pressable, StyleSheet, Alert, ActivityIndicator } from 'react-native'
import { router } from 'expo-router'
import { supabase } from '../../src/lib/supabase'
import { useAudioRecorder } from '../../src/hooks/useAudioRecorder'

const MAX_DURATION = 60

export default function RecordIntroScreen() {
  const { isRecording, startRecording, stopRecording } = useAudioRecorder()
  const [recordedFile, setRecordedFile] = useState<{ uri: string; duration: number } | null>(null)
  const [uploading, setUploading] = useState(false)

  async function handleStop() {
    const file = await stopRecording()
    if (!file) return
    if (file.duration > MAX_DURATION) {
      Alert.alert('Too long', 'Maximum 60 seconds. Please re-record.')
      return
    }
    setRecordedFile(file)
  }

  async function handleUpload() {
    if (!recordedFile) return
    setUploading(true)
    const { data: { user } } = await supabase.auth.getUser()
    const filename = `${user!.id}-intro-${Date.now()}.m4a`
    const response = await fetch(recordedFile.uri)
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
    const { error: dbError } = await supabase.from('voice_intros').insert({
      user_id: user!.id,
      audio_url: publicUrl,
      duration: recordedFile.duration,
    })
    setUploading(false)
    if (dbError) {
      Alert.alert('Error', dbError.message)
      return
    }
    router.replace('/(tabs)/discover')
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Record your intro</Text>
      <Text style={styles.prompt}>Tell us something interesting about you (max 60s)</Text>
      {uploading ? (
        <ActivityIndicator size="large" color="#E91E8C" style={{ marginTop: 48 }} />
      ) : !recordedFile ? (
        <Pressable
          style={[styles.recordButton, isRecording && styles.recording]}
          onPress={isRecording ? handleStop : startRecording}
        >
          <Text style={styles.recordButtonText}>
            {isRecording ? '⏹ Stop' : '🎙 Record'}
          </Text>
        </Pressable>
      ) : (
        <View style={styles.preview}>
          <Text style={styles.duration}>{recordedFile.duration}s recorded</Text>
          <Pressable style={styles.button} onPress={handleUpload}>
            <Text style={styles.buttonText}>Use this intro</Text>
          </Pressable>
          <Pressable style={styles.secondary} onPress={() => setRecordedFile(null)}>
            <Text style={styles.secondaryText}>Re-record</Text>
          </Pressable>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, paddingTop: 60, alignItems: 'center' },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 12 },
  prompt: { fontSize: 16, color: '#666', textAlign: 'center', marginBottom: 48 },
  recordButton: { width: 120, height: 120, borderRadius: 60, backgroundColor: '#E91E8C', justifyContent: 'center', alignItems: 'center' },
  recording: { backgroundColor: '#c0175e' },
  recordButtonText: { color: 'white', fontWeight: 'bold', fontSize: 16, textAlign: 'center' },
  preview: { alignItems: 'center', width: '100%' },
  duration: { fontSize: 18, marginBottom: 24, color: '#333' },
  button: { backgroundColor: '#E91E8C', borderRadius: 8, padding: 16, alignItems: 'center', width: '100%' },
  buttonText: { color: 'white', fontWeight: 'bold', fontSize: 16 },
  secondary: { marginTop: 12 },
  secondaryText: { color: '#E91E8C', fontSize: 16 },
})
