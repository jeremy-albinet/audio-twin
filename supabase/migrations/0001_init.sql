-- TwinFinder schema. Run in the Supabase SQL editor (or `supabase db push`).
--
-- Security model: the browser never queries these tables directly. Every read
-- and write goes through the Next.js server using the service-role key, after
-- the server has checked who the user is. RLS is enabled on every table with
-- only "read your own rows" policies, so the public anon key can't read anyone
-- else's data or write anything.

create extension if not exists pgcrypto;

-- ------------------------------------------------------------- submissions
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,

  -- About you (birthday is never stored, only the derived age and sign)
  self_age smallint not null check (self_age between 13 and 99),
  self_sign text not null check (self_sign in ('aries','taurus','gemini','cancer','leo','virgo','libra','scorpio','sagittarius','capricorn','aquarius','pisces')),
  self_city_id integer not null,
  self_city_name text not null,
  self_country char(2) not null,
  self_lat double precision not null,
  self_lng double precision not null,
  self_join_year smallint check (self_join_year between 2006 and 2100),
  self_join_month smallint check (self_join_month between 1 and 12),
  self_listen_time text check (self_listen_time in ('morning','afternoon','evening','night')),

  -- What Spotify Wrapped said about the twin
  twin_age smallint not null check (twin_age between 13 and 99),
  twin_sign text not null check (twin_sign in ('aries','taurus','gemini','cancer','leo','virgo','libra','scorpio','sagittarius','capricorn','aquarius','pisces')),
  twin_city_id integer not null,
  twin_city_name text not null,
  twin_country char(2) not null,
  twin_lat double precision not null,
  twin_lng double precision not null,
  twin_join_year smallint check (twin_join_year between 2006 and 2100),
  twin_join_month smallint check (twin_join_month between 1 and 12),
  twin_listen_time text check (twin_listen_time in ('morning','afternoon','evening','night')),
  artist_a text check (char_length(artist_a) <= 100),
  artist_b text check (char_length(artist_b) <= 100),
  genre text check (char_length(genre) <= 100),
  listening_age_decade smallint check (listening_age_decade between 10 and 90),

  contact_note text check (char_length(contact_note) <= 140),
  ocr_raw jsonb,
  edited_fields text[] not null default '{}',
  auto_reveal boolean not null default false,
  status text not null default 'searching' check (status in ('searching','matched')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Candidate lookup: "whose own details fit my card" and "whose card fits me".
create index submissions_self_lookup on public.submissions (status, self_age, self_sign);
create index submissions_twin_lookup on public.submissions (status, twin_age, twin_sign);

-- ------------------------------------------------------------- contacts
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('instagram','tiktok','x','snapchat','discord','telegram','spotify','whatsapp','other')),
  handle text not null check (char_length(handle) between 1 and 100),
  is_preferred boolean not null default false,
  created_at timestamptz not null default now()
);
create index contacts_user on public.contacts (user_id);

-- ------------------------------------------------------------- matches
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  sub_a uuid not null references public.submissions (id) on delete cascade,
  sub_b uuid not null references public.submissions (id) on delete cascade,
  user_a uuid not null references auth.users (id) on delete cascade,
  user_b uuid not null references auth.users (id) on delete cascade,
  score smallint not null check (score between 0 and 100),
  kind text not null check (kind in ('mutual','one_way')),
  code text not null,
  status text not null default 'pending' check (status in ('pending','revealed','declined','expired','reported')),
  a_accepted boolean not null default false,
  b_accepted boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index matches_user_a on public.matches (user_a, status);
create index matches_user_b on public.matches (user_b, status);
create index matches_sub_a on public.matches (sub_a);
create index matches_sub_b on public.matches (sub_b);

-- ------------------------------------------------------------- reports & feedback
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  match_id uuid references public.matches (id) on delete set null,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (char_length(reason) <= 500),
  created_at timestamptz not null default now()
);

create table public.feedback (
  match_id uuid not null references public.matches (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  was_twin boolean not null,
  created_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

-- ------------------------------------------------------------- row level security
alter table public.submissions enable row level security;
alter table public.contacts enable row level security;
alter table public.matches enable row level security;
alter table public.reports enable row level security;
alter table public.feedback enable row level security;

create policy "read own submission" on public.submissions
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "read own contacts" on public.contacts
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "read own matches" on public.matches
  for select to authenticated using ((select auth.uid()) in (user_a, user_b));

-- No insert/update/delete policies: writes only happen on the server with the
-- service-role key. Other users' contacts are never readable by clients.
