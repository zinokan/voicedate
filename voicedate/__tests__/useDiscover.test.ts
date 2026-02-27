import { renderHook, waitFor } from '@testing-library/react-native'
import { useDiscover } from '../src/hooks/useDiscover'

const mockIntros = [
  { id: '1', audio_url: 'https://example.com/1.m4a', duration: 30, users: { id: 'u1', name: 'Sam', age: 25, city: 'NYC' } },
  { id: '2', audio_url: 'https://example.com/2.m4a', duration: 45, users: { id: 'u2', name: 'Jordan', age: 30, city: 'LA' } },
]

jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'me' } } }),
    },
    from: jest.fn((table: string) => {
      if (table === 'listens') {
        return {
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          gte: jest.fn().mockResolvedValue({ data: [], error: null }),
        }
      }
      return {
        select: jest.fn().mockReturnThis(),
        neq: jest.fn().mockReturnThis(),
        in: jest.fn().mockReturnThis(),
        not: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue({ data: mockIntros, error: null }),
      }
    }),
  },
}))

test('loads intros excluding current user', async () => {
  const { result } = renderHook(() => useDiscover())
  await waitFor(() => expect(result.current.intros.length).toBe(2))
})

test('starts with listenCount of 0', async () => {
  const { result } = renderHook(() => useDiscover())
  await waitFor(() => expect(result.current.listenCount).toBe(0))
})

test('dailyLimit is 10', async () => {
  const { result } = renderHook(() => useDiscover())
  await waitFor(() => expect(result.current.dailyLimit).toBe(10))
})
