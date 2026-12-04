-- Nyaya Voice prototype schema.
-- Every table has Row Level Security enabled. Users only ever see their own rows;
-- admins (rows in public.admins, which only the service role / SQL editor can write)
-- can read study data through RLS policies and the admin_metrics() function.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- Profiles & roles
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('law_student', 'junior_advocate', 'other');

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null check (char_length(full_name) between 1 and 80),
  phone       text check (phone is null or phone ~ '^\+?[0-9]{10,13}$'),
  role        public.user_role not null,
  institution text not null check (char_length(institution) between 1 and 120),
  city        text not null check (char_length(city) between 1 and 60),
  consent_at  timestamptz not null,
  created_at  timestamptz not null default now()
);

-- Admin membership. No RLS policies => not readable/writable through the API.
-- Grant admin with: insert into public.admins (user_id) values ('<auth user uuid>');
create table public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;

-- ---------------------------------------------------------------------------
-- Usage analytics
-- ---------------------------------------------------------------------------
create table public.app_sessions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  started_at     timestamptz not null default now(),
  last_seen_at   timestamptz not null default now(),
  active_seconds integer not null default 0 check (active_seconds >= 0)
);
create index app_sessions_user_idx on public.app_sessions (user_id, started_at desc);

create table public.answers (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  session_id  uuid references public.app_sessions (id) on delete set null,
  feature     text not null check (feature in ('voice_qa', 'section_mapper', 'filing_next', 'fee_helper')),
  mode        text not null check (mode in ('quick', 'explain')),
  input_type  text not null check (input_type in ('voice', 'text', 'select')),
  language    text check (language is null or language ~ '^[a-z]{2,3}-IN$'),
  question    text not null check (char_length(question) <= 600),
  answer      text not null check (char_length(answer) <= 6000),
  citations   jsonb not null default '[]'::jsonb,
  not_sure    boolean not null default false,
  rating      smallint check (rating in (-1, 1)),
  latency_ms  integer,
  created_at  timestamptz not null default now()
);
create index answers_user_idx on public.answers (user_id, created_at desc);

create table public.events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  session_id uuid references public.app_sessions (id) on delete set null,
  name       text not null check (name in (
               'feature_time', 'answer_listen', 'answer_replay', 'answer_skip',
               'feature_open', 'survey_opened', 'mode_changed')),
  feature    text check (feature is null or feature in ('voice_qa', 'section_mapper', 'filing_next', 'fee_helper', 'other')),
  answer_id  uuid references public.answers (id) on delete set null,
  value      numeric check (value is null or (value >= 0 and value <= 3600)),
  props      jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index events_user_idx on public.events (user_id, created_at desc);
create index events_name_idx on public.events (name, created_at desc);

create table public.survey_responses (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  trigger    text not null check (trigger in ('third_session', 'button')),
  q1 text not null, q2 text not null, q3 text not null, q4 text not null, q5 text not null,
  q6 text not null, q7 text not null, q8 text not null, q9 text not null, q10 text not null,
  created_at timestamptz not null default now()
);

-- Security log: no personal data (IP is salted-hashed, no email, no question text).
create table public.audit_log (
  id         bigint generated always as identity primary key,
  event      text not null,
  user_id    uuid references auth.users (id) on delete set null,
  ip_hash    text,
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (key, window_start)
);

-- ---------------------------------------------------------------------------
-- Legal dataset (RAG)
-- ---------------------------------------------------------------------------
create table public.legal_docs (
  id         text primary key,
  kind       text not null check (kind in ('mapping', 'section', 'limitation', 'objection', 'filing_stage', 'fee_rule')),
  title      text not null,
  body       text not null,
  source_ref text not null,
  meta       jsonb not null default '{}'::jsonb,
  embedding  extensions.vector(768),
  updated_at timestamptz not null default now()
);
create index legal_docs_embedding_idx on public.legal_docs
  using hnsw (embedding extensions.vector_cosine_ops);

create or replace function public.match_legal_docs(
  query_embedding extensions.vector(768),
  match_count     integer default 6,
  min_similarity  double precision default 0.0
)
returns table (id text, kind text, title text, body text, source_ref text, similarity double precision)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.id, d.kind, d.title, d.body, d.source_ref,
         1 - (d.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.legal_docs d
  where d.embedding is not null
    and 1 - (d.embedding operator(extensions.<=>) query_embedding) >= min_similarity
  order by d.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 12);
$$;

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------

-- Fixed-window rate limiter. Called only by the server with the service role.
create or replace function public.rate_limit_hit(p_key text, p_window_seconds integer, p_max integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits   integer;
begin
  insert into public.rate_limits as r (key, window_start, hits)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning r.hits into v_hits;

  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  return v_hits <= p_max;
end;
$$;

-- Starts a usage session for the caller and returns what the client needs to
-- decide whether to show the survey (after the 3rd session).
create or replace function public.start_session()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
  v_count integer;
  v_has_survey boolean;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  insert into public.app_sessions (user_id) values (v_uid) returning id into v_id;
  select count(*) into v_count from public.app_sessions where user_id = v_uid;
  select exists (select 1 from public.survey_responses where user_id = v_uid) into v_has_survey;
  return jsonb_build_object('session_id', v_id, 'session_count', v_count, 'has_survey', v_has_survey);
end;
$$;

-- Adds active time to the caller's own session (clamped so clients can't inflate it).
create or replace function public.session_heartbeat(p_session uuid, p_seconds integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_sessions
     set active_seconds = active_seconds + least(greatest(p_seconds, 0), 120),
         last_seen_at = now()
   where id = p_session and user_id = (select auth.uid());
$$;

-- All study metrics in one call. Raises unless the caller is an admin.
create or replace function public.admin_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with
  s as (
    select user_id, started_at, active_seconds,
           (started_at at time zone 'Asia/Kolkata')::date as d
    from public.app_sessions
  ),
  firsts as (
    select user_id, min(d) as first_d, max(d) as last_d,
           min(started_at) as first_seen, max(started_at) as last_seen,
           count(*) as sessions, sum(active_seconds) as total_seconds
    from s group by user_id
  ),
  today as (select (now() at time zone 'Asia/Kolkata')::date as t),
  retention as (
    select n,
      count(*) filter (where f.first_d <= (select t from today) - n) as eligible,
      count(*) filter (where f.first_d <= (select t from today) - n
                         and exists (select 1 from s where s.user_id = f.user_id and s.d >= f.first_d + n)) as returned
    from firsts f cross join (values (1), (7), (30)) as v(n)
    group by n
  ),
  weekly as (
    select to_char(date_trunc('week', started_at at time zone 'Asia/Kolkata'), 'YYYY-MM-DD') as week,
           count(*) as sessions, count(distinct user_id) as users
    from public.app_sessions
    where started_at > now() - interval '12 weeks'
    group by 1 order by 1
  ),
  q as (
    select user_id, count(*) as questions,
           count(*) filter (where not_sure) as not_sure
    from public.answers group by user_id
  ),
  users as (
    select p.id, p.full_name, p.role, p.institution, p.city,
           f.first_seen, f.last_seen,
           ((select t from today) - f.last_d) as days_since_last,
           coalesce(f.sessions, 0) as sessions,
           round(coalesce(f.total_seconds, 0) / 60.0, 1) as total_minutes,
           round(coalesce(f.total_seconds, 0)::numeric / nullif(f.sessions, 0) / 60.0, 1) as avg_session_minutes,
           round(coalesce(f.sessions, 0)::numeric / greatest(((f.last_d - f.first_d) / 7.0), 1), 2) as sessions_per_week,
           coalesce(q.questions, 0) as questions,
           coalesce(q.not_sure, 0) as not_sure
    from public.profiles p
    left join firsts f on f.user_id = p.id
    left join q on q.user_id = p.id
  )
  select jsonb_build_object(
    'generated_at', now(),
    'totals', jsonb_build_object(
      'users', (select count(*) from public.profiles),
      'active_users_7d', (select count(distinct user_id) from public.app_sessions where started_at > now() - interval '7 days'),
      'sessions', (select count(*) from public.app_sessions),
      'avg_session_minutes', (select round(avg(active_seconds) / 60.0, 1) from public.app_sessions),
      'total_hours', (select round(sum(active_seconds) / 3600.0, 1) from public.app_sessions),
      'questions', (select count(*) from public.answers),
      'not_sure', (select count(*) from public.answers where not_sure),
      'thumbs_up', (select count(*) from public.answers where rating = 1),
      'thumbs_down', (select count(*) from public.answers where rating = -1),
      'surveys', (select count(*) from public.survey_responses)
    ),
    'retention', (select coalesce(jsonb_agg(jsonb_build_object('day', n, 'eligible', eligible, 'returned', returned) order by n), '[]'::jsonb) from retention),
    'weekly', (select coalesce(jsonb_agg(to_jsonb(weekly)), '[]'::jsonb) from weekly),
    'feature_usage', (select coalesce(jsonb_object_agg(feature, c), '{}'::jsonb) from (select feature, count(*) c from public.answers group by feature) x),
    'feature_minutes', (select coalesce(jsonb_object_agg(feature, m), '{}'::jsonb) from (select feature, round(sum(value) / 60.0, 1) m from public.events where name = 'feature_time' and feature is not null group by feature) x),
    'languages', (select coalesce(jsonb_object_agg(coalesce(language, 'unknown'), c), '{}'::jsonb) from (select language, count(*) c from public.answers group by language) x),
    'modes', (select coalesce(jsonb_object_agg(mode, c), '{}'::jsonb) from (select mode, count(*) c from public.answers group by mode) x),
    'inputs', (select coalesce(jsonb_object_agg(input_type, c), '{}'::jsonb) from (select input_type, count(*) c from public.answers group by input_type) x),
    'listening', jsonb_build_object(
      'listens', (select count(*) from public.events where name = 'answer_listen'),
      'avg_seconds', (select round(avg(value), 1) from public.events where name = 'answer_listen'),
      'completion_rate', (select round(avg(case when (props ->> 'completed')::boolean then 1 else 0 end), 2) from public.events where name = 'answer_listen'),
      'replays', (select count(*) from public.events where name = 'answer_replay'),
      'skips', (select count(*) from public.events where name = 'answer_skip')
    ),
    'survey', (
      select coalesce(jsonb_object_agg(question, answers), '{}'::jsonb) from (
        select question, jsonb_object_agg(answer, c) as answers from (
          select k.question, k.answer, count(*) c
          from public.survey_responses r
          cross join lateral (values
            ('q1', r.q1), ('q2', r.q2), ('q3', r.q3), ('q4', r.q4), ('q5', r.q5),
            ('q6', r.q6), ('q7', r.q7), ('q8', r.q8), ('q9', r.q9), ('q10', r.q10)) as k(question, answer)
          group by k.question, k.answer
        ) y group by question
      ) z
    ),
    'users', (select coalesce(jsonb_agg(to_jsonb(users) order by users.last_seen desc nulls last), '[]'::jsonb) from users)
  ) into result;

  return result;
end;
$$;

-- Function privileges: nothing is executable by anon.
revoke all on function public.is_admin() from public, anon;
revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
revoke all on function public.start_session() from public, anon;
revoke all on function public.session_heartbeat(uuid, integer) from public, anon;
revoke all on function public.admin_metrics() from public, anon;
revoke all on function public.match_legal_docs(extensions.vector, integer, double precision) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.start_session() to authenticated;
grant execute on function public.session_heartbeat(uuid, integer) to authenticated;
grant execute on function public.admin_metrics() to authenticated;
grant execute on function public.match_legal_docs(extensions.vector, integer, double precision) to authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles         enable row level security;
alter table public.admins           enable row level security;
alter table public.app_sessions     enable row level security;
alter table public.answers          enable row level security;
alter table public.events           enable row level security;
alter table public.survey_responses enable row level security;
alter table public.audit_log        enable row level security;
alter table public.rate_limits      enable row level security;
alter table public.legal_docs       enable row level security;

-- anon gets nothing anywhere.
revoke all on all tables in schema public from anon;

-- profiles
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- app_sessions (rows are created/updated only via start_session / session_heartbeat)
create policy sessions_select_own on public.app_sessions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- answers: users insert their own, may only change the rating column.
create policy answers_select_own on public.answers for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy answers_insert_own on public.answers for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy answers_update_rating_own on public.answers for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke update on public.answers from authenticated;
grant update (rating) on public.answers to authenticated;

-- events
create policy events_select_own on public.events for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy events_insert_own on public.events for insert to authenticated
  with check (user_id = (select auth.uid()));

-- survey
create policy survey_select_own on public.survey_responses for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy survey_insert_own on public.survey_responses for insert to authenticated
  with check (user_id = (select auth.uid()));

-- audit_log: admins read; writes only via service role (bypasses RLS).
create policy audit_select_admin on public.audit_log for select to authenticated
  using ((select public.is_admin()));

-- legal_docs: read-only reference data for signed-in users.
create policy legal_docs_read on public.legal_docs for select to authenticated using (true);
revoke insert, update, delete on public.legal_docs from authenticated;

-- admins, rate_limits: no policies => no API access (service role only).
