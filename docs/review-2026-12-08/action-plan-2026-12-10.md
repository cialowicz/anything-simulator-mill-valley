# Action plan for the 8 December audit (checked 10 December 2026)

This plan works through every finding in [audit-report-2026-12-08.md](./audit-report-2026-12-08.md). Each finding was checked again against the code at `8fc9544`, about 67 commits after the audit's baseline. Each one then got a status, a priority and a concrete next step. Finding IDs (B1, F2, T-A1…) are the audit's.

## How it was checked

Seven reviews ran side by side, one per area: performance and architecture, terrain, flight, story and controls, NPCs, bugs and models, sound, and multiplayer. Each one read the code the audit cites at HEAD (most line numbers had moved) and looked through `git log` for related commits since `8b8cbde`. Each also ran a few cheap checks:

- **Terrain:** measured the committed map with the same unpack the unit tests use, in under 1 s of CPU. The numbers match the audit to within a few percent.
- **Bugs:** re-ran the audit's own `repro-verification` harness against HEAD (about 27 s) and wrote a new Bald Hill `retire()` test, which crashes.
- **Flight:** small scratch tests for the floatplane NaN (F1) and the negative-g limit (F5).
- **Sound:** re-encoded 5 masters with lamejs at pad 0, 576 and 2304, and measured onset SNR. Also computed every file's loudness gain at HEAD.
- **Models:** checked normals against winding on boats, dinosaurs and cars.

Nothing was profiled in a browser, no Playwright tests ran, and the map was not rebuilt. The scratch scripts are in the session scratchpad and are not part of the repo.

**What changed since the audit.** Commit 33f7623 fixed the unweighted loudness measure (part of AU2). Commit 384093e replaced the synthesized thunder roll with recordings (most of AU3). Since then, the code these findings point at has not changed. Most of the audit's measurements hold at HEAD. The terrain numbers reproduce almost exactly, because the audit in fact ran on a later state than `8b8cbde` (it cites `valleyChannel` and `madeSplits`, which arrived in 5f39b36 and 22c62ec).

**Where the audit is wrong or overstated:**

| Finding | What the audit says | What's actually true |
|---|---|---|
| M3 | The headlight pool inflates every car's culling bounds | Wrong. The pool is its own entity and mesh instance, and it is off by day (`actors.ts:294-301, 432`). |
| P3 | Ultra runs at 28.2 fps, 8,717 draws, 2.23 GB | No evidence: `perf-results.json` has no Ultra or Medium runs. |
| P3 (c, d) | The heap "leak" comes from FarView and boxed arrays | FarView runs on Ultra only, and `drop()` frees it. `number[]` holds unboxed doubles. The heap was read without a forced GC and across different scenes. |
| F1 | Any floatplane wreck breaks (NaN) | Only a wreck with exactly zero sideways speed breaks. That still happens in play: the wreck goes to sleep after about 9 s, and the first `wake()` breaks it. |
| F6 | Helicopters ignore the wind | Moving air exists only in flight challenges, and only planes fly those (spec 43). |
| F6 | The helicopter auto-cushion and thrust drop are bugs | They are in the spec. |
| C5 | Mouse-yoke flying has no centre indicator | It has one: `hud.ts:1173-1194` draws the yoke gauge. |
| C5 | The chat bar leaves held keys pressed | Minor: a key clears on keyup. |
| AI4 | Bold drivers ignore oncoming traffic when they swerve | They check `oncomingClear`. The `cos < -0.7` skip is only in the braking look-ahead. |
| B6 | The ski/skate stance leaks across fast travel | It lasts at most one frame. |
| N4 | A stale guest can wipe the co-op story | `mergeProgress` already ignores a lower run. Only a higher run (a malicious guest, or a server that lost its save) does damage. |
| N5 | Departed players stay in `tracks` | They are pruned on every view. |
| AU1 | 12 decoded MP3s clip before gain | Decoded audio is float, so nothing clips there. |
| AU1 | Pad 2304 is needed | 1152 does as well in the re-encode test. |
| G2 | Wet roads need gloss | They already get it (`setWetness`). |

**Where the audit's fixes go against the spec or are too big:**

- **Coast walls (T-A1).** The 60–100 m water setback contradicts `specs/03-mill-valley-map.md:87`, which keeps the wall so that Alpine's arm stays filled.
- **Terrain rewrites (T-A4, T-B2).** The Euclidean distance transform and the single-pass rewrite would move every shore, dock, marina and giver at once.
- **Stall tuning (F4).** The audit's limit (at most 4 transitions in 6 s) would retune the stall, which spec 05 designs on purpose.
- **Medium graphics (G1).** Putting Medium through the post pass would lose the canvas's MSAA, and Medium is the iPad default with a 2 GiB memory ceiling.
- **The audit's own harness.** The shipped `evidence/sim/vitest.config.ts` includes a `~/.gemini/...` path. To re-run it, copy it into a scratch folder and fix the `include`.

## Priorities

- **P0:** a crash, a corrupted state, a soft-lock, or a mission that can be skipped. All are small, need no design decision, and should go first.
- **P1:** real defects players will meet, mostly small, a few needing a quick decision.
- **P2:** medium-effort fixes for performance, NPC behaviour, robustness and the map.
- **P3:** design calls, big reworks, and items that need measuring or a playtest first.
- **Drop:** wrong or not worth doing.

The project rules hold for every change: write the spec and unit tests first, then the code, then an e2e test where there is UI; keep ROADMAP.md current; commit locally only when asked.

---

## P0: fix first (all S, no design input needed)

✅ **All 13 done on 10 December**, each with a unit test that failed before the fix, plus touch and desktop checks in e2e (`30-touch-controls`, `45-mesozoic-mountain`, `49-tide-things`). Specs 20, 30, 32, 45 and 49 and ROADMAP.md are updated.

| # | ID | Problem at HEAD | Action | Test first |
|---|---|---|---|---|
| 1 | **B1** | Crashes. Bald Hill's herd has `paddocks: []`. After `homeward()` sets `d.home = null`, `roam()` reads `paddocks[0].x` → `TypeError`. Normal play reaches it: the T. rex giving up a car chase calls `retire()` (`predators.ts:284`). | In `homeward()`, set the home to the dinosaur's own spot when there's no paddock. Guard `roam()`. | Retire every Bald Hill species and step 30 s: no errors, and `home` stays set. |
| 2 | **F1** | A cub or beaver wreck afloat falls asleep after about 9 s. On its next `wake()` (re-entering it, a key press, a bump, a blast) `floatForces(world, 0)` divides 0/0 and the position becomes NaN. | Pass the real `dt` into `wreckForces`, or use `Math.max(dt, 1e-3)`. Flight feel is unaffected. | Wreck afloat, let it sleep, wake it, step 120: the position stays finite. |
| 3 | **S2** | `TheDive.step` doesn't check `rallied`, so you can pop the pods and skip Dee's dive briefing. This breaks spec 49:112. | Add `if (!progress.rallied) return this.end()` (as in tide-pools). Hide the pods and beam until `rallied` (`story-actors.ts:471, 493`). | Unit test: pods can't be popped before the talk. |
| 4 | **C1** | No Fire button on touch for the Sea Pickle or any co-op gunner seat (`touch.ts:52` counts only cars). Desktop's boat key strip omits "Click fire". The missions can still be finished through Kai or by standing on deck, but slowly. | Set `mounted` from `gunOf(spec)` or the gunner seat. Add Fire to the boat and passenger-gunner layouts, and "Click fire" to the boat key strip. | Touch-layout unit test, and a touch e2e test that boards the Sea Pickle. |
| 5 | **C3** | On touch, pushing the stick ≥ 90% forward presses ShiftLeft, which hovers the jet pack and burns its fuel. | Leave ShiftLeft out of `stickKeys` while the jet pack is worn. Hover has its own button. | `stickKeys` unit test with the jet pack worn. |
| 6 | **F2** | On touch, a slightly diagonal throttle push (x = 0.06) passes the `if (side)` check in `flyAim` and resets `aimYaw` every step, so the right thumb's turn is lost. | Act on the stick's side only above `touchRules.diagonal` (0.38), the same threshold `stickKeys` uses. Also update `aimYaw` while foot-steering the glider. | The audit's test: `stickPush(8,-50,56)` with aim at -45° turns more than 30° in 3 s. |
| 7 | **B2** | A knockout by a Bald Hill dinosaur wakes you at Mesozoic Mountain, 17 km away. | Wake at Phoenix Landing when `onBaldHill`. Use the park wake only inside Mesozoic's wake radius. | Unit test: you wake within 1.5 km of Bald Hill. |
| 8 | **S4b** | In a burning car near a fence during `roundup`, E throws a flare instead of getting you out (`parkAct` runs first). | Skip the flare offer when the vehicle is burning or wrecked. | Interact unit test. |
| 9 | **B5** | A dismissed officer keeps the height of the vehicle they rode in. This happens on every bust through `dismissAll()`. | Set `y` to the ground at the post in `dismiss()`. | Dismiss from 120 m: the officer is on the ground. |
| 10 | **B4** | A wild horse bucking downhill floats 2.78 m up, because `hold()` never lowers it. | Run `steer()`'s ground and gravity block after `travel` in `hold()`. | Downhill taming: the horse stays within 0.25 m of the ground. |
| 11 | **B6** | A car sunk upside down never floods: flooding needs a wheel in contact. A sunk cruiser stays in the chase and gets no tow prompt. | Flood by the body's depth below the water line. | Inverted at -4.5 m → flooded. |
| 12 | **B3** | At 4★ police cruisers spawn inside each other (`arrive()` passes `[]` for spacing), and roadblock cruisers can spawn inside buildings. | Always pass `this.pursuers` for spacing. Probe `world.solid` for each roadblock cruiser. | Spawn spacing ≥ 15 m; no roadblock cruiser in a solid. |
| 13 | **AU3** | `burst()` doesn't loop its 2 s noise buffer, so the 1.6 s roar under the shell and big booms is cut short about 73% of the time (and some other bursts too). | `src.loop = true`. It is one line. | Offline render: the decay runs its full length. |

Fix 1–13 together, with one spec and test pass per area. The touch items (4–6) share one e2e run.

## P1: next (small, some need a quick decision)

✅ **Done on 10 December** (uncommitted at the time), in five batches, each with a unit test that failed before its fix and an e2e test where it shows in the UI:
- **Story and controls:** S3b (the objective comes back in the air, `air-objective.ts`), S3c (sightings within 10 m of the ground), C2 (R with a gun out only reloads), C4 (touch binoculars wrap, flying hints and park captions name buttons, the pumpkin cannon's button reads Fire), S5 (superhero gear lines, Pemberton names the stop you haven't seen). On a bike with the pistol out, R still reloaded *and* restarted a time trial (C2's bug, outside it): **fixed 2026-12-11** by moving every restart (time trials, flight and speedboat challenges, the Canopy Line) to Delete, the game's reset key, as the user asked; R only reloads and rights a capsized car or boat, and a wreck's Delete still tows it home ([spec 24](../../specs/24-activities.md#time-trials), e2e `24-activities`).
- **Flight:** F4 (the stall warning holds 0.5 s), F5 (a negative-g limit at 0.4 × the positive one), F3 (mouse aim wraps its bank error only). The F3 unloading and the F6 trim range are unchanged.
- **Sound:** AU1 used a 1008-sample lead-in, not 1152 (median onset 6.9 → 19.8 dB over 264 one-shots), with its own lead-in for four late hits (`src/audio/shot-pads.ts`). AU2 adds a hard limiter as the last step.
- **Multiplayer:** N2 (hits ride in the pose, `want` isn't counted, cap 120, deflate on), N3 (losing a take or a claim puts you out), N5 (plowed strokes cleared on welcome), plus the cheap parts of N1/N4 (limit before parse; no knockout of someone already out). The server stripping `vid` from unclaimed poses was looked at 2026-12-11 and dropped: nothing that receives a ride pose acts on a town vehicle's `vid` (other devices draw the pose's model where it is, the server's town and hits don't read it), so stripping it changes nothing; the loser's copy shows elsewhere only until the claim puts them out, one round trip.
- **Map (three rebuilds):** T-B3 checks in `mill-valley.test.ts`; T-A2 pitches and playgrounds off roads (benches, tables and fountains kept: the game already moves them); T-A5b piers; T-A5c 9 trail bridges folded into ground and 2 given deck points; T-A5e pits; T-A1 spire and trees on cliffs (now rock); the walls softened over a 25 m band with channels kept open; T-A3 a 150 m feather and Bald Hill's 35 m rim; rough roads (Phoenix Ridge 94% → 10% cross-slope, Sky Oaks 392% → 43% at its end, Shore Drive 33% → 3%). Worst step north of z −2000 225 → 123 m (a channel wall below Bolinas–Fairfax Road that has to stay open). Left: 7 buried decks beside water (allowlisted), Bolinas–Fairfax Road's 36% cross-slope at (−9361, −3516).
- **Small fixes:** A3 (per-frame allocations), P3b (Ultra bloom only from dusk to dawn), M1/M2 (inside-out faces on four boats and the pterosaur; `expectWellFormed` now runs on boats and dinosaurs), B6 rest (fast travel lowers binoculars and ends skiing; a malformed save import is rejected).

### Story and controls

| ID | Problem at HEAD | Action | Decision? |
|---|---|---|---|
| **S1** | Esc on any story line finishes the talk: it advances the step, sets `rallied`, and uses up the slime samples. Spec 22 allows "Escape ends the conversation", so this is a skip, but someone pressing Esc to pause loses the briefing. | **Recommended:** call `finishTalk` only when the last line was reached, as job givers do, and change the spec line. | **Yes.** Should Esc skip the talk, or close it without finishing? |
| **S3** | (a) In winter, Santa's objective outranks the main story's (`game.ts:856`), and the rescue can't be stopped with X×2. (b) Any aircraft hides story and park beacons. (c) A `scout` sighting counts from 500 m up (flat `hypot`). | (a) Rank the story above Santa, or let X×2 untrack the rescue. (b) Once airborne, fall back to the story objective. (c) Require being on the ground (height above ground under 10 m). | (a) **Yes**, which should win. (b) and (c) need no decision. |
| **C2** | R on foot both reloads and restarts the flight challenge you left within 30 s, which puts you back in the glider. | Restart only from the challenge craft, or on foot only when no reloadable weapon is out. | No |
| **C4** | Touch binoculars only zoom in. Some desktop key names still show on touch: "W throttle" in the take-off text, the park speech caption ("press E"), probably the Chunkin' Cannon "Punch" button. | Wrap the zoom from 12 back to 3. Add touch-substitution rules, and route the park caption through `touchSpeech`. Add a unit test that runs `namesKeys` over the shown strings. | No |
| **S5** (part) | Dee's `gear` talk and the last `samples` line tell superheroes to arm their car. Pemberton's tour lines assume a fixed order of stops. | Superhero variants (as `ranger:source` has). "Next stop" lines chosen from the stops already seen. | No |

### Flight (no feel change)

| ID | Action |
|---|---|
| **F4** | Hold the "⚠ Stall!" prompt and the HUD colour for at least 0.5 s, so they stop strobing at 13 Hz. Leave the stall physics alone: the nose bob is designed. |
| **F5** (limit) | Add a mirrored negative-g clamp (about -0.4 × the positive limit). A short playtest is enough. |
| **F3** (wrap) | Wrap `bank - banked` with `atan2(sin, cos)` so the plane rolls the short way. |

### Sound

| ID | Action |
|---|---|
| **AU1** | Prepend 1152 zeros to one-shots and record `pad: 1152`. `trimRange` already strips the pad, so the game needs no change. It adds about 105 KB, taking shipped audio to about 4.27 of the 5 MiB cap. Add an onset-SNR unit test (target: every first 26 ms ≥ 11 dB). |
| **AU2** (limiter) | 58 files get more than +1 dB of gain, and the master compressor isn't a brickwall. Add a second compressor after it (threshold -1, ratio 20, knee 0, attack 1 ms). Leave the per-file gains alone, because floats don't clip. |

### Multiplayer (honest-LAN problems first)

| ID | Problem | Action |
|---|---|---|
| **N2** (hits) | One `hit` message per target per pose, and `want` acks counting against the 60/s budget. Hitting two targets overflows it, and the server then drops anything, including `down` and `story`. | Carry hits inside `pose`, stop counting `want`, raise the cap to about 120. |
| **N3** | Two players claiming the same vehicle both end up driving it, and the loser takes over when the owner gets out. A lost carjack race keeps a duplicate car. | In `applyClaims`, put the local player out when someone else holds the claim. In `took(id, null)`, take the player out of the `taken-*` car and remove it. |
| **N5** (plowed) | iPads reconnect often, and every reconnect appends all plowed strokes again. | `plowed.length = 0` on `welcome`. |
| **N2** (size) | Full JSON snapshots at 10 Hz. | Turn on `perMessageDeflate` (threshold 1024, level 1) and measure server CPU at 12 players. |

### Map: guard first, then one rebuild

1. **T-B3 first.** Add the checks as new `it` blocks in `tests/unit/mill-valley.test.ts`, which already loads the map in under 1 s:
   - the largest one-cell step, including land to water;
   - cross-slope on paved roads;
   - park items on roads;
   - buried and very low bridges;
   - isolated water pits.

   Seed an allowlist with today's known offenders so CI stays green, then shrink it with each fix.
2. In **one rebuild** (about 12.5 min), fix the following:
   - **T-A2 parks:** drop pitches, playgrounds and park items within half the road width + 2 m of any drivable road. This removes the tennis and pickleball fences across Shore Drive.
   - **T-A5b:** change the pier line to `terrain - 0.5`.
   - **T-A5c:** fold the three buried trail bridges back into graded ground.
   - **T-A5e:** prune water pockets under 100 cells.
   - **T-A1 (small parts):** remove the one-cell 174 m spire, and drop trees beside steps over 20 m and mark them as rock.
   - **T-A3:** feather the hold box edge at z = -6800 over 150 m, and taper Bald Hill's outer 25–40 m to the water.

### Small performance and model fixes

| ID | Action |
|---|---|
| **A3** | Build the ground-shadow caster list only when ground shadows are on (`shadows === 0`). Hoist the per-frame `activities.frozen`/`clutch` closures. Reuse scratch `Quat`/`Vec3` objects in `RemoteVehicle.update` and `PlayerVehicleActor.update`. |
| **P3b** | Turn Ultra's day bloom off by day (or use 4 blur levels), as High already does. |
| **M1/M2** | Run `expectWellFormed` on boat and dinosaur parts too. Fix the 10 inverted faces (ptero, runabout, Sea Pickle, speedboat, jet ski). Optionally drop zero-area triangles when the mesh is built. |
| **B6** (rest) | Reset `binoculars` in `place()` and add `stance: null` to `walkerAtRest()`. Make `importSave` reject an array `keys` and `version < 1`. |

## P2: medium effort

✅ **Performance, 11 December** (committed as it went; measured with the new `npm run perf`, High, headed Metal Chromium, 1440×900 at 2×; table in [spec 35](../../specs/35-graphics.md#frame-rate)): driving downtown 41 → 86 fps, with the slowest frame 133 → 34 ms; standing 43 → 84; flying low over town 69 → 103 (95th percentile 80 → 12 ms).
- **P1 + A1:** blockers filed in a 30 m grid, each car looks only near itself (same driving, tested); the parked-car key string is replaced with a numeric check. `Traffic.step` 32% → about 10% of the main thread (half of what's left is the ground under cars and walkers). Not done: the vehicle grid for `collideVehicles` (1.5%), and pooling.
- **P2:** a vehicle at rest isn't set again until it moves (synced instances 1,925 → 1,187 a frame); the far ground drawn in blocks of 16 chunks (mesh instances 11,200 → 6,400). Far trees are not merged yet (about 10 draws a chunk).
- **AI1:** a car held for good by your empty vehicle goes elsewhere only where you can't see it (`Town.unseen`: over 60 m, and out of view or behind something; the server keeps 60 m). Waiting close behind your empty car now counts at all (it never did: such a car waited forever). Mid-turn, it goes through your empty car after 6 s, which ends the bus deadlock by the start fleet. The start fleet's spots weren't moved.
- **AI2:** cruisers' stuck time wears off while they drive faster than 3 m/s; close in, a building or hill in the straight line (looked at twice a second) sends them by the roads until within 15 m.
- **AI3:** dinosaurs slide along buildings (blocked head on, as at a fence), and two on the ground are pushed apart, never through a fence, into water or a building.
- **A2:** one `ObstacleSources` registry (`src/world/obstacle-sources.ts`) for `world.obstacles`, no array spreads; `fixedObstacles()` and the festive firs are shared with `TownHost`, so the server's townspeople no longer walk through the lighthouse, airfield buildings, fences and so on. Street furniture stays per device.
- **Found on the way:** the hitch every few blocks (a chunk's houses, parked cars and street furniture built in one frame, 60–115 ms) now comes a few pieces a frame; only what's near casts the sun's shadows (casters 3,900 → 1,600).

| ID | Problem at HEAD | Action | Effort |
|---|---|---|---|
| **P1 + A1** | Every frame `Traffic.step` rebuilds a flat `blockers[]` from every fleet vehicle, joins `parkedKey`, and each car scans every blocker. `nearbyCars` and `rebuildBoxes` allocate per car per frame. `collideVehicles` is O(N²) over awake vehicles. | **Measure first:** a CDP profile of `street-drive-high` (recipe in the perf-profiling memory). Then hash blockers into the existing 30 m grid, replace `parkedKey` with a dirty flag, skip parked or sleeping fleet vehicles beyond about 800 m, pool scratch arrays and boxes, and add a grid over awake vehicles. The audit's targets: `Traffic.step` under 5% of the main thread, driving on High at 60 fps or better. | M |
| **P2** | `PlayerVehicleActor.update` runs for all 152 fleet vehicles every frame, with no sleep skip. | Skip actors whose body is asleep and hasn't moved. Merge far ground and tree tiles as the 12-04 performance doc proposes. | M |
| **AI1** | The downtown bus deadlocks mid-turn next to the start fleet. Cars 67 m from the player are teleported away with no sight check. | Gate stranding on whether the player can see the car, not on 60 m. Let a long-waiting mid-turn car ghost past an empty player vehicle. Check the start fleet's spots against the bus's turn. | M |
| **AI2** | Close in, cruisers drive straight at you into buildings. `d.lost` never decays, so old stuck time triggers later teleports. | Decay `d.lost` while the car moves faster than 3 m/s. In close range, probe the straight path and fall back to the route when it hits a building. | M |
| **AI3** | Dinosaurs never check `world.solid` (animals and monsters do), so the Bald Hill herd and the herd loose after the blackout walk through houses. Creatures don't push each other apart. | Add a `world.solid` slide to `Dinosaurs.move()`, as animals do, and a cheap push-apart within each herd. | M |
| **A2** | `world.obstacles` is wrapped about 7 times, with array spreads on every query. `TownHost` wires only trunks and park solids, so server NPCs walk through things that block clients. | One `installWorldObstacles()` with an `ObstacleSource[]` registry, shared by `game.ts` and `TownHost`. | M |
| **S4a** | Reloading the page loses all mid-story Mesozoic *Blackout* progress. | **Done 2026-12-11:** saved alone as you go (`anything-simulator.blackout.v1`); a reload picks up at the start of the step you were on, the tour stops and generator tasks kept ([spec 45](../../specs/45-mesozoic-mountain.md#saving-your-place)). | M |
| **T-A2** (slope) | Phoenix Ridge Road's cross-slope reaches 82%. Made roads are graded after real tracks, whose cores are only cleared `width/2+1` out. | **Done:** the made roads' cross-slope with P1 (Phoenix Ridge Road 10%). 2026-12-11: Bolinas–Fairfax Road's 36% at (−9361, −3516) is a hairpin of the real road, legs 14 m and 7 m apart, beyond what the 5 m grid can hold level; left as it is and explained in spec 03. | M |
| **T-A5a/d** | 36.8% of Phoenix Ridge Road is bridge over dry land. Corte Elena has a 73% grade. | **Done 2026-12-11:** Corte Elena is graded at 25% from Corte Balboa before the roads are (`coastStreets`), its loop cut about 2.7 m; 24% now. Corte Balboa's 37% is the real street's, left. **The viaduct stays** (the user's call: it's fun to drive): a climbing route on the ground (5.7% bridged) was built and shown, then taken back; `routeRoad`'s `climb` option remains, unused. | M |
| **T-B4** (lite) | A map rebuild takes about 12.5 min and every tweak redoes all of it. | **Done 2026-12-11:** the elevation and LiDAR stages cached in `.cache/map/stages` (about 1.7 GB, keyed by their inputs; `--no-cache` skips it), `--fast` (gzip level 1) and `--out dir`; the canopy loops moved out of the script's top level, which V8 doesn't optimize. A rebuild after a road tweak: 702 s → about 165 s, output byte for byte the same. | M |
| **AU4** | Every loop uses a fixed 0.3 s equal-power crossfade, so some loops dip or swell at the seam. | Splice at the most correlated point, with gain chosen by the measured correlation. **Done 2026-12-24** for the engine and vehicle loops: five that dipped or swelled more than 1.5 dB were re-cut from their masters (`scripts/loops.mjs`, `scripts/resplice-loops.mjs`), with the unit test in `samples.test.ts`. The winter loops pass it too. Not checked: the ambience, weather and Halloween loops. Not yet judged by ear. | M |
| **AU5** | The engine's tanh comes after its DC blocker. `setProfile` changes instantly (click). The organ ignores distance. `swingAt` and `clang` play without a position (`at`). `ring()` and `beep()` never release their panners. | **Done 2026-12-11:** the tanh's own offset tracked at 2 Hz and taken off (a second 38 Hz blocker overshot the square-ish pulses to 1.3), worst 0.07 → under 0.0006; scale 0.98 → 0.91 keeps peaks under 1. Profile changes fade out 10 ms, run unheard 50 ms, fade in 10 ms. The organ is a placed voice that follows you; swing, clang and dinosaur breath placed; horn, bell, dinosaur calls, Halloween stand-ins and gear motor release every node (fake-AudioContext test). Not done: the audit's onset lag in 10 one-shots (an encode job, with AU2). | S–M |
| **AU2** (HPF) | One-shots have no high-pass filter. | High-pass at encode time, about 40 Hz on steps and 25 Hz on booms. Needs A/B listening. | S–M |
| **N1 / N4** | Cheap hardening. | **Done 2026-12-11** (limit before parse and the knockout guards came with P1): at most 32 connections, closed without a `hello` in 5 s; the lobby sent at most 15 times a second and only on a change; `wreck` kept only for the fleet and parked cars (`TownHost.townVehicle`); a `story` from a later run than the party's refused; the client passes over a message it throws on. `Match.down` already waits out the respawn. **Not done:** per-weapon damage caps in `hitOk`. Hits are summed per player and weapon between poses (up to 200), so a per-hit cap would refuse real bursts; a per-second damage budget would be the real fix, worth it only if cheating at home matters. | S each |
| **F6** | In yoke mode the chase camera flips 180° through a loop, and lags about V/12 at jet speeds. | **Done 2026-12-12:** flown by the yoke the camera's up turns to the airplane's past 45° of bank (all of it past 135°) and near the vertical, by angle, so a loop goes over the top with it; eased relative to the airplane, not the world (`chaseUp`, `easeChase` in `src/engine/chase.ts`; [spec 05](../../specs/05-flight.md#the-chase-camera), unit tests and an e2e loop in the F-16) | S–M |

## P3: design calls, big reworks, measure first

| ID | What it is | Recommendation |
|---|---|---|
| **T-A1** (walls) | The 225 m one-cell drops under Sky Oaks and Alpine are a documented choice that keeps Alpine's arm filled. | Decide whether to spread each wall over a 15–25 m band where the held road meets the water. Don't take the audit's 60–100 m setback. |
| **T-A4** | Fjord walls show octagonal faceting from the 3×3 chamfer, and the Duxbury cliff is straight. | If it bothers you, switch to a 5×5 chamfer (5-7-11 weights) or blur the walls only. Not the exact distance transform. The straight cliff is an aesthetic call. |
| **T-B1 / T-B2** | Coordinate anchors, and the build's pass order. | Don't rewrite. The anchors fail loudly and only matter when OSM is refetched. The ordering fixes in P1 and P2 cover the defects. |
| **S4c** | The T. rex escape only triggers in a car. | Decide: keep it car-only (as spec 45 is written), or chase on bikes and superheroes too. |
| **S5** (pacing) | Act 2 repeats "three glowing targets + waves" four times, and the dialogue choices are cosmetic. | Your design call. Worth a family playtest. |
| **F5** (trim) / **F7** | The F-16 is just out of trim at sea-level top speed (needs -0.614 against a 0.6 limit). Mach 1.22 on a small map. Instant keyboard pitch. | **Trim done 2026-12-12:** `maxTrim` 0.66 (measured: the F-16 needs −0.61 at its 399 m/s top speed near the sea, the Iskra −0.55). Mach 1.2 kept (your call, 10 December); keyboard ramp not done.
| **F3** (inverted) | Mouse aim asks for lift toward the ground when you're upside down. | Unloading while inverted changes recovery feel. Playtest. |
| **G1** | High has no anti-aliasing. | **Done 2026-12-11:** SMAA (PlayCanvas's `SmaaEffect`) in High's pass, not TAA, so nothing ghosts at speed; about 0.15 ms of the graphics card's frame. Medium stays on canvas MSAA. For Medium, prefer baked corner darkening over SSAO. |
| **G2** | Ground colour varies only at about 9 m scale. | Add low-frequency (hundreds of metres) colour and roughness variation to the terrain material. Check night sidewalks in the game first. |
| **P3** (heap) | The audit's heap growth across fast travels. | **Re-measured 2026-12-11, no leak:** High, Chromium, the heap after a forced collection at each arrival, 16 trips between Bolinas and Downtown: 345 MB at the start, Downtown 385, 396, 404, 409, 411, 413, 414, 414 MB. It levels off as the caches fill, against the audit's 670 → 1,730 MB without a collection. Freeing FarView's CPU copy is a small Ultra-only win. |
| **M1** (shape) / **M4** | Blocky dinosaur limbs, boxy heroes and people, slab-sided buses. | Fold into the graphics detail plan's remaining animals and dinosaurs pass. Skinned dinosaurs are L. |
| **AI4** | Drivers wait forever behind your stopped, occupied car. | **Done 2026-12-12 (your call: they go round):** stopped in your car, after 10 s behind you any driver goes round on the left once the oncoming lane is clear, unless you're within 25 m of the street's end or a car stands within 20 m ahead of you (`yourCarRules`); passes with more than 0.5 m to spare. [Spec 06](../../specs/06-living-town.md#your-cars).
| **C5** | Desktop defaults to mouse-yoke flying. Busy places stack 4–5 E targets. | **E targets done 2026-12-12:** measured over the 372 fixed E targets on the map, nowhere has 4–5 of mixed kinds (Gardner at most 2, the farm 3; only rows of vehicles reach 4, nearest door wins). Three small spots picked a farther target (autumn bike racks over a glider's door, Wren over Birch, Dale over the scale or stand): the nearer now wins there ([spec 08](../../specs/08-player-and-carjacking.md#what-e-does)). Flying has defaulted to Arcade since 11 December (4ac22989).
| **A4** | Physics imports gameplay values in 4 places (new since the audit: `car.ts → mtb`). `lobby-server.test.ts` sleeps on the wall clock. | Move the four shared rule objects into leaf modules when those files are next touched. **Lobby test, 2026-12-11:** kept on real sockets and the wall clock, but every wait for something to happen polls with room for a busy machine, and fixed sleeps only check that nothing more happens. The rate check is measured against the time it took. A race it hid (the lobby before the "left" chat line) is waited out. 12 runs, six at once, passed. The multiplayer e2e's checks wait up to 30 s (a page drawn in software can go 5 s without answering under load). |

## Dropped

M3, the helicopter wind and cushion claims (F6), the yoke-indicator and chat-bar claims (C5), N5's stale `tracks`, AU1's pre-gain clipping and its pad of 2304, P3's FarView and boxed-array mechanisms, and the stance leak in B6. The reasons are in the table near the top of this page.

## Suggested order of work

1. **P0 batch** (items 1–13). Each is under an hour of code, plus its tests and spec notes. The touch fixes share one e2e test.
2. **P1 story and controls.** It needs your answers on S1 (Esc) and S3a (Santa vs. story).
3. **P1 multiplayer** (N2 hits, N3, N5), with one LAN e2e test.
4. **P1 sound** (AU1 pad, limiter). Re-encode one-shots only, then do an A/B listen in the sound lab.
5. **P1 map:** the validator tests first, then one rebuild for the parks, piers, buried bridges, pits, spire, box edge and Bald Hill rim.
6. **P1 flight HUD and limits, A3, Ultra bloom, model normals.**
7. **P2 performance:** profile first (P1 + A1, then P2), then AI1–AI3 and A2. Traffic and obstacles share code, so these go best one after another, not in parallel sessions.
8. **P2 sound and map polish, then P3 items as you decide them.**

## Decisions (10 December)

- **S1 (Esc in a talk):** ✅ **Esc closes without finishing**, and E again starts the talk over. Done 10 December (`story-ui.ts`, spec 22, e2e `22-story`).
- **S3a (Santa vs. the story):** **Santa's rescue wins in winter.** That's how it already works, so no change. S3b (aircraft hide the story beacon) and S3c (a sighting counted from 500 m up) still stand in P1.
- **S4c:** **the T. rex chases you whatever you're in or on**, and being caught is a real consequence. Also new: **more cars strewn about Mesozoic Mountain** (by the ranger huts and along the main road), so a damaged car can be swapped for another nearby. ✅ Done 10 December: out of a vehicle it closes in 1.5 m/s faster than you go and catches you (picked up and bitten, as when it hunts); a hut or the water calls the burst off. Eight spares: a tour car by each of the five huts with no park vehicle near, and three ranger trucks along Perimeter Road wherever none is within 400 m (spec 45, `chase.test.ts`, `mesozoic.test.ts`, e2e `45-mesozoic-mountain`).
- **T-A1:** **soften the sheer walls a bit.** Also: **rough paved roads** in places. The screenshots show Phoenix Ridge Road's cut bank as a jagged, stepped edge, and the road along Lagunitas Fjord with a blocky stair-stepped wall below it. Folds into T-A2's cross-slope work and the P1 map rebuild.
- **F5 / F7:** sea-level Mach 1.2 is **not too fast**. Keep it.
- **G1:** **hold off** on anti-aliasing until the P2 performance work is done.

## Decisions for you (as first asked)

1. **S1:** should Esc during a story talk skip it (finish the step) or close it without finishing?
2. **S3a:** in winter, should the main story outrank Santa's rescue on the objective line, or should X×2 untrack the rescue?
3. **S4c:** should the T. rex escape also chase you on a bike, on foot or as a superhero?
4. **T-A1:** keep the sheer walls where held roads meet the drowned valleys, or soften them over a 15–25 m band?
5. **F5 / F7:** raise the F-16's trim range, and is sea-level Mach 1.2 too fast for the map?
6. **G1:** worth trying TAA or FXAA on High?
