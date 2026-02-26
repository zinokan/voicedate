import { useState, useRef } from 'react'

export function useAudioRecorder() {
  const [isRecording, setIsRecording] = useState(false)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recordingRef = useRef<any>(null)

  async function startRecording() {
    // Lazy require ensures jest.mock factory runs after test-level const declarations
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Audio } = require('expo-av') as typeof import('expo-av')
    await Audio.requestPermissionsAsync()
    await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true })
    const { recording } = await Audio.Recording.createAsync(
      Audio.RecordingOptionsPresets.HIGH_QUALITY
    )
    recordingRef.current = recording
    setIsRecording(true)
  }

  async function stopRecording(): Promise<{ uri: string; duration: number } | null> {
    if (!recordingRef.current) return null
    await recordingRef.current.stopAndUnloadAsync()
    const status = await recordingRef.current.getStatusAsync()
    const uri = recordingRef.current.getURI()
    recordingRef.current = null
    setIsRecording(false)
    if (!uri) return null
    return { uri, duration: Math.round((status as any).durationMillis / 1000) }
  }

  return { isRecording, startRecording, stopRecording }
}
