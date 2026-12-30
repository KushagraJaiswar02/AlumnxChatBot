alter table public.job_results add column position integer not null default 0;
alter table public.audit_events add column detail text check (length(detail) <= 500);
create index messages_created_idx on public.messages (created_at);
create index conversations_created_idx on public.conversations (created_at);
create index audit_events_target_idx on public.audit_events (target_id);

create or replace function public.save_job_search(
  owner uuid,
  conversation uuid,
  target_resume uuid,
  target_search uuid,
  search_preferences jsonb,
  results jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from public.profiles where id = owner and status = 'ACTIVE' for share;
  if not found then return false; end if;

  perform 1 from public.conversations as c where c.id = conversation and c.owner_id = owner for key share;
  if not found then return false; end if;

  perform 1 from public.resumes as r where r.id = target_resume and r.owner_id = owner and r.status = 'READY' for share;
  if not found then return false; end if;

  if jsonb_typeof(results) <> 'array' or jsonb_array_length(results) > 50 then
    raise exception 'Invalid jobs result collection';
  end if;

  insert into public.job_searches (id, owner_id, conversation_id, resume_id, preferences)
  values (target_search, owner, conversation, target_resume, search_preferences);

  insert into public.job_results (id, owner_id, search_id, source_key, result, source_timestamp, position)
  select item.id, owner, target_search, item.source_key, item.result, item.source_timestamp, item.position
  from jsonb_to_recordset(results) as item(id uuid, source_key text, result jsonb, source_timestamp timestamptz, position integer);

  return true;
end;
$$;

create function public.save_feedback(owner uuid, target_message uuid, supplied_rating public.feedback_rating)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  with saved as (
    insert into public.feedback (message_id, conversation_id, owner_id, rating)
    select m.id, m.conversation_id, m.owner_id, supplied_rating
    from public.messages m
    join public.profiles p on p.id = m.owner_id and p.status = 'ACTIVE'
    where m.id = target_message and m.owner_id = owner and m.author = 'ASSISTANT'
    on conflict (message_id) do update set rating = excluded.rating, updated_at = now()
    returning 1
  )
  select exists (select 1 from saved)
$$;

-- Status changes and their audit record commit together.
create function public.change_account_status(
  acting_admin uuid,
  target uuid,
  new_status public.account_status,
  change_reason text,
  change_request_id uuid
)
returns setof public.profiles
language plpgsql
security invoker
set search_path = ''
as $$
declare
  changed public.profiles;
begin
  perform 1 from public.profiles
  where id = acting_admin and role = 'ADMIN' and status = 'ACTIVE' for share;
  if not found then return; end if;

  update public.profiles set status = new_status
  where id = target and role <> 'ADMIN' and status <> new_status
  returning * into changed;
  if not found then return; end if;

  insert into public.audit_events (request_id, actor_id, target_id, action, detail, success)
  values (
    change_request_id, acting_admin, target,
    case new_status when 'SUSPENDED' then 'ACCOUNT_SUSPENDED' else 'ACCOUNT_RESTORED' end,
    change_reason, true
  );
  return next changed;
end;
$$;

create function public.account_label(target uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    (select display_name from public.profiles where id = target),
    'User ' || left(target::text, 8)
  )
$$;

create function public.usage_totals(events public.usage_events[])
returns jsonb
language sql
immutable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'inputTokens', sum(e.input_tokens),
    'outputTokens', sum(e.output_tokens),
    'totalTokens', sum(e.total_tokens),
    'estimatedCostUsd', sum(e.estimated_cost_usd),
    'calls', count(*),
    'missingUsageCalls', count(*) filter (
      where e.input_tokens is null or e.output_tokens is null or e.total_tokens is null
    )
  )
  from unnest(events) e
$$;

create function public.read_analytics(from_date date, to_date date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select from_date::timestamp at time zone 'UTC' as first,
           (to_date + 1)::timestamp at time zone 'UTC' as last
  ),
  usage as (
    select u.* from public.usage_events u, bounds b
    where u.created_at >= b.first and u.created_at < b.last
  ),
  sent as (
    select m.* from public.messages m, bounds b
    where m.created_at >= b.first and m.created_at < b.last
  ),
  answers as (
    select f.rating, s.label
    from sent m
    left join public.feedback f on f.message_id = m.id
    left join public.sentiment_evaluations s on s.message_id = m.id
    where m.author = 'ASSISTANT'
  )
  select jsonb_build_object(
    'conversations', (
      select count(*) from public.conversations c, bounds b
      where c.created_at >= b.first and c.created_at < b.last
    ),
    'queries', (select count(*) from sent where author = 'USER'),
    'usage', (
      select public.usage_totals(coalesce(array_agg(u::public.usage_events), '{}'))
      from usage u
    ),
    'categories', (
      select coalesce(jsonb_object_agg(intent, total), '{}') from (
        select coalesce(intent, 'OTHER') as intent, count(*) as total
        from sent where author = 'USER' group by 1
      ) grouped
    ),
    'feedback', (
      select coalesce(jsonb_object_agg(rating, total), '{}') from (
        select rating, count(*) as total from answers where rating is not null group by 1
      ) grouped
    ),
    'unratedResponses', (select count(*) from answers where rating is null),
    'inferredSentiment', (
      select coalesce(jsonb_object_agg(label, total), '{}') from (
        select label, count(*) as total from answers
        where rating is null and label is not null group by 1
      ) grouped
    ),
    'trends', (
      select coalesce(jsonb_agg(jsonb_build_object('date', day, 'usage', totals) order by day), '[]') from (
        select (u.created_at at time zone 'UTC')::date as day,
               public.usage_totals(array_agg(u::public.usage_events)) as totals
        from usage u group by 1
      ) grouped
    ),
    'performance', (
      select jsonb_build_object(
        'averageMs', round(avg(duration_ms)),
        'p95Ms', round((percentile_cont(0.95) within group (order by duration_ms))::numeric),
        'failedCalls', count(*) filter (where not success)
      ) from usage
    ),
    'recentActivity', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'conversationId', conversation_id,
        'owner', public.account_label(owner_id),
        'queries', queries,
        'lastActiveAt', last_active
      ) order by last_active desc), '[]') from (
        select conversation_id, owner_id, max(created_at) as last_active,
               count(*) filter (where author = 'USER') as queries
        from sent group by 1, 2 order by 3 desc limit 10
      ) recent
    )
  )
$$;

create function public.read_usage_breakdown(from_date date, to_date date, by_conversation boolean)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select from_date::timestamp at time zone 'UTC' as first,
           (to_date + 1)::timestamp at time zone 'UTC' as last
  ),
  grouped as (
    select case when by_conversation then u.conversation_id else u.user_id end as id,
           u.user_id,
           sum(u.total_tokens) as tokens,
           public.usage_totals(array_agg(u)) as totals
    from public.usage_events u, bounds b
    where u.created_at >= b.first and u.created_at < b.last
      and u.user_id is not null
      and (not by_conversation or u.conversation_id is not null)
    group by 1, 2
    order by tokens desc nulls last
    limit 100
  ),
  asked as (
    select case when by_conversation then m.conversation_id else m.owner_id end as id, count(*) as queries
    from public.messages m, bounds b
    where m.author = 'USER' and m.created_at >= b.first and m.created_at < b.last
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id,
    'owner', public.account_label(g.user_id),
    'queries', coalesce(a.queries, 0),
    'usage', g.totals
  ) order by g.tokens desc nulls last), '[]')
  from grouped g left join asked a on a.id = g.id
$$;

do $$
declare
  target text;
begin
  foreach target in array array[
    'save_feedback(uuid, uuid, public.feedback_rating)',
    'change_account_status(uuid, uuid, public.account_status, text, uuid)',
    'account_label(uuid)',
    'usage_totals(public.usage_events[])',
    'read_analytics(date, date)',
    'read_usage_breakdown(date, date, boolean)'
  ]
  loop
    execute 'revoke all on function public.' || target || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || target || ' to service_role';
  end loop;
end;
$$;
