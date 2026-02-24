-- Enable RLS on all tables
alter table public.users enable row level security;
alter table public.voice_intros enable row level security;
alter table public.listens enable row level security;
alter table public.matches enable row level security;
alter table public.messages enable row level security;
alter table public.review_queue enable row level security;
alter table public.blocks enable row level security;

-- users: read own row or active profiles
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
