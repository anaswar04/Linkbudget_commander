-- =============================================================================
-- Link Budget Commander — Supabase schema
-- Run this whole file once in: Supabase Dashboard → SQL Editor → New query → Run
-- Safe to re-run (uses IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------------

-- Organizers: Supabase Auth users allowed into admin.html
create table if not exists public.organizers (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Single-row game settings controlled by organizers
create table if not exists public.event_settings (
  id                 int primary key default 1 check (id = 1),
  mode               text not null default 'free' check (mode in ('free', 'event')),
  event_open         boolean not null default false,   -- event mode: are attempts allowed right now?
  attempts_per_level int not null default 2 check (attempts_per_level between 1 and 10),
  event_name         text not null default 'Link Budget Commander Qualifier',
  updated_at         timestamptz not null default now()
);
insert into public.event_settings (id) values (1) on conflict (id) do nothing;

-- Registered participants (filled from your registration list). reg_id stored UPPERCASE.
create table if not exists public.participants (
  reg_id     text primary key check (reg_id = upper(trim(reg_id)) and length(reg_id) > 0),
  name       text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now()
);

-- Login sessions handed out by participant_login()
create table if not exists public.participant_sessions (
  token      uuid primary key default gen_random_uuid(),
  reg_id     text not null references public.participants(reg_id) on delete cascade on update cascade,
  created_at timestamptz not null default now()
);

-- One row per attempt. Created when the attempt STARTS (so refreshing the page
-- never gives a free retry), filled in when it finishes.
create table if not exists public.attempts (
  id          uuid primary key default gen_random_uuid(),
  reg_id      text not null references public.participants(reg_id) on delete cascade on update cascade,
  level       int  not null check (level between 0 and 2),    -- 0 Beginner, 1 Intermediate, 2 Expert
  attempt_no  int  not null,
  status      text not null default 'running' check (status in ('running', 'finished', 'abandoned')),
  score       int  not null default 0 check (score between 0 and 1000),
  completed   boolean not null default false,                 -- data quota delivered?
  breakdown   jsonb,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  unique (reg_id, level, attempt_no)
);
create index if not exists attempts_reg_level_idx on public.attempts (reg_id, level);

-- ---------------------------------------------------------------------------
-- 2. HELPERS
-- ---------------------------------------------------------------------------
create or replace function public.is_organizer()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organizers where user_id = auth.uid());
$$;

create or replace function public._norm_name(p text)
returns text language sql immutable as $$
  select lower(regexp_replace(trim(coalesce(p, '')), '\s+', ' ', 'g'));
$$;

create or replace function public._session_reg_id(p_token uuid)
returns text language sql stable security definer set search_path = public as $$
  select reg_id from public.participant_sessions where token = p_token;
$$;

-- ---------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY
--    Anonymous visitors can only READ settings. Everything else goes through
--    the SECURITY DEFINER functions below. Organizers get full table access.
-- ---------------------------------------------------------------------------
alter table public.organizers           enable row level security;
alter table public.event_settings       enable row level security;
alter table public.participants         enable row level security;
alter table public.participant_sessions enable row level security;
alter table public.attempts             enable row level security;

drop policy if exists settings_read      on public.event_settings;
drop policy if exists settings_update    on public.event_settings;
drop policy if exists participants_org   on public.participants;
drop policy if exists attempts_org       on public.attempts;
drop policy if exists sessions_org       on public.participant_sessions;
drop policy if exists organizers_self    on public.organizers;

create policy settings_read    on public.event_settings for select using (true);
create policy settings_update  on public.event_settings for update using (public.is_organizer()) with check (public.is_organizer());
create policy participants_org on public.participants for all using (public.is_organizer()) with check (public.is_organizer());
create policy attempts_org     on public.attempts     for all using (public.is_organizer()) with check (public.is_organizer());
create policy sessions_org     on public.participant_sessions for select using (public.is_organizer());
create policy organizers_self  on public.organizers   for select using (user_id = auth.uid());

revoke all on public.participants, public.attempts, public.participant_sessions, public.organizers from anon;
grant select on public.event_settings to anon, authenticated;
grant update on public.event_settings to authenticated;
grant select, insert, update, delete on public.participants, public.attempts to authenticated;
grant select on public.participant_sessions, public.organizers to authenticated;

-- ---------------------------------------------------------------------------
-- 4. PARTICIPANT API (called from the game with the public key)
-- ---------------------------------------------------------------------------

-- Log in with registration ID + name (both must match the participants table)
create or replace function public.participant_login(p_reg_id text, p_name text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_set   public.event_settings%rowtype;
  v_p     public.participants%rowtype;
  v_token uuid;
begin
  select * into v_set from public.event_settings where id = 1;
  if v_set.mode <> 'event' then
    raise exception 'Event mode is not active right now.';
  end if;

  select * into v_p from public.participants where reg_id = upper(trim(p_reg_id));
  if not found or public._norm_name(v_p.name) <> public._norm_name(p_name) then
    raise exception 'Name and registration ID do not match the registration list.';
  end if;

  insert into public.participant_sessions (reg_id) values (v_p.reg_id) returning token into v_token;
  return json_build_object('token', v_token, 'reg_id', v_p.reg_id, 'name', v_p.name);
end $$;

-- Current settings + this participant's progress on each level
create or replace function public.participant_status(p_token uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_reg    text := public._session_reg_id(p_token);
  v_name   text;
  v_set    public.event_settings%rowtype;
  v_levels json;
begin
  if v_reg is null then
    raise exception 'Session expired. Please log in again.';
  end if;
  select name into v_name from public.participants where reg_id = v_reg;
  select * into v_set from public.event_settings where id = 1;

  select json_agg(json_build_object('level', l, 'used', coalesce(a.used, 0), 'best', coalesce(a.best, 0)) order by l)
    into v_levels
    from generate_series(0, 2) as l
    left join (
      select level, count(*) as used, max(score) as best
        from public.attempts where reg_id = v_reg group by level
    ) a on a.level = l;

  return json_build_object(
    'reg_id', v_reg, 'name', v_name,
    'mode', v_set.mode, 'event_open', v_set.event_open,
    'attempts_per_level', v_set.attempts_per_level, 'event_name', v_set.event_name,
    'levels', v_levels);
end $$;

-- Reserve an attempt. Enforces: event mode + open, level order, attempt limit.
create or replace function public.start_attempt(p_token uuid, p_level int)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_reg       text := public._session_reg_id(p_token);
  v_set       public.event_settings%rowtype;
  v_prev_used int;
  v_used      int;
  v_next_no   int;
  v_id        uuid;
begin
  if v_reg is null then raise exception 'Session expired. Please log in again.'; end if;
  if p_level is null or p_level not between 0 and 2 then raise exception 'Invalid level.'; end if;

  select * into v_set from public.event_settings where id = 1;
  if v_set.mode <> 'event' then raise exception 'Event mode is not active right now.'; end if;
  if not v_set.event_open then raise exception 'The organizer has not opened the event yet. Please wait.'; end if;

  -- one start at a time per participant
  perform pg_advisory_xact_lock(hashtext(v_reg));

  -- an attempt left running (closed tab, crash, second device) is closed with its saved score (0)
  update public.attempts set status = 'abandoned', finished_at = now()
   where reg_id = v_reg and status = 'running';

  if p_level > 0 then
    select count(*) into v_prev_used from public.attempts where reg_id = v_reg and level = p_level - 1;
    if v_prev_used < v_set.attempts_per_level then
      raise exception 'Finish all attempts of the previous level first.';
    end if;
  end if;

  select count(*), coalesce(max(attempt_no), 0) + 1 into v_used, v_next_no
    from public.attempts where reg_id = v_reg and level = p_level;
  if v_used >= v_set.attempts_per_level then
    raise exception 'No attempts left for this level.';
  end if;

  insert into public.attempts (reg_id, level, attempt_no)
  values (v_reg, p_level, v_next_no) returning id into v_id;

  return json_build_object('attempt_id', v_id, 'attempt_no', v_used + 1,
                           'attempts_per_level', v_set.attempts_per_level);
end $$;

-- Submit the result of a running attempt (once).
create or replace function public.finish_attempt(
  p_token uuid, p_attempt_id uuid, p_score int, p_completed boolean, p_breakdown jsonb default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_reg text := public._session_reg_id(p_token);
  v_a   public.attempts%rowtype;
begin
  if v_reg is null then raise exception 'Session expired. Please log in again.'; end if;

  select * into v_a from public.attempts where id = p_attempt_id and reg_id = v_reg for update;
  if not found then raise exception 'Attempt not found.'; end if;
  if v_a.status <> 'running' then raise exception 'This attempt was already closed.'; end if;

  -- Plausibility checks (scores are computed in the browser)
  if p_score is null or p_score < 0 or p_score > 1000 then raise exception 'Invalid score.'; end if;
  if not coalesce(p_completed, false) and p_score > 720 then
    raise exception 'Invalid score for an unfinished run.';   -- max possible without delivering the quota
  end if;
  if coalesce(p_completed, false) and now() - v_a.started_at < interval '12 seconds' then
    raise exception 'Run too short to be valid.';             -- fastest possible delivery is ~16 s + countdown
  end if;

  update public.attempts
     set status = 'finished', score = p_score, completed = coalesce(p_completed, false),
         breakdown = p_breakdown, finished_at = now()
   where id = p_attempt_id;

  return json_build_object('ok', true);
end $$;

revoke execute on function public._session_reg_id(uuid) from public, anon, authenticated;
grant execute on function public.participant_login(text, text)                     to anon, authenticated;
grant execute on function public.participant_status(uuid)                          to anon, authenticated;
grant execute on function public.start_attempt(uuid, int)                          to anon, authenticated;
grant execute on function public.finish_attempt(uuid, uuid, int, boolean, jsonb)   to anon, authenticated;
grant execute on function public.is_organizer()                                    to authenticated;

-- ---------------------------------------------------------------------------
-- 5. TEST PARTICIPANTS (delete them from the organizer page before the event)
-- ---------------------------------------------------------------------------
insert into public.participants (reg_id, name) values
  ('TEST001', 'Test Student One'),
  ('TEST002', 'Test Student Two')
on conflict (reg_id) do nothing;

-- ---------------------------------------------------------------------------
-- 6. MAKE YOURSELF AN ORGANIZER
--    a) Dashboard → Authentication → Users → "Add user" → email + password
--       (tick "Auto Confirm User").
--    b) Put that email below, uncomment, and run just these lines:
-- ---------------------------------------------------------------------------
-- insert into public.organizers (user_id)
-- select id from auth.users where email = 'you@example.com'
-- on conflict do nothing;
