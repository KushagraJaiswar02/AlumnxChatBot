create type public.account_role as enum ('USER', 'STAFF', 'ADMIN');
create type public.account_status as enum ('ACTIVE', 'SUSPENDED');
create type public.message_author as enum ('USER', 'ASSISTANT');
create type public.resume_status as enum ('PROCESSING', 'READY', 'FAILED');
create type public.feedback_rating as enum ('HAPPY', 'NEUTRAL', 'NOT_HAPPY');
create type public.sentiment_label as enum ('POSITIVE', 'NEUTRAL', 'NEGATIVE', 'UNKNOWN');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (length(display_name) between 1 and 160),
  role public.account_role not null default 'USER',
  status public.account_status not null default 'ACTIVE',
  preferences jsonb not null default '{}' check (jsonb_typeof(preferences) = 'object'),
  created_at timestamptz not null default now()
);

create function public.create_account_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

revoke all on function public.create_account_profile() from public;
create trigger create_account_profile
after insert on auth.users for each row execute function public.create_account_profile();

insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null default 'New conversation' check (length(title) between 1 and 160),
  summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  owner_id uuid not null,
  author public.message_author not null,
  body text not null check (length(body) > 0),
  intent text check (intent in ('COMPANY','ADMISSIONS','RESUME','JOB_SEARCH','CAREER','OTHER')),
  intent_confidence numeric check (intent_confidence between 0 and 1),
  citations jsonb not null default '[]' check (jsonb_typeof(citations) = 'array'),
  created_at timestamptz not null default now(),
  foreign key (conversation_id, owner_id) references public.conversations (id, owner_id) on delete cascade,
  unique (id, owner_id),
  unique (id, conversation_id, owner_id)
);

create table public.resumes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  filename text not null check (length(filename) between 1 and 255),
  object_path text not null unique check (split_part(object_path, '/', 1) = owner_id::text),
  media_type text not null check (
    media_type in ('application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  ),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  status public.resume_status not null default 'PROCESSING',
  profile jsonb check (jsonb_typeof(profile) = 'object'),
  created_at timestamptz not null default now(),
  check (status <> 'READY' or profile is not null),
  unique (id, owner_id)
);

create table public.job_searches (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  conversation_id uuid not null,
  resume_id uuid not null,
  preferences jsonb not null default '{}' check (jsonb_typeof(preferences) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (conversation_id, owner_id) references public.conversations (id, owner_id) on delete cascade,
  foreign key (resume_id, owner_id) references public.resumes (id, owner_id) on delete cascade,
  unique (id, owner_id)
);

create table public.job_results (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  search_id uuid not null,
  source_key text not null,
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  source_timestamp timestamptz not null,
  foreign key (search_id, owner_id) references public.job_searches (id, owner_id) on delete cascade,
  unique (search_id, source_key),
  unique (id, owner_id)
);

create table public.conversation_attachments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  conversation_id uuid not null,
  resume_id uuid,
  job_result_id uuid,
  created_at timestamptz not null default now(),
  check (num_nonnulls(resume_id, job_result_id) = 1),
  foreign key (conversation_id, owner_id) references public.conversations (id, owner_id) on delete cascade,
  foreign key (resume_id, owner_id) references public.resumes (id, owner_id) on delete cascade,
  foreign key (job_result_id, owner_id) references public.job_results (id, owner_id) on delete cascade,
  unique (conversation_id, resume_id),
  unique (conversation_id, job_result_id)
);

create table public.feedback (
  message_id uuid primary key,
  conversation_id uuid not null,
  owner_id uuid not null,
  rating public.feedback_rating not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (message_id, conversation_id, owner_id) references public.messages (id, conversation_id, owner_id) on delete cascade
);

create table public.sentiment_evaluations (
  message_id uuid primary key,
  conversation_id uuid not null,
  owner_id uuid not null,
  label public.sentiment_label not null,
  confidence numeric check (confidence between 0 and 1),
  model text not null,
  created_at timestamptz not null default now(),
  foreign key (message_id, conversation_id, owner_id) references public.messages (id, conversation_id, owner_id) on delete cascade
);

create table public.usage_events (
  call_id uuid primary key,
  request_id uuid not null,
  user_id uuid references public.profiles (id) on delete set null,
  conversation_id uuid references public.conversations (id) on delete set null,
  message_id uuid references public.messages (id) on delete set null,
  workflow text not null,
  stage text not null,
  model text not null,
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  total_tokens integer check (total_tokens >= 0),
  estimated_cost_usd numeric check (estimated_cost_usd >= 0),
  pricing_version text,
  duration_ms integer not null check (duration_ms >= 0),
  success boolean not null,
  created_at timestamptz not null default now()
);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  actor_id uuid references public.profiles (id) on delete set null,
  target_id uuid references public.profiles (id) on delete set null,
  action text not null,
  success boolean not null,
  created_at timestamptz not null default now()
);

create index conversations_owner_updated_idx on public.conversations (owner_id, updated_at desc);
create index messages_conversation_created_idx on public.messages (conversation_id, created_at, id);
create index resumes_owner_created_idx on public.resumes (owner_id, created_at desc);
create index job_searches_conversation_idx on public.job_searches (conversation_id, created_at desc);
create index job_searches_resume_idx on public.job_searches (resume_id);
create index attachments_resume_idx on public.conversation_attachments (resume_id);
create index attachments_job_result_idx on public.conversation_attachments (job_result_id);
create index feedback_created_idx on public.feedback (created_at);
create index sentiment_created_idx on public.sentiment_evaluations (created_at);
create index usage_events_created_idx on public.usage_events (created_at);
create index usage_events_user_date_idx on public.usage_events (user_id, created_at);
create index usage_events_conversation_date_idx on public.usage_events (conversation_id, created_at);
create index usage_events_message_idx on public.usage_events (message_id);
create index audit_events_created_idx on public.audit_events (created_at desc);

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant all on public.profiles to service_role;
create policy own_profile on public.profiles for select to authenticated
using (id = (select auth.uid()));

-- The API owns state changes. Browser access is read-only and limited to active owners.
do $$
declare
  target text;
begin
  foreach target in array array['conversations','messages','resumes','job_searches','job_results','conversation_attachments','feedback','sentiment_evaluations']
  loop
    execute format('alter table public.%I enable row level security', target);
    execute format('revoke all on public.%I from anon, authenticated', target);
    execute format('grant select on public.%I to authenticated', target);
    execute format('grant all on public.%I to service_role', target);
    execute format(
      'create policy active_owner_read on public.%I for select to authenticated using (
        owner_id = (select auth.uid()) and exists (
          select 1 from public.profiles where id = (select auth.uid()) and status = ''ACTIVE''
        )
      )', target
    );
  end loop;
end;
$$;

alter table public.usage_events enable row level security;
alter table public.audit_events enable row level security;
revoke all on public.usage_events, public.audit_events from anon, authenticated;
grant all on public.usage_events, public.audit_events to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resumes', 'resumes', false, 10485760,
  array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document']
);

create policy active_owner_resume_download on storage.objects
for select to authenticated using (
  bucket_id = 'resumes'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and exists (
    select 1 from public.profiles where id = (select auth.uid()) and status = 'ACTIVE'
  )
);
