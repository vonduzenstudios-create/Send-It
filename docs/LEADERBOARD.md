# Leaderboard

What the leaderboard area (`src/leaderboard`) does today, how the rest of the game uses it, and the plan for moving it online with Supabase. **Nothing here is set up on Supabase yet**; scores live in the player's own browser.

## What it does

- **Save a score.** When a normal run ends (`run:end` with `testRun: false`, at least 1 m), a dialog asks for a name, pre-filled with the last one used, and saves name, vehicle, distance and track seed. The name is remembered in settings.
- **Leaderboard screen.** Rank, a picture of the vehicle, name, distance. Tap a row for a closer look (turning model, the parts used, never their stats) or press **Drive**.
- **Test drive.** Puts the listed vehicle on the start line of the same hill it set its score on (`game.startRun(build, { trackSeed, testRun: true })`). A banner shows whose vehicle it is and the distance to beat; afterwards a card compares the two. Test drives are never saved.
- **Share link.** A vehicle's detail card can share a link (`?drive=<build code>&seed=…&by=…&m=…`). Opening it offers a test drive of that vehicle. This works without any backend, so vehicles can already travel between phones.

## Using it from other areas

| You want to | Do this |
| --- | --- |
| Show the leaderboard screen | `ctx.bus.emit('leaderboard:open', {})`, or `{ entryId }` to open on one entry |
| Know it closed | listen for `leaderboard:close` |
| Know a score was saved | listen for `leaderboard:submit` (`entryId`, `distance`, `rank`) |
| Read the data yourself | `ctx.game.leaderboard.top(n)` / `.get(id)` |

The UI area should **not** build its own save button, name prompt or score list. The leaderboard draws in its own layer (`.lb-layer`, above everything else in `#ui`) and closes itself whenever the game leaves the results screen.

## How it is put together

```
LeaderboardService          core contract; what the game calls
  └─ service.ts             cleans names, checks builds, validates rows, works out rank
       └─ LeaderboardBackend   backend.ts: insert / top / get / countBetter, in ScoreRows
            ├─ local.ts        today: this browser's localStorage (best 100 kept)
            └─ (supabase.ts)   later: the hosted table
screen.ts, preview.ts, share.ts   the screen, vehicle pictures, share links
```

A `ScoreRow` has the same fields as the hosted table's columns, so the Supabase backend is four small queries with no mapping layer:

```ts
interface ScoreRow {
  id: string;            // uuid, assigned by the backend
  name: string;          // 1 to 16 characters, cleaned
  build_code: string;    // encodeBuild(build), e.g. 1.fridge.broom.bike-tire._.9f3a01c2._
  distance: number;      // metres, two decimals
  track_seed: number;    // unsigned 32-bit
  game_version: number;  // GAME_VERSION in backend.ts
  created_at: string;    // ISO timestamp, assigned by the backend
}
```

Rows read back from any backend are validated (`isScoreRow`, then `decodeBuild`) and silently dropped if malformed, so a bad row can never break the screen. Before a test drive the build is also checked against the parts catalogue.

## Moving online with Supabase (sketch, not applied)

### Table

```sql
create table public.scores (
  id            uuid primary key default gen_random_uuid(),
  name          text        not null check (char_length(name) between 1 and 16),
  build_code    text        not null check (char_length(build_code) between 10 and 4096
                                            and build_code ~ '^1\.[a-z0-9.,:;_-]+$'),
  distance      numeric(9,2) not null check (distance >= 0 and distance <= 1000000),
  track_seed    bigint      not null check (track_seed between 0 and 4294967295),
  game_version  integer     not null default 1,
  created_at    timestamptz not null default now()
);

-- The board: best first, earlier score wins a tie.
create index scores_rank on public.scores (game_version, distance desc, created_at asc);

-- The same run saved twice is one score.
create unique index scores_same_run on public.scores (name, build_code, track_seed, distance);
```

`track_seed` is `bigint` because Postgres has no unsigned 32-bit integer. `numeric` comes back from the API as a number as long as the client asks for it that way (or cast in a view: `distance::float8`).

### Access rules

Anyone may read and anyone may add a score; nobody may change or delete one from the game.

```sql
alter table public.scores enable row level security;

create policy "anyone can read scores" on public.scores
  for select to anon, authenticated using (true);

create policy "anyone can add a score" on public.scores
  for insert to anon, authenticated with check (true);
-- No update or delete policy: those stay with the project owner in the dashboard.
```

The `id` and `created_at` columns should not be settable by players. Either revoke insert on those columns (`revoke insert on public.scores from anon; grant insert (name, build_code, distance, track_seed, game_version) on public.scores to anon;`) or insert through a small `submit_score(...)` function.

### The four queries

| Backend call | Query |
| --- | --- |
| `insert(row)` | `insert ... returning *` (on the unique-index conflict, select the existing row instead) |
| `top(limit, offset)` | `select * where game_version = $v order by distance desc, created_at asc range(offset, offset + limit - 1)` |
| `get(id)` | `select * where id = $id` (`maybeSingle`) |
| `countBetter(distance)` | `select count(*) where game_version = $v and distance > $distance` (`head: true, count: 'exact'`) |

Then `createLeaderboard` in `src/leaderboard/index.ts` picks the backend; that is the only line that changes. The project URL and the public (anon / publishable) key are meant to ship in the page, so they can go in the Vite config as `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY`. The service-role key must never be in the repository or the page.

### Decisions to make when we get there

1. **Cheating.** The game runs entirely in the browser, so a submitted distance cannot be trusted; anyone can post a made-up number. Cheap protections: the checks above, a rate limit (an Edge Function in front of insert), and a name filter. Real protection means re-running the vehicle on its seed on a server, which needs the physics to replay exactly, and nudges to be recorded. Today nudges are not stored, so a test drive is "same vehicle, same hill", not a frame-exact replay.
2. **Names.** Free text from the public will need a profanity filter or a report button.
3. **One score per player, or every run?** The sketch keeps every run. "Best per player" needs an identity (Supabase anonymous sign-in gives one per device) and a unique index on it.
4. **Local scores.** On first connect we can upload the scores already saved in the browser, or leave them as a "this device" tab.
5. **Seasons.** When physics or parts change enough that old runs no longer replay, bump `GAME_VERSION`; the board then shows only the current version.
6. **Paging.** The screen shows the top 50. `top(limit, offset)` already takes an offset for "load more".
