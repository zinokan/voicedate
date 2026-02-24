-- Function: create match when both users have opted in
create or replace function public.check_and_create_match()
returns trigger as $$
declare
  v_user_a uuid;
  v_user_b uuid;
begin
  if new.opted_in = false then
    return new;
  end if;

  if exists (
    select 1 from public.listens
    where listener_id = new.target_id
      and target_id = new.listener_id
      and opted_in = true
  ) then
    -- Check neither user has blocked the other
    if exists (
      select 1 from public.blocks
      where (blocker_id = new.listener_id and blocked_id = new.target_id)
         or (blocker_id = new.target_id and blocked_id = new.listener_id)
    ) then
      return new;
    end if;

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
