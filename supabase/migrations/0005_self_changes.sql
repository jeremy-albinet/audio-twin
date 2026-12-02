-- People can fix their own details (birthday, city, join date, listening time)
-- in Settings. Counted, so nobody cycles through birthdays to fish for other
-- people's twin cards; the app allows a few changes (MAX_SELF_CHANGES).

alter table public.submissions
  add column self_changes smallint not null default 0 check (self_changes >= 0);
