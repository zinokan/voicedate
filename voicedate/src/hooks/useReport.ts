import { supabase } from '../lib/supabase'

type ReportArgs = {
  userId: string
  reason: string
}

export function useReport() {
  async function reportUser({ userId, reason }: ReportArgs): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser()

    // Suspend user immediately
    await supabase
      .from('users')
      .update({ account_status: 'suspended' })
      .eq('id', userId)

    // Queue for manual review
    await supabase.from('review_queue').insert({
      user_id: userId,
      reason: 'reported',
      reporter_id: user!.id,
      flags: { reporter_reason: reason },
    })

    // Block to prevent future contact
    await supabase.from('blocks').insert({
      blocker_id: user!.id,
      blocked_id: userId,
    })
  }

  return { reportUser }
}
