# Leaderboard

What the leaderboard area (`src/leaderboard`) does, how the rest of the game uses it, and how the online board on Supabase is set up. Scores go to one public board for everyone; when it cannot be reached, the game quietly uses the board kept in the player's own browser and sends the waiting scores later.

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
            ├─ local.ts        this browser's localStorage (best 100 kept)
            └─ supabase.ts     the hosted `scores` table, over Supabase's REST API with fetch,
                               with local.ts behind it (createOnlineBackend)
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

## Online with Supabase

- **Table and rules:** `supabase/scores.sql`. Paste it into the Supabase SQL Editor and run it; it is safe to run again after a change. The project does not grant table access automatically, so the file grants the public role exactly: read every column, insert only `name, build_code, distance, track_seed, game_version` (`id` and `created_at` are always the database's). No update or delete from the game. The checks mirror the client: name 1 to 16 characters with no control characters, build code in the build-code alphabet and at most 4096 characters, distance 1 m to 100 km, seed unsigned 32-bit. A unique index on (name, md5(build code), seed, distance) makes a retried save one score.
- **Keys:** the project URL and the publishable key are in `src/leaderboard/index.ts`. They are public by design. `VITE_SUPABASE_URL` / `VITE_SUPABASE_KEY` at build time override them; an empty URL keeps everything on the device. The service-role / secret key must never be in the repository or the page.
- **Queries** (`supabase.ts`): insert is `POST /rest/v1/scores` with `Prefer: return=representation` (a 409 from the unique index fetches the existing row instead); top is `order=distance.desc,created_at.asc` filtered to the current `GAME_VERSION`; rank is a `HEAD` with `Prefer: count=exact` read from `Content-Range`. No supabase-js.
- **When it is out of reach** (no network, Supabase down, table missing, 8 s timeout): reads come from the device board and the screen says so; a new score is saved on the device and queued (`send-it:leaderboard:pending`, last 50), then sent the next time the hosted board answers. After a failure the game stays on the device board for 30 s instead of waiting on the network again. Every score is also kept on the device. A score the table refuses (a broken check) stays on the device and is not retried.
- **Fake scores (cheap checks):** every score carries the run's `duration` (seconds), and the table refuses an average speed over 60 m/s (`MAX_AVERAGE_SPEED`; real runs top out near 30) or a run over an hour. A trigger (`private.limit_score_posts`) lets one connection, by the IP Supabase forwards, post at most 5 scores a minute and 30 an hour; its log lives in the `private` schema, which the API cannot reach. Scores from older game versions without a duration are refused online and stay on the device. Fakes that pass these can be deleted in the dashboard.
- **Names:** `src/leaderboard/names.ts` blocks obvious bad words (l33t, accents, repeated letters, spelled-out letters), in two lists: anywhere in the name, or only as a whole word so "Bass" and "Peacock" survive. The save dialog asks for another name; the table refuses one through the `is_clean_name` check (the SQL function is generated from the same lists, `cleanNameSql()`, and a test fails if `supabase/scores.sql` drifts). A bad name already stored shows as "Player". To change the lists: edit `names.ts`, regenerate the function into `scores.sql`, and run the function part in the SQL Editor again.
- **Seasons:** bump `GAME_VERSION` when physics or parts change enough that old runs no longer compare; the board then shows only the current version. Old rows stay in the table.

### Still to decide

1. **Cheating, beyond the cheap checks.** The person chose cheap checks (2026-12-11), so a determined cheat can still post a made-up score at a believable speed; delete those by hand in the dashboard. Real protection means re-running the vehicle on its seed on a server, which needs frame-exact physics and recorded nudges and tilt.
2. **One score per player, or every run?** Today every run is kept. "Best per player" needs an identity (Supabase anonymous sign-in gives one per device).
3. **Scores saved before going online** stay on the device board only; they could be uploaded once.
4. **Paging.** The screen shows the top 50. `top(limit, offset)` already takes an offset for "load more".
