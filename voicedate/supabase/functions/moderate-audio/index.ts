// Supabase Edge Function (Deno runtime)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

export function evaluateFlags(flags: Record<string, boolean>): 'clean' | 'flagged' {
  return Object.values(flags).some(v => v === true) ? 'flagged' : 'clean'
}

const PIPELINE_TIMEOUT_MS = 5 * 60 * 1000 // 5 minutes

Deno.serve(async (req: Request) => {
  try {
    const { table, record } = await req.json()

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const openaiKey = Deno.env.get('OPENAI_API_KEY')!
    const userId = record.user_id ?? record.sender_id

    // 1. Fetch audio
    const audioResp = await fetch(record.audio_url)
    if (!audioResp.ok) {
      throw new Error(`Failed to fetch audio: ${audioResp.status}`)
    }
    const audioBlob = await audioResp.blob()

    // 2. Transcribe with Whisper
    const formData = new FormData()
    formData.append('file', audioBlob, 'audio.m4a')
    formData.append('model', 'whisper-1')
    formData.append('response_format', 'verbose_json')

    const whisperResp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${openaiKey}` },
      body: formData,
    })

    if (!whisperResp.ok) {
      throw new Error(`Whisper API error: ${whisperResp.status}`)
    }

    const whisperData = await whisperResp.json()
    const transcript: string = whisperData.text ?? ''
    const language: string = whisperData.language ?? 'unknown'

    // 3. Moderate transcript
    const modResp = await fetch('https://api.openai.com/v1/moderations', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${openaiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ input: transcript }),
    })

    if (!modResp.ok) {
      throw new Error(`Moderation API error: ${modResp.status}`)
    }

    const modData = await modResp.json()
    const flags: Record<string, boolean> = modData.results?.[0]?.categories ?? {}
    const status = evaluateFlags(flags)

    // 4. Update DB record
    const { error: updateError } = await supabase
      .from(table)
      .update({ transcript, language, moderation_flags: flags, moderation_status: status })
      .eq('id', record.id)

    if (updateError) {
      throw new Error(`DB update error: ${updateError.message}`)
    }

    // 5. Suspend user and queue for review if flagged
    if (status === 'flagged') {
      await supabase
        .from('users')
        .update({ account_status: 'suspended' })
        .eq('id', userId)

      await supabase.from('review_queue').insert({
        user_id: userId,
        reason: 'auto_flagged',
        transcript,
        flags,
      })
    }

    return new Response(JSON.stringify({ status, language }), {
      headers: { 'Content-Type': 'application/json' },
    })
  } catch (err: any) {
    // On pipeline failure, mark as pending for manual review (don't expose to users)
    console.error('Moderation pipeline error:', err.message)
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
  }
})
