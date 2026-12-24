-- Hiring app schema.
--
-- Tables live in the private `hiring` schema, which Supabase does not expose
-- through its public API. The only way in is the public.hiring_* functions
-- below, and only the server's secret key (service_role) may run them.
-- Every function takes one jsonb argument and returns jsonb.

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
create schema if not exists hiring;
revoke all on schema hiring from public;

-- ── Tables ──────────────────────────────────────────────────────────────

create table hiring.settings (
  id               boolean primary key default true check (id),
  company_name     text not null default 'Your Company',
  tagline          text not null default 'Do the best work of your career.',
  contact_email    text not null default '',
  interviewer      text not null default '',
  meeting_url      text not null default '',
  slot_minutes     int  not null default 30 check (slot_minutes between 10 and 240)
);
insert into hiring.settings default values;

create table hiring.admins (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique check (email = lower(email)),
  name          text not null,
  password_hash text not null,
  created_at    timestamptz not null default now()
);

create table hiring.sessions (
  token_hash text primary key,
  admin_id   uuid not null references hiring.admins on delete cascade,
  expires_at timestamptz not null
);

create table hiring.jobs (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  title       text not null,
  type        text not null,
  location    text not null default 'Remote',
  description text not null,
  skills      jsonb not null default '[]',
  criteria    jsonb not null,
  is_open     boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table hiring.applications (
  id               uuid primary key default gen_random_uuid(),
  job_id           uuid not null references hiring.jobs on delete restrict,
  name             text not null,
  email            text not null check (email = lower(email)),
  profile_url      text,
  graduation_year  int,
  status           text not null default 'new'
                   check (status in ('new','reviewing','shortlisted','hired','rejected')),
  rating           int check (rating between 1 and 5),
  notes            text not null default '',
  -- Held only until screening succeeds, then erased. See hiring_screening_finish.
  resume_text      text,
  screening_status text not null default 'pending'
                   check (screening_status in ('pending','running','complete','failed')),
  screening_started_at timestamptz,
  score            int check (score between 0 and 100),
  screening        jsonb,
  consent_at       timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (job_id, email)
);
create index on hiring.applications (created_at desc);

create table hiring.invites (
  application_id uuid primary key references hiring.applications on delete cascade,
  token_hash     text not null unique,
  expires_at     timestamptz not null
);

create table hiring.slots (
  id             uuid primary key default gen_random_uuid(),
  starts_at      timestamptz not null,
  ends_at        timestamptz not null,
  interviewer    text not null,
  meeting_url    text not null,
  job_id         uuid references hiring.jobs on delete cascade,
  application_id uuid references hiring.applications on delete set null,
  booked_at      timestamptz,
  check (ends_at > starts_at),
  -- The database itself refuses to double-book an interviewer.
  constraint slots_no_overlap
    exclude using gist (lower(interviewer) with =, tstzrange(starts_at, ends_at) with &&)
);
create index on hiring.slots (starts_at);
create index on hiring.slots (application_id);

create table hiring.audit (
  id     bigint generated always as identity primary key,
  actor  text not null,
  action text not null,
  detail text not null default '',
  application_id uuid, -- whose name is in detail, so it can be erased with them
  at     timestamptz not null default now()
);

create table hiring.counters (
  key        text primary key,
  count      int not null,
  expires_at timestamptz not null
);

alter table hiring.settings     enable row level security;
alter table hiring.admins       enable row level security;
alter table hiring.sessions     enable row level security;
alter table hiring.jobs         enable row level security;
alter table hiring.applications enable row level security;
alter table hiring.invites      enable row level security;
alter table hiring.slots        enable row level security;
alter table hiring.audit        enable row level security;
alter table hiring.counters     enable row level security;

-- ── Helpers ─────────────────────────────────────────────────────────────

create function hiring.log(actor text, action text, detail text, application_id uuid default null) returns void
language sql set search_path = '' as $$
  insert into hiring.audit (actor, action, detail, application_id) values (actor, action, detail, application_id);
$$;

create function hiring.slot_json(s hiring.slots) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', s.id, 'startsAt', s.starts_at, 'endsAt', s.ends_at,
    'interviewer', s.interviewer, 'meetingUrl', s.meeting_url,
    'jobId', s.job_id, 'applicationId', s.application_id);
$$;

create function hiring.application_json(a hiring.applications) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'jobId', a.job_id, 'name', a.name, 'email', a.email,
    'profileUrl', a.profile_url, 'graduationYear', a.graduation_year,
    'status', a.status, 'rating', a.rating, 'notes', a.notes,
    'screeningStatus', a.screening_status, 'score', a.score, 'screening', a.screening,
    'canRetry', a.resume_text is not null, 'createdAt', a.created_at,
    'inviteExpiresAt', (select i.expires_at from hiring.invites i where i.application_id = a.id));
$$;

create function hiring.job_json(j hiring.jobs) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', j.id, 'slug', j.slug, 'title', j.title, 'type', j.type, 'location', j.location,
    'description', j.description, 'skills', j.skills, 'criteria', j.criteria, 'isOpen', j.is_open);
$$;

create function hiring.settings_json() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'companyName', company_name, 'tagline', tagline, 'contactEmail', contact_email,
    'interviewer', interviewer, 'meetingUrl', meeting_url, 'slotMinutes', slot_minutes)
  from hiring.settings;
$$;

-- Resolves an invite token to its application, or raises.
create function hiring.invited(p_token_hash text) returns hiring.applications
language plpgsql stable set search_path = '' as $$
declare a hiring.applications;
begin
  select app.* into a from hiring.invites i
    join hiring.applications app on app.id = i.application_id
   where i.token_hash = p_token_hash and i.expires_at > now()
     and app.status not in ('rejected', 'hired');
  if a.id is null then raise exception 'invite_invalid'; end if;
  return a;
end $$;

-- ── Abuse and cost limits ───────────────────────────────────────────────

-- Counts a hit and says whether it is within the limit for the window.
create function public.hiring_hit(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from hiring.counters where expires_at < now();
  insert into hiring.counters as c (key, count, expires_at)
  values (p->>'key', 1, now() + make_interval(secs => (p->>'seconds')::int))
  on conflict (key) do update set count = c.count + 1
  returning count into n;
  return jsonb_build_object('ok', n <= (p->>'limit')::int);
end $$;

create function public.hiring_clear_hits(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  delete from hiring.counters where key = p->>'key';
  return '{}';
end $$;

-- ── Admin accounts ──────────────────────────────────────────────────────

create function public.hiring_admin_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into hiring.admins (email, name, password_hash)
  values (lower(p->>'email'), p->>'name', p->>'passwordHash')
  on conflict (email) do update set name = excluded.name, password_hash = excluded.password_hash
  returning id into v_id;
  delete from hiring.sessions where admin_id = v_id; -- a new password signs everyone out
  return jsonb_build_object('id', v_id);
end $$;

create function public.hiring_admin_find(p jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'email', email, 'name', name, 'passwordHash', password_hash)
  from hiring.admins where email = lower(p->>'email');
$$;

create function public.hiring_session_create(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  delete from hiring.sessions where expires_at < now();
  insert into hiring.sessions (token_hash, admin_id, expires_at)
  values (p->>'tokenHash', (p->>'adminId')::uuid, now() + make_interval(secs => (p->>'seconds')::int));
  return '{}';
end $$;

create function public.hiring_session_get(p jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('email', a.email, 'name', a.name)
  from hiring.sessions s join hiring.admins a on a.id = s.admin_id
  where s.token_hash = p->>'tokenHash' and s.expires_at > now();
$$;

create function public.hiring_session_delete(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  delete from hiring.sessions where token_hash = p->>'tokenHash';
  return '{}';
end $$;

-- ── Public site ─────────────────────────────────────────────────────────

create function public.hiring_site(p jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'companyName', s.company_name, 'tagline', s.tagline, 'contactEmail', s.contact_email,
    'jobs', coalesce((
      select jsonb_agg(hiring.job_json(j) - 'criteria' - 'isOpen' order by j.created_at, j.title)
      from hiring.jobs j where j.is_open), '[]'))
  from hiring.settings s;
$$;

create function public.hiring_apply(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_job uuid; v_id uuid;
begin
  select id into v_job from hiring.jobs where id = (p->>'jobId')::uuid and is_open;
  if v_job is null then raise exception 'job_closed'; end if;
  insert into hiring.applications (job_id, name, email, profile_url, graduation_year, resume_text)
  values (v_job, p->>'name', lower(p->>'email'), p->>'profileUrl',
          (p->>'graduationYear')::int, p->>'resumeText')
  on conflict (job_id, email) do nothing
  returning id into v_id;
  return jsonb_build_object('id', v_id); -- null id: this person already applied
end $$;

-- ── Screening ───────────────────────────────────────────────────────────

-- Claims an application so two requests can never pay to screen it twice.
-- A claim older than two minutes is treated as crashed and may be retaken.
create function public.hiring_screening_claim(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a hiring.applications;
begin
  update hiring.applications set screening_status = 'running', screening_started_at = now()
   where id = (p->>'id')::uuid and resume_text is not null
     and (screening_status in ('pending', 'failed')
          or (screening_status = 'running' and screening_started_at < now() - interval '2 minutes'))
  returning * into a;
  if a.id is null then return null; end if;
  return (select jsonb_build_object('name', a.name, 'resumeText', a.resume_text, 'job', hiring.job_json(j))
          from hiring.jobs j where j.id = a.job_id);
end $$;

-- Success erases the resume text. Failure keeps it so the check can be retried.
create function public.hiring_screening_finish(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p ? 'screening' then
    update hiring.applications set screening_status = 'complete', resume_text = null,
           score = (p->>'score')::int, screening = p->'screening', updated_at = now()
     where id = (p->>'id')::uuid;
  else
    update hiring.applications set screening_status = 'failed', updated_at = now()
     where id = (p->>'id')::uuid;
  end if;
  return '{}';
end $$;

-- ── Interview booking (candidate, by invite token) ──────────────────────

create function public.hiring_interview(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a hiring.applications; b hiring.slots;
begin
  a := hiring.invited(p->>'tokenHash');
  select * into b from hiring.slots where application_id = a.id and ends_at > now()
   order by starts_at limit 1;
  return jsonb_build_object(
    'name', a.name,
    'jobTitle', (select title from hiring.jobs where id = a.job_id),
    'companyName', (select company_name from hiring.settings),
    'contactEmail', (select contact_email from hiring.settings),
    'booking', case when b.id is null then null
                    else hiring.slot_json(b) - 'applicationId' - 'jobId' end,
    -- Open slots never reveal the meeting link; only a booking does.
    'slots', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'startsAt', s.starts_at,
               'endsAt', s.ends_at, 'interviewer', s.interviewer) order by s.starts_at)
      from hiring.slots s
      where s.application_id is null and s.starts_at > now() + interval '1 hour'
        and (s.job_id is null or s.job_id = a.job_id)), '[]'));
end $$;

-- Takes the new slot first and frees the old one after, in one transaction,
-- so a candidate never loses a booking to a failed reschedule.
create function public.hiring_book(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a hiring.applications; s hiring.slots;
begin
  a := hiring.invited(p->>'tokenHash');
  perform 1 from hiring.applications where id = a.id for update; -- one booking at a time per person
  perform hiring.invited(p->>'tokenHash'); -- the invite may have been revoked while waiting
  update hiring.slots set application_id = a.id, booked_at = now()
   where id = (p->>'slotId')::uuid and application_id is null
     and starts_at > now() + interval '1 hour'
     and (job_id is null or job_id = a.job_id)
  returning * into s;
  if s.id is null then raise exception 'slot_taken'; end if;
  update hiring.slots set application_id = null, booked_at = null
   where application_id = a.id and id <> s.id and starts_at > now();
  perform hiring.log('candidate', 'interview.booked', a.name, a.id);
  return '{}';
end $$;

create function public.hiring_cancel(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a hiring.applications;
begin
  a := hiring.invited(p->>'tokenHash');
  update hiring.slots set application_id = null, booked_at = null
   where application_id = a.id and starts_at > now();
  if found then perform hiring.log('candidate', 'interview.cancelled', a.name, a.id); end if;
  return '{}';
end $$;

-- ── Admin workspace ─────────────────────────────────────────────────────

create function public.hiring_workspace(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  -- Housekeeping: text whose screening never succeeded is erased after 7 days,
  -- and unbooked slots disappear a day after they pass.
  update hiring.applications set resume_text = null
   where resume_text is not null and created_at < now() - interval '7 days';
  delete from hiring.slots where application_id is null and ends_at < now() - interval '1 day';

  return jsonb_build_object(
    'settings', hiring.settings_json(),
    'jobs', coalesce((select jsonb_agg(hiring.job_json(j) order by j.created_at, j.title) from hiring.jobs j), '[]'),
    'applications', coalesce((
      select jsonb_agg(hiring.application_json(a) order by a.created_at desc)
      from (select * from hiring.applications order by created_at desc limit 2000) x
      join hiring.applications a on a.id = x.id), '[]'),
    'slots', coalesce((
      select jsonb_agg(hiring.slot_json(s) order by s.starts_at) from hiring.slots s
      where s.starts_at > now() - interval '90 days'), '[]'));
end $$;

create function public.hiring_audit(p jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'actor', actor, 'action', action, 'detail', detail, 'at', at) order by id desc), '[]')
  from (select * from hiring.audit order by id desc limit 100) t;
$$;

create function public.hiring_application_update(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a hiring.applications; v_old text;
begin
  select status into v_old from hiring.applications where id = (p->>'id')::uuid for update;
  if v_old is null then raise exception 'not_found'; end if;
  update hiring.applications set
    status = coalesce(p->>'status', status),
    rating = case when p ? 'rating' then (p->>'rating')::int else rating end,
    notes  = coalesce(p->>'notes', notes),
    updated_at = now()
  where id = (p->>'id')::uuid returning * into a;

  if a.status <> v_old then
    perform hiring.log(p->>'actor', 'candidate.' || a.status, a.name, a.id);
    -- Only shortlisted people keep interview access.
    if a.status <> 'shortlisted' then
      delete from hiring.invites where application_id = a.id;
      update hiring.slots set application_id = null, booked_at = null
       where application_id = a.id and starts_at > now();
    end if;
  end if;
  return hiring.application_json(a);
end $$;

create function public.hiring_application_delete(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update hiring.slots set application_id = null, booked_at = null
   where application_id = (p->>'id')::uuid;
  delete from hiring.applications where id = (p->>'id')::uuid;
  if not found then raise exception 'not_found'; end if;
  -- Deleting a person also removes their name from the log.
  update hiring.audit set detail = '' where application_id = (p->>'id')::uuid;
  perform hiring.log(p->>'actor', 'candidate.deleted', '');
  return '{}';
end $$;

create function public.hiring_invite(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a hiring.applications; v_expires timestamptz := now() + interval '14 days';
begin
  update hiring.applications set status = 'shortlisted', updated_at = now()
   where id = (p->>'id')::uuid returning * into a;
  if a.id is null then raise exception 'not_found'; end if;
  insert into hiring.invites (application_id, token_hash, expires_at)
  values (a.id, p->>'tokenHash', v_expires)
  on conflict (application_id) do update
    set token_hash = excluded.token_hash, expires_at = excluded.expires_at;
  perform hiring.log(p->>'actor', 'candidate.invited', a.name, a.id);
  return hiring.application_json(a);
end $$;

create function public.hiring_job_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j hiring.jobs;
begin
  if p->>'id' is null then
    insert into hiring.jobs (slug, title, type, location, description, skills, criteria, is_open)
    values (p->>'slug', p->>'title', p->>'type', p->>'location', p->>'description',
            p->'skills', p->'criteria', (p->>'isOpen')::boolean)
    returning * into j;
  else
    update hiring.jobs set title = p->>'title', type = p->>'type', location = p->>'location',
      description = p->>'description', skills = p->'skills', criteria = p->'criteria',
      is_open = (p->>'isOpen')::boolean, updated_at = now()
    where id = (p->>'id')::uuid returning * into j;
    if j.id is null then raise exception 'not_found'; end if;
  end if;
  perform hiring.log(p->>'actor', 'job.saved', j.title);
  return hiring.job_json(j);
exception when unique_violation then raise exception 'job_exists';
end $$;

create function public.hiring_slots_create(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  insert into hiring.slots (starts_at, ends_at, interviewer, meeting_url, job_id)
  select (t->>'startsAt')::timestamptz, (t->>'endsAt')::timestamptz,
         p->>'interviewer', p->>'meetingUrl', (p->>'jobId')::uuid
  from jsonb_array_elements(p->'times') t;
  get diagnostics v_count = row_count;
  perform hiring.log(p->>'actor', 'slots.created', v_count || ' for ' || (p->>'interviewer'));
  return jsonb_build_object('count', v_count);
exception when exclusion_violation then raise exception 'slot_overlap';
end $$;

create function public.hiring_slot_update(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update hiring.slots set starts_at = (p->>'startsAt')::timestamptz, ends_at = (p->>'endsAt')::timestamptz,
    interviewer = p->>'interviewer', meeting_url = p->>'meetingUrl', job_id = (p->>'jobId')::uuid
  where id = (p->>'id')::uuid;
  if not found then raise exception 'not_found'; end if;
  perform hiring.log(p->>'actor', 'slot.updated', p->>'interviewer');
  return '{}';
exception when exclusion_violation then raise exception 'slot_overlap';
end $$;

create function public.hiring_slot_release(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update hiring.slots set application_id = null, booked_at = null where id = (p->>'id')::uuid;
  if not found then raise exception 'not_found'; end if;
  perform hiring.log(p->>'actor', 'slot.released', '');
  return '{}';
end $$;

-- Booked slots must be released first, so an interview is never lost by accident.
create function public.hiring_slots_delete(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  delete from hiring.slots where application_id is null
    and id in (select (x #>> '{}')::uuid from jsonb_array_elements(p->'ids') x);
  get diagnostics v_count = row_count;
  perform hiring.log(p->>'actor', 'slots.deleted', v_count::text);
  return jsonb_build_object('count', v_count);
end $$;

create function public.hiring_settings_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update hiring.settings set company_name = p->>'companyName', tagline = p->>'tagline',
    contact_email = p->>'contactEmail', interviewer = p->>'interviewer',
    meeting_url = p->>'meetingUrl', slot_minutes = (p->>'slotMinutes')::int
  where id; -- Supabase refuses updates that have no WHERE
  perform hiring.log(p->>'actor', 'settings.saved', '');
  return hiring.settings_json();
end $$;

-- ── Permissions ─────────────────────────────────────────────────────────

do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc
           where pronamespace = 'public'::regnamespace and proname like 'hiring\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ── Starter roles (edit or close them under Jobs) ───────────────────────

insert into hiring.jobs (slug, title, type, location, description, skills, criteria) values
('gen-ai-intern', 'Gen AI Intern', 'Internship', 'Remote',
 'Build features on top of large language models, from first prototype to something people use every day.',
 '["Python", "LLM APIs", "RAG", "Prompt design"]',
 '[{"name":"Hands-on LLM work","weight":4,"guide":"Built something with an LLM API, retrieval or agents, and says what it did."},
   {"name":"Python","weight":3,"guide":"Python used in real projects, not only listed as a skill."},
   {"name":"Shipping","weight":2,"guide":"Finished, deployed or published work others can use."},
   {"name":"Clear thinking","weight":1,"guide":"Explains choices, trade-offs or measured results."}]'),
('ai-research-intern', 'AI Research Intern', 'Internship', 'Remote',
 'Turn research ideas into working experiments with models, graphs and language data.',
 '["Python", "PyTorch", "NLP", "Graph algorithms"]',
 '[{"name":"Machine learning foundations","weight":4,"guide":"Trained or evaluated models and describes the method."},
   {"name":"Python and PyTorch","weight":3,"guide":"Used in projects, coursework with code, or research."},
   {"name":"Experiments","weight":2,"guide":"Ran comparisons, reports metrics, or reproduced a paper."},
   {"name":"Communication","weight":1,"guide":"Papers, write-ups or clear project descriptions."}]'),
('full-stack-engineer', 'Full Stack Engineer', 'Full-time', 'Remote',
 'Own product features end to end, from the database to the last pixel.',
 '["React", "TypeScript", "Node.js", "PostgreSQL"]',
 '[{"name":"Frontend","weight":3,"guide":"Built production or complete interfaces with React or similar."},
   {"name":"Backend and data","weight":3,"guide":"Designed APIs and worked with a relational database."},
   {"name":"Ownership","weight":2,"guide":"Took features from idea to release, or maintained something live."},
   {"name":"Engineering quality","weight":2,"guide":"Testing, reviews, performance, security or reliability work."}]');
