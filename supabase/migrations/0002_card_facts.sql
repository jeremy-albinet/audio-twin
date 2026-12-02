-- More of what Wrapped prints on the twin cards, and the card's language.
--
-- * Listening times: Wrapped also says "Early evening" (and likely other
--   in-between times), so the allowed values grow.
-- * Connection-card facts: "17 of your top artists are the same" and
--   "You each played <song> by <artist> more than <n> times".
-- * card_lang: genres are translated per language, so they only compare
--   between cards in the same language.

alter table public.submissions drop constraint if exists submissions_self_listen_time_check;
alter table public.submissions drop constraint if exists submissions_twin_listen_time_check;

alter table public.submissions
  add constraint submissions_self_listen_time_check check (self_listen_time in
    ('early_morning','morning','afternoon','early_evening','evening','night','late_night')),
  add constraint submissions_twin_listen_time_check check (twin_listen_time in
    ('early_morning','morning','afternoon','early_evening','evening','night','late_night')),
  add column shared_artist_count smallint check (shared_artist_count between 1 and 100),
  add column song_title text check (char_length(song_title) <= 100),
  add column song_artist text check (char_length(song_artist) <= 100),
  add column song_plays integer check (song_plays between 1 and 100000),
  add column card_lang text not null default 'en' check (card_lang ~ '^[a-z]{2}$');
