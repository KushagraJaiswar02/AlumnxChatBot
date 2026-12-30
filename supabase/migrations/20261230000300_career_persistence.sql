create function public.save_conversation_resume(
  owner uuid,
  conversation uuid,
  target_resume uuid,
  stored_path text,
  supplied_filename text,
  supplied_media_type text,
  supplied_size_bytes integer,
  structured_profile jsonb
)
returns setof public.resumes
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved public.resumes;
begin
  perform 1 from public.profiles where id = owner and status = 'ACTIVE' for share;
  if not found then return; end if;

  perform 1 from public.conversations as c where c.id = conversation and c.owner_id = owner for key share;
  if not found then return; end if;

  insert into public.resumes (id, owner_id, filename, object_path, media_type, size_bytes, status, profile)
  values (target_resume, owner, supplied_filename, stored_path, supplied_media_type, supplied_size_bytes, 'READY', structured_profile)
  returning * into saved;

  insert into public.conversation_attachments (owner_id, conversation_id, resume_id)
  values (owner, conversation, target_resume);

  return next saved;
end;
$$;

revoke all on function public.save_conversation_resume(uuid, uuid, uuid, text, text, text, integer, jsonb)
from public, anon, authenticated;
grant execute on function public.save_conversation_resume(uuid, uuid, uuid, text, text, text, integer, jsonb)
to service_role;

create function public.save_job_search(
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

  insert into public.job_results (id, owner_id, search_id, source_key, result, source_timestamp)
  select item.id, owner, target_search, item.source_key, item.result, item.source_timestamp
  from jsonb_to_recordset(results) as item(id uuid, source_key text, result jsonb, source_timestamp timestamptz);

  return true;
end;
$$;

revoke all on function public.save_job_search(uuid, uuid, uuid, uuid, jsonb, jsonb)
from public, anon, authenticated;
grant execute on function public.save_job_search(uuid, uuid, uuid, uuid, jsonb, jsonb)
to service_role;
