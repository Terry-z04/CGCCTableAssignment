-- CGCC Chicago Gala table assignment — Supabase schema
-- Run once in Supabase → SQL Editor (safe to re-run: it only creates what is missing).
-- Then add your team's emails to public.team_members (see the end of the security section).

create extension if not exists pgcrypto;

-- ─────────────────────────────────────────────────────────────
-- Tables in the room (P1–P14 premium, 15–46 regular, L1/L2 long tables)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.event_tables (
  id          text primary key,              -- 'P1' … 'P14', '15' … '46', 'L1', 'L2'
  label       text not null,
  number      int,                           -- floor-plan number (1–46), null for long tables
  kind        text not null default 'round' check (kind in ('round', 'long')),
  capacity    int  not null default 12 check (capacity >= 0),
  is_premium  boolean not null default false,
  notes       text,
  updated_at  timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Guests
-- ─────────────────────────────────────────────────────────────
create table if not exists public.guests (
  id               uuid primary key default gen_random_uuid(),
  first_name       text,
  last_name        text,
  chinese_name     text,
  affiliation      text not null default 'TBD',
  job_title        text,
  email            text,
  phone            text,
  category         text,                     -- Sponsor, Member, Press, Staff, Chinese Delegation …
  pending          boolean not null default false,   -- "…/Pending confirmation"
  vip_cocktail     boolean not null default false,
  members_meeting  boolean not null default false,
  table_id         text references public.event_tables(id) on update cascade on delete set null,
  seat             int,
  source           text,                     -- 'import', 'manual'
  source_ref       text,                     -- original sheet slot, e.g. '5-7'
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
-- Added Dec 2026: the guest's own company when they sit with a host ("BDO - Taft Law" → BDO / Taft Law)
alter table public.guests add column if not exists original_company text;
-- One-time tidy-up of rows loaded before that column existed (safe to re-run: split rows no longer match)
update public.guests
   set original_company = coalesce(original_company, trim(substring(affiliation from '\s[-–—]\s(.+)$'))),
       affiliation      = trim(regexp_replace(trim(substring(affiliation from '^(.+?)\s[-–—]\s')), '\s*\d{1,2}$', ''))
 where affiliation ~ '\s[-–—]\s';
-- Added Dec 2026: guests who come to the event but not the gala dinner (kept on the list, never seated)
alter table public.guests add column if not exists attending_dinner boolean not null default true;
-- Added Dec 2026: guests without a company yet are stored as 'TBD' (grouped together in the app)
alter table public.guests alter column affiliation set default 'TBD';
update public.guests set affiliation = 'TBD' where trim(coalesce(affiliation, '')) = '';
-- Added Dec 2026: guests from the VIP list who belong at the head (long) tables, shown as a 'Head table' tag
alter table public.guests add column if not exists head_table boolean not null default false;
-- Added Dec 2026: whose guest list a guest came from (e.g. Jie / Ray), shown as a coloured tag
alter table public.guests add column if not exists list_owner text;
-- One-time: everyone already loaded before this column existed came from Jie's list
do $$ begin
  if not exists (select 1 from public.guests where list_owner is not null) then
    update public.guests set list_owner = 'Jie';
  end if;
end $$;
create index if not exists guests_table_idx       on public.guests (table_id);
create index if not exists guests_affiliation_idx on public.guests (lower(affiliation));

-- ─────────────────────────────────────────────────────────────
-- Import staging: a file (xlsx/csv/Google Sheet export) lands here first,
-- then the app shows a review pop-up so people choose what to keep/override.
-- ─────────────────────────────────────────────────────────────
create table if not exists public.import_batches (
  id          uuid primary key default gen_random_uuid(),
  label       text not null,
  source      text,                          -- file name / 'google-sheet' / 'cowork'
  status      text not null default 'pending' check (status in ('pending', 'applied', 'dismissed')),
  row_count   int  not null default 0,
  summary     jsonb,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists public.import_rows (
  id        bigserial primary key,
  batch_id  uuid not null references public.import_batches(id) on delete cascade,
  row_num   int,
  data      jsonb not null
);
create index if not exists import_rows_batch_idx on public.import_rows (batch_id);

-- updated_at triggers
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

drop trigger if exists guests_touch on public.guests;
create trigger guests_touch before update on public.guests
  for each row execute function public.touch_updated_at();
drop trigger if exists tables_touch on public.event_tables;
create trigger tables_touch before update on public.event_tables
  for each row execute function public.touch_updated_at();

-- ─────────────────────────────────────────────────────────────
-- Version history: a full snapshot of the seating (guests + tables).
-- Taken automatically before every import is applied and before any restore,
-- and on demand ("Save version" in the app). Restoring is one transaction.
-- ─────────────────────────────────────────────────────────────
create table if not exists public.seating_versions (
  id            uuid primary key default gen_random_uuid(),
  label         text not null,
  reason        text not null default 'manual' check (reason in ('manual', 'import', 'restore')),
  created_by    text default lower(coalesce(auth.jwt() ->> 'email', '')),
  created_at    timestamptz not null default now(),
  guest_count   int not null default 0,
  seated_count  int not null default 0,
  data          jsonb not null            -- { "guests": [...], "tables": [...] }
);
create index if not exists seating_versions_created_idx on public.seating_versions (created_at desc);

-- ─────────────────────────────────────────────────────────────
-- Sign-in wall: team allow-list
-- Only signed-in users whose email is listed here can read or change anything.
-- Even if someone gets an account (e.g. sign-ups left on), they see no data.
-- ─────────────────────────────────────────────────────────────
create table if not exists public.team_members (
  email     text primary key check (email = lower(email)),
  name      text,
  added_at  timestamptz not null default now()
);
alter table public.team_members enable row level security;
-- No policies on team_members: manage it from the SQL editor / Table editor only.

create or replace function public.is_team_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.team_members
    where email = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
$$;
revoke all on function public.is_team_member() from public;
grant execute on function public.is_team_member() to authenticated;

-- The signed-in person's own team entry (name shown in the app), and a way to change their name
create or replace function public.my_profile() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('email', email, 'name', name) from public.team_members
  where email = lower(coalesce(auth.jwt() ->> 'email', ''))
$$;
create or replace function public.set_my_name(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.team_members set name = nullif(trim(p_name), '')
   where email = lower(coalesce(auth.jwt() ->> 'email', ''));
  if not found then raise exception 'not allowed'; end if;
end $$;
revoke all on function public.my_profile() from public;
revoke all on function public.set_my_name(text) from public;
grant execute on function public.my_profile() to authenticated;
grant execute on function public.set_my_name(text) to authenticated;

-- Added Dec 2026: photo + program role (speaker, MC, award…) per person, keyed by name so they survive reloads.
-- name_key = lower-case name without punctuation, e.g. "Alvin W. Graylin" → 'alvin w graylin'.
create table if not exists public.guest_profiles (
  name_key     text primary key,
  display_name text,
  program_role text,
  photo        text,          -- small JPEG as a data: URL (resized in the browser)
  updated_at   timestamptz not null default now()
);
-- How to greet the guest at check-in, e.g. "Mayor Johnson", "Consul General Wang".
alter table public.guest_profiles add column if not exists address_as text;

-- ─────────────────────────────────────────────────────────────
-- Row Level Security on event data: team members only
-- ─────────────────────────────────────────────────────────────
alter table public.event_tables   enable row level security;
alter table public.guests         enable row level security;
alter table public.import_batches enable row level security;
alter table public.import_rows    enable row level security;
alter table public.seating_versions enable row level security;
alter table public.guest_profiles enable row level security;

do $$
declare t text;
begin
  foreach t in array array['event_tables','guests','import_batches','import_rows','seating_versions','guest_profiles'] loop
    execute format('drop policy if exists "team full access" on public.%I', t);
    execute format('drop policy if exists "team members only" on public.%I', t);
    execute format('create policy "team members only" on public.%I for all to authenticated using (public.is_team_member()) with check (public.is_team_member())', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Version functions (run with the caller's rights, so the team-only rules above still apply)
create or replace function public.create_seating_version(p_label text, p_reason text default 'manual')
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_team_member() then raise exception 'not allowed'; end if;
  insert into public.seating_versions (label, reason, guest_count, seated_count, data)
  values (
    p_label, p_reason,
    (select count(*) from public.guests),
    (select count(*) from public.guests where table_id is not null),
    jsonb_build_object(
      'guests', coalesce((select jsonb_agg(to_jsonb(g) order by g.created_at, g.id) from public.guests g), '[]'::jsonb),
      'tables', coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from public.event_tables t), '[]'::jsonb)
    )
  )
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.restore_seating_version(p_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v jsonb; v_label text; v_backup uuid;
begin
  if not public.is_team_member() then raise exception 'not allowed'; end if;
  select data, label into v, v_label from public.seating_versions where id = p_id;
  if v is null then raise exception 'version not found'; end if;

  -- keep what is there now, so a restore can itself be undone
  v_backup := public.create_seating_version('Before restoring: ' || v_label, 'restore');

  update public.event_tables t
     set capacity = coalesce(s.capacity, t.capacity), notes = s.notes, label = coalesce(s.label, t.label)
    from jsonb_to_recordset(v -> 'tables') as s(id text, label text, capacity int, notes text)
   where s.id = t.id;

  delete from public.guests where id is not null;
  insert into public.guests (id, first_name, last_name, chinese_name, affiliation, original_company, list_owner, attending_dinner, head_table, job_title, email, phone,
                             category, pending, vip_cocktail, members_meeting, table_id, seat, source, source_ref,
                             notes, created_at, updated_at)
  select s.id, s.first_name, s.last_name, s.chinese_name, coalesce(nullif(trim(s.affiliation), ''), 'TBD'), s.original_company, s.list_owner, coalesce(s.attending_dinner, true), coalesce(s.head_table, false), s.job_title, s.email, s.phone,
         s.category, coalesce(s.pending, false), coalesce(s.vip_cocktail, false), coalesce(s.members_meeting, false),
         case when exists (select 1 from public.event_tables t where t.id = s.table_id) then s.table_id end,
         s.seat, s.source, s.source_ref, s.notes, coalesce(s.created_at, now()), now()
    from jsonb_to_recordset(v -> 'guests') as s(
      id uuid, first_name text, last_name text, chinese_name text, affiliation text, original_company text, list_owner text, attending_dinner boolean, head_table boolean, job_title text, email text,
      phone text, category text, pending boolean, vip_cocktail boolean, members_meeting boolean, table_id text,
      seat int, source text, source_ref text, notes text, created_at timestamptz);
  return v_backup;
end $$;

revoke all on function public.create_seating_version(text, text) from public;
revoke all on function public.restore_seating_version(uuid) from public;
grant execute on function public.create_seating_version(text, text) to authenticated;
grant execute on function public.restore_seating_version(uuid) to authenticated;

-- Add the seating team (lower-case emails), e.g.:
--   insert into public.team_members (email, name) values
--     ('you@example.com', 'Your Name'),
--     ('colleague@example.com', 'Colleague');

-- Live updates between people assigning at the same time
do $$
begin
  begin alter publication supabase_realtime add table public.guests;         exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.event_tables;   exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.import_batches; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.guest_profiles; exception when duplicate_object then null; end;
end $$;

-- ─────────────────────────────────────────────────────────────
-- Room layout for Crystal Ballroom, Dec 8 2026
-- ─────────────────────────────────────────────────────────────
insert into public.event_tables (id, label, number, kind, capacity, is_premium)
select case when n <= 14 then 'P' || n else n::text end,
       case when n <= 14 then 'P' || n else n::text end,
       n, 'round', 12, n <= 14
from generate_series(1, 46) as n
on conflict (id) do nothing;

insert into public.event_tables (id, label, number, kind, capacity, is_premium) values
  ('L1', 'Head Table 1', null, 'long', 22, false),
  ('L2', 'Head Table 2', null, 'long', 22, false)
on conflict (id) do nothing;
-- Dec 2026: the long tables are called head tables
update public.event_tables set label = replace(label, 'Long Table', 'Head Table') where kind = 'long' and label like 'Long Table%';
-- Dec 2 2026: two more seats at each head table (22 each, 44 in total)
update public.event_tables set capacity = 22 where id in ('L1', 'L2') and capacity < 22;
