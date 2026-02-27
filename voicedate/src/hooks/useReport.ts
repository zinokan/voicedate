import { supabase } from '../lib/supabase'

type ReportArgs = {
  userId: string
  reason: string
}

export function useReport() {
  async function reportUser({ userId, reason }: ReportArgs): Promise<{ success: boolean; error?: string }> {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated' }

    // Step 1: Suspend immediately — do this first, it's the most important
    const { error: suspendError } = await supabase
      .from('users')
      .update({ account_status: 'suspended' })
      .eq('id', userId)

    if (suspendError) {
      console.warn('Failed to suspend user:', suspendError.message)
      return { success: false, error: suspendError.message }
    }

    // Step 2: Queue for manual review (best-effort — don't fail the whole report if this fails)
    const { error: queueError } = await supabase.from('review_queue').insert({
      user_id: userId,
      reason: 'reported',
      reporter_id: user.id,
      flags: { reporter_reason: reason },
    })

    if (queueError) {
      console.warn('Failed to add to review queue:', queueError.message)
      // Don't return error — user is still suspended, which is the important part
    }

    // Step 3: Block to prevent future contact (best-effort)
    const { error: blockError } = await supabase.from('blocks').insert({
      blocker_id: user.id,
      blocked_id: userId,
    })

    if (blockError) {
      console.warn('Failed to add block:', blockError.message)
      // Don't return error — suspension is the important outcome
    }

    return { success: true }
  }

  return { reportUser }
}
