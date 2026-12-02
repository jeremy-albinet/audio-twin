-- "Match closest user": when someone's twin hasn't signed up, they can turn on
-- a list of the people whose own details come closest to their Wrapped card.
-- These are "Not Twin" matches and never touch the twin search.
--
-- * closest_opt_in: only people who turned the feature on are listed, and
--   only for other people who turned it on (the privacy policy says so).
-- * closest_picks: "I'd like to match with them". Two picks in opposite
--   directions become a closest match.
-- * closest_matches: the pair, revealed to each other. One row per pair ever,
--   so an ended or reported pair is never listed to each other again.

alter table public.submissions add column closest_opt_in boolean not null default false;

create index submissions_closest_lookup on public.submissions (self_age)
  where closest_opt_in and status = 'searching';

create table public.closest_picks (
  from_sub uuid not null references public.submissions (id) on delete cascade,
  to_sub uuid not null references public.submissions (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_sub, to_sub),
  check (from_sub <> to_sub)
);
create index closest_picks_to on public.closest_picks (to_sub);

create table public.closest_matches (
  id uuid primary key default gen_random_uuid(),
  sub_a uuid not null references public.submissions (id) on delete cascade,
  sub_b uuid not null references public.submissions (id) on delete cascade,
  user_a uuid not null references auth.users (id) on delete cascade,
  user_b uuid not null references auth.users (id) on delete cascade,
  code text not null,
  status text not null default 'active' check (status in ('active','ended','reported')),
  created_at timestamptz not null default now(),
  check (sub_a <> sub_b)
);
create unique index closest_matches_pair on public.closest_matches (least(sub_a, sub_b), greatest(sub_a, sub_b));
create index closest_matches_sub_a on public.closest_matches (sub_a);
create index closest_matches_sub_b on public.closest_matches (sub_b);

-- Reports can be about a closest match too.
alter table public.reports
  add column closest_match_id uuid references public.closest_matches (id) on delete set null;

-- Same security model as 0001: only the server (service role) reads and writes.
alter table public.closest_picks enable row level security;
alter table public.closest_matches enable row level security;

create policy "read own closest matches" on public.closest_matches
  for select to authenticated using ((select auth.uid()) in (user_a, user_b));

grant select, insert, update, delete on public.closest_picks, public.closest_matches to service_role;
