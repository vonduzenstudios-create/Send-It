-- Send-It public leaderboard. Paste the whole file into Supabase > SQL Editor and Run.
-- Safe to run again: it only creates what is missing and re-applies the rules.

create table if not exists public.scores (
  id            uuid         primary key default gen_random_uuid(),
  name          text         not null check (char_length(name) between 1 and 16 and name !~ '[[:cntrl:]]' and btrim(name) = name),
  build_code    text         not null check (char_length(build_code) between 10 and 4096
                                             and build_code ~ '^1\.[a-z0-9.,:;_~-]+$'),
  distance      numeric(9,2) not null check (distance >= 1 and distance <= 100000),
  track_seed    bigint       not null check (track_seed between 0 and 4294967295),
  game_version  integer      not null default 1 check (game_version between 1 and 1000),
  created_at    timestamptz  not null default now()
);

-- The board: best first, the earlier score wins a tie.
create index if not exists scores_rank on public.scores (game_version, distance desc, created_at asc);

-- The same run saved twice (double tap, retry after a timeout) is one score.
-- md5 keeps the index small however long the build code is.
create unique index if not exists scores_same_run on public.scores (name, md5(build_code), track_seed, distance);

-- Players can read every score and add new ones. Nobody can change or delete
-- one from the game; you can still do both in the dashboard.
alter table public.scores enable row level security;

drop policy if exists "anyone can read scores" on public.scores;
create policy "anyone can read scores" on public.scores
  for select to anon, authenticated using (true);

drop policy if exists "anyone can add a score" on public.scores;
create policy "anyone can add a score" on public.scores
  for insert to anon, authenticated with check (true);

-- This project does not grant table access automatically, so grant exactly
-- what the game needs: read everything, write only the five score columns
-- (id and created_at are always set by the database).
revoke all on public.scores from anon, authenticated;
grant select on public.scores to anon, authenticated;
grant insert (name, build_code, distance, track_seed, game_version) on public.scores to anon, authenticated;
