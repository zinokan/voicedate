import { registerPushToken } from '../src/lib/notifications'

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted' }),
  requestPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted' }),
  getExpoPushTokenAsync: jest.fn().mockResolvedValue({ data: 'ExponentPushToken[abc123]' }),
}))

const mockUpdate = jest.fn().mockReturnValue({ eq: jest.fn().mockResolvedValue({ error: null }) })

jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }),
    },
    from: jest.fn(() => ({ update: mockUpdate })),
  },
}))

test('registers push token and saves to users table', async () => {
  await registerPushToken()
  const { supabase } = require('../src/lib/supabase')
  expect(supabase.from).toHaveBeenCalledWith('users')
  expect(mockUpdate).toHaveBeenCalledWith({ push_token: 'ExponentPushToken[abc123]' })
})
