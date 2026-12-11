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

-- Obvious bad words in names. Generated from src/leaderboard/names.ts
-- (cleanNameSql); change the lists there and paste the new function here.
create or replace function public.is_clean_name(raw text) returns boolean
language sql immutable strict parallel safe as $fn$
  select not (
    replace(spaced, ' ', '') ~ '(f+u+c+k+|f+c+k+|s+h+i+t+|c+u+n+t+|b+i+t+c+h+|b+i+a+t+c+h+|n+i+g{2,}e+r+|n+i+g{2,}a+|f+a+g{2,}o+t+|f+a+g+o+t+|w+h+o+r+e+|s+l+u+t+|p+u+s{2,}y+|p+o+r+n+|t+w+a+t+|w+a+n+k+e+r+|r+e+t+a+r+d+|a+s{2,}h+o+l+e+|b+a+s+t+a+r+d+|d+i+l+d+o+|j+i+z{2,}|b+l+o+w+j+o+b+|h+a+n+d+j+o+b+|m+o+t+h+e+r+f+|c+o+c+k+s+u+c+k+|d+i+c+k+h+e+a+d+|p+e+n+i+s+|v+a+g+i+n+a+|h+i+t+l+e+r+|n+a+z+i+|m+o+l+e+s+t+|t+r+a+n{2,}y+)'
    or spaced ~ '(^| )(a+s{2,}|a+r+s+e+|c+o+c+k+|d+i+c+k+|c+u+m+|t+i+t+|t+i+t+s+|f+a+g+|f+a+g+s+|r+a+p+e+|r+a+p+e+d+|r+a+p+i+s+t+|s+e+x+|a+n+a+l+|k+i+k+e+|s+p+i+c+|c+h+i+n+k+|c+o{2,}n+|k+y+s+|p+i+s{2,}|p+r+i+c+k+|h+o+e+|h+o+e+s+|b+o{2,}b+|b+o{2,}b+s+|n+i+g+|n+e+g+r+o+|p+e+d+o+|f+u+k+|w+a+n+k+)( |$)'
    or (spaced ~ '^([a-z] )+[a-z]$' and replace(spaced, ' ', '') ~ '^(a+s{2,}|a+r+s+e+|c+o+c+k+|d+i+c+k+|c+u+m+|t+i+t+|t+i+t+s+|f+a+g+|f+a+g+s+|r+a+p+e+|r+a+p+e+d+|r+a+p+i+s+t+|s+e+x+|a+n+a+l+|k+i+k+e+|s+p+i+c+|c+h+i+n+k+|c+o{2,}n+|k+y+s+|p+i+s{2,}|p+r+i+c+k+|h+o+e+|h+o+e+s+|b+o{2,}b+|b+o{2,}b+s+|n+i+g+|n+e+g+r+o+|p+e+d+o+|f+u+k+|w+a+n+k+)$')
  )
  from (select btrim(regexp_replace(translate(lower(raw), '013457@$!|+', 'oieastasiit'), '[^a-z]+', ' ', 'g')) as spaced) as n
$fn$;

alter table public.scores drop constraint if exists scores_clean_name;
alter table public.scores add constraint scores_clean_name check (public.is_clean_name(name));

-- Fake scores, cheap checks (the game runs in the browser, so these stop
-- casual faking, not a determined cheat):
-- 1. Every score says how long the run took, and the average speed must be
--    possible (MAX_AVERAGE_SPEED in src/leaderboard/backend.ts). Scores saved
--    before this existed are left alone (not valid = only new rows are checked).
alter table public.scores add column if not exists duration numeric(5,1);
alter table public.scores drop constraint if exists scores_plausible;
alter table public.scores add constraint scores_plausible
  check (duration is not null and duration between 1 and 3600 and distance <= duration * 60) not valid;

-- 2. One connection may post at most 5 scores a minute and 30 an hour.
--    Kept in a schema the API cannot see; only the trigger reads it.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.score_posts (
  client text        not null,
  at     timestamptz not null default now()
);
create index if not exists score_posts_client on private.score_posts (client, at);
-- No policies: nobody reaches it through the API; the trigger runs as the owner, which RLS does not apply to.
alter table private.score_posts enable row level security;

create or replace function private.limit_score_posts() returns trigger
language plpgsql security definer set search_path = '' as $fn$
declare
  headers json := nullif(current_setting('request.headers', true), '')::json;
  who     text := md5(coalesce(
    nullif(btrim(split_part(headers->>'x-forwarded-for', ',', 1)), ''),
    headers->>'cf-connecting-ip',
    headers->>'x-real-ip',
    ''));
begin
  -- Posted from the dashboard or SQL Editor, not through the API: no limit.
  if headers is null or who = md5('') then return new; end if;
  delete from private.score_posts where at < now() - interval '1 hour';
  if (select count(*) from private.score_posts p where p.client = who and p.at > now() - interval '1 minute') >= 5
     or (select count(*) from private.score_posts p where p.client = who) >= 30 then
    raise exception 'Too many scores from this connection. Try again later.' using errcode = '23514';
  end if;
  insert into private.score_posts (client) values (who);
  return new;
end
$fn$;
revoke all on function private.limit_score_posts() from public, anon, authenticated;

drop trigger if exists scores_limit_posts on public.scores;
create trigger scores_limit_posts before insert on public.scores
  for each row execute function private.limit_score_posts();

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
grant insert (name, build_code, distance, track_seed, game_version, duration) on public.scores to anon, authenticated;
