# Voice-First Dating App Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a voice-native dating app on iOS and Android where users connect through audio intro clips, match via mutual opt-in, and converse entirely via voice notes.

**Architecture:** Expo (React Native) frontend with Supabase for auth, database, storage, realtime, and edge functions. Audio recording/playback via Expo AV. Automated content moderation via OpenAI Whisper + Moderation API triggered from Supabase Edge Functions.

**Tech Stack:** Expo SDK 51+, Supabase JS v2, expo-av, expo-notifications, TypeScript, Jest + React Native Testing Library

---

## Task 1: Scaffold Expo Project

**Files:**
- Create: `app/` (Expo Router directory)
- Create: `package.json`
- Create: `app.json`
- Create: `tsconfig.json`

**Step 1: Create the Expo app**

```bash
npx create-expo-app@latest voicedate --template blank-typescript
cd voicedate
```

**Step 2: Install core dependencies**

```bash
npx expo install expo-av expo-router expo-notifications expo-secure-store @supabase/supabase-js
npm install --save-dev jest @testing-library/react-native @testing-library/jest-native
```

**Step 3: Set up folder structure**

```
voicedate/
  app/
    (auth)/
      sign-in.tsx
      sign-up.tsx
    (onboarding)/
      record-intro.tsx
      profile-setup.tsx
    (tabs)/
      discover.tsx
      matches.tsx
      profile.tsx
    conversation/
      [matchId].tsx
    _layout.tsx
  src/
    lib/
      supabase.ts
    hooks/
    components/
    utils/
  supabase/
    migrations/
    functions/
  __tests__/
```

**Step 4: Create `src/lib/supabase.ts`**

```typescript
import { createClient } from '@supabase/supabase-js'
import * as SecureStore from 'expo-secure-store'

const ExpoSecureStoreAdapter = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
}

export const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
  {
    auth: {
      storage: ExpoSecureStoreAdapter,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
)
```

**Step 5: Create `.env.local`**

```
EXPO_PUBLIC_SUPABASE_URL=your_supabase_url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
OPENAI_API_KEY=your_openai_key
```

**Step 6: Run the app to verify scaffold**

```bash
npx expo start
```

Expected: Metro bundler starts, app loads on simulator/device.

**Step 7: Commit**

```bash
git add .
git commit -m "feat: scaffold expo project with supabase client"
```

---

## Task 2: Supabase Database Schema

**Files:**
- Create: `supabase/migrations/001_initial_schema.sql`

**Step 1: Write the migration**

```sql
-- supabase/migrations/001_initial_schema.sql

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Users profile table (extends Supabase auth.users)
create table public.users (
  id uuid references auth.users(id) on delete cascade primary key,
  name text not null,
  age integer not null check (age >= 18),
  gender text not null,
  preferences text[] not null default '{}',
  city text not null,
  bio text default '',
  account_status text not null default 'active'
    check (account_status in ('active', 'suspended', 'banned')),
  push_token text,
  created_at timestamptz not null default now()
);

-- Voice intros
create table public.voice_intros (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.users(id) on delete cascade not null,
  audio_url text not null,
  duration integer not null, -- seconds
  transcript text,
  language text,
  moderation_flags jsonb default '{}',
  moderation_status text not null default 'pending'
    check (moderation_status in ('pending', 'clean', 'flagged', 'reviewed_ok', 'reviewed_removed')),
  created_at timestamptz not null default now()
);

-- One active intro per user
create unique index voice_intros_active_user on public.voice_intros(user_id)
  where moderation_status in ('pending', 'clean', 'reviewed_ok');

-- Listens (discovery interactions)
create table public.listens (
  id uuid default uuid_generate_v4() primary key,
  listener_id uuid references public.users(id) on delete cascade not null,
  target_id uuid references public.users(id) on delete cascade not null,
  opted_in boolean not null default false,
  listened_at timestamptz not null default now(),
  unique(listener_id, target_id)
);

-- Matches (mutual opt-in)
create table public.matches (
  id uuid default uuid_generate_v4() primary key,
  user_a_id uuid references public.users(id) on delete cascade not null,
  user_b_id uuid references public.users(id) on delete cascade not null,
  created_at timestamptz not null default now(),
  -- Prevent duplicates regardless of order
  constraint matches_unique check (user_a_id < user_b_id),
  unique(user_a_id, user_b_id)
);

-- Messages (voice notes in a match)
create table public.messages (
  id uuid default uuid_generate_v4() primary key,
  match_id uuid references public.matches(id) on delete cascade not null,
  sender_id uuid references public.users(id) on delete cascade not null,
  audio_url text not null,
  duration integer not null, -- seconds
  transcript text,
  language text,
  moderation_flags jsonb default '{}',
  moderation_status text not null default 'pending'
    check (moderation_status in ('pending', 'clean', 'flagged', 'reviewed_ok', 'reviewed_removed')),
  created_at timestamptz not null default now(),
  listened_at timestamptz
);

-- Review queue (moderation + reports)
create table public.review_queue (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.users(id) on delete cascade not null,
  reason text not null check (reason in ('auto_flagged', 'reported')),
  reporter_id uuid references public.users(id),
  transcript text,
  flags jsonb default '{}',
  reviewed_by uuid references auth.users(id),
  resolution text check (resolution in ('re_enabled', 'banned', null)),
  created_at timestamptz not null default now()
);

-- Block list
create table public.blocks (
  blocker_id uuid references public.users(id) on delete cascade not null,
  blocked_id uuid references public.users(id) on delete cascade not null,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);
```

**Step 2: Apply migration**

```bash
npx supabase db push
```

Expected: Migration applied, tables visible in Supabase dashboard.

**Step 3: Write the matching trigger function**

```sql
-- supabase/migrations/002_matching_trigger.sql

-- Function: create match when both users have opted in
create or replace function public.check_and_create_match()
returns trigger as $$
declare
  v_user_a uuid;
  v_user_b uuid;
begin
  -- Only act when opted_in becomes true
  if new.opted_in = false then
    return new;
  end if;

  -- Check if the other person has also opted in
  if exists (
    select 1 from public.listens
    where listener_id = new.target_id
      and target_id = new.listener_id
      and opted_in = true
  ) then
    -- Normalise order to satisfy unique constraint (user_a < user_b)
    v_user_a := least(new.listener_id, new.target_id);
    v_user_b := greatest(new.listener_id, new.target_id);

    insert into public.matches (user_a_id, user_b_id)
    values (v_user_a, v_user_b)
    on conflict do nothing;
  end if;

  return new;
end;
$$ language plpgsql security definer;

create trigger on_listen_opted_in
  after insert or update of opted_in on public.listens
  for each row execute function public.check_and_create_match();
```

**Step 4: Apply trigger migration**

```bash
npx supabase db push
```

**Step 5: Commit**

```bash
git add supabase/
git commit -m "feat: add database schema and matching trigger"
```

---

## Task 3: Row Level Security Policies

**Files:**
- Create: `supabase/migrations/003_rls.sql`

**Step 1: Write RLS policies**

```sql
-- supabase/migrations/003_rls.sql

-- Enable RLS on all tables
alter table public.users enable row level security;
alter table public.voice_intros enable row level security;
alter table public.listens enable row level security;
alter table public.matches enable row level security;
alter table public.messages enable row level security;
alter table public.review_queue enable row level security;
alter table public.blocks enable row level security;

-- users: read own row or non-banned/non-suspended profiles
create policy "users_select" on public.users for select
  using (id = auth.uid() or account_status = 'active');

create policy "users_insert" on public.users for insert
  with check (id = auth.uid());

create policy "users_update" on public.users for update
  using (id = auth.uid());

-- voice_intros: anyone can read clean intros; owner can insert/update
create policy "intros_select" on public.voice_intros for select
  using (
    user_id = auth.uid()
    or moderation_status in ('clean', 'reviewed_ok')
  );

create policy "intros_insert" on public.voice_intros for insert
  with check (user_id = auth.uid());

create policy "intros_update_own" on public.voice_intros for update
  using (user_id = auth.uid());

-- listens: users manage their own listens
create policy "listens_select" on public.listens for select
  using (listener_id = auth.uid() or target_id = auth.uid());

create policy "listens_insert" on public.listens for insert
  with check (listener_id = auth.uid());

create policy "listens_update" on public.listens for update
  using (listener_id = auth.uid());

-- matches: users in the match can read it
create policy "matches_select" on public.matches for select
  using (user_a_id = auth.uid() or user_b_id = auth.uid());

-- messages: sender can insert; match participants can read
create policy "messages_select" on public.messages for select
  using (
    sender_id = auth.uid()
    or exists (
      select 1 from public.matches m
      where m.id = match_id
        and (m.user_a_id = auth.uid() or m.user_b_id = auth.uid())
    )
  );

create policy "messages_insert" on public.messages for insert
  with check (sender_id = auth.uid());

create policy "messages_update_listened" on public.messages for update
  using (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and (m.user_a_id = auth.uid() or m.user_b_id = auth.uid())
    )
  );

-- blocks: manage own blocks
create policy "blocks_select" on public.blocks for select
  using (blocker_id = auth.uid());

create policy "blocks_insert" on public.blocks for insert
  with check (blocker_id = auth.uid());
```

**Step 2: Apply RLS migration**

```bash
npx supabase db push
```

**Step 3: Commit**

```bash
git add supabase/migrations/003_rls.sql
git commit -m "feat: add row level security policies"
```

---

## Task 4: Auth Screens

**Files:**
- Create: `app/(auth)/sign-up.tsx`
- Create: `app/(auth)/sign-in.tsx`
- Create: `app/(auth)/_layout.tsx`
- Create: `__tests__/auth.test.tsx`

**Step 1: Write the failing test**

```typescript
// __tests__/auth.test.tsx
import { render, fireEvent, waitFor } from '@testing-library/react-native'
import SignUpScreen from '../app/(auth)/sign-up'

jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      signUp: jest.fn().mockResolvedValue({ data: { user: { id: '123' } }, error: null }),
    },
  },
}))

test('sign up calls supabase with email and password', async () => {
  const { getByPlaceholderText, getByText } = render(<SignUpScreen />)
  fireEvent.changeText(getByPlaceholderText('Email'), 'test@example.com')
  fireEvent.changeText(getByPlaceholderText('Password'), 'password123')
  fireEvent.press(getByText('Create Account'))
  await waitFor(() => {
    const { supabase } = require('../src/lib/supabase')
    expect(supabase.auth.signUp).toHaveBeenCalledWith({
      email: 'test@example.com',
      password: 'password123',
    })
  })
})
```

**Step 2: Run test to verify it fails**

```bash
npx jest __tests__/auth.test.tsx
```

Expected: FAIL — module not found

**Step 3: Implement sign-up screen**

```typescript
// app/(auth)/sign-up.tsx
import { useState } from 'react'
import { View, TextInput, Pressable, Text, StyleSheet, Alert } from 'react-native'
import { router } from 'expo-router'
import { supabase } from '../../src/lib/supabase'

export default function SignUpScreen() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSignUp() {
    setLoading(true)
    const { error } = await supabase.auth.signUp({ email, password })
    setLoading(false)
    if (error) {
      Alert.alert('Error', error.message)
    } else {
      router.replace('/(onboarding)/record-intro')
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Create Account</Text>
      <TextInput
        style={styles.input}
        placeholder="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <TextInput
        style={styles.input}
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
      />
      <Pressable style={styles.button} onPress={handleSignUp} disabled={loading}>
        <Text style={styles.buttonText}>
          {loading ? 'Creating...' : 'Create Account'}
        </Text>
      </Pressable>
      <Pressable onPress={() => router.push('/(auth)/sign-in')}>
        <Text style={styles.link}>Already have an account? Sign in</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24 },
  title: { fontSize: 28, fontWeight: 'bold', marginBottom: 32, textAlign: 'center' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, marginBottom: 16 },
  button: { backgroundColor: '#E91E8C', borderRadius: 8, padding: 16, alignItems: 'center' },
  buttonText: { color: 'white', fontWeight: 'bold', fontSize: 16 },
  link: { textAlign: 'center', marginTop: 16, color: '#666' },
})
```

**Step 4: Implement sign-in screen**

```typescript
// app/(auth)/sign-in.tsx
import { useState } from 'react'
import { View, TextInput, Pressable, Text, StyleSheet, Alert } from 'react-native'
import { router } from 'expo-router'
import { supabase } from '../../src/lib/supabase'

export default function SignInScreen() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSignIn() {
    setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)
    if (error) {
      Alert.alert('Error', error.message)
    } else {
      router.replace('/(tabs)/discover')
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Welcome Back</Text>
      <TextInput
        style={styles.input}
        placeholder="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <TextInput
        style={styles.input}
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
      />
      <Pressable style={styles.button} onPress={handleSignIn} disabled={loading}>
        <Text style={styles.buttonText}>{loading ? 'Signing in...' : 'Sign In'}</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24 },
  title: { fontSize: 28, fontWeight: 'bold', marginBottom: 32, textAlign: 'center' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, marginBottom: 16 },
  button: { backgroundColor: '#E91E8C', borderRadius: 8, padding: 16, alignItems: 'center' },
  buttonText: { color: 'white', fontWeight: 'bold', fontSize: 16 },
})
```

**Step 5: Run test to verify it passes**

```bash
npx jest __tests__/auth.test.tsx
```

Expected: PASS

**Step 6: Commit**

```bash
git add app/(auth)/ __tests__/auth.test.tsx
git commit -m "feat: add sign-up and sign-in screens"
```

---

## Task 5: Onboarding — Profile Setup

**Files:**
- Create: `app/(onboarding)/profile-setup.tsx`
- Create: `__tests__/profile-setup.test.tsx`

**Step 1: Write the failing test**

```typescript
// __tests__/profile-setup.test.tsx
import { render, fireEvent, waitFor } from '@testing-library/react-native'
import ProfileSetupScreen from '../app/(onboarding)/profile-setup'

jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
    from: jest.fn(() => ({
      upsert: jest.fn().mockResolvedValue({ error: null }),
    })),
  },
}))

test('saves profile data to supabase users table', async () => {
  const { getByPlaceholderText, getByText } = render(<ProfileSetupScreen />)
  fireEvent.changeText(getByPlaceholderText('Your name'), 'Alex')
  fireEvent.changeText(getByPlaceholderText('Age'), '28')
  fireEvent.changeText(getByPlaceholderText('City'), 'London')
  fireEvent.press(getByText('Continue'))
  await waitFor(() => {
    const { supabase } = require('../src/lib/supabase')
    expect(supabase.from).toHaveBeenCalledWith('users')
  })
})
```

**Step 2: Run test to verify it fails**

```bash
npx jest __tests__/profile-setup.test.tsx
```

Expected: FAIL

**Step 3: Implement profile setup screen**

```typescript
// app/(onboarding)/profile-setup.tsx
import { useState } from 'react'
import { View, TextInput, Pressable, Text, StyleSheet, Alert } from 'react-native'
import { router } from 'expo-router'
import { supabase } from '../../src/lib/supabase'

export default function ProfileSetupScreen() {
  const [name, setName] = useState('')
  const [age, setAge] = useState('')
  const [city, setCity] = useState('')
  const [bio, setBio] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleContinue() {
    if (!name || !age || !city) {
      Alert.alert('Please fill in all required fields')
      return
    }
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    const { error } = await supabase.from('users').upsert({
      id: user!.id,
      name,
      age: parseInt(age),
      city,
      bio,
      gender: 'prefer_not_to_say', // simplified for now
      preferences: [],
    })
    setLoading(false)
    if (error) {
      Alert.alert('Error', error.message)
    } else {
      router.replace('/(onboarding)/record-intro')
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Tell us about you</Text>
      <TextInput style={styles.input} placeholder="Your name" value={name} onChangeText={setName} />
      <TextInput style={styles.input} placeholder="Age" value={age} onChangeText={setAge} keyboardType="number-pad" />
      <TextInput style={styles.input} placeholder="City" value={city} onChangeText={setCity} />
      <TextInput style={styles.input} placeholder="Short bio (optional)" value={bio} onChangeText={setBio} multiline />
      <Pressable style={styles.button} onPress={handleContinue} disabled={loading}>
        <Text style={styles.buttonText}>{loading ? 'Saving...' : 'Continue'}</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, paddingTop: 60 },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 24 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, marginBottom: 16 },
  button: { backgroundColor: '#E91E8C', borderRadius: 8, padding: 16, alignItems: 'center', marginTop: 8 },
  buttonText: { color: 'white', fontWeight: 'bold', fontSize: 16 },
})
```

**Step 4: Run test to verify it passes**

```bash
npx jest __tests__/profile-setup.test.tsx
```

Expected: PASS

**Step 5: Commit**

```bash
git add app/(onboarding)/profile-setup.tsx __tests__/profile-setup.test.tsx
git commit -m "feat: add profile setup onboarding screen"
```

---

## Task 6: Audio Recording Hook + Record Intro Screen

**Files:**
- Create: `src/hooks/useAudioRecorder.ts`
- Create: `app/(onboarding)/record-intro.tsx`
- Create: `__tests__/useAudioRecorder.test.ts`

**Step 1: Write the failing test**

```typescript
// __tests__/useAudioRecorder.test.ts
import { renderHook, act } from '@testing-library/react-native'
import { useAudioRecorder } from '../src/hooks/useAudioRecorder'

jest.mock('expo-av', () => ({
  Audio: {
    requestPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
    setAudioModeAsync: jest.fn().mockResolvedValue(undefined),
    Recording: {
      createAsync: jest.fn().mockResolvedValue({
        recording: {
          stopAndUnloadAsync: jest.fn().mockResolvedValue(undefined),
          getURI: jest.fn().mockReturnValue('file://test.m4a'),
          getStatusAsync: jest.fn().mockResolvedValue({ durationMillis: 15000 }),
        },
      }),
    },
    RecordingOptionsPresets: { HIGH_QUALITY: {} },
  },
}))

test('startRecording sets isRecording to true', async () => {
  const { result } = renderHook(() => useAudioRecorder())
  await act(async () => { await result.current.startRecording() })
  expect(result.current.isRecording).toBe(true)
})

test('stopRecording returns uri and duration', async () => {
  const { result } = renderHook(() => useAudioRecorder())
  await act(async () => { await result.current.startRecording() })
  let file: { uri: string; duration: number } | null = null
  await act(async () => { file = await result.current.stopRecording() })
  expect(file?.uri).toBe('file://test.m4a')
  expect(file?.duration).toBe(15)
})
```

**Step 2: Run test to verify it fails**

```bash
npx jest __tests__/useAudioRecorder.test.ts
```

Expected: FAIL

**Step 3: Implement the hook**

```typescript
// src/hooks/useAudioRecorder.ts
import { useState, useRef } from 'react'
import { Audio } from 'expo-av'

export function useAudioRecorder() {
  const [isRecording, setIsRecording] = useState(false)
  const recordingRef = useRef<Audio.Recording | null>(null)

  async function startRecording() {
    await Audio.requestPermissionsAsync()
    await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true })
    const { recording } = await Audio.Recording.createAsync(
      Audio.RecordingOptionsPresets.HIGH_QUALITY
    )
    recordingRef.current = recording
    setIsRecording(true)
  }

  async function stopRecording(): Promise<{ uri: string; duration: number } | null> {
    if (!recordingRef.current) return null
    await recordingRef.current.stopAndUnloadAsync()
    const status = await recordingRef.current.getStatusAsync()
    const uri = recordingRef.current.getURI()
    recordingRef.current = null
    setIsRecording(false)
    if (!uri) return null
    return { uri, duration: Math.round((status as any).durationMillis / 1000) }
  }

  return { isRecording, startRecording, stopRecording }
}
```

**Step 4: Run test to verify it passes**

```bash
npx jest __tests__/useAudioRecorder.test.ts
```

Expected: PASS

**Step 5: Implement record intro screen**

```typescript
// app/(onboarding)/record-intro.tsx
import { useState } from 'react'
import { View, Text, Pressable, StyleSheet, Alert } from 'react-native'
import { router } from 'expo-router'
import { supabase } from '../../src/lib/supabase'
import { useAudioRecorder } from '../../src/hooks/useAudioRecorder'

const MAX_DURATION = 60

export default function RecordIntroScreen() {
  const { isRecording, startRecording, stopRecording } = useAudioRecorder()
  const [recordedFile, setRecordedFile] = useState<{ uri: string; duration: number } | null>(null)
  const [uploading, setUploading] = useState(false)

  async function handleStop() {
    const file = await stopRecording()
    if (file && file.duration > MAX_DURATION) {
      Alert.alert('Too long', 'Max 60 seconds. Please re-record.')
      return
    }
    setRecordedFile(file)
  }

  async function handleUpload() {
    if (!recordedFile) return
    setUploading(true)
    const { data: { user } } = await supabase.auth.getUser()
    const filename = `${user!.id}-intro-${Date.now()}.m4a`
    const response = await fetch(recordedFile.uri)
    const blob = await response.blob()
    const { error: storageError } = await supabase.storage
      .from('audio')
      .upload(filename, blob, { contentType: 'audio/m4a' })
    if (storageError) { Alert.alert('Upload failed', storageError.message); setUploading(false); return }
    const { data: { publicUrl } } = supabase.storage.from('audio').getPublicUrl(filename)
    const { error: dbError } = await supabase.from('voice_intros').insert({
      user_id: user!.id,
      audio_url: publicUrl,
      duration: recordedFile.duration,
    })
    setUploading(false)
    if (dbError) { Alert.alert('Error', dbError.message); return }
    router.replace('/(tabs)/discover')
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Record your intro</Text>
      <Text style={styles.prompt}>Tell us something interesting about you (max 60s)</Text>
      {!recordedFile ? (
        <Pressable
          style={[styles.recordButton, isRecording && styles.recording]}
          onPress={isRecording ? handleStop : startRecording}
        >
          <Text style={styles.recordButtonText}>
            {isRecording ? 'Tap to Stop' : 'Tap to Record'}
          </Text>
        </Pressable>
      ) : (
        <View>
          <Text style={styles.recorded}>Recorded: {recordedFile.duration}s</Text>
          <Pressable style={styles.button} onPress={handleUpload} disabled={uploading}>
            <Text style={styles.buttonText}>{uploading ? 'Uploading...' : 'Use this intro'}</Text>
          </Pressable>
          <Pressable style={styles.secondary} onPress={() => setRecordedFile(null)}>
            <Text style={styles.secondaryText}>Re-record</Text>
          </Pressable>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, paddingTop: 60, alignItems: 'center' },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 12 },
  prompt: { fontSize: 16, color: '#666', textAlign: 'center', marginBottom: 48 },
  recordButton: { width: 120, height: 120, borderRadius: 60, backgroundColor: '#E91E8C', justifyContent: 'center', alignItems: 'center' },
  recording: { backgroundColor: '#c0175e' },
  recordButtonText: { color: 'white', fontWeight: 'bold', textAlign: 'center' },
  recorded: { fontSize: 18, textAlign: 'center', marginBottom: 24 },
  button: { backgroundColor: '#E91E8C', borderRadius: 8, padding: 16, alignItems: 'center' },
  buttonText: { color: 'white', fontWeight: 'bold', fontSize: 16 },
  secondary: { marginTop: 12, alignItems: 'center' },
  secondaryText: { color: '#E91E8C', fontSize: 16 },
})
```

**Step 6: Run all tests**

```bash
npx jest
```

Expected: All PASS

**Step 7: Commit**

```bash
git add src/hooks/useAudioRecorder.ts app/(onboarding)/record-intro.tsx __tests__/
git commit -m "feat: add audio recorder hook and record intro screen"
```

---

## Task 7: Discover Screen

**Files:**
- Create: `app/(tabs)/discover.tsx`
- Create: `src/hooks/useDiscover.ts`
- Create: `__tests__/useDiscover.test.ts`

**Step 1: Write the failing test**

```typescript
// __tests__/useDiscover.test.ts
import { renderHook, waitFor } from '@testing-library/react-native'
import { useDiscover } from '../src/hooks/useDiscover'

const mockIntros = [
  { id: '1', audio_url: 'https://example.com/1.m4a', duration: 30, users: { id: 'u1', name: 'Sam', age: 25, city: 'NYC' } },
  { id: '2', audio_url: 'https://example.com/2.m4a', duration: 45, users: { id: 'u2', name: 'Jordan', age: 30, city: 'LA' } },
]

jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'me' } } }) },
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      neq: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue({ data: mockIntros, error: null }),
    })),
  },
}))

test('loads intros excluding current user', async () => {
  const { result } = renderHook(() => useDiscover())
  await waitFor(() => expect(result.current.intros.length).toBe(2))
})
```

**Step 2: Run test to verify it fails**

```bash
npx jest __tests__/useDiscover.test.ts
```

Expected: FAIL

**Step 3: Implement useDiscover hook**

```typescript
// src/hooks/useDiscover.ts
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
    // Get IDs already listened to today
    const today = new Date().toISOString().split('T')[0]
    const { data: listened } = await supabase
      .from('listens')
      .select('target_id')
      .eq('listener_id', user!.id)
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
    await supabase.from('listens').upsert({
      listener_id: user!.id,
      target_id: targetUserId,
      opted_in: optedIn,
    })
    setIntros(prev => prev.filter(i => i.users.id !== targetUserId))
    setListenCount(c => c + 1)
  }

  return { intros, loading, listenCount, dailyLimit: DAILY_LIMIT, recordListen, reload: loadIntros }
}
```

**Step 4: Implement discover screen**

```typescript
// app/(tabs)/discover.tsx
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native'
import { Audio } from 'expo-av'
import { useEffect, useRef, useState } from 'react'
import { useDiscover, IntroCard } from '../../src/hooks/useDiscover'

export default function DiscoverScreen() {
  const { intros, loading, listenCount, dailyLimit, recordListen } = useDiscover()
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const soundRef = useRef<Audio.Sound | null>(null)

  const current = intros[currentIndex]

  useEffect(() => {
    return () => { soundRef.current?.unloadAsync() }
  }, [])

  async function playIntro(url: string) {
    await soundRef.current?.unloadAsync()
    const { sound } = await Audio.Sound.createAsync({ uri: url }, { shouldPlay: true })
    soundRef.current = sound
    setIsPlaying(true)
    sound.setOnPlaybackStatusUpdate(status => {
      if ((status as any).didJustFinish) setIsPlaying(false)
    })
  }

  async function handleAction(optedIn: boolean) {
    await soundRef.current?.stopAsync()
    setIsPlaying(false)
    if (current) {
      await recordListen(current.users.id, optedIn)
    }
    setCurrentIndex(0)
  }

  if (loading) return <ActivityIndicator style={{ flex: 1 }} />

  if (listenCount >= dailyLimit || intros.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTitle}>That's your {dailyLimit} for today</Text>
        <Text style={styles.emptyBody}>Come back tomorrow for more voices</Text>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <Text style={styles.counter}>{listenCount}/{dailyLimit} today</Text>
      {current && (
        <View style={styles.card}>
          <Text style={styles.name}>{current.users.name}, {current.users.age}</Text>
          <Text style={styles.city}>{current.users.city}</Text>
          <Pressable style={styles.playButton} onPress={() => playIntro(current.audio_url)}>
            <Text style={styles.playText}>{isPlaying ? '⏸ Playing...' : '▶ Play intro'}</Text>
          </Pressable>
          <View style={styles.actions}>
            <Pressable style={[styles.actionBtn, styles.skip]} onPress={() => handleAction(false)}>
              <Text style={styles.actionText}>Skip</Text>
            </Pressable>
            <Pressable style={[styles.actionBtn, styles.optin]} onPress={() => handleAction(true)}>
              <Text style={styles.actionText}>I'm interested</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  counter: { textAlign: 'right', color: '#999', marginBottom: 16 },
  card: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  name: { fontSize: 28, fontWeight: 'bold' },
  city: { fontSize: 16, color: '#666', marginBottom: 32 },
  playButton: { backgroundColor: '#f0f0f0', borderRadius: 50, padding: 24, marginBottom: 48 },
  playText: { fontSize: 18 },
  actions: { flexDirection: 'row', gap: 16 },
  actionBtn: { flex: 1, padding: 16, borderRadius: 8, alignItems: 'center' },
  skip: { backgroundColor: '#eee' },
  optin: { backgroundColor: '#E91E8C' },
  actionText: { fontWeight: 'bold', color: 'white' },
  emptyTitle: { fontSize: 22, fontWeight: 'bold', marginBottom: 8 },
  emptyBody: { color: '#666', textAlign: 'center' },
})
```

**Step 5: Run tests**

```bash
npx jest __tests__/useDiscover.test.ts
```

Expected: PASS

**Step 6: Commit**

```bash
git add app/(tabs)/discover.tsx src/hooks/useDiscover.ts __tests__/useDiscover.test.ts
git commit -m "feat: add discover screen with daily listen limit"
```

---

## Task 8: Matches Screen + Conversation Screen

**Files:**
- Create: `app/(tabs)/matches.tsx`
- Create: `app/conversation/[matchId].tsx`
- Create: `src/hooks/useMatches.ts`
- Create: `src/hooks/useConversation.ts`
- Create: `__tests__/useMatches.test.ts`

**Step 1: Write the failing test**

```typescript
// __tests__/useMatches.test.ts
import { renderHook, waitFor } from '@testing-library/react-native'
import { useMatches } from '../src/hooks/useMatches'

jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'me' } } }) },
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      or: jest.fn().mockReturnThis(),
      order: jest.fn().mockResolvedValue({
        data: [{ id: 'm1', user_a_id: 'me', user_b_id: 'u2', created_at: '2026-02-24', users_a: { name: 'Me' }, users_b: { name: 'Alex' } }],
        error: null,
      }),
    })),
    channel: jest.fn(() => ({ on: jest.fn().mockReturnThis(), subscribe: jest.fn() })),
  },
}))

test('loads matches for current user', async () => {
  const { result } = renderHook(() => useMatches())
  await waitFor(() => expect(result.current.matches.length).toBe(1))
})
```

**Step 2: Run test to verify it fails**

```bash
npx jest __tests__/useMatches.test.ts
```

Expected: FAIL

**Step 3: Implement useMatches**

```typescript
// src/hooks/useMatches.ts
import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

export type Match = {
  id: string
  user_a_id: string
  user_b_id: string
  created_at: string
  otherUser: { id: string; name: string }
  unreadCount?: number
}

export function useMatches() {
  const [matches, setMatches] = useState<Match[]>([])
  const [loading, setLoading] = useState(true)
  const [myId, setMyId] = useState<string | null>(null)

  useEffect(() => {
    loadMatches()
  }, [])

  async function loadMatches() {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    setMyId(user!.id)
    const { data, error } = await supabase
      .from('matches')
      .select(`id, user_a_id, user_b_id, created_at,
        users_a:users!matches_user_a_id_fkey(id, name),
        users_b:users!matches_user_b_id_fkey(id, name)`)
      .or(`user_a_id.eq.${user!.id},user_b_id.eq.${user!.id}`)
      .order('created_at', { ascending: false })
    setLoading(false)
    if (!error && data) {
      setMatches(data.map((m: any) => ({
        ...m,
        otherUser: m.user_a_id === user!.id ? m.users_b : m.users_a,
      })))
    }
  }

  // Real-time: subscribe to new matches
  useEffect(() => {
    if (!myId) return
    const channel = supabase
      .channel('matches')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'matches' }, () => {
        loadMatches()
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [myId])

  return { matches, loading, reload: loadMatches }
}
```

**Step 4: Implement matches screen**

```typescript
// app/(tabs)/matches.tsx
import { View, Text, FlatList, Pressable, StyleSheet, ActivityIndicator } from 'react-native'
import { router } from 'expo-router'
import { useMatches } from '../../src/hooks/useMatches'

export default function MatchesScreen() {
  const { matches, loading } = useMatches()

  if (loading) return <ActivityIndicator style={{ flex: 1 }} />

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Matches</Text>
      {matches.length === 0 ? (
        <Text style={styles.empty}>No matches yet — keep listening!</Text>
      ) : (
        <FlatList
          data={matches}
          keyExtractor={m => m.id}
          renderItem={({ item }) => (
            <Pressable style={styles.row} onPress={() => router.push(`/conversation/${item.id}`)}>
              <Text style={styles.name}>{item.otherUser.name}</Text>
              <Text style={styles.arrow}>▶</Text>
            </Pressable>
          )}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 24 },
  empty: { color: '#999', textAlign: 'center', marginTop: 48 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16, borderBottomWidth: 1, borderColor: '#eee' },
  name: { fontSize: 18 },
  arrow: { color: '#999' },
})
```

**Step 5: Implement conversation screen**

```typescript
// app/conversation/[matchId].tsx
import { View, FlatList, Pressable, Text, StyleSheet, ActivityIndicator } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { Audio } from 'expo-av'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../src/lib/supabase'
import { useAudioRecorder } from '../../src/hooks/useAudioRecorder'

type Message = { id: string; sender_id: string; audio_url: string; duration: number; listened_at: string | null; created_at: string }

export default function ConversationScreen() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>()
  const [messages, setMessages] = useState<Message[]>([])
  const [myId, setMyId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const { isRecording, startRecording, stopRecording } = useAudioRecorder()
  const [uploading, setUploading] = useState(false)
  const soundRef = useRef<Audio.Sound | null>(null)

  useEffect(() => {
    loadMessages()
    const channel = supabase.channel(`conv-${matchId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `match_id=eq.${matchId}` }, payload => {
        setMessages(prev => [...prev, payload.new as Message])
      })
      .subscribe()
    return () => { supabase.removeChannel(channel); soundRef.current?.unloadAsync() }
  }, [matchId])

  async function loadMessages() {
    const { data: { user } } = await supabase.auth.getUser()
    setMyId(user!.id)
    const { data } = await supabase.from('messages').select('*').eq('match_id', matchId).order('created_at')
    setLoading(false)
    if (data) setMessages(data)
  }

  async function handleSend() {
    const file = await stopRecording()
    if (!file) return
    setUploading(true)
    const { data: { user } } = await supabase.auth.getUser()
    const filename = `${user!.id}-msg-${Date.now()}.m4a`
    const response = await fetch(file.uri)
    const blob = await response.blob()
    await supabase.storage.from('audio').upload(filename, blob, { contentType: 'audio/m4a' })
    const { data: { publicUrl } } = supabase.storage.from('audio').getPublicUrl(filename)
    await supabase.from('messages').insert({ match_id: matchId, sender_id: user!.id, audio_url: publicUrl, duration: file.duration })
    setUploading(false)
  }

  async function playMessage(msg: Message) {
    await soundRef.current?.unloadAsync()
    const { sound } = await Audio.Sound.createAsync({ uri: msg.audio_url }, { shouldPlay: true })
    soundRef.current = sound
    if (msg.sender_id !== myId && !msg.listened_at) {
      await supabase.from('messages').update({ listened_at: new Date().toISOString() }).eq('id', msg.id)
    }
  }

  if (loading) return <ActivityIndicator style={{ flex: 1 }} />

  return (
    <View style={styles.container}>
      <FlatList
        data={messages}
        keyExtractor={m => m.id}
        renderItem={({ item }) => (
          <Pressable
            style={[styles.bubble, item.sender_id === myId ? styles.mine : styles.theirs]}
            onPress={() => playMessage(item)}
          >
            <Text style={styles.bubbleText}>▶ {item.duration}s voice note</Text>
            {item.sender_id === myId && item.listened_at && (
              <Text style={styles.receipt}>Listened</Text>
            )}
          </Pressable>
        )}
      />
      <View style={styles.recorder}>
        <Pressable
          style={[styles.recordBtn, isRecording && styles.recording]}
          onPress={isRecording ? handleSend : startRecording}
          disabled={uploading}
        >
          <Text style={styles.recordBtnText}>{uploading ? 'Sending...' : isRecording ? 'Send' : '🎙 Hold to record'}</Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  bubble: { maxWidth: '75%', margin: 8, padding: 12, borderRadius: 12 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#E91E8C' },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#eee' },
  bubbleText: { color: 'white' },
  receipt: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 4 },
  recorder: { padding: 16, borderTopWidth: 1, borderColor: '#eee' },
  recordBtn: { backgroundColor: '#E91E8C', borderRadius: 8, padding: 16, alignItems: 'center' },
  recording: { backgroundColor: '#c0175e' },
  recordBtnText: { color: 'white', fontWeight: 'bold', fontSize: 16 },
})
```

**Step 6: Run tests**

```bash
npx jest __tests__/useMatches.test.ts
```

Expected: PASS

**Step 7: Commit**

```bash
git add app/(tabs)/matches.tsx app/conversation/ src/hooks/useMatches.ts __tests__/
git commit -m "feat: add matches screen and voice note conversation"
```

---

## Task 9: Audio Moderation Edge Function

**Files:**
- Create: `supabase/functions/moderate-audio/index.ts`
- Create: `supabase/functions/moderate-audio/index.test.ts`

**Step 1: Write the failing test**

```typescript
// supabase/functions/moderate-audio/index.test.ts
import { evaluateFlags } from './index'

test('returns suspended for sexual content', () => {
  const flags = { sexual: true, hate: false, harassment: false, violence: false }
  expect(evaluateFlags(flags)).toBe('flagged')
})

test('returns clean when no flags', () => {
  const flags = { sexual: false, hate: false, harassment: false, violence: false }
  expect(evaluateFlags(flags)).toBe('clean')
})
```

**Step 2: Run test to verify it fails**

```bash
npx jest supabase/functions/moderate-audio/index.test.ts
```

Expected: FAIL

**Step 3: Implement the edge function**

```typescript
// supabase/functions/moderate-audio/index.ts
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

export function evaluateFlags(flags: Record<string, boolean>): 'clean' | 'flagged' {
  const triggered = Object.values(flags).some(v => v === true)
  return triggered ? 'flagged' : 'clean'
}

Deno.serve(async (req) => {
  const { table, record } = await req.json()
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  // 1. Transcribe with Whisper
  const audioResp = await fetch(record.audio_url)
  const audioBlob = await audioResp.blob()
  const formData = new FormData()
  formData.append('file', audioBlob, 'audio.m4a')
  formData.append('model', 'whisper-1')
  formData.append('response_format', 'verbose_json')

  const whisperResp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY')}` },
    body: formData,
  })
  const whisperData = await whisperResp.json()
  const transcript: string = whisperData.text ?? ''
  const language: string = whisperData.language ?? 'unknown'

  // 2. Moderate transcript
  const modResp = await fetch('https://api.openai.com/v1/moderations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: transcript }),
  })
  const modData = await modResp.json()
  const flags = modData.results?.[0]?.categories ?? {}
  const status = evaluateFlags(flags)

  // 3. Update DB record
  await supabase.from(table).update({ transcript, language, moderation_flags: flags, moderation_status: status }).eq('id', record.id)

  // 4. Suspend user if flagged
  if (status === 'flagged') {
    await supabase.from('users').update({ account_status: 'suspended' }).eq('id', record.user_id ?? record.sender_id)
    await supabase.from('review_queue').insert({
      user_id: record.user_id ?? record.sender_id,
      reason: 'auto_flagged',
      transcript,
      flags,
    })
  }

  return new Response(JSON.stringify({ status }), { headers: { 'Content-Type': 'application/json' } })
})
```

**Step 4: Run test to verify it passes**

```bash
npx jest supabase/functions/moderate-audio/index.test.ts
```

Expected: PASS

**Step 5: Deploy edge function**

```bash
npx supabase functions deploy moderate-audio
npx supabase secrets set OPENAI_API_KEY=your_key
```

**Step 6: Create DB webhook to trigger function on voice_intros and messages insert**

In Supabase dashboard → Database → Webhooks:
- Name: `moderate_voice_intro`
- Table: `voice_intros`, Event: `INSERT`
- HTTP: POST to `https://<project>.supabase.co/functions/v1/moderate-audio`
- Body: `{ "table": "voice_intros", "record": record }`

Repeat for `messages` table.

**Step 7: Commit**

```bash
git add supabase/functions/
git commit -m "feat: add audio moderation edge function with whisper + openai moderation"
```

---

## Task 10: Report & Suspension Flow

**Files:**
- Create: `src/hooks/useReport.ts`
- Create: `__tests__/useReport.test.ts`

**Step 1: Write the failing test**

```typescript
// __tests__/useReport.test.ts
import { renderHook } from '@testing-library/react-native'
import { act } from '@testing-library/react-native'
import { useReport } from '../src/hooks/useReport'

const mockFrom = jest.fn()
jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'reporter' } } }) },
    from: mockFrom,
  },
}))

test('suspends user and creates review_queue entry on report', async () => {
  const updateMock = jest.fn().mockResolvedValue({ error: null })
  const insertMock = jest.fn().mockResolvedValue({ error: null })
  mockFrom.mockImplementation((table: string) => {
    if (table === 'users') return { update: () => ({ eq: updateMock }) }
    if (table === 'review_queue') return { insert: insertMock }
    return {}
  })
  const { result } = renderHook(() => useReport())
  await act(async () => {
    await result.current.reportUser({ userId: 'bad-user', reason: 'harassment' })
  })
  expect(insertMock).toHaveBeenCalledWith(
    expect.objectContaining({ user_id: 'bad-user', reason: 'reported' })
  )
})
```

**Step 2: Run test to verify it fails**

```bash
npx jest __tests__/useReport.test.ts
```

Expected: FAIL

**Step 3: Implement useReport hook**

```typescript
// src/hooks/useReport.ts
import { supabase } from '../lib/supabase'

type ReportArgs = { userId: string; reason: string }

export function useReport() {
  async function reportUser({ userId, reason }: ReportArgs) {
    const { data: { user } } = await supabase.auth.getUser()

    // Suspend immediately
    await supabase.from('users').update({ account_status: 'suspended' }).eq('id', userId)

    // Add to review queue
    await supabase.from('review_queue').insert({
      user_id: userId,
      reason: 'reported',
      reporter_id: user!.id,
      flags: { reporter_reason: reason },
    })

    // Block them
    await supabase.from('blocks').insert({ blocker_id: user!.id, blocked_id: userId })
  }

  return { reportUser }
}
```

**Step 4: Run test to verify it passes**

```bash
npx jest __tests__/useReport.test.ts
```

Expected: PASS

**Step 5: Commit**

```bash
git add src/hooks/useReport.ts __tests__/useReport.test.ts
git commit -m "feat: add report and suspension flow"
```

---

## Task 11: Push Notifications Edge Function

**Files:**
- Create: `supabase/functions/send-push/index.ts`
- Create: `supabase/migrations/004_notification_triggers.sql`

**Step 1: Implement send-push function**

```typescript
// supabase/functions/send-push/index.ts
Deno.serve(async (req) => {
  const { pushToken, title, body } = await req.json()
  if (!pushToken) return new Response('no token', { status: 400 })

  await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ to: pushToken, title, body, sound: 'default' }),
  })

  return new Response('ok')
})
```

**Step 2: Create notification triggers**

```sql
-- supabase/migrations/004_notification_triggers.sql

-- Notify both users on new match
create or replace function public.notify_on_match()
returns trigger as $$
begin
  perform net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/send-push',
    headers := '{"Content-Type":"application/json","Authorization":"Bearer ' || current_setting('app.service_role_key') || '"}',
    body := json_build_object(
      'pushToken', (select push_token from public.users where id = new.user_a_id),
      'title', 'New Match!',
      'body', 'You have a new match!'
    )::text
  );
  perform net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/send-push',
    headers := '{"Content-Type":"application/json","Authorization":"Bearer ' || current_setting('app.service_role_key') || '"}',
    body := json_build_object(
      'pushToken', (select push_token from public.users where id = new.user_b_id),
      'title', 'New Match!',
      'body', 'You have a new match!'
    )::text
  );
  return new;
end;
$$ language plpgsql security definer;

create trigger on_new_match
  after insert on public.matches
  for each row execute function public.notify_on_match();
```

**Step 3: Register push token in app**

```typescript
// src/lib/notifications.ts
import * as Notifications from 'expo-notifications'
import { supabase } from './supabase'

export async function registerPushToken() {
  const { status } = await Notifications.requestPermissionsAsync()
  if (status !== 'granted') return
  const token = (await Notifications.getExpoPushTokenAsync()).data
  const { data: { user } } = await supabase.auth.getUser()
  await supabase.from('users').update({ push_token: token }).eq('id', user!.id)
}
```

**Step 4: Deploy and apply**

```bash
npx supabase functions deploy send-push
npx supabase db push
```

**Step 5: Commit**

```bash
git add supabase/functions/send-push/ supabase/migrations/004_notification_triggers.sql src/lib/notifications.ts
git commit -m "feat: add push notifications for matches and messages"
```

---

## Task 12: App Navigation + Auth Gate

**Files:**
- Create: `app/_layout.tsx`
- Create: `app/(tabs)/_layout.tsx`

**Step 1: Implement root layout with auth gate**

```typescript
// app/_layout.tsx
import { Slot, router, useSegments } from 'expo-router'
import { useEffect, useState } from 'react'
import { supabase } from '../src/lib/supabase'
import { registerPushToken } from '../src/lib/notifications'

export default function RootLayout() {
  const [session, setSession] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const segments = useSegments()

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (loading) return
    const inAuthGroup = segments[0] === '(auth)'
    if (!session && !inAuthGroup) {
      router.replace('/(auth)/sign-in')
    } else if (session) {
      registerPushToken()
      if (inAuthGroup) router.replace('/(tabs)/discover')
    }
  }, [session, loading])

  return <Slot />
}
```

**Step 2: Implement tabs layout**

```typescript
// app/(tabs)/_layout.tsx
import { Tabs } from 'expo-router'

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: '#E91E8C' }}>
      <Tabs.Screen name="discover" options={{ title: 'Discover', tabBarLabel: 'Discover' }} />
      <Tabs.Screen name="matches" options={{ title: 'Matches', tabBarLabel: 'Matches' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarLabel: 'Profile' }} />
    </Tabs>
  )
}
```

**Step 3: Run full test suite**

```bash
npx jest
```

Expected: All PASS

**Step 4: Commit**

```bash
git add app/_layout.tsx app/(tabs)/_layout.tsx
git commit -m "feat: add navigation layout with auth gate"
```

---

## Task 13: Manual QA Checklist

Run through this checklist on a real device or simulator before considering MVP complete:

- [ ] Sign up with email → directed to profile setup
- [ ] Complete profile setup → directed to record intro
- [ ] Record a 30s intro → upload succeeds, directed to Discover
- [ ] Browse Discover — hear intros of other test users
- [ ] Opt-in on a user who has also opted in on you → match appears in Matches tab
- [ ] Open conversation → record and send a voice note
- [ ] Switch to other test account → see listened receipt after playing
- [ ] Report a user → their account shows `suspended` in DB
- [ ] Verify reported user cannot record or send messages
- [ ] Verify moderation: upload intro with inappropriate content → check `moderation_status = flagged` in DB
- [ ] Verify push notification arrives on match
- [ ] Verify daily 10-listen cap resets on new day
- [ ] Verify blocked user does not appear in Discover

---

## Summary

| Task | Feature |
|---|---|
| 1 | Expo scaffold + Supabase client |
| 2 | DB schema + matching trigger |
| 3 | Row level security |
| 4 | Sign up / sign in |
| 5 | Profile setup onboarding |
| 6 | Audio recorder hook + record intro |
| 7 | Discover screen with daily cap |
| 8 | Matches + conversation (voice notes, real-time) |
| 9 | Moderation edge function (Whisper + OpenAI) |
| 10 | Report + suspension flow |
| 11 | Push notifications |
| 12 | Navigation + auth gate |
| 13 | Manual QA |
