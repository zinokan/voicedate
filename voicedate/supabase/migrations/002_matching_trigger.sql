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
