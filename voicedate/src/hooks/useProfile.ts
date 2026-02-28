import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

export type UserProfile = {
  id: string
  name: string
  age: number
  city: string
  bio: string
  gender: string
  preferences: string[]
}

export type ActiveIntro = {
  id: string
  audio_url: string
  duration: number
  moderation_status: string
  created_at: string
} | null

export function useProfile() {
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [intro, setIntro] = useState<ActiveIntro>(null)
  const [matchCount, setMatchCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => { loadProfile() }, [])

  async function loadProfile() {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const [{ data: profileData }, { data: introData }, { count }] = await Promise.all([
      supabase
        .from('users')
        .select('id, name, age, city, bio, gender, preferences')
        .eq('id', user.id)
        .single(),
      supabase
        .from('voice_intros')
        .select('id, audio_url, duration, moderation_status, created_at')
        .eq('user_id', user.id)
        .in('moderation_status', ['pending', 'clean', 'reviewed_ok'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('matches')
        .select('id', { count: 'exact', head: true })
        .or(`user_a_id.eq.${user.id},user_b_id.eq.${user.id}`),
    ])

    setProfile(profileData)
    setIntro(introData)
    setMatchCount(count ?? 0)
    setLoading(false)
  }

  async function updateProfile(updates: Partial<Pick<UserProfile, 'name' | 'age' | 'city' | 'bio' | 'gender' | 'preferences'>>) {
    if (!profile) return false
    setSaving(true)
    const { error } = await supabase.from('users').update(updates).eq('id', profile.id)
    setSaving(false)
    if (!error) setProfile(prev => prev ? { ...prev, ...updates } : prev)
    return !error
  }

  async function signOut() {
    await supabase.auth.signOut()
  }

  return { profile, intro, matchCount, loading, saving, updateProfile, signOut }
}
