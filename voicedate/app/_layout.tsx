import React, { useEffect, useRef, useState } from 'react'
import { Slot, router, useSegments } from 'expo-router'
import { supabase } from '../src/lib/supabase'
import { registerPushToken } from '../src/lib/notifications'
import type { Session } from '@supabase/supabase-js'

type OnboardingStatus = 'needs_profile' | 'needs_intro' | 'complete'

async function checkOnboarding(userId: string): Promise<OnboardingStatus> {
  const [{ data: profile }, { data: intro }] = await Promise.all([
    supabase.from('users').select('id').eq('id', userId).maybeSingle(),
    supabase
      .from('voice_intros')
      .select('id')
      .eq('user_id', userId)
      .in('moderation_status', ['pending', 'clean', 'reviewed_ok'])
      .limit(1)
      .maybeSingle(),
  ])
  if (!profile) return 'needs_profile'
  if (!intro) return 'needs_intro'
  return 'complete'
}

export default function RootLayout() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [onboardingStatus, setOnboardingStatus] = useState<OnboardingStatus | null>(null)
  const segments = useSegments()
  // recheckingRef blocks the routing effect while an async onboarding
  // check is in flight. Must be a ref (not state) so the routing effect
  // can read it synchronously in the same render cycle.
  const recheckingRef = useRef(false)
  const prevInOnboardingRef = useRef(false)

  // 1. Auth listener
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      if (!session) setOnboardingStatus(null)
    })

    return () => subscription.unsubscribe()
  }, [])

  // 2. Run onboarding check whenever the signed-in user changes
  useEffect(() => {
    if (!session) return
    recheckingRef.current = true
    checkOnboarding(session.user.id)
      .then(status => { recheckingRef.current = false; setOnboardingStatus(status) })
      .catch(() => { recheckingRef.current = false; setOnboardingStatus('complete') })
  }, [session?.user.id])

  // 3. Re-check when leaving the onboarding group (e.g. after recording intro).
  //    MUST be declared before the routing effect so the ref is set first.
  useEffect(() => {
    const inOnboarding = segments[0] === '(onboarding)'
    if (prevInOnboardingRef.current && !inOnboarding && session) {
      recheckingRef.current = true
      checkOnboarding(session.user.id)
        .then(status => { recheckingRef.current = false; setOnboardingStatus(status) })
        .catch(() => { recheckingRef.current = false; setOnboardingStatus('complete') })
    }
    prevInOnboardingRef.current = inOnboarding
  }, [segments])

  // 4. Routing — runs after effects 2 & 3 in the same render cycle
  useEffect(() => {
    if (loading || recheckingRef.current) return

    const inAuthGroup = segments[0] === '(auth)'
    const inOnboardingGroup = segments[0] === '(onboarding)'

    if (!session) {
      if (!inAuthGroup) router.replace('/(auth)/sign-in')
      return
    }

    if (onboardingStatus === null) return  // check still in flight
    if (inOnboardingGroup) return          // let onboarding proceed

    if (onboardingStatus === 'needs_profile') {
      router.replace('/(onboarding)/profile-setup')
    } else if (onboardingStatus === 'needs_intro') {
      router.replace('/(onboarding)/record-intro')
    } else {
      // complete
      if (inAuthGroup) router.replace('/(tabs)/discover')
      registerPushToken().catch(console.warn)
    }
  }, [session, loading, segments, onboardingStatus])

  return <Slot />
}
