import React from 'react'
import { render, fireEvent, waitFor } from '@testing-library/react-native'
import SignUpScreen from '../app/(auth)/sign-up'

jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      signUp: jest.fn().mockResolvedValue({ data: { user: { id: '123' } }, error: null }),
    },
  },
}))

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn() },
}))

test('sign up calls supabase with email and password', async () => {
  const { getByPlaceholderText, getByText } = render(<SignUpScreen />)
  fireEvent.changeText(getByPlaceholderText('Email'), 'test@example.com')
  fireEvent.changeText(getByPlaceholderText('Password'), 'password123')
  fireEvent.press(getByText('Create Account'))
  await waitFor(() => {
    const { supabase } = require('../src/lib/supabase')
    expect(supabase.auth.signUp).toHaveBeenCalledWith({
      email: 'test@example.com',
      password: 'password123',
    })
  })
})
