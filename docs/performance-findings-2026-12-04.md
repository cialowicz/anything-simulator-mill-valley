# Graphics performance findings, 4 December 2026

High and Ultra are held back by the processor, not the graphics card: High sends 4,600–6,400 draw calls a frame against 1,500–1,900 on Medium. The graphics card takes 13–15 ms a frame on High and 17–19 ms on Ultra, so a 60 fps frame (16.7 ms) is tight but reachable. The browser's main thread, however, was busy for the whole frame in every High and Ultra view measured. Medium, the level the iPads use, is in decent shape at about 6 ms on the graphics card.

Five changes account for most of the waste:

- **A second full draw of the scene.** Ambient occlusion with 4× edge smoothing makes PlayCanvas redraw every solid object in a depth prepass: 2,300–3,300 extra draws and 3–5 ms of processor time.
- **Bloom by day.** Daytime bloom is almost invisible (intensity 0.012) yet costs 2–3 ms on the graphics card.
- **The ground.** One draw per 320 m chunk gives 1,700–3,800 draws, and all ~5,950 chunks are checked for visibility every frame.
- **Trees.** About 10 draws per chunk, 1,300–1,450 in all.
- **Vehicles and traffic.** Every parked vehicle on the map is a full, shadow-casting vehicle updated every frame (800–1,750 draws). Traffic simulation takes about 18% of the main thread.

The quick wins (daytime bloom, the chunk loop, the prepass) should take High from about 6,000 draws to about 3,500 and save 2–3 ms on the graphics card.

## How it was measured

The numbers come from a headed Chromium window using the Mac's real graphics card (ANGLE on Metal, frame-rate limit and vsync off), with the working tree as of commit `4ef034a` plus uncommitted changes.

- **Resolution.** 1440×900 window at device scale 2, capped by the game's pixel ratio of 1.5: a 2160×1350 backbuffer, what High draws on a Retina laptop.
- **Build.** The game was built against PlayCanvas 2.24.2's profiler build (`node_modules/playcanvas/build/playcanvas.prf/src/index.js` aliased for `playcanvas`), unminified, so `app.stats.frame` reports cull, render and shadow times.
- **Graphics card time.** PlayCanvas's GPU profiler, `gpuProfiler.frameTime`, which uses the WebGL timer query. It times the whole frame only, so costs were split by switching features off one at a time (hiding mesh instances by entity name, or changing the sun light and the `CameraFrame` live).
- **Views.** Noon, clear weather, camera held still: *street* (eye height at the spawn point, looking down the longest open line), *overlook* (120 m above ground, 700 m out, looking at the spawn point) and *air* (800 m up, looking 4.5 km ahead).
- **Sampling.** 9 s to let the world stream in, then 4 s per baseline and 2.5 s per switched-off feature; medians reported.
- **Processor profile.** A 6 s Chrome DevTools CPU profile of the High street and overlook views.

**Caveats.** Other sessions kept the machine heavily loaded (load average 24–72 on 10 cores), so processor times are inflated, perhaps 1.5–2×, and frame rates are lower than on a quiet machine. Graphics card times vary by about ±1 ms between repeats. Draw-call counts are not affected by load.

## Baseline by level and view

High triples Medium's draw calls and more than doubles its graphics card time; Ultra adds another 1,000–2,400 draws and 2–4 ms.

| Level | View | Draw calls | Shadow draws | Graphics card (ms) | Processor: sending draws (ms) | Processor: visibility checks (ms) | Frame rate under load (fps) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Medium | Street | 1,886 | 203 | 5.5 | 6.4 | 2.1 | 70 |
| Medium | Overlook | 1,580 | 82 | 6.5 | 6.3 | 2.2 | 72 |
| Medium | Air | 1,463 | 93 | 6.2 | 5.9 | 2.1 | 75 |
| High | Street | 6,384 | 938 | 14.9 | 16.6 | 4.4 | 35 |
| High | Overlook | 5,217 | 564 | 14.7 | 14.5 | 4.4 | 37 |
| High | Air | 4,599 | 216 | 14.5 | 13.7 | 4.0 | 39 |
| Ultra | Street | 7,397 | 724 | 18.8 | 19.2 | 4.3 | 30 |
| Ultra | Overlook | 7,597 | 600 | 17.2 | 18.5 | 4.1 | 27 |
| Ultra | Air | 5,289 | 293 | 17.0 | 16.5 | 4.3 | 34 |

A first High street run gave 5,937 draws and 12.8 ms; traffic around the camera moves the count by a few hundred between runs. The game's own update (simulation, actors, animation) took a further 11–12 ms a frame on High and 7 ms on Medium under the same load.

## Findings, biggest first

Draw calls removed by switching each source off, High, street view (6,384 draws in all). The sources overlap: switching off the ground also removes its prepass copies, so they don't add up to the total. For scale, Medium's whole frame is 1,886 draws.

| Source | Draw calls removed |
| --- | --- |
| Depth prepass (ambient occlusion + 4× MSAA) | 2,674 |
| Vehicles and people | 1,747 |
| Ground chunks | 1,698 |
| Trees | 1,305 |
| Sun shadows | 943 |
| Distant simple buildings | 447 |
| Roads and props | 406 |
| Parked cars | 221 |
| Street furniture | 199 |
| Detailed homes | 135 |

### 1. Ambient occlusion with 4× smoothing forces a full depth prepass ✅

On High and Ultra, PlayCanvas draws every solid object twice. Its post-processing setup (`CameraFrame`) can't read the scene's own depth when `rendering.samples > 1`, so ambient occlusion falls back to a separate prepass (`sceneTexturesUnsupportedReason` in PlayCanvas). Switching off either ambient occlusion or the 4× smoothing removed 2,300–3,300 draws and 3–5 ms of processor time in every view; the graphics card saved 0–1.5 ms.

- Options: drop 4× MSAA and use a cheaper edge-smoothing pass (CameraFrame has TAA), keeping ambient occlusion from the scene depth; or keep MSAA and move ambient occlusion to Ultra. Both need a look by eye.
- Code: `src/engine/post.ts` (`samples`, `ssao.type`), `src/gameplay/graphics.ts` (`postFor`).

*Done 2026-12-04:* 2× multisampling turned out no cheaper where it matters: it keeps the prepass (about 5,900 draws on High, as with 4×) and saved only 0.2–0.6 ms of graphics card time. High now draws with no multisampling (about 2,400 fewer draws, 4 ms less processor time); Ultra keeps 4×.

### 2. Bloom costs 2–3 ms of graphics card time even by day ✅

Setting bloom to zero saved 1.6–3.9 ms on the graphics card across all six High and Ultra views. Daytime bloom is 0.012 (night 0.04), almost invisible, but the 7-level blur chain runs at full resolution regardless. Turning bloom off while `night` is near 0, or blurring fewer levels, is a small change in `PostEffects.update`; check that the sun's glints still read.

*Done 2026-12-04:* bloom is off on every level but Ultra, which keeps it, stronger at night (at 0 the pass skips it). Ultra also builds the town 1.5 times as far out as High: twice as far measured 34 ms of graphics card time and 3.2 GB of its memory over the town, 1.5 times 17 ms and 2.1 GB (from 16 ms and 1.5 GB).

### 3. The ground is one draw per 320 m chunk

The map is ~5,950 chunks of 64×64 cells. Every chunk keeps a terrain entity, even far ones at 40 m detail, and each visible one is its own draw. Hiding the ground removed 1,700–3,800 draws and 4–8 ms of processor time; Ultra's overlook is the worst case. Merging far chunks into larger tiles (say 4×4 chunks at the coarsest detail) would cut most of these. This is the largest processor saving, but also the most work: seams between tile sizes and the far view's per-chunk ground material need care (`src/engine/world-render.ts`, `setTerrain`).

### 4. Trees are about 10 draws per chunk

Each chunk draws one instanced batch per tree kind and variant (`kind|variant % 2`, `treeInstances`). Hiding trees removed 1,300–1,450 draws and saved 0.3–4 ms on the graphics card, the most on Ultra. Grouping distant trees into larger blocks, as Ultra's far view already does, or dropping the variant split for far trees, would cut both.

### 5. Every parked vehicle on the map is a full vehicle

Each entry in `game.vehicles` gets a `PlayerVehicleActor`: airfield planes, boats, the military base and woken parked cars. Each is several entities, updates every frame with no distance limit (`game.ts:950-953`), allocates quaternions per wheel (`actors.ts:622-709`) and casts shadows. Vehicles and people together were 800–1,750 draws. Switching shadows off cut the visibility check from 4.4 to 2.7 ms, mostly shadow-caster culling over these. Disabling vehicle actors beyond a few hundred metres, and merging parts of parked ones, would help.

### 6. Traffic simulation takes about 18% of the main thread

`Traffic.step` was 17.7% of the main thread including what it calls, the largest piece of the game's own code; `drive()` alone was 12.4%. Each car checks every possible obstacle (people, animals, vehicle circles) every physics step, and the step builds new arrays, objects and a parked-car key string each time (`src/gameplay/traffic.ts:1764-1909`). A spatial grid for obstacles and reused arrays would fix it.

### 7. The chunk-streaming loop visits every chunk twice a frame ✅

`WorldRenderer.update` walks all ~5,950 chunks twice per frame, once to set the ground material and once to stream detail (`world-render.ts:370`, `:376`): 3.6–4.2% of the main thread, about 1 ms. Visiting only chunks within the largest view radius, and setting the ground material only when the far view changes, is an easy fix.

*Done 2026-12-04:* each frame looks only at the chunks within reach of anything that changes with distance (533 on High instead of 5,952), plus any left outside it still holding detail until they let go; the far view's ground is refitted to every chunk only when it changes (`ChunkOrder`, `WorldRenderer.update`).

### Smaller items

- Each wild animal is 12 separate shadow-casting pieces (`src/engine/animals.ts:47-55`), and animals are rebuilt every time they cross the range line.
- Smoke creates and destroys an entity for every puff (`actors.ts:807-839`).
- Skid marks rebuild their whole mesh up to 10 times a second (`src/engine/surface-effects.ts:371-401`).
- Low's ground-shadow caster lists are built every frame on every level (`game.ts:1127-1150`).
- Ultra's far view costs 2–3 ms of graphics card time at street level; acceptable for an opt-in level.

## Recommended order

Start with the three small changes, which together should take High from about 6,000 draws to about 3,500 and save 2–3 ms on the graphics card; then merge the ground, the biggest structural saving.

| Order | Change | Expected saving (High) | Effort | Needs a visual check |
| --- | --- | --- | --- | --- |
| 1 | Bloom off by day, or fewer blur levels | 2–3 ms graphics card | Small | Yes: sun glints |
| 2 | Chunk loop visits only chunks in range | ~1 ms processor | Small | No |
| 3 | Remove the depth prepass: TAA instead of 4× MSAA, or ambient occlusion on Ultra only | 2,300–3,300 draws, 3–5 ms processor | Small to medium | Yes: edges, shimmer |
| 4 | Merge far ground chunks into larger tiles | 1,500–3,000 draws, 4–8 ms processor | Large | Yes: seams |
| 5 | Distance-limit fleet vehicle actors; stop far ones casting shadows | Up to ~1,500 draws, ~1.5 ms visibility checks | Medium | No |
| 6 | Spatial grid and reused arrays in traffic | Most of traffic's ~18% of the main thread | Medium | No |
| 7 | Larger blocks or no variant split for far trees | ~1,000 draws, 0.3–4 ms graphics card | Medium | Yes: tree variety |

Savings overlap and were measured on a loaded machine, so each change needs its own before-and-after run with the same method. Items 4, 6 and 2 also help Medium, and so the iPads.

## Appendix: raw measurements

### Main-thread profile, High overlook

The main thread had no idle time in the 6.7 s profile. Shares include everything each function calls.

| Function | Share of main thread |
| --- | --- |
| PlayCanvas rendering (`AppBase.render`) | 46.3% |
| Game frame handler (`frame`, `game.ts`) | 39.0% |
| Simulation step (`Simulation.step`) | 22.9% |
| Traffic step (`Traffic.step`) | 17.7% |
| Traffic `drive()` | 12.4% |
| `WorldRenderer.update` (chunk loop) | 3.6% |
| `collideVehicles` | 0.4% |

In the High street profile, by own time: WebGL calls 11.1%, scene graph transforms 4.5%, mesh instances 4.4%, frustum culling 4.4%, forward renderer 3.8%, shadow renderer 2.8%, garbage collection 2.0%.

### Switching features off, street view

Each row is one feature switched off for 2.5 s, everything else as normal.

| Switched off | High: graphics card (ms) | High: draws | High: sending draws (ms) | High: visibility (ms) | Ultra: graphics card (ms) | Ultra: draws |
| --- | --- | --- | --- | --- | --- | --- |
| Nothing (baseline) | 14.9 | 6,384 | 16.6 | 4.4 | 18.8 | 7,397 |
| Whole post-processing pass | 10.4 | 3,669 | 11.9 | 4.3 | 14.3 | 4,047 |
| Ambient occlusion | 14.0 | 3,710 | 12.3 | 4.5 | 16.5 | 4,068 |
| 4× smoothing (MSAA) | 12.3 | 3,689 | 12.4 | 4.5 | 17.9 | 4,072 |
| Bloom | 11.1 | 6,368 | 17.5 | 4.8 | 16.1 | 7,333 |
| Sun shadows | 13.6 | 5,441 | 14.4 | 2.8 | 17.7 | 6,640 |
| Ground | 11.9 | 4,686 | 12.5 | 3.8 | 18.7 | 5,014 |
| Trees | 12.5 | 5,079 | 14.1 | 3.5 | 14.9 | 5,986 |
| Vehicles and people | 13.2 | 4,637 | 13.5 | 3.3 | 19.2 | 5,484 |
| Roads and props | 13.2 | 5,978 | 15.6 | 4.5 | 16.3 | 6,986 |
| Distant simple buildings | 13.7 | 5,937 | 15.6 | 4.4 | 16.5 | 6,775 |
| Ultra far view | — | — | — | — | 15.6 | 7,299 |

Graphics card times repeat within about ±1 ms, so single differences under 1 ms are noise.
