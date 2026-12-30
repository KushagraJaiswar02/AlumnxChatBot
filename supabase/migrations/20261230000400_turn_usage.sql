alter table public.messages add column request_id uuid;

drop function public.append_conversation_turn(uuid, uuid, text, text, jsonb);

create function public.append_conversation_turn(
  owner uuid,
  conversation uuid,
  user_body text,
  turn_request_id uuid,
  user_intent text,
  assistant_body text default null,
  assistant_citations jsonb default '[]',
  job_ids uuid[] default '{}'
)
returns setof public.messages
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved public.messages;
  query_id uuid;
  turn_time timestamptz;
begin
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

  if exists (
    select 1 from unnest(job_ids) as requested(id)
    where not exists (
      select 1 from public.job_results j
      where j.id = requested.id and j.owner_id = owner
    )
  ) then
    return;
  end if;

  insert into public.conversation_attachments (owner_id, conversation_id, job_result_id)
  select owner, conversation, requested.id
  from unnest(job_ids) as requested(id)
  on conflict (conversation_id, job_result_id) do nothing;

  insert into public.messages (owner_id, conversation_id, author, body, created_at, intent, request_id)
  values (owner, conversation, 'USER', user_body, turn_time, user_intent, turn_request_id)
  returning * into saved;
  query_id := saved.id;
  return next saved;

  if assistant_body is not null then
    turn_time := turn_time + interval '1 microsecond';
    insert into public.messages (owner_id, conversation_id, author, body, citations, created_at, request_id)
    values (owner, conversation, 'ASSISTANT', assistant_body, assistant_citations, turn_time, turn_request_id)
    returning * into saved;
    return next saved;
  end if;

  update public.usage_events u
  set message_id = query_id
  where u.request_id = turn_request_id
    and u.user_id = owner and u.conversation_id = conversation and u.message_id is null;

  update public.conversations
  set updated_at = turn_time
  where id = conversation and owner_id = owner;
end;
$$;

revoke all on function public.append_conversation_turn(uuid, uuid, text, uuid, text, text, jsonb, uuid[])
from public, anon, authenticated;
grant execute on function public.append_conversation_turn(uuid, uuid, text, uuid, text, text, jsonb, uuid[])
to service_role;

create function public.read_conversation_usage(owner uuid, conversation uuid)
returns table (
  message_id uuid,
  all_calls boolean,
  input_tokens bigint,
  output_tokens bigint,
  total_tokens bigint,
  cost_usd numeric,
  calls bigint,
  missing_usage_calls bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select u.message_id,
    grouping(u.message_id) = 1,
    sum(u.input_tokens),
    sum(u.output_tokens),
    sum(u.total_tokens),
    sum(u.estimated_cost_usd),
    count(*),
    count(*) filter (where u.total_tokens is null or u.input_tokens is null or u.output_tokens is null)
  from public.usage_events u
  where u.user_id = owner and u.conversation_id = conversation
    and exists (
      select 1 from public.conversations c
      join public.profiles p on p.id = c.owner_id
      where c.id = conversation and c.owner_id = owner and p.status = 'ACTIVE'
    )
  group by grouping sets ((), (u.message_id))
$$;

revoke all on function public.read_conversation_usage(uuid, uuid)
from public, anon, authenticated;
grant execute on function public.read_conversation_usage(uuid, uuid)
to service_role;
