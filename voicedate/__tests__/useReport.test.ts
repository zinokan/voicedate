import { renderHook } from '@testing-library/react-native'
import { act } from '@testing-library/react-native'
import { useReport } from '../src/hooks/useReport'

const mockUpdate = jest.fn().mockReturnValue({ eq: jest.fn().mockResolvedValue({ error: null }) })
const mockInsert = jest.fn().mockResolvedValue({ error: null })
const mockBlockInsert = jest.fn().mockResolvedValue({ error: null })

jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'reporter-id' } } }),
    },
    from: jest.fn((table: string) => {
      if (table === 'users') return { update: mockUpdate }
      if (table === 'review_queue') return { insert: mockInsert }
      if (table === 'blocks') return { insert: mockBlockInsert }
      return {}
    }),
  },
}))

test('suspends user and creates review_queue entry on report', async () => {
  const { result } = renderHook(() => useReport())
  await act(async () => {
    await result.current.reportUser({ userId: 'bad-user-id', reason: 'harassment' })
  })
  expect(mockInsert).toHaveBeenCalledWith(
    expect.objectContaining({
      user_id: 'bad-user-id',
      reason: 'reported',
      reporter_id: 'reporter-id',
    })
  )
})

test('blocks the reported user', async () => {
  const { result } = renderHook(() => useReport())
  await act(async () => {
    await result.current.reportUser({ userId: 'bad-user-id', reason: 'spam' })
  })
  expect(mockBlockInsert).toHaveBeenCalledWith(
    expect.objectContaining({
      blocker_id: 'reporter-id',
      blocked_id: 'bad-user-id',
    })
  )
})
