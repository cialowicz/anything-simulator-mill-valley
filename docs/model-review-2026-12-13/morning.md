# Morning field review · 14 December 2026

[The six checks](field-audit.md#morning-plan) start with the game at `c8894541`, including the completed Fire Season story. The earlier review and its captures retain their own baselines.

## Fire Season

All eight Chromium scenarios in [the mission suite](../../tests/e2e/63-fire-season.spec.ts) passed on that combined build. They include flame and smoke visibility, dropping retardant, rescue, radio dispatch and continuing the story. No mission files changed in this pass.

A second run started Danger Close on High and held the camera on the fire in the hills by Muir Beach. Each view looks at (−1295, 5500) in the horizontal plane, 16 m above the ground. The first three views have one active plume and 21 burning patches. The two draws cover the puffs only.

| View | Camera x, y, z in metres | In-game time | Puffs | Draws |
| --- | --- | --- | ---: | ---: |
| Ground | −1332.03, 182.53, 5398.55 | 1 pm | 652 | 2 |
| Ridge | −1428.73, 279.05, 5133.64 | 1 pm | 654 | 2 |
| Dusk | −1318.32, 198.32, 5436.12 | 7:45 pm | 670 | 2 |
| Storm | Ridge camera | 5 pm | 0 | 0 |
| Fog | Ridge camera | 9 am | 0 | 0 |

The storm puts the fire out and ends the job. The last two views check the terrain, with rain and fog each reaching full strength in turn. Ordinary missions require clear or breezy weather, so these captures cannot establish active-fire visibility in fog. The flight HUD stayed on for these checks.

A separate High check on the candidate aimed from (−1751.38, 65.65, 4956.11) toward (−1295, 155.41, 5500). The ridge rises 66.77 m above the sight line. Toggle both puff batches and compare raw canvas pixels whose summed absolute red and blue differences exceed 40. All 1,387 changed pixels were above the central band, with zero in the 89 × 59 area centered on the hidden fire. Raising the camera by 310 m revealed the fire and changed 692 pixels in that area. Repeated frames with the puffs enabled matched exactly at that threshold. This checks the patch effects, excluding the HUD and separate plume geometry.

## Measurement method

The same performance harness serves isolated production builds with the Mill Valley map (packed map Git blob `ccec4c4a`). Chromium 148.0.7778.96 runs WebGL 2 through ANGLE on Apple M1 Max Metal, with frame limiting off and a 1440 × 900 viewport at device scale 2. Each page warms for eight seconds before a 30-second sample with normal traffic. The fixed camera gallery uses traffic off for reproducible framing. Its draw counts include all passes and cannot be compared directly to the flight timing harness.

| Build | Revision | Scope |
| --- | --- | --- |
| Original | `d89d9af7` | Before the graphics upgrades |
| Pre-audit | `3f00275d` | Before the streetlight, clouds, sky and Low shadow changes |
| Audit | `95b91d52` | Audit plus intervening mission commits |
| Combined | `c8894541` | Completed Fire Season story |
| Candidate | Combined plus the changes below | Water, fern leaves, redwood colors and storefronts |

Timing and memory samples precede one final paint correction. A root shade could be greener than red and receive the foliage displacement. Raising the red endpoint of that gradient by four byte values keeps every trunk vertex fixed. The final camera pairs include the correction. The timing and memory suites were not repeated for that color adjustment.

Use [the comparator](../../scripts/perf-compare.mjs) for three alternating pairs. A baseline spread beyond the preset allowance leaves that metric unverified even if the median change looks favorable. Limits apply separately to p50, p95 and p99. Low, Medium and High allow 6%, Ultra allows 10%, startup and travel allow 10% and memory allows 6% subject to the absolute budgets.

## What changed in the picture

[Start with the water on Low](index.html#morning-low-bay) and use **Next** for the other nine comparisons. Each pair uses the same camera, time and preset. **Before** is the combined game. **After** includes this morning’s four changes.

- **Richardson Bay and Stinson.** The fine dark chevrons on the bay came from sampling wave slopes too far apart. Each direction now fades from full contribution at six pixels per cycle to zero at two. Longer waves and nearby ripples remain. This applies to fragment shading only. The existing foam noise also offsets the soft foam edge by up to 9 cm of water depth. It leaves the depth lookup, opacity cutoff, physical surface and swimming unchanged. The [angled sand edge](index.html#morning-high-shore) remains visible. Inspect the terrain triangles against the interpolated depth map before spending more on water.
- **Muir Woods.** The two faces of a bent fern leaf were triangulated across opposite diagonals. They now share the same arch. Fan widths, tilt and stem-to-tip color vary. [Look back toward the arch](index.html#morning-high-back) for the darker redwood bases. The trunk shape and tree locations are unchanged.
- **Lytton Square.** [Each bay](index.html#morning-high-lamps) varies in brightness and has a dimmer edge. The shader uses the display glass’s existing tint and depth layer. The upper windows keep their original brightness. The shop closing time, porch schedule and pools of light are unchanged. The scene remains bright across the row.
- **Watershed.** [Cooler shaded tiers](index.html#morning-high-hill) and brighter outer branches separate the crowns slightly. This is a modest change compared with the water. Fog, wind, view distances, tree placement and bridge geometry stay fixed. The [view from below](index.html#morning-high-below) still shows long, narrow, evenly spaced piers. Inspect the deck connections and pier bases up close before revising the crossing.

### Motion and geometry

The bank check used 41 views per build and preset. Starting from the [bay camera](field-audit.md), move 2 m east and 3 m north per view, keep the target fixed and roll through a full sine cycle from level to +16°, then −16° and back to level. The clock stays fixed to isolate camera motion. For the watershed, sample the [out-and-back path](../../scripts/perf-stats.ts) every half second from 0 to 20 s.

For a repeatable indication of shimmering, compare consecutive JPEG luminance values in the same central water rectangle, x 47–53% and y 55–59% of the 1200 × 750 frame. Average the absolute change over the rectangle and all 40 steps. This measure includes motion and compression. It describes this patch only.

| Preset | Mean change before, out of 255 | After |
| --- | ---: | ---: |
| Low | 12.64 | 1.69 |
| High | 8.44 | 1.25 |

Each of the ten static views was also recorded on both Low and High. For each view, let scenery finish, hold the simulation at five seconds, then count 12 frames. Draws and submitted triangles matched in all 20 comparisons. For example, the boardwalk on High used 1,197 draws and 3,054,708 triangles, Lytton Square at night used 1,484 and 3,968,017, and Richardson Bay on Low used 642 and 866,793. The shader adds arithmetic, so equal counts alone cannot establish timing.

## Medium memory and travel

Three fresh macOS WebKit pages per build in the order original, candidate, candidate, original, original, candidate. Use [the memory harness](../../scripts/memory-peak.mjs) with `--quality medium --runs 1 --travel Bolinas` on each isolated build. The values are medians from the reported MB and seconds.

| Metric | Original | Candidate | Change | Limit |
| --- | ---: | ---: | ---: | ---: |
| Loading peak | 1,897 MB | 1,909 MB | +0.63% | 2,100 MB and +6% |
| Bolinas peak with graphics | 1,273 MB | 1,293 MB | +1.57% | 2,100 MB and +6% |
| Settled with graphics | 1,249 MB | 1,251 MB | +0.16% | 1,600 MB and +6% |
| Bolinas build | 1.0 s | 1.0 s | 0% at displayed precision | +10% |

Every run stayed within the absolute budgets. The candidate’s settled samples ranged from 1,152 to 1,356 MB, so individual readings are noisy. Graphics memory alone went from 317 to 319 MB before the trip and stayed at 210 MB after it. The runs do not test growth over many consecutive trips on one page or memory pressure on an actual phone.

## Desktop frame times

Both High and Ultra rendered at 2160 × 1350, with a recorded pixel ratio of 1.5. The survey below is the historical first pair per comparison in milliseconds (p50 / p95 / p99). **Discard the flight rows for acceptance.** The launch was unreliable. The downtown scene starts on foot and is unaffected.

| Comparison | Preset and scene | Before | After |
| --- | --- | --- | --- |
| Pre-audit to audit | High flight | 9.9 / 11.7 / 13.5 | 10.0 / 12.5 / 14.2 |
| Original to combined | High flight | 10.0 / 12.0 / 13.5 | 9.9 / 11.8 / 13.2 |
| Original to combined | Ultra street | 24.8 / 28.7 / 30.8 | 24.7 / 29.2 / 31.1 |


### Why the flight runs were repeated

The old scene lifted a parked plane along its local up axis with its wheels aligned to the slope. It never verified the aircraft was still flying. The first audit comparison appeared to pass across three pairs, yet later runs ended in different scenery with about 10,600 or 12,800 mesh instances. Baseline p95 spread reached 102% in the full comparison. A follow-up diagnostic actually ended on foot. Holding the coordinates alone also allowed a plane flagged as grounded.

The corrected harness uses the game’s airborne start at 55 m/s and 80% throttle, level at 300 m above the ground 3 km west of the town start. It checks after warmup and sampling, records the endpoint and refuses to compare flights ending more than 55 m apart, one second at the initial speed. Earlier files without endpoints carry a warning. The fix is confined to the measurement scripts.

For the controlled pass only, supply the following as the value of `--setup` in the normal flight command on each build. It holds the plane still until the timed run and advances the same distance per second of wall time. Keep normal traffic. The live pass omits this override.

```js
(() => {
 const {app,game,world}=window.simulator;
 if(game.mode!=='plane')throw Error('not in plane');
 const p=game.entry('plane').physics,b=p.body;
 const x=world.places.start.x-3000, z=world.places.start.z;
 const y=world.ground(x,z,1e4).y+300;
 let start;
 window.startFlyover=()=>{start=performance.now()};
 const place=()=>{
   const t=start===undefined?0:(performance.now()-start)/1000;
   Object.assign(b.position,{x:x+55*t,y,z});
   Object.assign(b.orientation,{x:0,y:-Math.SQRT1_2,z:0,w:Math.SQRT1_2});
   Object.assign(b.velocity,{x:55,y:0,z:0});
   Object.assign(b.angular,{x:0,y:0,z:0});
 };
 place();app.on('update',place);
})()
```

### Ultra downtown

[Follow-up with the separate depth pass optimized](ultra.md) includes GPU timings, pixel comparisons and three more downtown pairs.

The three-pair comparison of the original and candidate passed the 10% limit in every column. The medians of the three pairwise changes were −0.81% for p50, +1.75% for p95, +0.32% for p99 and −2.22% for startup. Candidate medians were 24.6 / 29.1 / 31.1 ms. One candidate run had a 100.2 ms maximum. It did not repeat in the other two samples. Keep it on the hitch investigation list.

In a separate 12-second candidate diagnostic, 465 valid GPU samples measured 25.54 / 32.18 ms at p50 / p95. CPU rendering was 15.4 / 17.5 ms and simulation was 4.2 / 5.9 ms. These intervals overlap. Submitted geometry reached 19.82 million triangles per frame at the median. Inspect the GPU cost of depth and ambient occlusion alongside geometry in the next pass. The whole-frame timer cannot isolate those passes.

### High flight after the launch fix

Three alternating original/candidate pairs per route. All twelve flights started and ended the timed interval airborne. The largest endpoint separations were 0.80 m on the controlled path and 3.70 m in live flight. Changes are medians of the pairwise ratios, so dividing the displayed medians can give a different result.

| Route | Original median p50 / p95 / p99 | Candidate median p50 / p95 / p99 | Paired change p50 / p95 / p99 | Startup change |
| --- | --- | --- | --- | ---: |
| Controlled | 10.2 / 16.3 / 29.4 ms | 10.2 / 15.1 / 28.7 ms | 0% / −3.59%* / −1.36% | −2.16% |
| Live physics | 10.8 / 19.0 / 30.4 ms | 11.1 / 17.2 / 29.8 ms | +2.78% / −8.95% / −1.32% | −2.56% |

* Controlled p95 remains unverified. The baseline varied from 15.6 to 16.7 ms, a 7.05% spread against a 6% tolerance. All three live frame measures passed. Live median throughput remained above 60 fps, at about 90 fps on the candidate. Both builds still had occasional frames around 80 ms.

A separate 30-second live diagnostic returned 2,551 valid GPU measurements at 7.37 / 8.96 ms p50 / p95. CPU rendering was 5.1 / 6.3 ms, simulation 2.4 / 4.4 ms and scenery updates 0.4 / 4.5 ms. The median submitted geometry was 4.09 million triangles and p95 was 4.70 million. One frame took 82 ms. These measurements justify investigating streaming and frame stalls but do not identify their cause.

## Next checks

1. Use the corrected harness for future flight comparisons. Repeat the isolated audit comparison and controlled p95 on a quiet machine. Log `--hitches` and `--profile` separately from acceptance runs, focusing on the rare stalls in both builds.
2. The verified pairs above measure the cumulative upgrade against `d89d9af7`. Isolate the morning patch against `c8894541` for timing on water-heavy routes and near the boardwalk. Repeat with active fires. Preserve traffic, resolution and view distance.
3. Complete the remaining scene and preset matrix in [spec 62](../../specs/62-models-and-motion.md#comparison-and-release-checklist), especially Low and Medium on physical iPhone and iPad hardware. Desktop Low captures and Medium WebKit footprints cover only part of that work.
4. Check beach mesh steps, the crossing at water level and steep streets with moving shoes and tires. Review continuous motion through the tree detail transition. The half-second watershed samples can miss a one-frame pop.
