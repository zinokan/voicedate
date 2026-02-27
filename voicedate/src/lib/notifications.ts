import * as Notifications from 'expo-notifications'
import { supabase } from './supabase'

export async function registerPushToken(): Promise<void> {
  const { status: existingStatus } = await Notifications.getPermissionsAsync()
  let finalStatus = existingStatus

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync()
    finalStatus = status
  }

  if (finalStatus !== 'granted') {
    console.warn('Push notification permission not granted')
    return
  }

  const { data: token } = await Notifications.getExpoPushTokenAsync()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const { error } = await supabase
    .from('users')
    .update({ push_token: token })
    .eq('id', user.id)

  if (error) {
    console.warn('Failed to save push token:', error.message)
  }
}
