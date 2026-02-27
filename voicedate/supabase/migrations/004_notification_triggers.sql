-- Enable pg_net extension for HTTP calls from triggers
create extension if not exists pg_net schema extensions;

-- Function to send push notification via Edge Function
create or replace function public.send_push_notification(push_token text, title text, body text)
returns void as $$
begin
  if push_token is null or push_token = '' then
    return;
  end if;

  perform extensions.http_post(
    url := current_setting('app.edge_function_url') || '/send-push',
    headers := ('{"Content-Type":"application/json","Authorization":"Bearer ' || current_setting('app.service_role_key') || '"}')::jsonb,
    body := json_build_object('pushToken', push_token, 'title', title, 'body', body)::text
  );
exception when others then
  -- Never let notification failure break the main transaction
  raise warning 'Push notification failed: %', sqlerrm;
end;
$$ language plpgsql security definer;

-- Notify both users when a new match is created
create or replace function public.notify_on_new_match()
returns trigger as $$
declare
  v_token_a text;
  v_token_b text;
begin
  select push_token into v_token_a from public.users where id = new.user_a_id;
  select push_token into v_token_b from public.users where id = new.user_b_id;

  perform public.send_push_notification(v_token_a, 'New Match! 🎙', 'You have a new match! Go say hi.');
  perform public.send_push_notification(v_token_b, 'New Match! 🎙', 'You have a new match! Go say hi.');

  return new;
end;
$$ language plpgsql security definer;

create trigger on_new_match_notify
  after insert on public.matches
  for each row execute function public.notify_on_new_match();

-- Notify recipient when a new voice message arrives
create or replace function public.notify_on_new_message()
returns trigger as $$
declare
  v_recipient_id uuid;
  v_sender_name text;
  v_recipient_token text;
begin
  -- Find the other user in the match
  select
    case
      when m.user_a_id = new.sender_id then m.user_b_id
      else m.user_a_id
    end into v_recipient_id
  from public.matches m
  where m.id = new.match_id;

  select name into v_sender_name from public.users where id = new.sender_id;
  select push_token into v_recipient_token from public.users where id = v_recipient_id;

  perform public.send_push_notification(
    v_recipient_token,
    'New voice message',
    v_sender_name || ' sent you a voice note'
  );

  return new;
end;
$$ language plpgsql security definer;

create trigger on_new_message_notify
  after insert on public.messages
  for each row execute function public.notify_on_new_message();
