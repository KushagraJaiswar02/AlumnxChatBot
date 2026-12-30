create function public.append_conversation_turn(
  owner uuid,
  conversation uuid,
  user_body text,
  assistant_body text default null,
  assistant_citations jsonb default '[]'
)
returns setof public.messages
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved public.messages;
  turn_time timestamptz;
begin
  -- Keep suspension and turn writes consistent while assigning order within a conversation.
  perform 1 from public.profiles
  where id = owner and status = 'ACTIVE'
  for share;
  if not found then
    return;
  end if;

  select greatest(clock_timestamp(), c.updated_at + interval '1 microsecond')
    into turn_time
  from public.conversations c
  where c.id = conversation and c.owner_id = owner
  for update;
  if not found then
    return;
  end if;

  insert into public.messages (owner_id, conversation_id, author, body, created_at)
  values (owner, conversation, 'USER', user_body, turn_time)
  returning * into saved;
  return next saved;

  if assistant_body is not null then
    turn_time := turn_time + interval '1 microsecond';
    insert into public.messages (owner_id, conversation_id, author, body, citations, created_at)
    values (owner, conversation, 'ASSISTANT', assistant_body, assistant_citations, turn_time)
    returning * into saved;
    return next saved;
  end if;

  update public.conversations
  set updated_at = turn_time
  where id = conversation and owner_id = owner;
end;
$$;

revoke all on function public.append_conversation_turn(uuid, uuid, text, text, jsonb)
from public, anon, authenticated;
grant execute on function public.append_conversation_turn(uuid, uuid, text, text, jsonb)
to service_role;
