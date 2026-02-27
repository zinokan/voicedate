import React, { useEffect, useState } from 'react'
import { Slot, router, useSegments } from 'expo-router'
import { supabase } from '../src/lib/supabase'
import { registerPushToken } from '../src/lib/notifications'
import type { Session } from '@supabase/supabase-js'

export default function RootLayout() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const segments = useSegments()

  useEffect(() => {
    // Get initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
    })

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (loading) return

    const inAuthGroup = segments[0] === '(auth)'

    if (!session && !inAuthGroup) {
      // Not authenticated, redirect to sign-in
      router.replace('/(auth)/sign-in')
    } else if (session && inAuthGroup) {
      // Authenticated but in auth group, redirect to app
      router.replace('/(tabs)/discover')
    } else if (session) {
      // Register push token whenever session is active
      registerPushToken().catch(console.warn)
    }
  }, [session, loading, segments])

  return <Slot />
}
