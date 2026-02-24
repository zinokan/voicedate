import React from 'react'
import { render, fireEvent, waitFor } from '@testing-library/react-native'
import ProfileSetupScreen from '../app/(onboarding)/profile-setup'

const mockUpsert = jest.fn().mockResolvedValue({ error: null })

jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }),
    },
    from: jest.fn(() => ({
      upsert: mockUpsert,
    })),
  },
}))

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn() },
}))

test('saves profile data to supabase users table', async () => {
  const { getByPlaceholderText, getByText } = render(<ProfileSetupScreen />)
  fireEvent.changeText(getByPlaceholderText('Your name'), 'Alex')
  fireEvent.changeText(getByPlaceholderText('Age'), '28')
  fireEvent.changeText(getByPlaceholderText('City'), 'London')
  fireEvent.press(getByText('Continue'))
  await waitFor(() => {
    const { supabase } = require('../src/lib/supabase')
    expect(supabase.from).toHaveBeenCalledWith('users')
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Alex', age: 28, city: 'London' })
    )
  })
})
