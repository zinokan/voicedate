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
  duration integer not null,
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

-- Index for reciprocal opt-in lookup in matching trigger
create index listens_target_listener_idx on public.listens(target_id, listener_id);

-- Index for message retrieval by match
create index messages_match_id_idx on public.messages(match_id);

-- Matches (mutual opt-in)
create table public.matches (
  id uuid default uuid_generate_v4() primary key,
  user_a_id uuid references public.users(id) on delete cascade not null,
  user_b_id uuid references public.users(id) on delete cascade not null,
  created_at timestamptz not null default now(),
  constraint matches_unique check (user_a_id < user_b_id),
  unique(user_a_id, user_b_id)
);

-- Messages (voice notes in a match)
create table public.messages (
  id uuid default uuid_generate_v4() primary key,
  match_id uuid references public.matches(id) on delete cascade not null,
  sender_id uuid references public.users(id) on delete cascade not null,
  audio_url text not null,
  duration integer not null,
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
  reporter_id uuid references public.users(id) on delete set null,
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
