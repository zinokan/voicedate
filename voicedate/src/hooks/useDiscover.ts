import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

export type IntroCard = {
  id: string
  audio_url: string
  duration: number
  users: { id: string; name: string; age: number; city: string }
}

const DAILY_LIMIT = 10

export function useDiscover() {
  const [intros, setIntros] = useState<IntroCard[]>([])
  const [listenCount, setListenCount] = useState(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => { loadIntros() }, [])

  async function loadIntros() {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()

    // Get IDs already listened to
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)

    const { data: listened } = await supabase
      .from('listens')
      .select('target_id')
      .eq('listener_id', user!.id)
      .gte('listened_at', todayStart.toISOString())
    const listenedIds = listened?.map((l: any) => l.target_id) ?? []
    setListenCount(listenedIds.length)

    const query = supabase
      .from('voice_intros')
      .select('id, audio_url, duration, users(id, name, age, city)')
      .neq('user_id', user!.id)
      .in('moderation_status', ['clean', 'reviewed_ok'])
      .limit(DAILY_LIMIT - listenedIds.length)

    if (listenedIds.length > 0) {
      query.not('user_id', 'in', `(${listenedIds.join(',')})`)
    }

    const { data, error } = await query
    setLoading(false)
    if (!error && data) setIntros(data as IntroCard[])
  }

  async function recordListen(targetUserId: string, optedIn: boolean) {
    const { data: { user } } = await supabase.auth.getUser()

    // Optimistic update: remove from view immediately for snappy UX
    const removedIntro = intros.find(i => i.users.id === targetUserId)
    setIntros(prev => prev.filter(i => i.users.id !== targetUserId))
    setListenCount(c => c + 1)

    const { error } = await supabase.from('listens').upsert({
      listener_id: user!.id,
      target_id: targetUserId,
      opted_in: optedIn,
    })

    if (error) {
      // Rollback optimistic update on failure
      if (removedIntro) setIntros(prev => [removedIntro, ...prev])
      setListenCount(c => c - 1)
      // Silent failure — user can retry by seeing the intro again
      console.warn('Failed to record listen:', error.message)
    }
  }

  return { intros, loading, listenCount, dailyLimit: DAILY_LIMIT, recordListen, reload: loadIntros }
}
