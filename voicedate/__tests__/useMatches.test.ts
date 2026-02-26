import { renderHook, waitFor } from '@testing-library/react-native'
import { useMatches } from '../src/hooks/useMatches'

const mockMatches = [
  {
    id: 'm1',
    user_a_id: 'me',
    user_b_id: 'u2',
    created_at: '2026-02-24T00:00:00Z',
    users_a: { id: 'me', name: 'Me' },
    users_b: { id: 'u2', name: 'Alex' },
  },
]

const mockChannel = {
  on: jest.fn().mockReturnThis(),
  subscribe: jest.fn().mockReturnThis(),
}

jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'me' } } }),
    },
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      or: jest.fn().mockReturnThis(),
      order: jest.fn().mockResolvedValue({ data: mockMatches, error: null }),
    })),
    channel: jest.fn(() => mockChannel),
    removeChannel: jest.fn(),
  },
}))

test('loads matches and maps otherUser correctly', async () => {
  const { result } = renderHook(() => useMatches())
  await waitFor(() => expect(result.current.matches.length).toBe(1))
  expect(result.current.matches[0].otherUser.name).toBe('Alex')
})

test('otherUser is user_a when current user is user_b', async () => {
  const { supabase } = require('../src/lib/supabase')
  supabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'u2' } } })
  const { result } = renderHook(() => useMatches())
  await waitFor(() => expect(result.current.matches.length).toBe(1))
  expect(result.current.matches[0].otherUser.name).toBe('Me')
})
