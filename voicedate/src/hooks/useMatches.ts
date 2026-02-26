import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

export type Match = {
  id: string
  user_a_id: string
  user_b_id: string
  created_at: string
  otherUser: { id: string; name: string }
}

export function useMatches() {
  const [matches, setMatches] = useState<Match[]>([])
  const [loading, setLoading] = useState(true)
  const [myId, setMyId] = useState<string | null>(null)

  useEffect(() => { loadMatches() }, [])

  async function loadMatches() {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    setMyId(user!.id)
    const { data, error } = await supabase
      .from('matches')
      .select(`
        id, user_a_id, user_b_id, created_at,
        users_a:users!matches_user_a_id_fkey(id, name),
        users_b:users!matches_user_b_id_fkey(id, name)
      `)
      .or(`user_a_id.eq.${user!.id},user_b_id.eq.${user!.id}`)
      .order('created_at', { ascending: false })
    setLoading(false)
    if (!error && data) {
      setMatches(data.map((m: any) => ({
        id: m.id,
        user_a_id: m.user_a_id,
        user_b_id: m.user_b_id,
        created_at: m.created_at,
        otherUser: m.user_a_id === user!.id ? m.users_b : m.users_a,
      })))
    }
  }

  // Real-time: new matches
  useEffect(() => {
    if (!myId) return
    const channel = supabase
      .channel(`matches-${myId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'matches' }, () => {
        loadMatches()
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [myId])

  return { matches, loading, reload: loadMatches }
}
