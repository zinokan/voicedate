import { renderHook, act } from '@testing-library/react-native'
import { useAudioRecorder } from '../src/hooks/useAudioRecorder'

const mockRecording = {
  stopAndUnloadAsync: jest.fn().mockResolvedValue(undefined),
  getURI: jest.fn().mockReturnValue('file://test.m4a'),
  getStatusAsync: jest.fn().mockResolvedValue({ durationMillis: 15000 }),
}

jest.mock('expo-av', () => ({
  Audio: {
    requestPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
    setAudioModeAsync: jest.fn().mockResolvedValue(undefined),
    Recording: {
      createAsync: jest.fn().mockResolvedValue({ recording: mockRecording }),
    },
    RecordingOptionsPresets: { HIGH_QUALITY: {} },
  },
}))

beforeEach(() => {
  jest.clearAllMocks()
  mockRecording.stopAndUnloadAsync.mockResolvedValue(undefined)
  mockRecording.getURI.mockReturnValue('file://test.m4a')
  mockRecording.getStatusAsync.mockResolvedValue({ durationMillis: 15000 })
})

test('startRecording sets isRecording to true', async () => {
  const { result } = renderHook(() => useAudioRecorder())
  await act(async () => { await result.current.startRecording() })
  expect(result.current.isRecording).toBe(true)
})

test('stopRecording returns uri and duration in seconds', async () => {
  const { result } = renderHook(() => useAudioRecorder())
  await act(async () => { await result.current.startRecording() })
  let file: { uri: string; duration: number } | null = null
  await act(async () => { file = await result.current.stopRecording() })
  expect(file?.uri).toBe('file://test.m4a')
  expect(file?.duration).toBe(15)
})

test('stopRecording sets isRecording to false', async () => {
  const { result } = renderHook(() => useAudioRecorder())
  await act(async () => { await result.current.startRecording() })
  await act(async () => { await result.current.stopRecording() })
  expect(result.current.isRecording).toBe(false)
})
