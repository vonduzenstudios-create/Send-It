# Send-It: how the code is split up

Send-It is built by several people (and several Claude threads) at once. This page says who owns what, and how the areas talk to each other without stepping on each other.

## The rules

1. **Stay in your folder.** Each area owns one or more folders under `src/`. Change anything you like inside yours.
2. **Never import another area.** `src/track` must not import from `src/vehicle`, and so on. Areas may import from `src/core` only.
3. **Talk through the contracts.** Other areas reach you through the interfaces in `src/core/contracts.ts`, the event bus (`src/core/events.ts`) and the `GameContext` you are handed.
4. **`src/core` is shared.** Additive changes (a new event, a new optional field, a new `GadgetKind`) are fine in any pull request. Changing an existing signature affects everyone, so say so clearly in the pull request.
5. **Keep the entry point's name.** `src/main.ts` calls one `create…` function per area. Keep that function and its return type; replace everything behind it.
6. **Use the seeded random source** (`src/core/rng.ts`) for anything that should replay: tracks, junk dumps, vehicle variation. No `Math.random()` and no wall-clock time in gameplay code.

Every area currently contains a small **placeholder** that proves the loop works. They are meant to be thrown away.

## Who owns what

| Area | Folders | Entry point | Contract | What the placeholder does |
| --- | --- | --- | --- | --- |
| Foundation | `src/core`, `src/main.ts`, `index.html`, `src/style.css`, build config | | | Loop, physics world, renderer, state flow, events, rng, settings, build format, model loading |
| Vehicle and parts | `src/vehicle` | `createVehicleModule` | `VehicleModule`, `Vehicle`, `PartCatalogue` | **Built.** 17 frames, 10 wheels, 36 junk items (12 of them useless rubbish, 5 of them former seats, 6 of them sticks that used to be axles) and 7 side planks ("wings") with hidden stats. One heavy rigid body; any number of wheels, each with its own spring, damper, grip and spin (see the top of `src/vehicle/vehicle.ts`) |
| Track and gadgets | `src/track` | `createTrackModule` | `TrackModule`, `Track` | Built: seeded infinite hill, 13 gadgets, scenery. See "The track" below |
| Build screen, HUD, menus | `src/ui` | `createUi` | `UiModule` | Built: menu, settings, the dump truck build yard (`build/yard.ts`), start pins and countdown, run HUD, results. Asks for the leaderboard with `leaderboard:open` |
| Cameras | `src/camera` | `createCameraRig` | `CameraRig` | Built: follow, director (cuts between side, trackside, drone and head-on shots) (free fly was removed 2026-12-11); holds a stage shot for the menu and build yard. In follow and director, holding the vehicle and dragging (or right-drag with a mouse) orbits the camera round it (`orbit.ts`); a quick flick from the vehicle is still a flick (`CameraRig.ownsPointer`). The round camera button, top left of the run HUD, cycles Follow and Director for the run in progress (every run starts in the Settings "Starting camera", Follow by default); once the camera has been turned a thin ring flashes round it and a tap resets (`orbited`, `resetView`; keys C and R) |
| Nudge ("god finger flick") | `src/nudge` | `createNudgeController` | `NudgeController` | Built: a tap (plain flick) or swipe (aimed flick) on the 3D view, no button; flicks left show as tiny fingers bottom right; a giant finger flicks the vehicle, the push lands when it connects |
| Audio | `src/audio` | `createAudio` | `AudioModule` | Built: chiptune music per screen, synthesised effects for every event, and a speaker button (`#audio-controls`) for mute and volumes. See below |
| Riders | `src/riders` | `createRiders` | `System` | Built: the character picked on the select screen (or a random one) clings to the frame of the vehicle in a run and is thrown about by it. Looks only. See "Riders" below |
| Tilt steering | `src/tilt` | `createTiltControl` | `System` (+ `steer:lean`) | Built: tilting the phone a few degrees (or arrow keys / A-D) leans the rider and steers the vehicle very gently. See "Tilt steering" below |
| Atmosphere | `src/atmosphere` | `createAtmosphere` | | Built: sky, sun and shadows, fog, eight weathers picked from the track seed, rain and snow, bloom, and the graphics quality levels. Draws the frame. See "Light and weather" below |
| Leaderboard | `src/leaderboard` | `createLeaderboard` | `LeaderboardService` | Not a placeholder any more: leaderboard screen, save-score dialog and test drives, in its own layer above the UI. Scores go to the public Supabase board (`supabase/scores.sql`), with this browser's board as the offline fallback. See `docs/LEADERBOARD.md` |

`src/ui`, `src/camera` and `src/nudge` are one work area and may be built together.

## How a frame runs

`src/main.ts` creates the core services, then every area, then starts the loop (`src/core/loop.ts`):

- **Fixed step, 60 times a second:** `fixedUpdate` on nudge, vehicle module, track module, then the live vehicle and track, then the Rapier world steps and collision callbacks are delivered.
- **Every rendered frame:** build timer, vehicle and track `update`, run bookkeeping (distance, stop detection), then `update` on camera, audio and UI, then render.

Only core steps the physics world.

**Drawing between steps.** Screens draw at 60, 90, 120 Hz or unevenly, so a frame usually falls between two physics steps. Core puts how far between in `physics.alpha` (0..1) each frame. Anything drawn from a moving body blends its pose from before the last step to now by `alpha`; the vehicle does this for its chassis and broken-off pieces. Cameras and riders frame the vehicle with `vehicle.renderPosition()` / `renderRotation()`, never the raw `position()`, or it judders against the scenery and looks blurry. Game rules (distance, gadgets, triggers) keep using `position()`.

### Full screen and portrait

`src/core/screen.ts` (created first in `main.ts`). On phones every tap that finds the page out of full screen asks for it, then locks the rotation to portrait (Android Chrome). iPhone Safari allows neither for a web page, so `public/manifest.webmanifest` and the apple-mobile-web-app tags in `index.html` make an Add to Home Screen launch full screen and portrait. Wherever the phone is still held sideways, a turn-your-phone card (`#rotate-card`) covers the game and the loop is fed zero time, so everything stops. Desktops keep the portrait column.

### Starting up

Your `create…(ctx)` function runs before the other areas exist. Inside it you may use `ctx.bus`, `ctx.physics`, `ctx.assets`, `ctx.scene`, `ctx.game.settings` and `ctx.game.state`. The other areas (`ctx.game.catalogue`, `.camera`, `.nudges`, `.leaderboard`, `.vehicles`) are available from your optional `start()` hook onwards, which core calls once everything is created.

## The game flow

`menu → build → run → results`, owned by `src/core/game.ts`. Areas ask for moves through `ctx.game` (`GameApi`):

- `startBuild()` dumps a fresh pile of junk and starts the build timer (`settings.buildSeconds`, 90 s by default).
- `extraTruckload()` calls in a second, smaller load once per build (`build.truckloadsLeft`); its parts join `build.dump` and `build:refill` carries them.
- `pickPart(id)` fills the frame slot, or puts a wheel on the first bare corner. Every entry in the dump is one thing used once (`dump.wheels`, `dump.junk` and `dump.wings` often hold the same id several times): a part is refused when every copy of it is already on. `mountWheel(id, corner)` puts one wheel on one corner, so the four may differ; the build is ready once a frame and all four wheels are on. `attachJunk(id, position, rotation, on?)` glues junk onto the vehicle once the frame and wheels are on; `on` is the index of an earlier attachment it is stuck to (junk on junk), left out for the frame. `removeAttachment()` pulls one off, and everything stacked on it with it. Changing the frame clears the glued junk.
- `mountExtraWheel(id, side, z)` adds a wheel beyond the four corners, on either side of the frame (`side` -1 or +1), `z` metres along it; it needs a frame. `mountWing(id, side, z)` fixes a plank from `dump.wings` to a side the same way; it needs only a frame. `removeExtraWheel()` and `removeWing()` take them off. Neither changes `build.ready`, and both survive a change of frame.
- `finishBuild()` locks it in. If the timer runs out first, empty slots are filled at random.
- `startRun(build, { trackSeed, testRun })` puts any build on the start line, held by the gate. This is how a leaderboard vehicle is test-driven.
- `launch()` drops the gate. The run ends when the vehicle has been nearly still for 1.5 seconds, or falls off the world.
- `retry()` repeats the same build on the same track. `toMenu()` goes home.

Core owns the build session and the run (`ctx.game.build`, `ctx.game.run`); the UI only displays them.

### The build screen

A dump truck backs up to the pile bay and tips the round's parts into one heap. The heap is real physics (Rapier bodies in the shared world, parked far from any track, fenced in by invisible walls), so parts bury each other and the player digs: any item comes up with a plain drag. While it is held over the bay it stays a solid body down in the heap, pulled after the finger, so it shoves everything else about (rummaging); let go and it stays there. A swipe that starts on bare bay floor drags an invisible fingertip through the pile instead (`SWEEP`, `RUMMAGE` in `yard.ts`). Dropped on the turntable a frame goes on, then wheels one at a time (any mix), bolted straight onto the frame. Once the four corners are on, more wheels can be dropped anywhere along either side (`mountExtraWheel`), plank wings go on the sides (`mountWing`), and loose junk glues at the spot and angle it touches, on the frame or on top of other junk (the yard works out which glued piece the drop landed on and passes it as `on`). Every item is one real thing and is used once: the pile often holds several of the same wheel, but each has to be dug out. The first frame dropped on is locked in: every other frame is flung out of the yard and later truckloads bring none (`pickPart` refuses a second frame). Wheels stay on once they are on (`mountWheel` refuses a filled corner, and they cannot be dragged off). Glued junk and planks come off by dragging them off the vehicle: the piece lands in the hand, and whatever was glued on top of it goes back on the pile (`syncPile` keeps the pile in step with core's selection). The undo button in the bottom left takes back the last placement, wheels included (`unmountWheel` for a corner), but never the frame. Let go of an item anywhere that is not a place on the vehicle and it falls where it is, onto the heap, the yard floor or the turntable (all solid), so it can be picked up again after turning the vehicle. A flick as it is let go (`FLING`) throws it right out of the yard, out of play. A dump always has 11 wheels, so four corners can always be filled. Dragging elsewhere turns the vehicle; pinch or the mouse wheel zooms.

The build HUD is one row at the top plus the small undo button: the countdown, four category chips (frames, wheels, planks, junk) and the extra-truckload button. A chip lights its kind up in the pile with a glowing cel outline (`build/outline.ts`: an inverted hull, plus a faint silhouette wherever the item is buried); a second tap puts it out, and three quick taps fling every item of that kind out of the yard (deliberately not explained anywhere in the game). The build goes when the timer runs out, filling any bare corner from the pile; tapping the countdown (labelled "Send it" in tiny type) skips ahead and sends it now (`skipTimer`). The camera follows the work (`FOCUS_SPAN`): the vehicle and the pile equally at first, the pile while digging, the vehicle once a held item is carried up past the back of the bay, straight back to the pile once it is placed, and back to both after a couple of seconds untouched.

The yard measures parts from `createPartPreview` and finds glue spots by raycasting `createBuildPreview`, so it never needs a part's stats. Until all four wheels are on it shows the wheels from the loose part previews at estimated positions; after that `createBuildPreview` draws the real thing. Each camera framing is fitted (`build/framing.ts`) to the band below the top row; nothing in the pile can end up under a button.

## Events

Areas react to each other through `ctx.bus`. The full typed list, with who emits what, is `GameEvents` in `src/core/events.ts`. In short:

- Atmosphere: `weather:change`, `weather:lightning`
- Core: `state:change`, `build:start`, `build:tick`, `build:pick`, `build:attach`, `build:detach`, `build:complete`, `run:ready`, `run:launch`, `run:progress`, `run:end`, `settings:change`
- Vehicle: `vehicle:impact`, `vehicle:airborne`, `vehicle:landed`, `vehicle:break`
- Track: `gadget:trigger` (the trip line reports `trolls`), `smash:score` (road works add the kinds `sign`, `barricade`, `post`, `barrow`, `potty`, `tape`; pets and troll kids add `pet` and `tripline`)
- Nudge: `nudge:used`, `nudge:denied`
- Camera: `camera:mode`
- UI: `ui:click`
- Leaderboard: `leaderboard:submit`, `leaderboard:close`
- Anyone, to show the leaderboard screen: `leaderboard:open`

Audio and the HUD should need nothing but these.

### What audio does with them

Audio needs no calls from other areas: emit the events and the sound follows.

- `gadget:trigger` picks a sound from the gadget's `kind` by keyword, so `propane-barrel` or `conveyor_belt` work. Known sounds: ramp, booster, dynamite, conveyor, trampoline, fan, cannon, geyser, bumper, slick, slingshot, propane. Anything else gets a generic zap; add a line to `GADGET_PATTERNS` in `src/audio/sfx.ts` for a new one. It is safe to emit every frame while a gadget is acting; audio rate-limits.
- `vehicle:break` (a piece was knocked off) plays a snap in the piece's `material`, lower and louder the heavier its `mass`. Several in one crash are fanned out so each is heard.
- `vehicle:impact` may carry an optional `material` (`metal`, `wood`, `plastic`, `rubber`, `cardboard`, `soft`, `ceramic`). Without it, audio guesses from the frame's part id.
- Volumes and mute are `settings.musicVolume`, `settings.sfxVolume` and `settings.muted`. Audio adds its own small speaker button at the top right of `ctx.uiRoot`; the UI may hide `#audio-controls` and drive those settings itself.
- Music follows `state:change`. The build tune speeds up through the second half of the timer, and the run tune holds its melody back until `run:launch`.

## World conventions

- Units: metres, kilograms, seconds.
- `+Z` runs down the track and the start line is `z = 0`, so distance is the vehicle's `z`. `+Y` is up. `+X` is across; the track is centred on `x = 0`.
- The track never goes uphill: `Track.heightAt(z)` must never increase.
- A track is a pure function of its seed, however far ahead has been generated.
- Tag your rigid bodies with a `BodyTag` on `body.userData` so collision handlers can tell a vehicle from the track from a gadget.
- For collisions use `ctx.physics.onCollision(collider, handler)` and `onContactForce`; they switch on the Rapier events for you and call back after the step, when it is safe to add or remove bodies.

## The track

`src/track` is a pure function of the track seed, split into `profile.ts` (the shape of the hill), `layout.ts` (which gadget and obstacle goes where), `gadgets.ts` (what each gadget does), `obstacles.ts` and `props.ts` (loose things to smash through), `solid.ts` (colliders), `scenery.ts` and `fx.ts`. All the tuning numbers sit at the top of those files (`PROFILE_TUNING`, `LAYOUT_TUNING`, `GADGET_SPECS`, `GADGET_TUNING`).

- **Shape:** steep drop, smooth curve, nearly flat run-out, crest, steep drop again. Drops get gentler and run-outs longer with distance, and gadgets thin out, until the hill is a plain. That is what makes every run end.
- **Gadgets** (`gadget:trigger` carries the kind): `booster`, `ramp`, `bump`, `dynamite`, `conveyor`, `trampoline`, `fan` (wind tunnel), `cannon`, `geyser`, `bumper` (pinball), `log`, `slick` (oil or ice), `slingshot`, `barrel` (propane chain: one event per blast).
- **How gadgets push:** by the vehicle's position (`vehicle.position()`), as a change of speed applied to every body in `vehicle.bodies`, so mass does not matter. Tumbles go through `vehicle.applyTorqueImpulse`. The slingshot and the cannon each take up only part of the track's width, so they can be missed. The slingshot is a small, rare hazard: its elastic band catches a vehicle, stretches until the vehicle stands still (any speed, in under a second), then, in slow motion, flings it high into the air back up the track, often onto gadgets it already passed. The band snaps as it fires (a reusable one could loop a run for ever). It sends `gadget:catch` when it grabs and `time:slowmo` near full stretch; the camera films the beat (follow and directed modes) and audio creaks, drags the music to half tempo and whooshes. `time:slowmo` is general: core's time warp (`src/core/time.ts`) slows physics and every `update(dt)` for the asked real seconds, then eases back, and resets when a run ends. The cannon is a pipe along one wall: a vehicle lined up with the mouth is carried through by setting its velocity and fired out of the far end; one that is not lined up is pushed sideways into the open lane (the pipe has no collider). Conveyors, geysers, single pinball bumpers and logs also sit in one lane, so they are luck: a conveyor (a third of the width) boosts and turns the vehicle to face down the track; the cannon fires it out nose first; a geyser throws a vehicle right over the vent high (about 15 m) and only lifts one on the edge. A log is the one obstacle that is really there but has no collider: it is a tall, sharp lump in the road (`src/track/log.ts`, fed into the relief), because a hard edge reads as a wall to the wheels' sweep and stops a vehicle dead. Ramps and bumps are the only things that make the road itself climb, so they are low and rare (weights in `GADGET_SPECS`), and run-outs keep a grade you can see (`flatGrade`) so a levelled-out stretch does not look like a climb after a steep drop. Ramps, bumps and pinball bumpers top a slow vehicle's speed up, so none of them can stall a run; bumpers sense rather than block.
- **Wheels on the ground:** forward pushes are full strength up to 14 m/s and fade to nothing at 30 m/s (`easeFrom`, `topSpeed` in `GADGET_TUNING`), upward kicks are small, and the crest into each drop is 40 m long so the track falls away gently. Measured over 48 runs: about 6% of a run airborne, top speed about 32 m/s.
- **Grip:** the track surface has friction 0.3 with the `Min` combine rule, so nothing grips it harder than that. This is deliberate: a wreck on its roof keeps sliding down the drops. The side walls are frictionless.
- **Walls never hold a vehicle:** with no steering, a vehicle whose nose points at a wall keeps driving into it and scrapes along for ages (in 200 simulated runs, 12 to 20% of all run time was spent on a wall, up to 41 s at a stretch). The wall guide (`walls.ts`, run from the track's `fixedUpdate`) acts only while a vehicle touches a wall and for 0.7 s after: it turns the leading end back down the hill, angled slightly to the middle, and eases the vehicle off the wall at about 2 m/s. Fun beats realism here. After it: 2% of run time on a wall, never more than half a second at once, every run still ends, wheels-down unchanged. Numbers in `WALL_TUNING`.
- **No seams:** flat colliders laid flush end to end snag thin wheels and sliding wrecks ("ghost collisions"), and one huge convex hull makes resting wrecks jitter forever. So every straight stretch is one box, and curves are short boxes laid like roof tiles (tucked under each other in dips, overhanging by a couple of centimetres over crests). Each wall is one slab. Use `addSurface` in `solid.ts` when adding anything solid to the track.
- **Lumps:** the road is bumpy, but the solid track is not. `relief.ts` describes the lumps as a height above the smooth surface (a fine ripple everywhere, lazier swells in rough stretches, single mounds, and ridges across the track, all different left to right), smoothed out at the start and under flat gadgets. The track hands it to `ctx.physics.relief`; each wheel's suspension rides over it (a rigid wheel stands on the highest point under its rim, a squishy tyre flattens and takes the average, by its `squish`), and `index.ts` draws it as the road's skin. Only wheels feel it, so nothing can snag. Heights are in `RELIEF_TUNING`. Measured over 128 runs it leaves airtime (about 6%) and run lengths where they were; `tests/relief.test.ts` has a bump rig for comparing set-ups.
- **Themes:** every track is dressed as one of five roads, picked from its seed by `themeFor(seed)` in `themes.ts` (so a leaderboard test drive shows the road the score was set on) and reported as `Track.theme`: Toy Track (the original, raised on supports), Blacktop, Farm Lane, Dust Bowl and Snow Run. A theme is looks only: the hill, gadgets, walls and grip are identical. It sets the road's colours (`paintRoad` in `index.ts`: patches, wheel ruts, faded edges, grain, painted lines), the colour and height of the kit's track piece, whether the road lies on the ground (with a verge each side) or stands on supports, the hillside's colours, trees, rocks and roadside props (`scenery.ts`), and the barriers along each side (`barriers.ts`: hay bales, tyre stacks, traffic barrels, concrete barriers, cones, fences, oil drums, snow banks; instanced, one kind per 22 m stretch, leaving gaps at gadgets with towers or posts). To add a theme, add its id to `TrackThemeId` in the contracts and describe it in `THEMES`. Add `?theme=dirt` (or `toy`, `paved`, `desert`, `snow`) to the address to look at one on purpose.
- **How the obstacles, road works, pets and troll kids are drawn** (`craft.ts`, `obstacle-art.ts`, `roadwork-art.ts`, `pet-art.ts`, `troll-art.ts`): modelled in code, apart from the files that say how things behave. `craft.ts` is the kit: chamfered blocks (`block`), skins over rings (`loft`), tubes, lathes, cartoon eyes; `coat` paints a shape with a dark-to-light gradient and `weld` joins the lot into one geometry, so each prop (or each swinging limb) is one draw. Every label ("1000 LIVE BEES", "ROAD WORK AHEAD") is a cell of one printed sheet shared by the two materials in `finish`; add a cell to `CELLS` and `PRINT` for a new one. Props with several looks (pins' faces, gnomes, box labels) pick one with `lookOf`, never from the obstacle's `b.rng`: that stream decides how things stand, tumble and scatter, so a draw taken for looks would change runs. Shapes are kept for the life of the page (`kept`) and the big ones are modelled in idle moments before a run (`warm.ts`). To swap in a model instead, name it in `PROP_MODELS`, `PET_MODELS` or `TROLL_MODEL`.
- **Things to smash through** (`obstacles.ts`, `props.ts`): bowling pins, traffic cones, trash cans, a pool of jello cubes, a wall of cardboard boxes, garden gnomes, giant dominoes, beach balls and a pane of glass. They are extra: `layout.ts` slots one into the gap after a gadget (`OBSTACLE_SPECS`, `obstacleChance`), from its own random stream, so they never replace a gadget. Each is a patch of loose rigid bodies, never a wall, and nothing pushes the vehicle: it loses only the momentum it gives away, so a heavy build ploughs through and a light one is slowed (masses in `OBSTACLE_TUNING`). Props stand frozen until a vehicle is about to arrive (Rapier will not keep a new body asleep, and a stack on a slope would slide off), then the whole obstacle is let loose; after that `props.ts` owns them and drops them one by one far behind, with a cap on how many are loose. Wheels ignore props (`SOLID_ONLY` in `core/physics.ts`; props are in their own collision group), otherwise a wheel would stand on a pin and launch the vehicle; frames, hubs and junk hit them. A prop's look is one painted geometry through `ctx.assets.visual`; name a model in `PROP_MODELS` to replace it.
- **Road works** (`roadwork.ts`, `construction.ts`, `tape.ts`): a 40 m set piece slotted in like an obstacle (`roadwork` in `OBSTACLE_SPECS`). A "Road Work Ahead" sign on a folding stand at the roadside (sometimes one each side), a taper of cones and two barricades closing one lane, then a taped-off dig in that lane: gravel with a spoil heap (road lumps the wheels ride over, fed into the relief like logs, never colliders), a wheelbarrow that spills its gravel and a portable toilet (`OCCUPIED!`), with a digger parked on the verge working its arm over the wall (not on the raised toy track, which has no verge; looks only). Often a line of tape right across the road at the end. The other lane is always clear. Signs, barricades, posts, the barrow and the toilet are ordinary props (`CONSTRUCTION_TUNING` for points and masses; `PROP_MODELS` names `sign`, `barricade`, `post`, `barrow`, `potty`, `digger` for models). The shape is worked out from the placement alone (`roadworkShape`), so the builder and the road lumps agree; the barriers leave a gap for the whole stretch.
- **Caution tape** (`tape.ts`): looks only, never touches the vehicle's physics. Each strand is a short Verlet chain tied between two posts, drawn as one twisting ribbon with "CAUTION" on it. Whatever drives into it (the vehicle's box, measured once from its visuals, plus room above for the rider) catches it at that point; it stretches until it lets go of each post (`snapStretch`, `snapAfter`; the post gets a tug), then rides along hooked to the vehicle, two tails streaming and flapping in the air going past and the weather's wind (`weather:change`), for 4 to 9 s (`stick`), then tears loose, blows about, lies on the road and shrinks away. At most `maxStuck` on one vehicle. Catching a strand scores 10 smash points, three at once shouts `WRAPPED!`. Once caught a strand belongs to the tape world, not to its obstacle, so it stays with the vehicle however far it goes. Numbers are `TAPE_TUNING`. Measured over 48 simulated runs: every run ended, about two strands caught per run, median distance about 9% shorter than the same runs without road works (a zone takes momentum and pushes the next gadgets on 40 m), airtime unchanged. Their weight in `OBSTACLE_SPECS` is low on purpose: at 1.3 it cost 20%.
- **Things that move** (`critters.ts`, `trolls.ts`): `layout.ts` deals these from the same hand as the smashables (`CROSSING_SPECS`), so one of them or an obstacle fills the gap after a gadget. *Pets*: a dog (sometimes two), a cat, a duck leading a line of ducklings, or a tortoise, pottering back and forth across the road. Each is a real body in the props' collision group (wheels roll past, frames, hubs and junk hit it), walked by setting its velocity each step. It stops and stares at a vehicle coming, then may leap clear (`dodge` per species in `PET_TUNING`: cats usually, tortoises never); a missed dog may chase the vehicle. One that is hit is let go: it tumbles with what the collision gave it, picks itself up, sees stars and runs off the road. Nothing is ever hurt; the vehicle just loses the momentum it handed over (a 35 kg tortoise is a real bump). Points and a shout (`WOOF!`, `MEOW!`, `QUACK!`) on the first hit. *Troll kids*: two kids at the ends of a rope lying across one lane (3 to 5 m of it), who yank it up to shin height as a vehicle comes. A vehicle on its wheels that meets it is tripped (`TROLL_TUNING.trip`: a share of its speed taken off, thrown up a little, pitched over its nose, and slewed round if only one side caught); one in the air sails over (`CLEARED!`). The rope is spent either way, so it can never trip twice. Neither the rope nor the kids are colliders (a rope across the road would be a wall to the wheels' sweep); a kid in the vehicle's path dives clear, still holding on. Over 64 simulated runs: all ended, 33 trips of which 21 went right over. A pet that walks into something that will not budge (a parked vehicle, a wreck) turns away rather than shoving it, so it cannot keep a run from ending. Name a model in `PET_MODELS` or `TROLL_MODEL` to replace the code-drawn looks.
- **Smash points:** `props.ts` emits `smash:score` when a prop is knocked over, carried off or broken (points per kind in `OBSTACLE_TUNING`, a combo multiplier for quick chains, 100 for all ten pins of a rack). Core adds them into `run.smash` and `RunResult.smash`; the HUD shows a counter and the results screen a total. They are for fun only (the person's decision): never saved, never on the leaderboard.
- **Gadget looks** (`gadget-art.ts`): every moving or standing part of a gadget is one painted, shared geometry, and `gadgets.ts` only places and animates the parts. To swap one for your own model, name it in `GADGET_MODELS`; it is fitted into the drawn part's box. Finishes are `paint`, `gloss`, `glow` (unlit, picked up by the bloom), `water` and `wind`. Drawing must never take numbers from the gadget's own `rng` beyond the ones already taken (use a fork or a fresh stream), because the pushes come from the same stream and runs would no longer replay.
- **Looks:** the surface is the Toy Car Kit's straight piece stretched over 5.5 m slabs; ramps and bumps use its red-and-white striped hill and bump pieces; supports, trees and the gates are from the kit too. Everything else is code-drawn and can be swapped for a model through `ctx.assets.visual`.

## Riders

`src/riders` puts somebody on the vehicle for a run, hanging on by the hands. It is looks only: a rider has no weight and no colliders, reads the chassis every frame and never changes a run. `src/main.ts` updates it just before the game each frame (so the intro's camera shot lands the same frame), outside the game's modules.

- **Who:** the characters are listed in `src/riders/roster.ts`: id, punny name, tagline, height, select-screen colour and a boast for the intro. What they look like is in `people.ts` under the same id, sculpted in code: a `Look` (body shape, clothes, face) on the basic cartoon person in `person.ts`, plus a `dress` function for hats, hair, bags and so on, using the shapes in `sculpt.ts`. Each is one skinned mesh with vertex colours (one draw call, a few thousand triangles) on the Quaternius skeleton with cartoon proportions (`skeleton.ts`). `fitClip` fits the shared clips to those proportions. Ids are stored in builds: never rename one.
- **Faces** (`face.ts`): extra bones blink the eyelids, and as `panic` rises widen the eyes, shrink the pupils, lift the brows and swap the resting mouth for a scream. `Topper` (hats, hair) and `Pack` (things on the back) wobble with the bumps. Models without these bones skip all of it.
- **Character select** (`select.ts`): PLAY on the menu sends `rider:select`; the riders area shows the screen (its own small renderer, alive only while it is open), the characters pose on a turntable and look at the camera, and a new pick waves. The chips are portraits photographed by that renderer, one a frame; tapping the rider makes them scream. Swipe, the arrows, the chips or the arrow keys change who is up. "Pot Luck" (`random`) shows a shuffling silhouette. LET'S ROLL saves the pick as `settings.rider` and starts the build; "New build" on the results screen skips the screen and keeps the pick. Core writes the pick into each new build as `build.rider` (in the text code it is the old seat field, `~id`), so it travels with retries, share links and leaderboard rows. `riderOf(build)` rides that character, or `characterFor(build.seed)` for random builds, older builds and ids the game no longer has.
- **Adding a character:** add an entry to `ROSTER` in `roster.ts` and a look with the same id in `people.ts`. **Replacing one with a real model:** drop a rigged `.glb` named `<id>.glb` into `src/riders/characters/`; it is used instead of the sculpted look, nothing else to change. It needs the Quaternius character skeleton (bones named `Hips`, `Abdomen`, `Torso`, `Chest`, `Neck`, `Head`, `UpperArm.L`, `LowerArm.L`, `Wrist.L`, `UpperLeg.L`, `LowerLeg.L` and the `.R` ones), standing upright facing `+Z`. Any size; it is scaled to the height in its roster entry. Animations in the file are not used, so strip them to save download: the moves come from the shared `clips.glb`. A model without those bones is skipped with a console warning. Credit it in `public/models/CREDITS.md`.
- **Where it holds on** (`mount.ts`): measured from the vehicle's visuals, from the object named `frame`, so new frames need nothing. A hollow frame with sides in reach (bathtub, shopping cart): sat inside, hands on the rim. Anything else: flat on the belly on top, hands on the front edge or the sides.
- **How it moves** (`motion.ts`): the hips are a weight on springs, driven by the chassis' change of speed and spin. Pressed into the frame over a bump, floating up when the vehicle drops away, yanked back when the arms go straight. Impacts, blasts and nudges kick it. `MOTION_TUNING` at the top holds the numbers.
- **The pose** (`rider.ts`, `rig.ts`): each frame starts from the model's bind pose; the hands are pinned to their grips with two-bone reach, the trunk leans to keep them there, and legs trail and kick once the hips are off the frame or the wind gets under them.
- **The intro** (`intro.ts`): before every run (retries and test drives too) the rider shows the vehicle off on the start line while the camera takes slow hero shots: a low three-quarter push-in as the rider strolls up and poses hands on hips (`behold`), a close-up of a front wheel as the rider kicks the tyre (`kick`), a low tracking shot along the side (`admire`), a crane shot while the rider walks the far side (`stroll`), a straight-on beauty shot with the rider waving (`wave`), then a hop into the cling pose (`climb`). The vehicle is the star: the rider always stands beside or behind it, never between it and the camera, captions sit at the top of the screen, and the start pins sink away while it plays and pop back up after (`src/ui/gate.ts`). About 13 s; `INTRO_TUNING` holds the shot lengths and camera glide. Moves are the Quaternius `Walk`, `Idle`, `Kick_Right` and `Wave` clips in `src/riders/clips.glb` (cut from the original Punk file; every Quaternius character shares the skeleton, so one set fits all). Walking speed is measured from the Walk clip's feet so they do not slide; the pride (hands on hips, chest out, chin up) and where the head looks are laid on in code. Placing and framing is measured from the vehicle's visuals and the objects named `wheel`, and framed for the screen's aspect. It drives the camera with `CameraRig.direct(shot)`, which overrides every camera mode until set back to null, and talks to the HUD with `intro:start`, `intro:shot` (caption), `intro:end`; the HUD hides the gate while it plays, and any tap or Space sends `intro:skip`. If the clips do not load, the rider just appears on the vehicle. The tyre kick sends a soft `vehicle:impact` (material `rubber`) for the thud and a little camera shake.

## Tilt steering

`src/tilt` lets the player throw their weight about. It is updated from `src/main.ts` before the game's fixed step, outside the game's modules, like riders.

- **Input:** `deviceorientation`, turned into the screen's roll (right edge dipping) and pitch (lifted upright or laid flat) from where gravity points, so it works held flat or nearly upright. Both are relative to a neutral taken when the run is set up and again when the pins drop. Roll: 0.6 degree dead zone, full lean at 9 degrees. Pitch: 1.5 degree dead zone, full shift at 12 degrees. Both divided by `settings.tiltSensitivity` and smoothed. iOS asks permission on the first tap anywhere while `settings.tiltSteer` is on (or when it is switched on in Settings). On a desktop: arrow keys or WASD.
- **Output:** `steer:lean` with `lean` (-1 left .. +1 right, as the player sees it; `+X` is the player's left) and `forward` (-1 back, phone lifted .. +1 forward, phone laid flatter). Riders shift their hips and roll or pitch their body that way (`leanShift`, `foreShift`, `leanRoll`, `forePitch` in `MOTION_TUNING`).
- **Weight shift** (wheels on the ground only): a change of spin, like gadgets, so it is the same on a cardboard box as on a fridge. Back lifts the nose, forward digs it in, sideways loads that side's springs, each up to a limit off the road (`maxBack` 14, `maxForward` 4, `maxRoll` 7 degrees); the springs push back, so a fridge only moves a few degrees. A real torque from a 70 kg rider was tried and dropped: it barely moved heavy builds and flipped light ones.
- **Steering** (wheels on the ground, faded in from 1.5 to 6 m/s): an added yaw rate the tyres then follow (stops at 0.4 rad/s, or once the nose is 0.5 rad off straight), plus a 0.1 g sideways push. Held at full lean, a vehicle moves about 2 m across in the first 5 s on the 10 m track. Simulated runs showed no more flips, airtime or change in distance than without it.
- Numbers are `TILT_TUNING` in `src/tilt/index.ts`. Player input is not recorded, so a leaderboard test drive replays without it, like nudges.

## Light and weather

`src/atmosphere` owns everything between the models and the screen: the sky dome, the sun and its shadow, the fill light, fog, tone mapping, rain and snow, bloom and the quality levels. `src/main.ts` updates it last and lets it draw the frame. It is looks only and never changes a run.

- **Nothing to do in other areas.** Lights reach every material by themselves, and the atmosphere walks the scene a few times a second and switches shadows on for every solid mesh it has not seen before. To keep a mesh out of it (a glow, a decal), set `mesh.userData.noShadow = true`. Transparent, `MeshBasicMaterial` and shader materials are skipped anyway. Do not add lights of your own that are always on, and leave `scene.fog` and `scene.background` alone.
- **Weathers** (`weather.ts`): `clear`, `sunset`, `overcast`, `rain`, `storm`, `snow`, `mist`, `dusk`. Each is one block of numbers and colours: sky, sun height and strength, fill light, fog distances, cloud cover, rain, snow, wind, lightning. `weatherFor(trackSeed, theme)` picks one, so a retry and a leaderboard test drive get the same sky; the menu and build yard are always `clear`. If the track has a `theme.id`, it biases the pick (no rain in a desert). Adding a weather is a new block and a weight.
- **Fog hides the end of the world.** The track is built 340 m ahead, so `fogFar` never passes 330 (a test holds this). The fog colour is the sky's horizon colour, so the far hills melt into the sky.
- **Events:** `weather:change` (kind, name, how hard it rains or snows, wind) when a run gets its sky, and `weather:lightning` on each strike of a storm, for audio and the HUD.
- **Colour:** tone mapping is three's Neutral, which leaves flat colours close to what was picked and only tames the highlights. Emissive things glow on the High level.
- **Quality** (`settings.quality`, in the settings sheet): `low` has no shadows and fewer drops at a lower resolution; `medium` adds a 1024 shadow map; `high` adds a 2048 one, bloom and multisampling. `auto` (the default) starts phones on medium and desktops on high, and steps down a level if the frame rate stays under 42 for five seconds. It never steps back up by itself. Numbers are in `TIERS` at the top of `index.ts`.
- **Looking at one weather:** add `?weather=storm` to the address.

## The vehicle build format

A vehicle is stored as a `VehicleBuild` (`src/core/contracts.ts`): frame id, wheel id, a list of glued-on junk (part id, position, rotation in the frame's local space, and optionally `on`, the attachment it is glued onto) and a seed. It is plain JSON, and `encodeBuild` / `decodeBuild` in `src/core/build.ts` turn it into a short URL-safe string and back, exactly.

There is no axle either. Vehicles had an axle slot (rolling pin, broom, hockey stick, baseball bat, pool noodle, crowbar) that the wheels hung from; now every wheel is bolted onto the frame on its own stub and spring (`BOLTED_ON` in `src/vehicle/catalogue.ts`), and the six sticks are ordinary junk (`STICKS`), with real sizes and weights, to glue on anywhere. Builds saved before that still load and still drive on their axle, so their scores replay: `VehicleBuild.axle` is optional and only old builds have it (`LEGACY_AXLES` keeps their stats), and the third field of the text code is `_` for every new build.

Keeping it on its wheels is semi-realistic. In the air a vehicle levels itself for the landing once it has been off the ground a moment (`AIR_LEVEL_AFTER`), so most landings are wheels-down (about 88% over 24 simulated runs). On the ground with fewer than two wheels down, the rider leans to rock it back: a fixed twist of `ROCK_ASSIST` times the vehicle's weight times half its track width (`rockBack` in `vehicle.ts`), even off its roof. Gravity does the rest, so ordinary and somewhat top-heavy builds get back up, while a build whose weight hangs far out past its wheels or high above them stays down. With two or more wheels down it is left to the suspension, so a lopsided build leans for real.

There is no seat. Vehicles had an optional seat part until riders started clinging on by their hands; the five seat objects are now ordinary junk. Builds saved before that still load: the fifth field of the text code, which named the seat, is now always `_` and is ignored when read, and a stray `seat` key in stored JSON is ignored too.

- Part ids are permanent. Leaderboards store them, so never rename one.
- The same build must always assemble into the same vehicle. Draw any variation from `build.seed`.
- Part stats are private to `src/vehicle`. `PartInfo` (id, kind, name) is all the rest of the game may see, because players are meant to discover stats by testing.
- Wheels may differ per corner: `wheelSet` (`[front -X, front +X, rear -X, rear +X]`) is present only when they do, and `wheels` then equals `wheelSet[0]`. Read a corner with `wheelAt(build, corner)` from `src/core/build.ts`.
- A build carries at most 64 pieces of junk (`MAX_ATTACHMENTS`). That is only a safety limit for physics and the leaderboard.
- Extra wheels and wings are the optional `extraWheels` and `wings`: lists of `{ part, side, z }` (`side` -1 or +1, `z` metres along the frame), at most `MAX_EXTRA_WHEELS` (12) and `MAX_WINGS` (8). Both are absent when unused, so older builds and their text form are unchanged; when used, the text form gains two fields on the end. The vehicle clamps `z` to the frame. A wheel dropped where one already is goes outboard of it (twin wheels); wings on the same spot stack upwards.

### What the extras do

- **More wheels** share the load: each has its own spring, so a heavy build sags and bottoms out less. Each also adds its own weight.

### Tyres feel their load

Each wheel is a spring (what it is bolted on with) in a row with its tyre, and the tyre's behaviour depends on the load it carries (`src/vehicle/tyre.ts`), so the same wheel acts differently under different vehicles. Nothing is written per pair of parts; it comes from a few numbers per wheel in the catalogue:

- `pressure` (kPa) for air tyres and tubes. An inflated ring pressed onto the road pushes back with pressure times patch area, which makes it a spring of rate `2 pi p sqrt(R r)` (wheel radius R, tube radius r = half the width), firming up a little near the bottom. `firmness` (N/m) is solid rubber, or an air tyre's carcass. `squish` is how far it can flatten before it sits on its rim.
- How flat a tyre is right now (squash over `squish`) scales its grip (a bigger patch, until it folds), bounce (a flat tyre is dead), rolling resistance (the rubber is kneaded every turn) and sideways stiffness (it squirms). Air tyres change most, solid rubber a little, rigid wheels not at all.
- `popsAt` (joules): slammed onto its rim with more than that of its share of the vehicle still moving, an air tyre bursts (a pinch flat) and runs on its rim for the rest of the run (more drag, less grip, no bounce). It sounds as a rubber `vehicle:impact` of strength 0.9.
- So: an Inflatable Donut is bouncy and barely dented under a cardboard box, sags most of the way under a fridge (and bursts in big landings), and eight of them share a fridge much better. Bike tyres hardly notice a fridge. Weight to one side squashes that side's tyres harder, so soft tyres lean a lopsided build over further.
- The looks follow: each wheel is drawn squashed from the bottom by its tyre's squash, with the sides bulging. `ratedLoad(stats)` (kg at half squash) is handy when tuning a new wheel; `tests/tyres.test.ts` checks the behaviour above. In simulated full runs, heavy frames on pool rings or inner tubes burst some tyres in about half the runs; light builds and stiff tyres never do.
- **Wings** do not fly. A plank is weight far out to the side (slow to roll), a solid outrigger (the tip touches down before the vehicle goes over) and an air damper (a twist against rolling and pitching that grows with speed, never a lift). They cost weight, drag and width.
- **Rubbish** (`silly` in the catalogue: smelly sock, banana peel and so on) weighs next to nothing. Every dump has 7 useful junk types and 5 useless ones, mixed.

## Looks: models and code-drawn shapes

The style is chunky low-poly with flat colours and few materials, like the Kenney and Quaternius models in `public/models`. Sound and music are always generated in code.

Every visual can be either a GLB model or code-drawn geometry, and physics never depends on which. Ask for a visual like this:

```ts
const visual = ctx.assets.visual(
  'frames/fridge',                        // model in public/models, or null for code-drawn only
  () => new THREE.Mesh(boxGeometry, mat), // drawn at once, and kept if there is no model
  { size: [0.9, 0.8, 2.0], rotation: [Math.PI / 2, 0, 0] },
);
```

You get a group immediately with the code-drawn shape in it. When the model arrives it replaces the shape, centred, turned and scaled to `size`. Colliders are always built from your own numbers, never from the model. Use `disposeObject` from `src/core/assets.ts` to clean up; it knows not to free geometry that copies of a model share.

### How the vehicle parts are drawn

Frames, wheels, side planks, springs and wheel stubs are modelled in code in `src/vehicle/art/`, one short function per part, at real size in metres around the part's own centre:

- `sketch.ts` is the modelling kit: chamfered boxes, turned shapes, tubes, cushions, lofted hulls, block lettering, and the materials (`wood`, `metal`, `glaze`, `cloth`...). `frames.ts`, `wheels.ts` and `planks.ts` use it.
- `surface.ts` is the one material they all share. Roughness, gloss and wood grain come from vertex attributes, so a part is always one mesh and one draw call. Shiny things mirror the hemisphere light's sky and ground colours, so they follow the weather.
- Each drawing is made once and its geometry shared between copies. `tests/art.test.ts` checks that every part is drawn, fits its physics box and stays under 5,000 triangles.

A `model` in the catalogue replaces the drawing. The models that used to stand in for some frames and the toy wheels are still in `public/models`; name one in the catalogue to bring it back.

### Adding a model

1. Export a binary glTF (`.glb`) with textures embedded. Keep it small: a few hundred triangles and well under 100 KB is typical here.
2. Put it in `public/models/<group>/<name>.glb`, lowercase with dashes, for example `public/models/frames/shopping-cart.glb`. Its model name is then `frames/shopping-cart`.
3. Scale and origin do not matter. The game centres the model and fits it to the box the part occupies. What does matter is that the model fills its own bounding box sensibly, with no stray far-away pieces.
4. Orientation: the game's axes are `+Y` up and `+Z` forward (down the track). Wheels spin around `X`. If a model stands the wrong way, give a `rotation` where it is used instead of re-exporting.
5. Point a part at it: in the vehicle catalogue (`src/vehicle/catalogue.ts`) add `model: { name: 'frames/shopping-cart' }`. Remove that line and the part is code-drawn again.
6. Add a line to `public/models/CREDITS.md` if someone else made it. Only CC0 or your own work.

The whole Kenney Toy Car Kit is not in the repository, only the pieces listed in `public/models/CREDITS.md`.

## Not built yet, on purpose

- **Breaking off.** During a run, side planks, extra wheels (beyond the four corners) and glued junk can be knocked off; the frame and the four corner wheels never are. Junk stacked on a piece that breaks off goes with it. Each of those parts has a break strength in the catalogue (`breakAt`, in g of the whole vehicle's deceleration; `DEFAULT_BREAK_AT` gives the figure per kind for parts that do not set one), varied a little per piece from the build seed. A hit on the piece itself counts in full, a knock anywhere else on the vehicle at `JOLT_SHARE` (`src/vehicle/vehicle.ts`). A piece that lets go is removed from the vehicle's body, so mass, centre of mass, inertia and drag change at once, and becomes a loose body tagged `{ kind: 'debris' }` with its own visual; the vehicle emits `vehicle:break`. Debris is on its own collision group and never touches the vehicle or its wheel sweeps again, so it cannot trip it or keep a run from ending; it is cleared once far behind. `Vehicle.bodies` stays the chassis alone, so gadget kicks and nudges act on the vehicle only. Breaking is decided by physics alone, so a build and track seed still replay exactly. Tuned over simulated full runs so that a heavily loaded vehicle loses nothing in about a third of runs, a few pieces in most, and everything in the odd big crash.
- **Durability minigame (later).** The break-off code is the start of it: every breakable thing is a `Piece` (collider, mass, strength, visual). To make the whole vehicle break, register the frame and corner wheels as pieces too and scale the strengths down for that mode.
- **Several vehicles at once.** `Track.fixedUpdate` already takes a list of vehicles; core runs one for now.
- **Hosted leaderboard.** `LeaderboardService` is async, and behind it `src/leaderboard` talks to a four-call `LeaderboardBackend`. The hosted one (Supabase) replaces `local.ts` there without touching anything else; the table is sketched in `docs/LEADERBOARD.md`.
- **Which track a score counts on.** Each run currently gets a random track seed, stored with the score so a test run replays the same hill. Whether everyone should share one track is undecided.

## Commands

```
npm install
npm run dev        # local dev server
npm test           # unit tests and a headless full run (real physics, no renderer)
npm run typecheck
npm run build      # type check, then production build into dist/
```

Pushing to `main` runs the checks and deploys `dist/` to GitHub Pages (`.github/workflows`).
