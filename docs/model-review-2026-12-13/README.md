# Mill Valley visual review · 13–14 December 2026

[Compare the four geometry experiments](geometry.html) at three levels and five angles. Open a frame to drag the divider between two levels. See [performance and recommendations](geometry.md) for the 1- and 12-model screens.

[Open the local comparison](index.html) for eight pairs of synchronized clips and 103 pairs of stills. Use **Before** and **After** for full views or move the divider across a detail. The page and media work offline and are outside the game build.

[Compare the close dinosaur motion](index.html#close) to the previous pass at `7040cb67`. Both clips render at 800 × 480 and 20 fps in the first paddock, High, clear midday, traffic off. The actors run in place on a slope. Camera distance is about 11 m for the rex, 17 m for the brachiosaur and 7 m for the pteranodon. Check tail reversals and how the planted feet meet the bank, then compare the wrist bend at 7–10 s. The separate [grab comparison](index.html#grip) starts one revision earlier and ends before the release.

[Compare the aircraft blades in motion](index.html#blades). The two ten-second clips use the same fixed camera and scripted shaft angles at 30 fps, with the new sweep disabled on the left and enabled on the right. In the first four seconds the plane powers up and back down. The helicopter then spools up, changes collective at constant rotor speed and coasts down. The views isolate the appearance of the blades in the High renderer. The power changes are compressed for review.

The [14 December close-ups](refinements.md) cover [cars](index.html#craft-sedan), [people and animals](index.html#craft-face), [dinosaurs](index.html#craft-raptor) and the [gorge bridge](index.html#craft-below). These 18 pairs use the same cameras on both builds.

[Inspect the Stinson Beach comparisons](index.html#coast-high-beach), the [shoreline findings](shore.md) and the [Ultra rendering checks](ultra.md).

[Open the ten morning comparisons](index.html#morning-low-bay) or [read the integration and performance results](morning.md). They cover the water, Muir Woods, shop displays and shaded redwoods in the combined game.

[Start with the five evening audit comparisons](index.html#audit-high-lamps) or [read the findings and morning plan](field-audit.md). The evening pass covers streetlight coverage, the overcast sky, the open top of the sky dome and vehicle grounding on Low.

## What changed visibly

| View | Finding | Cost or constraint |
| --- | --- | --- |
| Lytton Square | The strongest change on foot. A step that hung above the path now meets the ground. Narrow storefronts have glass on both sides of the door. | Existing wall batches with at most 19 awning bands per shop. |
| Miller Avenue and the hills | The oak and bay crowns have more variety. Panelled doors and porch edges read best up close. The view from the air changes less. | Same tree populations, cloud lobe counts and shadow passes. |
| Stinson Beach | The foam now breaks into uneven bands over blue-green shallows. The angled steps along the sand are still visible. | Uses the water shader's existing depth and noise inputs. |
| Driver's seat | The steering wheel, hub and spokes are visible below the gauges. A new lining closes the hole under the dashboard. | Ten lining triangles per fitted cabin. Same eye and exterior body geometry. |
| Player and child | The old brows were heavy blocks and some of the eye whites intersected the cheeks. The new eyes follow the face. | Same skinned draw. Player 1,584 → 1,586 triangles. Child sample 1,546 → 1,540. |
| Dinosaurs | A low stalk now leads into an extending lunge. The rex closes its mouth on each bite and keeps feeding. | Raptor 760 → 1,010 triangles. Compy 694 → 684. The rex keeps the previous pass's 1,328. |
| Mammals | Beveled hooves and paws are clearer from a low angle. The retriever's ears hang closer to the head. Shoulders and muzzles remain angular. | Golden retriever 412 → 496. Chestnut 554 → 634. |
| Bay wildlife | See the separated tail lobes, more defined ray rim and seal muzzle. The old seal eyes floated in front of the head. | Shark 141 → 205, ray 20 → 68, seal 152 → 254 up close. Same one mesh per animal. |

High and Ultra use the GPU to move the wings, body and tail of nearby swimmers. Up to six use the close version, each with its own three-bone pose and a shared mesh per species. Entry at 105 projected render pixels and exit below 78 keep the selection stable. Far views and Low and Medium keep the small meshes, including the eye placement fix. Six seals add at most 612 triangles per pass.

## Watershed flyover

[Move the divider across the same slope](index.html#watershed). The four flight views compare `92e7ed73` with the forest pass. The fifth compares **two detail levels in the new build**. All use Chromium on Metal, High at 1200 × 750, clear weather at 12:30 pm, traffic off. Travel to (−7836, −3760), set the camera to the position and target below, then let the terrain and tree chunks settle.

| View | Camera x, y, z (m) | Target x, y, z (m) | Visible tree draws | Tree triangles |
| --- | --- | --- | ---: | ---: |
| Slope | −7850, 170, −3590 | −7900, 190, −3120 | 398 → 399 | 444,370 → 446,818 |
| Bridge | −7800, 190, −3540 | −8170, 185, −3620 | 344 → 344 | 436,834 → 436,834 |
| Overhead | −7700, 490, −3510 | −7500, 110, −3510 | 91 → 91 | 258,126 → 258,126 |
| Ridges | −7850, 470, −3600 | −6200, 180, −3150 | 466 → 467 | 808,258 → 809,410 |

Counts sum the visible `Trees ` chunk meshes and their instanced triangles before the shader's near cut. They exclude separate close trees and additional passes. Wider bounds can keep an extra batch in view. The larger crowns cover more pixels and the vertex shader does more work. Check frame times on a quiet machine before deciding the performance limits pass.

In the 1,200 m square centered on the bridge, the scan and fallback together still place 2,768 trees excluding bushes. For the 1,975 redwoods, compare horizontal center distance with the sum of each pair's crown radii, first using the original radii and then multiplying each by its grove width. The number with at least one overlapping neighbor goes from 1,077 to 1,650. This estimates overlap from above and ignores differences in elevation, crown shape and lean.

I also followed the 41 m redwood at (−7991, −3642) from 151 to 149 m and back. Fine notches changed at 150 m, with the same trunk and overall crown and no missing tree.

The chunk centered at (−7955, −2940) keeps 285 instances as its distance from the camera, measured from the chunk's bounding circle, goes from 330 to 390 to 450 m and back. At 390 m the outward trip retains the usual trees and the return trip retains the distant ones through a ten-second hold. The outlines still change in places. The crown base, height and overall grouping hold together.

[The 5:27 pm flight](index.html#detail-evening) approximates the screenshot near the bridge with the same High settings and a later sun angle. The camera at (−7835, 158, −3550) looks toward (−8260, 170, −3430). Both versions show 405 tree draws and 591,994 tree triangles using the count above.

[Play the approach side by side](index.html#flight). Both 800 × 450 clips use High with traffic off in clear weather at 5:27 pm. They compare the game at `92e7ed73` with the build containing the forest, animal, shore and car changes. The first half passes the bridge. The second turns into the valley. Each clip contains 240 camera positions sampled at 24 Hz from [the benchmark path](../../scripts/perf-stats.ts). These are individual rendered frames assembled for replay. Playback speed says nothing about the computer's frame rate. Water, cloud and streaming updates can occur at slightly different moments.

### Repeat the flyover

Run the same harness on both production builds, pointing `PERF_DIST` at each build directory. Give each run its own output path. For example, for an existing local build in `dist` run

```sh
PERF_DIST=dist npm run perf -- watershed --quality high --seconds 30 --out watershed-high.json
```

The benchmark holds the opening camera still for at least eight seconds and waits for nearby scenery and any enabled far view to finish loading. It flies the ten-second path, retraces it and repeats. It uses the benchmark's normal traffic and display settings. Use `--diagnostics` in a separate run to count geometry. Use `--clip` to replay the approach after timing. Keep this route separate from the `forest` walk in Muir Woods and the `flight` scene.

### Fixed slope across presets

The following counts cover the entire frame, including extra passes. They use the Slope camera above at 12:30 pm, traffic off, WebGL 2 on an M1 Max in Chromium at 1200 × 750 and 1×. Compare `92e7ed73` with `c89989b4`. Wait at least eight seconds, check for zero queued work and a complete far view if enabled, allow another 1.5 seconds and collect 30 frames per build and preset. Count each submitted draw and use [the benchmark's primitive counter](../../scripts/perf-stats.ts) to include instances.

| Preset | Median draws | Median triangles | Change | p95 triangles | Change |
| --- | ---: | ---: | ---: | ---: | ---: |
| Low | 173 → 173 | 494,988 → 495,090 | +0.02% | 494,988 → 495,090 | +0.02% |
| Medium | 350 → 351 | 866,113 → 868,845 | +0.32% | 866,113 → 868,845 | +0.32% |
| High | 1,060 → 1,075 | 1,786,995 → 1,816,253 | +1.64% | 1,786,995 → 1,816,289 | +1.64% |
| Ultra | 3,805 → 3,797 | 9,935,316 → 9,966,598 | +0.31% | 9,935,316 → 9,966,598 | +0.31% |

These are single samples with the simulation running. The camera matches, but moving objects may differ. An earlier sample taken before checking the load queues showed *fewer* triangles on Ultra. Discard that result. Even with the queues empty, these counts do not measure frame time, memory or overdraw.

For a separate High check, set the application time scale to zero before pressing Play in each build, then repeat with the same fixed camera and group submissions by mesh. Draws went from 913 to 917. All four additional draws were tree batches across the frame, with 31,488 additional triangles. The wider crowns expand the boxes used to decide which trees are visible. Vehicle bodies, tires and parked cars together added 280 triangles and no draws. All other groups matched. This comparison isolates the cost at simulation time zero. It cannot account for every difference seen with the simulation running.

## Animal profiles

[Compare the retriever, horse, fawn and mountain lion](index.html#detail-golden). These pairs use the gallery at `7ce60e3c` and the same cameras after the anatomy changes. All twelve moving parts and their joint locations are shared with the previous version. The four models gain 38–202 triangles each. The changes apply at all graphics levels. Watch the busiest animal scenes in the next device comparison.

## Waterline

[Compare Stinson Beach](index.html#detail-tide) before and after the water shader change. The High cameras look from (−8451, 14, 941) toward (−8494, 0, 968) and from (−8464, 88, 953) toward (−8434, 0, 993). Both pin the wave clock at 16 seconds in clear daylight. Check foam against the shoreline rather than individual wave crests, which also respond to the weather simulation. The stepped terrain remains visible. One 5 m cell beside the camera rises from −1.26 m to +0.71 m. Smoothing that elevation changes the swimming and walking surface.

## Rear views

[Compare the sedan, pickup and Maluch](index.html#detail-rear-sedan) with their silhouettes at `7ce60e3c`. The sedan bumper used to cover its plate. The pickup plate hung below the bed, and the Maluch side stripe continued into the air behind its wheel. Each plate now sits on the painted body. The marks on the plate suggest lettering at driving distance.

| Model | Body triangles | Triangles per wheel |
| --- | ---: | ---: |
| Sedan | 1,474 → 1,524 | 280 → 284 |
| Pickup | 1,596 → 1,654 | 284 → 288 |
| Maluch | 1,600 → 1,626 | 280 → 284 |

Spoked wheels use the same mesh on all four mounts. Reshaping the tire and recessing the center adds four triangles per wheel. No extra mesh or animated part is needed. The browser checks cover wheel rotation at speed, mesh sharing and brake lights.

## Light and materials

[Compare the street](index.html#detail-light-lane) at noon, early evening and night. The reference is `516bd42d`. The camera looks from (−15.68, 22.27, 67.62) toward (−18.68, 21.37, 56.62) in clear weather, High, traffic off, 1200 × 750. The sky provides cooler fill, with a little more ambient light after dark. Gloss separates vehicle paint from matte surfaces. The glass picks up a brighter sky tint as its reflected view crosses the horizon. This approximation uses the existing normal and view direction, with no reflection capture. Bright paint rolls off before snow is applied. High and Ultra tighten ambient occlusion from a 0.90 m radius to 0.65 m, keeping eight samples at half resolution.

The five sampled views kept the same draw counts, including 1,769 at midday, 2,014 in the evening and 1,565 at night. The shader adds arithmetic on detailed buildings and vehicles. The cost still needs paired timing. The clear-weather comparison excludes the concurrent fog work.

## Civilian exteriors

[Compare six vehicles](index.html#detail-exterior-bus) in the gallery with the same lighting and camera on both sides. The left models come from 516bd42d. The triangle totals include the moving pieces in the default assembly. Each model keeps its draw count.

| Vehicle | Before | After |
| --- | ---: | ---: |
| City bus | 1,808 | 1,804 |
| MD 500 | 1,132 | 1,188 |
| Runabout | 1,008 | 1,070 |
| Cub / Beaver | 1,058 / 1,150 | 1,058 / 1,150 |
| Sport bike | 1,512 | 1,650 |
| Road / mountain / BMX | 1,428 / 1,340 / 1,284 | 1,300 / 1,212 / 1,156 |

## Clothing and motion

[See the outfits](index.html#detail-outfit-front) or [play both poses](index.html#people). The fixed views use the same mid-stride pose and lighting on both sides. From left to right the runner, jacket, child and player use 1,586, 1,666, 1,614 and 1,586 triangles. The jacket saves twelve triangles and the hoodie adds eight. The other two counts stay the same.

The ten-second comparison renders the player and a Dipsea runner with the game’s animator at 120 Hz, sampled at 24 fps. It isolates joint motion by holding each model in place, including during the turn. Watch the player from the side at 2.2 seconds as the walk becomes a run, then at 3.8 seconds as both stop. At 4.8 seconds the shoulders follow the gaze. The left side uses the clothing and animation code from 934ad354. This is a pose comparison. Use the live movement checks for ground travel and camera behavior.

### Combined street check

For all three passes together, compare the same clear street from the lighting review against `516bd42d`. Use 12:30 pm, 7:12 pm and 11 pm in that order. After setting each clock and camera, advance 12 rendered frames, freeze simulation time, allow five more frames and sample 12 consecutive frames. On Ultra finish the far map first as in the graphics browser test (6 road regions, 96 building groups and 24 tree groups). Waiting a fixed number of milliseconds sometimes captured the preceding light under load.

| Quality | Draws in both builds, noon / evening / night | Change in submitted triangles, noon / evening / night |
| --- | ---: | ---: |
| Low | 371 / 392 / 451 | −346 / −346 / −346 |
| Medium | 749 / 891 / 728 | −870 / −814 / −346 |
| High | 1,769 / 2,014 / 1,565 | −1,162 / −1,050 / −346 |
| Ultra | 5,337 / 5,892 / 5,629 | −1,508 / −1,396 / −692 |

The counts include all passes, using the device draw count and triangle primitives multiplied by instance count. Each sample was stable across its 12 frames. This is a local scene check with traffic off, before the separate fog changes. It cannot measure shader cost or certify the frame-time limits.

## Faces and hair

[Compare adult and child portraits](index.html#detail-face-portrait) at the same head angle and light against 422e6025. Open rims keep the gaze visible without transparency. The beard now wraps around the mouth. Redundant clamped curl vertices are gone and the short crown has a side part. The six figures use 1,562–1,696 triangles in one body draw. The largest increase is 26 triangles.

## Traffic suspension and exterior motion

[Compare three traffic cars](index.html#detail-suspension-sedan) on level pavement. The gallery applies 0.07 radians of roll, −0.035 of pitch and 0.28 of steer at the same wheel rotation. The left image reproduces the earlier rigid root transform. The right uses the traffic renderer and its fender limits. The vertical difference between the highest and lowest wheel centers falls from 20.7 cm on the sedan, 14.5 cm on the Maluch and 20.5 cm on the pickup to below 0.01 mm on all three. The player's own sprung wheels still use the physics struts. No new meshes, joints or draws.

## Spray, dust and powder

[Replay the pickup](index.html#tires) at 24 fps, 800 × 450. Both clips use the same fixed gallery, scripted steering and body angles, wheel spin and particle inputs. The first five seconds alternate turns under braking. From the rear, mist stops at 6.75 seconds and powder starts at 7.5. The two poses isolate the traffic rig and the player vehicle effects respectively. The pickup stays in place and the trails move back relative to it.

[Compare the three trails](index.html#detail-effects-snow) at 960 × 600. These gallery poses feed the old and new renderers identical seeded particles at successive ages behind a stationary pickup. The plain floor makes the edges easy to see. The in-game checks cover wet tires and a moving bowrider.

## Crowns, clouds and hills

[Compare the eucalyptus](index.html#detail-land-gum) in the close gallery at 960 × 600. All four variants keep the same trunks and crown bounds. The change is strongest on the first and third trees. In the [summit view](index.html#detail-land-summit), the change is deliberately subtle. The green and gold areas follow the same field used to shade the forest. The terrain mesh samples it once at each eligible vertex, with no additional geometry.

[Compare the clouds](index.html#detail-land-bank) from (−1945, 1315, −3250) toward (−1945, 1490, −4391). The summit camera looks from (−4655, 980, −2050) toward (−4265, 700, −1770). Both comparisons use production builds before and after the landscape changes, High, 1200 × 750, clear daylight, traffic off, without the concurrent fog work. Cloud drift can differ slightly. The bank view recorded 191 device draws in both builds, with 616,294 triangles before and 612,794 after. All 12 sampled frames agreed. Other views continued streaming scenery, so their totals are excluded. This checks geometry and submissions only.

[Inspect the wet sand](index.html#detail-land-sand) using the low Stinson Beach camera and wave time from the waterline comparison above. This pair isolates the last terrain color change. The map drops from 0.6 m above sea level to about 1.3 m below it in one five-metre step at the surf. Darkening damp sand reduces contrast. Straight edges remain because the rendered triangles still follow the walkable surface. Both views used 397 device draws and 1,109,150 triangles.

## Civilian aircraft and boats

[Inspect the wing and cruiser](index.html#detail-fleet-wing) against b6b41f77 at 920 × 575. The Cessna body goes from 534 to 582 triangles and the cruiser from 704 to 896. The new details use the existing body meshes. The wing paint follows the airfoil and the flybridge rails now meet the deck. The first glass treatment was too pale for the cruiser’s rear reference, so the panes keep a darker tint.

## Street and animal motion

[Play the comparison](index.html#actors) at normal speed or scrub frame by frame. Both 800 × 450, 24 fps clips use the gallery, scripted states and the real actor code. The figures stay centered for comparison. The previous animation and building code is from b6b41f77. The background stays fixed. Check the speaker’s gaze, then the seated retriever at 2.5 s, galloping horse at 4.5 s, stalking raptor at 6 s and chasing rex at 7.5 s. Watch the neck lead the running roar and recover by 9 s. The clip is silent. The live escape test checks the opened jaw, roar, footsteps and camera shake separately.

[Check the storefront](index.html#detail-street-canopy) at 1152 × 720. These are generated facades on a level gallery floor, seen from an angle to show the end panels. The production checks cover nearby building batches and the transition to distant geometry.

## Desktop street measurements

For the six changes from civilian vehicles through predator motion, we compared production builds from `b6b41f77` and that same revision with this batch applied. This isolates the changes from concurrent weather work. Each row is **one pair** on an M1 Max with Chromium 148, WebGL 2 and ANGLE Metal, after at least 8 seconds of warmup and 30 seconds of street sampling per build. Low rendered at 1800 × 1125 and the others at 2160 × 1350. Medium and Ultra ran the candidate first. All values run from baseline to candidate.

| Preset | Median frame (ms) | Change | p95 (ms) | p99 (ms) | Median draws | Ready (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Low | 6.5 → 6.6 | +1.5% | 8.0 → 8.0 | 8.6 → 8.5 | 839 → 838 | 12.00 → 11.77 |
| Medium | 9.0 → 8.6 | −4.4% | 10.6 → 10.2 | 11.4 → 10.8 | 1,379 → 1,363 | 12.64 → 13.01 |
| High | 13.7 → 12.7 | −7.3% | 15.3 → 14.5 | 16.4 → 15.3 | 3,058 → 3,045 | 15.27 → 16.21 |
| Ultra | 30.4 → 29.3 | −3.6% | 45.9 → 32.5 | 50.0 → 45.8 | 7,428 → 7,379 | 21.08 → 19.97 |

All three frame percentiles stayed within the preset limits in these samples. Machine load varied, particularly on Ultra. The scene census counted 10–38 more shadow-casting parts, all in animals, people or traffic. In a second High check we froze the same clear street view at 1200 × 750 with traffic off. Over 12 frames per build, submissions held at 1,766 per frame and triangles rose from 4,569,311 to 4,580,807 (+0.25%). The frozen view recorded no shadow updates, so it checks submission counts between updates only.

**Cloud shadows.** The CPU retains the nearest 16 projected ellipses in reusable storage. The fragment shader takes the smallest normalized squared distance and applies the same falloff once. Unused entries no longer shade the map origin. Selection agreed with the old sort at 500 camera positions for each cloud count. In a Node 24 microbenchmark with two warmups and ten alternating sets of 3,000 calls, median time per selection fell from 6.65 to 2.17 µs for 60 clouds and from 52.71 to 5.54 µs for 350. This isolates CPU selection only. The frame samples include all changes together.

**Memory.** A single Chromium Medium JavaScript heap reading rose from 657 to 761 MB. Heap snapshots vary with garbage collection and exclude graphics. The separate Medium WebKit check on macOS used three pairs of fresh loads with the iPhone 15 Pro viewport and fast travel to Bolinas. Median loading peak went from 1,900 to 1,891 MB, travel peak including graphics from 1,310 to 1,258 MB and settled memory including graphics from 1,257 to 1,224 MB. All stayed under the absolute and relative limits. The first candidate settled at 1,438 MB, the next two at 1,204 and 1,224 MB. Median travel build time was 1.1 → 1.2 s at the harness’s 0.1 s precision, too coarse to certify a 10% margin.

The [release checks](../../specs/62-models-and-motion.md#performance-and-release-checks) still require repeated runs across scenes, a comparison against the full upgrade baseline and physical mobile testing.

## What was checked

- For this batch, production Chromium checks covered wing and flap geometry, two forests, building detail, people, dog motion, the leash, cloud shadows, valley fog and the live escape chase. Checked all 61 still pairs and five video pairs in the offline viewer, including pause, half speed, scrubbing and a 360 px viewport.
- The combined portrait, suspension, effects and landscape build passed 14 production Chromium checks. These cover character persistence and skinning, wheel motion, motorcycle lean, traffic braking, the sailboat, wet roads, bowrider spray, swimming at Stinson, tree detail, the watershed flight and cloud behavior in daylight and storms. At that point the offline review played, scrubbed and changed speed on all four pairs of clips, loaded all 58 still pairs and fit at 360 pixels wide. Machine load ruled out a reliable frame-time comparison.

- The original 17 stills compare the state at `12abd1e6` with the corresponding change in each batch. Town captures used Chromium on Metal, High, 1200 × 750, a fixed clear noon, traffic off. Camera poses match. Small differences in wave and cloud timing are possible. The 920 × 575 gallery uses fixed lighting and the same framing rules on each side. The three cabin views look down 27°. The sea animals are shown at rest above the gallery floor.
- The 640 × 360 clips render the original and revised pose functions at 24 frames per second. The raptor stalks for two seconds, lunges for half a second and runs until the cut at five seconds. The rex runs for two seconds and feeds for three. Scripted bite times are 6.1, 7.3 and 8.5 seconds. The camera follows the body in place. These silent clips isolate pose differences. They cannot establish foot slip relative to moving terrain, network latency or sound alignment.
- The production Chromium checks covered nearby buildings, a skinned player, storm and bay water, regular shark and ray models, Old Mill Park, entering and exiting a car, rex motion with three injected bites, close wildlife with 11 animals, image and model downloads, and airfield lighting by day and night. All ten passed. The High development build also rendered on WebGL 2 without shader validation warnings. The offline viewer loaded all image pairs and all four ten-second clips, including half-speed playback, scrubbing and a 360-pixel layout.
- The [unit checks](../../tests/unit/dinosaur-actions.test.ts) sample supporting feet directly from the leg mesh for eleven combinations of species, state and speed at 30, 60 and 120 Hz. [Cabin checks](../../tests/unit/seat-view.test.ts) sample 250 downward directions per car in the Maluch, sedan and pickup. [Eye checks](../../tests/unit/models.test.ts) cover cheek intersection. [Wildlife checks](../../tests/unit/close-wildlife.test.ts) cover mesh weights, symmetry, budgets and distance thresholds.

## Rendering work

These earlier counts came from a shared machine under heavy load. **Performance acceptance is pending.** No time or memory allowance has been credited to the changes.

| Scope | Before | After |
| --- | ---: | ---: |
| Body triangles in 311 detailed buildings near Lytton Square | 67,083 | 70,385 |
| Of those, the 30 commercial buildings | 6,915 | 7,985 |
| All generated night lighting geometry for those 311 buildings | 53,954 | 54,422 |
| Tree transforms in the High street capture | 111,326 | 111,326 |
| Tree draw groups loaded | 1,331 | 1,331 |
| Tree groups marked visible in that frame | 422 | 404 |

The building count includes all parcels whose bounding-box centers lie within 300 m of map position (−9.1, 10). It uses each building's real index, nearest street within 60 m and the terrain at the entrance. It includes hidden surfaces and buildings behind the camera. Night totals include windows, lamps, pools and spill at all brightness levels. The per-frame triangle allowance requires a separate measurement.

In the initial Ultra street diagnostic, the full scene submitted 7,448 median draws and 19.26 million triangles. Disabling ambient occlusion **and its depth pass** gave 4,272 draws and 10.57 million triangles. Disabling sun shadows alone gave 6,451 and 17.83 million. These experiments include overlapping work. Both effects remain enabled. WebGL 2 stays the default. See the [earlier renderer experiments](../model-review-2026-12-12/rendering.md) for the WebGPU shader failures.

## Before release

1. Use [the paired procedure](../../specs/62-models-and-motion.md#performance-and-release-checks) on a quiet system. Compare with `12abd1e6` for this pass and `d89d9af7` for the full upgrade. Check the actual device, render resolution and preset. Keep timing and instrumented runs separate.
2. Check p50, p95 and p99 frame times by scene. The limits are 6% for Low, Medium and High and 10% for Ultra. Check memory, startup, travel, draws and triangles separately. Repeat on physical touch devices.
3. Test live host and guest bites with audio and movement over slopes. Look for silhouette changes during slow swims through the detail boundary. Check the town at night and in bad weather. Review beach edges, more vehicle exteriors, outfits and distant landmarks before closing the [remaining checklist](../../specs/62-models-and-motion.md#work-plan).
