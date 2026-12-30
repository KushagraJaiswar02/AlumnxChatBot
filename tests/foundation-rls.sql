begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000011', 'owner@example.invalid', '{"role":"ADMIN"}'),
  ('00000000-0000-4000-8000-000000000012', 'other@example.invalid', '{}');

insert into public.conversations (id, owner_id) values
  ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000011'),
  ('00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000012');

do $$
begin
  if (select role from public.profiles where id = '00000000-0000-4000-8000-000000000011') <> 'USER' then
    raise exception 'Profile provisioning trusted client-supplied role metadata';
  end if;

  begin
    insert into public.messages (conversation_id, owner_id, author, body) values
      ('00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000011', 'USER', 'fixture');
    raise exception 'Cross-owner message was accepted';
  exception when foreign_key_violation then
    null;
  end;

  if not exists (select 1 from storage.buckets where id = 'resumes' and not public) then
    raise exception 'Resume bucket is absent or public';
  end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000011', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000011","role":"authenticated"}', true);

do $$
begin
  if (select count(*) from public.conversations) <> 1
    or not exists (select 1 from public.conversations where id = '00000000-0000-4000-8000-000000000021')
  then
    raise exception 'Conversation owner policy returned incorrect rows';
  end if;
  if has_table_privilege('public.profiles', 'UPDATE')
    or has_table_privilege('public.audit_events', 'SELECT')
    or has_table_privilege('public.usage_events', 'INSERT')
  then
    raise exception 'Authenticated role has privileged direct access';
  end if;
end;
$$;

reset role;
update public.profiles set status = 'SUSPENDED' where id = '00000000-0000-4000-8000-000000000011';
set local role authenticated;
do $$
begin
  if exists (select 1 from public.conversations) then
    raise exception 'Suspended user retained conversation access';
  end if;
end;
$$;

rollback;
