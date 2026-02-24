# Voice-First Dating App — Design Document

**Date:** 2026-02-24
**Status:** Approved

---

## Overview

A voice-native dating app for all ages on iOS and Android. Users connect through voice intro clips — no photos. Matching is mutual opt-in after both parties listen to each other's intro. Post-match communication is entirely via voice notes.

**Core differentiator:** Audio-only. No visual bias, no curated photos. Personality comes through in voice.

---

## Stack

- **Frontend:** Expo (React Native) — iOS + Android from a single codebase
- **Backend:** Supabase — Auth, Postgres, Storage, Realtime, Edge Functions
- **Audio:** Expo AV for recording and playback
- **Transcription:** OpenAI Whisper API
- **Content moderation:** OpenAI Moderation API (or GPT-4o)
- **Push notifications:** Expo Push Notifications

---

## Section 1: Architecture

### Core User Flow

```
Sign up → Record voice intro (30–60s) →
Browse voice intros of potential matches →
Opt-in if interested →
If mutual opt-in → Match created →
Voice note conversation begins
```

### Data Model

| Table | Key Columns |
|---|---|
| `users` | id, name, age, gender, location (city), preferences, account_status |
| `voice_intros` | user_id, audio_url, duration, transcript, language, moderation_flags, moderation_status |
| `listens` | listener_id, target_id, opted_in (bool), listened_at |
| `matches` | user_a_id, user_b_id, created_at |
| `messages` | match_id, sender_id, audio_url, duration, transcript, language, moderation_flags, moderation_status, created_at, listened_at |
| `review_queue` | user_id, reason, reporter_id, transcript, flags, created_at, reviewed_by, resolution |

**Matching logic:** When both `listens` rows for A→B and B→A have `opted_in = true`, a `matches` row is inserted and both users are notified. Postgres unique constraint on `(least(user_a_id, user_b_id), greatest(user_a_id, user_b_id))` prevents duplicate matches from race conditions.

---

## Section 2: Screens & Components

### Onboarding
1. Sign up — name, age, gender, preferences
2. Record intro — guided prompt, 30–60s, re-record option
3. Profile setup — short text bio, city only

### Main Screens

| Screen | Purpose |
|---|---|
| **Discover** | Card stack of voice intros. Tap to play, opt-in or skip. Name, age, city shown — no photo. Daily limit: 10 listens. |
| **Matches** | List of mutual matches with unread message indicators |
| **Conversation** | Voice note thread. Record and send audio replies, waveform visualizer, listened receipts |
| **Profile** | View/edit intro, bio, preferences. Re-record anytime |

**Key UX decisions:**
- Daily listen cap (10/day) to encourage intentionality — not infinite scroll
- Auto-play next intro after one ends; opt-in is a deliberate tap
- Waveform visualizer during playback

---

## Section 3: Audio & Real-time

### Audio
- Expo AV for microphone access, recording, local playback
- Max 60s for voice intros, max 90s per conversation message
- Encoded as AAC (m4a) — good compression, native on both platforms
- Uploaded to Supabase Storage; URL stored in DB
- Streamed directly from signed Supabase Storage URLs (no local caching for MVP)

### Real-time (Supabase Realtime)
- New match → triggered on `matches` insert
- New voice message → triggered on `messages` insert for active match
- Listened receipt → triggered on `messages.listened_at` update

### Push Notifications (Expo Push, via Edge Functions)
- "Someone opted in to your intro!"
- "You have a new match!"
- "New voice message from [Name]"

---

## Section 4: Auth, Privacy & Moderation

### Authentication
- Supabase Auth — email/password
- Optional phone number verification as a trust signal
- JWT tokens managed by Supabase client SDK

### Privacy
- No photos anywhere in the app
- Location shown as city only, never coordinates
- Voice files served via signed Supabase Storage URLs (not publicly guessable)
- Block is immediate and bidirectional; blocked users never appear in each other's discovery queue

### Automated Audio Moderation Pipeline

Every recording triggers this on upload via a Supabase Edge Function:

```
Upload audio →
  1. OpenAI Whisper → transcript + detected language
  2. OpenAI Moderation API → flags (hate, sexual, harassment, violence, self-harm)
  3. Store transcript, language, flags, moderation_status in DB
```

**Moderation statuses:** `pending` → `clean` | `flagged` | `suspended` | `reviewed_ok` | `reviewed_removed`

- Pipeline failure → recording stays `pending`, hidden from other users; 5-min timeout escalates to manual review queue
- Flagged recording → sender account set to `suspended`

### Report + Suspension Flow

```
User reports a voice →
  Check moderation_status →
  If already flagged OR first report → suspend sender immediately →
  Insert row into review_queue →
  Admin reviews → re-enable (reviewed_ok) OR remove (reviewed_removed)
```

### User Account States
- `active` — normal usage
- `suspended` — blocked from recording/sending; can still read existing conversations
- `banned` — full removal from platform

---

## Section 5: Error Handling & Testing

### Error Handling
- Audio upload failures → retry up to 3× with exponential backoff; show "failed to send" with manual retry
- Moderation pipeline failure → recording held in `pending`; 5-min timeout → flagged for manual review
- Supabase Realtime disconnects → auto-reconnect + message re-fetch on reconnect
- Expired signed URLs → regenerated on-demand when conversation is opened

### Testing Strategy
- **Unit tests:** Matching logic, moderation flag evaluation, suspension trigger conditions
- **Integration tests:** Full upload → Whisper → moderation → DB write pipeline
- **Manual QA checklist:** Record intro, browse discover, mutual opt-in, match created, voice message, listened receipt, report → suspension flow
- **Edge cases:** Max duration clips, non-English audio, empty audio files, concurrent mutual opt-ins (race condition handled by Postgres unique constraint)

---

## Out of Scope for MVP
- Monetization / premium tier
- AI-generated conversation suggestions
- Photo profiles
- Web app
- Automated audio analysis beyond transcription moderation
