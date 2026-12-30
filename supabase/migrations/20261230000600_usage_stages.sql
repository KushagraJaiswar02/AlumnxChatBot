drop function public.read_conversation_usage(uuid, uuid);

-- Totals for the conversation, each question, and each stage. Work recorded after the turn was
-- saved, such as sentiment, is matched to its question by request ID.
create function public.read_conversation_usage(owner uuid, conversation uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with calls as (
    select u as event, coalesce(u.message_id, m.id) as query_id, u.stage
    from public.usage_events u
    left join public.messages m
      on m.request_id = u.request_id and m.conversation_id = conversation and m.author = 'USER'
    where u.user_id = owner and u.conversation_id = conversation
      and exists (
        select 1 from public.conversations c
        join public.profiles p on p.id = c.owner_id
        where c.id = conversation and c.owner_id = owner and p.status = 'ACTIVE'
      )
  )
  select jsonb_build_object(
    'conversation', (
      select public.usage_totals(coalesce(array_agg(event), '{}')) from calls
    ),
    'queries', (
      select coalesce(jsonb_agg(jsonb_build_object('messageId', query_id, 'usage', totals)), '[]') from (
        select query_id, public.usage_totals(array_agg(event)) as totals
        from calls where query_id is not null group by query_id
      ) grouped
    ),
    'stages', (
      select coalesce(jsonb_agg(
        jsonb_build_object('messageId', query_id, 'stage', stage, 'usage', totals) order by started
      ), '[]') from (
        select query_id, stage, public.usage_totals(array_agg(event)) as totals,
               min((event).created_at) as started
        from calls group by query_id, stage
      ) grouped
    )
  )
$$;

revoke all on function public.read_conversation_usage(uuid, uuid) from public, anon, authenticated;
grant execute on function public.read_conversation_usage(uuid, uuid) to service_role;
