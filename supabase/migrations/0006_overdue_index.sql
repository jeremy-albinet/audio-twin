-- Every status page visit looks for pending matches past their expiry
-- (expireOverdueMatches). Without this index that's a scan of all matches.
-- Safe to run any time: the app works the same with or without it.

create index if not exists matches_overdue on public.matches (expires_at) where status = 'pending';
