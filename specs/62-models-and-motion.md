# 62 · Visual quality, models and animation

**14 December 2026 · Approved and in progress.** [Town and wildlife comparison](../docs/model-review-2026-12-13/index.html) · [Visual comparisons](../docs/model-review-2026-12-12/comparison/index.html) · [Measurements and decisions](../docs/model-review-2026-12-12/rendering.md) · [Work completed](#review-log)

The findings below describe the original models. The first pass covers the rex, redwoods, eucalyptus and three props. WebGL 2 remains the default. The WebGPU and skinned rex experiments remain isolated. Nearby bay wildlife on High and Ultra uses skinning in the game. Unchecked items include partial work where further acceptance checks remain.

## Goal

Make Mill Valley look as good as possible during play, from a dog's face at arm's length to the forest and bay from the air. Keep the distinctive low-poly style, responsive controls and current performance on each supported graphics level. **Choose the best-looking version that passes the performance checks.** Where two versions look equally good at gameplay distance, keep the cheaper one.

The town should feel like one place. Use warm sunlit walls against cool shade, deep green canyons against dry hills, and blue-grey distance across the bay. Let hard edges define a roof, a car's shoulder or a brow. Use softer changes in light across skin, muscles, leaves and rounded panels. Keep the procedural geometry, vertex colors and shared materials in [spec 07](07-low-poly-look.md). Preserve legible silhouettes in fog, rain and darkness.

Two scenes set the standard for the first comparison. **Miller Avenue** should look richer even when the player is standing still. **A T. rex approaching at ground level** should look imposing in a still frame and feel heavy and threatening in motion. Review each both ways. A win in one scene cannot excuse a slowdown or loss of clarity elsewhere.

### How to decide whether a change looks better

- **Inputs.** Record the build, map revision, device, quality level, viewport, pixel ratio, seed, time, weather, camera path, model variants and animation times. Replay identical inputs with the baseline and candidate. Include normal first- and third-person cameras where available.
- **Outputs.** Save paired full-resolution stills and 10–20 second clips at normal speed, plus frame-time, memory and rendering results. Label the location, distance, intended improvement and any drawbacks. Use the gallery and slow motion to diagnose defects. Judge the result at the size and speed players see.
- **Visual acceptance.** Compare the two versions in shuffled order at native size. Record a preference or tie for shape and identity, surface and lighting, motion and contact, and gameplay readability. A change must be visibly better on its stated dimension in the target gameplay view, with no new clipping, shimmer, visible detail jumps or loss of readability in the comparison set. Ties go to the cheaper version. Capture a failing case alongside any rejected experiment.
- **Scope.** Cover every model family, the world and the effects that connect them. Preserve controls, handling, collision, hit timing, camera positions, saves, multiplayer state and UI behavior. Keep the map's geography and placement authoritative. Retain the [graphics presets](09-settings.md#graphics-levels) and [rendering features](35-graphics.md#by-graphics-level) players already get.

## Original review and evidence

I rendered the 145 entries registered in the development gallery in the working tree, including 50 vehicle IDs, all nine dinosaur species, example people, outfits, wildlife, park equipment, buildings and props. An entry can contain several models. I also inspected Hero HQ separately, the sedan from its seat, all four variants of each close tree, and the game on Miller Avenue and at a junction. The count includes concurrent work on the beacon pole. The gallery omits some live-only models and shows only four horse coats. The review sampled representative states. Some outfits, locations and transitions remain untested.

I sampled the game's PlayCanvas actors in a fixed camera with their own animation code. These are posed game meshes. Screen size varies between subjects. The three columns in the [run, trot and swim samples](../docs/model-review-2026-12-12/more.jpg) are eight frames apart at 60 Hz after 65 warm-up frames. For vehicles, crowds and seasonal characters I also reviewed the builders, animation paths and test coverage. I did not play every vehicle animation.

| Initial priority | Assessment | What to preserve or improve |
| --- | --- | --- |
| 1 | [Dinosaurs at rest](../docs/model-review-2026-12-12/sheet2.jpg) have clear crests, plates and horns. The three land predators share a scaled body, box feet, small dark eyes and similar jaw profiles. Seen head-on, the T. rex loses much of its character. | Correct ground contact first, then distinguish the predators by stance, face and timing. Keep the herbivores' recognizable silhouettes. |
| 2 | [Dogs and horses in motion](../docs/model-review-2026-12-12/more.jpg) show convincing opposing leg motion and good changes of pace. Straight-sided paws, slab hooves and abrupt shoulder joints make the strides look mechanical. Deer and cats share these parts. | Retain the gait planner, inverse kinematics and leash/rider attachments. Improve the visible anatomy around them. |
| 2 | [Close foliage](../docs/model-review-2026-12-12/sheet7.jpg) occupies much of the [street view](../docs/model-review-2026-12-12/street.jpg). Redwood tiers repeat like stacked cones. Eucalyptus trunks disappear into single oval crowns. Oak and bay colors and shapes are easier to tell apart. | Vary the existing outlines first. Preserve the distant canopy, instancing, trunk colliders and shadow proxies. |
| 2 | [Sea life](../docs/model-review-2026-12-12/more.jpg) looks rigid while diving. A ray rolls its whole body, and the seal and shark yaw as a unit. The fins stay fixed relative to the spine. | Give the ray a wingbeat and the larger swimmers a tail stroke. Keep fish schools cheap. |
| 3 | The [sedan at −12°](../docs/model-review-2026-12-12/cab.jpg) shows two readable dials but only a sliver of wheel above a broad flat surface. The wheel and needles are baked into the interior. | Verify in live first person, including a downward glance. If confirmed, expose more of the rim and spokes without raising the dash. Keep functional instrument animation out of this pass. |
| 3 | The [water trough](../docs/model-review-2026-12-12/sheet5.jpg) reads as a solid box with a blue lid. The fuel can lacks a handle opening. Hay bales and the base buildings rely on plain rectangles. | Spend detail on objects approached on foot. Leave distant utility structures alone. |
| Refine | Road vehicles, bikes, aircraft and boats have distinct profiles. Wheels, gear, flaps and sails already have moving parts. Playground equipment, the park gate, Hero HQ and seasonal costumes read clearly. | Retain [the vehicle comparisons](../docs/vehicle-comparison/index.html), wheel travel and anti-strobing limits, and existing pivots. Review gear, flap and sail clearance whenever adjacent geometry changes. |
| Refine | The runner has a clear push-off, knee drive and counter-swing. People use a single skinned draw. Zombies and gestures use the shared body system. Reindeer rock in a staggered gallop. | Preserve clip blending and the cheaper distant crowd. Check for foot sliding at transitions and synchronized clones in a live race before adding any new motion. |

## Dinosaur findings before the first pass

![Side view of the T. rex chasing at 20 m/s, roaring and holding. The first six frames show the abrupt lift between 0.19 and 0.21 seconds.](../docs/model-review-2026-12-12/motion.jpg)

These are repeatable flat-ground probes, not estimates of a real animal's speed. Give an adult `DinoActor` ID 1, position and yaw zero. For samples `i = 0…119`, set `now = since = i / 60`, `distance = gaitAdvance(model, speed, speed * now)`. Call `update` and measure the largest absolute change in body height between adjacent samples. For each planted leg transform **all** lower-leg vertices through its world matrix, including body pitch, and take the lowest Y. A negative value is below the floor. The current [gait tests](../tests/unit/dino-models.test.ts) primarily measure horizontal travel of a joint, which misses the visible sole.

| Species and input | Largest height change in 1/60 s | Deepest planted vertex |
| --- | ---: | ---: |
| T. rex walking at 1.5 m/s | 16 cm | −35 cm |
| T. rex hunting at 9 m/s | 84 cm | −36 cm |
| T. rex chasing at 17 m/s | 78 cm | −37 cm |
| T. rex chasing at 20 m/s | 87 cm | −37 cm |
| Raptor stalking at 0.8 m/s | 5 cm | −26 cm |
| Raptor lunging at 12 m/s | 9 cm | −14 cm |
| Triceratops charging at 6 m/s | 9 cm | −23 cm |
| Brachiosaurus walking at 1.5 m/s | 5 cm | −16 cm |
| Compy hunting at 3 m/s | 4 cm | −4 cm |

At 20 m/s both T. rex feet were off the ground for **84 of 120 samples**. The long bound follows [the existing 88 steps/minute target](45-mesozoic-mountain.md#footfalls). The abrupt height change is a separate defect. In [dino-motion.ts](../src/gameplay/dino-motion.ts) the leg extension correction disappears as the last supporting foot lifts. On landing it returns in one frame. Stalking lowers the raptor's body without compensating at the knees. The two tail joints swing in phase. The roar raises the neck, skull and jaw together over 0.35 s and then holds nearly the same shape.

The story's three bites happen 0.8 s apart in [killStep](../src/gameplay/dinosaurs.ts). The actor receives a hunting pose with a time-based jaw oscillation. It receives no individual bite timing. The feeding pose also eases back to neutral after five seconds even when feeding continues. A sound can therefore land with little visible response.

## Work plan

### 0. Research rendering architecture and performance

Find where the game spends each frame and how much time we can recover for better visuals. Start with the [current WebGL 2 renderer](../src/engine/game.ts). The [December 4 investigation](../docs/performance-findings-2026-12-04.md) found that removing a depth prepass on High saved about 2,400 draws and 4 ms of CPU time. Recheck today's bottlenecks on each preset before choosing an optimization.

#### Establish the comparison scenes

- [ ] Capture the scenes in the [performance plan](#performance-and-release-checks) before changing the visuals. Record current counts for every model and variant being touched, including wheels, attachments and all moving parts. Save an unmodified reference build for the final cumulative comparison.
- [x] Extend [the benchmark](../scripts/perf.mjs) with median and p95 triangle counts, CPU jobs, GPU timings and hardware metadata under `--diagnostics`. The old `frame.triangles` reading was absent in this PlayCanvas build. Count submitted geometry with instances and verify against [known primitives](../tests/unit/perf.test.ts). Keep instrumentation outside the shipped game.
- [x] Add repeatable forest, reef, race, single rex and group scenes. Correct the summit camera. Keep the controlled chase gait separate from a full pursuit through the park.
- [ ] Capture an actual pursuit, changing weather, night and seat transitions. Complete the comparison set on supported devices.
- [ ] Record the actual graphics backend and GPU, browser, render resolution and preset. Measure CPU time for simulation, animation, streaming and draw submission alongside GPU frame time where supported. Report valid sample counts, median and p95 in milliseconds. Discard invalid timer samples and mark missing measurements unavailable. CPU and GPU work can overlap, so keep elapsed frame time as the release measure.
- [ ] For Low, Medium, High and Ultra, identify what limits each scene and what causes stalls. In separate diagnostic runs, vary resolution or isolate one pass at a time, including shadows, depth, ambient occlusion and transparent effects. Check traces during first encounters and chunk crossings. Label uncertain results inconclusive. Restore full preset settings and disable profiling overhead for release comparisons.

#### Compare rendering approaches

Run one experiment at a time against the same replay. For an optimization alone, require equivalent visuals and a repeatable saving beyond run-to-run variation. For a visible upgrade, use the [visual acceptance criteria](#how-to-decide-whether-a-change-looks-better) and [performance limits](#performance-limits).

| Experiment | What to compare and verify |
| --- | --- |
| WebGL 2 efficiency | In town and forest, compare batch sizes and instancing for repeated objects. Measure draws saved against extra offscreen geometry and buffer uploads. Try projected-size detail selection with the [transition checks](#4-spend-detail-where-it-shows). Where GPU time dominates, isolate shader, material and pass costs before changing them. |
| GPU-skinned T. rex | Compare [rigid parts](../src/engine/dinos.ts) with one skinned body using the [people renderer](../src/engine/actors.ts) as a reference. Replay identical geometry, poses and event timing first, then blend the neck, hips and tail. Check a lone pursuit and a group. Record draws, CPU pose and submission time, GPU time, memory, joint deformation, sole position and jaw alignment. Keep simulation and bite decisions on the CPU. Use the results to decide whether to extend skinning to other animals. |
| WebGPU | Behind a development flag, compare [PlayCanvas WebGPU](https://developer.playcanvas.com/user-manual/engine/supported-browsers/) with optimized WebGL 2 on the same hardware. Force each backend and verify which ran. Check water, snow, foliage, shadows and post-processing at matched quality. Include shader translation or porting requirements, download size, cold startup, first-use stalls and memory. Test WebGL 2 fallback when WebGPU is unavailable or initialization fails. |
| Other technologies | If world generation stalls the main thread, test a Web Worker for chunk construction and include transfer costs and peak memory. If visibility or repeated animation still dominates, evaluate GPU culling or procedural motion. Record the evidence for pursuing or skipping each option. |

#### Decide what to adopt

- [ ] Publish a comparison table by device, browser, preset and scene with the bottleneck, paired measurements, captures, compatibility issues and a decision for each experiment. Keep WebGL 2 available. Recommend WebGPU only where it delivers a repeatable benefit, preserves visual and gameplay parity and passes startup, memory and fallback checks. Leave unverified paths disabled.
- [ ] Remeasure the combined optimizations before adding detail. Report time saved and remaining allowance for each [release measure](#performance-limits). For example, a 15 ms baseline permits 15.9 ms at the 6% limit. If the optimized scene takes 13.5 ms, up to 2.4 ms remains for that metric, subject to the other limits. Never add savings from isolated experiments or reset the original baseline.
- [ ] Carry the measured budgets and selected approaches into phases 1–4. Where no saving is demonstrated, plan against the original limits. A backend migration is optional.

### 1. Make the town and landscape look better throughout play

Use [the street review](../docs/model-review-2026-12-12/street.jpg) and the older [drive](../docs/screenshots/drive.jpg), [rain](../docs/screenshots/rain.jpg), [aerial](../docs/screenshots/mill-valley-from-above.jpg) and [night](../docs/screenshots/night-over-mill-valley.jpg) shots as framing references. Recapture the current build before deciding which changes help.

- [ ] **Street and buildings.** On Miller Avenue and at Lytton Square, break up repeated window, awning and porch patterns with deterministic variations appropriate to each building. Give doors and windows depth through reveals, trim and painted recess shadows. Blend road shoulders, foundations and paths into the terrain. From the sidewalk and at 13 m/s, storefronts should be easier to tell apart, corners should read in shade and the road edge should stay continuous over hills, bridges and chunk boundaries. Keep lane markings, signs and pedestrians clear.
- [ ] **Light and materials.** Compare skin, car paint, glass, roofs, asphalt, foliage and water in the same frame. Tune painted gradients, normals, sky fill and contact shade so materials are distinct even on Low. On High and Ultra refine the existing surface detail and ambient occlusion. At noon keep light walls and white vehicles from washing out. At dusk and night preserve separation between dark figures, the road and the tree line. Reject halos that obscure signals, duplicate contact shadows or changes that make an unlit lane harder to follow.
- [ ] **Forest and hills.** In [nature.ts](../src/world/models/nature.ts) vary redwood tier spacing, offset the widest boughs and open gaps below uneven clusters. Reveal more of the eucalyptus fork through unequal crown lobes. Vary oak and bay profiles and the color of foliage in sun and shade. At Old Mill Park and Muir Woods, nearby trunks should have convincing roots and canopy depth. From Mount Tamalpais and in low flight, retain distinct ridgelines and continuous forest cover. Keep identical trunk geometry between tree levels, height and spread within 3%, seasonal and fallen variants, existing instancing and usual-tree shadow proxies.
- [ ] **Sky, weather and distance.** Shape cloud groups into varied masses with lit rims and shaded undersides. Tune the existing cloud shadows and distance haze so hills separate in depth without hiding the bay or runway. Check clear noon, sunset, night, fog, rain, autumn and snow. Flying through a cloud or changing weather must not expose a hard seam, pulsing horizon or abrupt color shift.
- [ ] **Bay, shore and effects.** At Richardson Bay, Stinson Beach and a creek crossing, refine shallow-to-deep color, shore foam, wave highlights, wakes and spray. Blend short bursts of tire spray, dust and snow with speed and surface. A wake must start at the hull, foam must follow the shore, and particles must disperse without covering the player or forming conspicuous repeating blobs. Retain wave and buoyancy alignment, underwater visibility, ice and the existing particle limits.

#### Watershed forest and landscape follow-up

Review the same slope by the bridge at the former Alpine Dam from low flight, overhead and across the water, with fixed light, weather, camera and quality. The two player screenshots differ in all of these respects. The recent visual passes retained tree locations. The scan's two-metre sampling, thinning and crown separation are particularly visible in dense redwood stands.

- [x] Break up the single-cone outline in the middle distance. Keep several uneven layers visible against the sky and match the nearer model's bark, crown base and taper. Preserve the three-triangle outer Ultra silhouette.
- [x] Make stands read as groups of overlapping crowns interspersed with irregular openings. Vary crown width, hanging depth, direction and foliage color both locally and across patches. Keep the measured treetops, trunk positions, counts, collision, trails, clearances and save identities. Relax the visual crown spacing independently of the gameplay radius. The original 3% spread check still applies to switching detail levels for the same tree.
- [x] Check the close, usual and distant transitions in flight. Preserve instancing, shadow proxies, seasonal color, fallen trees and conservative draw bounds. Avoid new per-frame tree work and extra material passes.
- [x] Separate successive ridges in clear weather without obscuring nearby terrain or shortening the view. Preserve ground visibility and adverse weather. Compare matched captures, geometry and submissions.
- [x] [Replay the bridge approach](../docs/model-review-2026-12-13/index.html#flight) in both builds. The [watershed benchmark](../docs/model-review-2026-12-13/README.md#repeat-the-flyover) holds its opening camera through warmup, passes the comparison point at five seconds and retraces the valley for samples longer than ten seconds.
- [ ] Verify the four performance limits below on a quiet machine. Include the watershed route and watch for extra fragment work from overlapping foliage.

### 2. Give dinosaurs convincing anatomy, weight and behavior

- [ ] **Contact first.** Write failing tests for the table above at 30, 60 and 120 Hz, with several starting phases. Keep hip height continuous across takeoff and landing, blend from loading through extension into flight, then compress on contact. Use the planted sole and body pitch to solve the knee, borrowing the two-link solution from [animal motion](../src/gameplay/animal-motion.ts). Counter-rotate the foot within the existing mesh or rig before considering another joint. Keep the existing distances, contact schedule and audible steps for the first comparison.
- [ ] **Pass conditions.** On level ground the lowest point of each supporting foot stays within 5 cm of the floor for large dinosaurs and 2 cm for raptors and smaller animals. Per 60 Hz sample, vertical change is at most 12 cm at a run and 5 cm walking, scaled by elapsed time. At a contact boundary, samples 1 ms apart differ by less than 1 cm. Maintain current horizontal slip tests. Check starts, stops, turns, slopes, gait wrap and shared play. If the chase still looks floaty, show a second cadence option for approval before changing spec 45 or footstep timing.
- [ ] **Threat and release.** On alert, hold the gaze while the chest settles. At roar onset compress briefly, lift the neck, then open the jaw, let the tail counterbalance and settle back into the next state. Let the tail tip follow the base by about one eighth of a stride. A raptor should creep low, freeze, then spring with a quick recovery. Give compys short scanning head turns and a lighter, quicker step. Use state time and existing deterministic phase offsets. Avoid random motion per frame.
- [ ] **Match sound and action.** Reuse the authoritative bite event for a brief jaw closure and recoil. In the three-bite scene show exactly three closures within 80 ms of the corresponding sound on host and guest, then sustained feeding. Keep the mouth attachment aligned, the escape window and all gameplay timing unchanged. Check a late join and dropped snapshots. Do not delay an existing hit to fit new poses.
- [ ] **Silhouette.** In [predators.ts](../src/world/models/predators.ts) give the rex a deeper rear skull, a heavier brow framing a small contrasting eye, a clearer mouth interior, stronger thigh taper and three splayed toes. Narrow the raptor's muzzle and preserve its crest and raised claw. Make the compy's head and forearms lighter. Taper the plant eaters' feet, vary grazing pauses, and check the triceratops' stamping foot actually leaves the ground. For the pterosaur, ease between beating, gliding and diving. Keep the mosasaur's tail lag and stagger its front and rear strokes.
- [ ] **Visual review.** Compare side, head-on and low three-quarter views at 5, 15 and 35 m, by day and in the storm. At normal speed and half speed check that the player can distinguish watching, pursuing, roaring and recovering with sound off. Use the same route, light and camera for both versions. Keep readable eyes and jaws against trees without an extra glow pass.

### 3. Refine people, animals, vehicles and props

- [ ] **People, outfits and crowds.** Start with the player, a conversation partner, a child and a Dipsea runner. Improve jaw, eye, hair and hand silhouettes, clothing folds at major bends and the fit of hats, sleeves and shoes. Keep faces expressive with a few readable shapes. Check walking, sprinting, turning, talking, sitting, riding and carrying at 1–5 m. Keep feet planted, shoulders free of sharp pinching and accessories attached. Preserve customization, the single skinned body draw and the cheaper crowd beyond the animated runners. Review monster, costume and hero variants under the same lighting.
- [ ] **Vehicles.** Compare the Maluch, sedan, pickup, a bike, a bus, a helicopter, a floatplane and a runabout from the chase camera, parked beside the player and from the seat. Refine wheel openings, tire sidewalls, lamp recesses, seams, canopy frames and hull edges where the difference is visible. Favor the rear and roof seen during play as well as the front. Preserve [reference fits and per-ID limits](50-vehicle-silhouettes.md), paint, damage, working lights and all mechanical pivots. Check compressed suspension, steering, spin, gear, flaps, rotors and sails in motion. Roll shared changes out only after checking the whole affected family.
- [ ] **Mammals.** Start with the golden retriever and chestnut horse in [animals.ts](../src/world/models/animals.ts). Shape the upper leg into the shoulder or haunch, narrow the ankle, taper paws forward and bevel hooves. Fit the muzzle into the cheeks and lay ears closer to the skull. Check a dog at 1.3 and 3 m/s, a horse at 1.6, 5 and 15 m/s, then deer and cats. Preserve straight-leg ground contact, grazing reach, planted-foot tolerances, saddle clearance and existing rig pivots for every variant. Reject new gaps in crouch or gallop.
- [ ] **Swimming.** Replace rigid roll on nearby rays with both tips flexing together, center steadier than the tips. Keep the shark's nose steady as the tail sweeps and let the seal's rear flippers follow a small spine bend. Test a bounded set of shared pose meshes with the existing material, one active mesh per animal. Reject visible stepping or memory growth beyond the gate below. Verify smooth entry and exit at 15–25 m, a stationary diver at 3 m, and surfacing. Keep the current cheap distant motion, school behavior and belly-up state.
- [ ] **Small objects and cabin.** Give distinctive rooflines, entrances and trim to frequently visited landmarks where they blend into ordinary buildings. Check the Depot, park gate, stable and Hero HQ at approach distance and on foot. Recess water beneath a metal rim, give the can a handle with visible space under it and strengthen bale ties with vertex colors. Require recognition at 5 m, unchanged collision bounds and no flicker at 25 m. For the sedan compare level, −12° and −25° from the actual seat and gallery. Show the hub and two spokes when looking down, preserve the clear road view and the [seat tests](58-seat-view.md). Apply to shared builders only after checking all affected cabins.

#### Aircraft blade motion · 14 December

Refine the existing spinning parts of the aircraft in [spec 05](05-flight.md). At rest use the exact opaque model. Show progressively longer translucent sweeps as the engine spools up, with distinct arcs for the painted tips. Keep the spinner and hub solid. As power falls, shorten the sweep back to the crisp blades. A helicopter's rotor speed controls the sweep through startup and shutdown. At governed speed, collective changes the visible blade sweep and density without changing the simulated RPM. Give the faster tail rotor a broader sweep. A gyrocopter's free rotor and engine must respond independently.

- Keep each rotating assembly in its original draw with the same pivot, blade count, phase and radius. No scene capture, new texture, per-frame geometry upload or additional render pass. Keep jets and gliders unchanged.
- Use the same appearance on all presets and from the seat. Reuse existing transmitted engine and rotor speeds for remote aircraft. Use neutral collective when none is transmitted. Preserve the existing gameplay, network format and anti-strobe limits.
- Test engine and collective ramps in both directions, all blade families, tip and hub coverage, and the transition back to rest. Check a single and multi-engine plane, a helicopter and a gyrocopter in the running browser. Compare still, low and high power at fixed angles.

### 4. Spend detail where it shows

Compare a reshaped model at today's cost with a richer close version. The ranges below are **experiments for nearby models**, in assembled triangles. There is no minimum to spend. Choose the lightest geometry that delivers the best visible result. Record the selected per-variant limits after profiling. Use those limits in the relevant tests before shipping.

| Model | Reviewed triangles | Rich close version to try | Detail that must earn its cost |
| --- | ---: | ---: | --- |
| T. rex | 694 | 1,600–2,000 | Skull profile, eyes, teeth, neck mass, thigh and distinct toes |
| Raptor / compy | 760 / 694 | 1,200–1,500 / 700–850 | Different builds, narrower heads, forearms and foot profiles |
| Brachiosaurus | 546 | 1,200–1,500 | Neck-to-chest transition, shoulders and weight-bearing feet |
| Parasaur / triceratops / stegosaurus | 496 / 546 / 532 | 900–1,300 each | Distinctive crests, frill, plates and planted legs |
| Pterosaur / mosasaur | 314 / 306 | 500–750 each | Wing and flipper contours, joints and mouths |
| Golden retriever / chestnut horse | 412 / 554 | 700–900 / 900–1,200 | Shoulders, paws, hooves, cheeks, ears and mane |
| Close redwood / eucalyptus | 362 / 352 | 450–550 each | Better branch gaps and asymmetric crown shapes |
| Shark / ray / seal after repairs | 141 / 20 / 152 | 350–500 / 60–120 / 250–400 | Body taper, eye and fin shape, wing and tail flex |
| Trough / fuel can / hay bales | 24 / 44 / 108 | Up to 60 / 100 / 150 | Rim, open handle and tied corners |
| People / cars / cabins | 1,462–1,754 per ordinary person sampled, 1,474 for the sedan body | Start within family limits | Reallocate hidden faces to visible contours. Count seat-only details separately. |

**Geometry experiments.** The existing dinosaur limit of fewer than 2,500 triangles already covers these experiments. The upper ends of the ranges above apply only to the proposed near variants. Keep today's tests on the usual and distant versions. In particular, [the current model tests](../tests/unit/models.test.ts) require animals under 900 and close trees under 380, and [the sea model tests](../tests/unit/sea-models.test.ts) keep the shark under 176.

First write separate checks for the richer versions, including their instance limits. Preserve geometry and attachment checks on every level. Update [spec 07](07-low-poly-look.md), [spec 15](15-animals.md), [spec 20](20-water.md), [spec 23](23-parks-and-trees.md) and [spec 44](44-horses.md) with the adopted limits. If a family needs more, document the visible benefit and measured cost before revising its limit.

**Distance and repetition.** At 2,000 triangles one visible rex adds 1,306 triangles per pass. A thousand visible redwoods at 550 instead of 362 would add 188,000. Improve the shared shape, color and shading at every level. Reserve expensive geometry for objects large enough on screen to benefit, starting on High and Ultra. On Low and Medium keep today's repeated-model costs unless a measured replacement fits those devices. Keep the existing distant tree, building, traffic and crowd budgets.

- [ ] Compare close and usual versions at matched camera distances. Select by projected size with separate enter and exit thresholds. Reuse meshes by kind and variant, preserve batching and keep the number of rich instances bounded in a dense scene. Log the chosen thresholds and instance limits. Keep pose, paint, visible size, contact points and animation phase continuous between levels.
- [ ] Walk, drive and fly across each transition in both directions. Hover near the boundary for ten seconds. Reject visible popping, repeated switches at a stationary camera, allocation spikes, new shadow passes or simultaneous duplicate draws. Verify cold arrival, fast travel, changing quality in place and returning to the same location.

## Performance and release checks

**Baseline before the fixes.** One run of `npm run perf -- street drive flight --census` on 12 December, High, Chromium on Metal, 1440 × 900 at 2×, 8 s settling and 10 s sampling per scene. The tree included concurrent changes and machine load was high. These numbers describe this session. They do not establish a regression or prove a future improvement is free.

| Scene | Median fps | Median frame | p95 | p99 | Median draws |
| --- | ---: | ---: | ---: | ---: | ---: |
| Miller Avenue | 84.0 | 11.9 ms | 16.5 ms | 31.4 ms | 1,054 |
| Downtown drive | 69.4 | 14.4 ms | 29.7 ms | 32.1 ms | 2,439 |
| Low flight | 79.4 | 12.6 ms | 20.5 ms | 30.8 ms | 2,413 |

The street census found 45 animal bodies plus 495 other animal parts, all moving, and 1,331 enabled tree mesh instances. Measure draw submissions separately from these scene counts. Avoid extra entities, material switches, per-frame mesh rebuilds and new shadow passes. Keep the shared low-poly material, contact points, gameplay bounds, culling ranges, saves and network format.

Measure consecutive PlayCanvas frame ends with the monotonic clock. Keep the raw browser animation timestamps beside those samples and use the same clock for both builds. The [14 December clock check](../docs/model-review-2026-12-13/ultra.md#fixed-camera-follow-up-and-timing-correction) explains why historical uncapped browser timestamps can exaggerate slow frames. Keep hardware timer queries separate.

### Performance limits

Use the same original baseline for the complete upgrade as well as testing each batch against its immediate predecessor. The total allowance applies **once** to the combined result. A slowdown on one device, preset or scene cannot be averaged away by improvements elsewhere.

Apply the frame-time cap to the actual preset recorded by the game. Low, Medium and High each permit at most 6% regression. Ultra permits at most 10%. The [comparison tool](../scripts/perf-compare.mjs) rejects a mismatch between requested and recorded presets.

| Measure | Acceptance limit for each matched comparison |
| --- | --- |
| Median frame time | Apply the preset cap. Keep the [60 fps High target on M1](35-graphics.md#frame-rate) wherever the baseline meets it. |
| p95 and p99 frame time | Apply the same preset cap separately at each percentile. Reject repeatable new stalls during camera turns, first encounters, detail switches or streaming. |
| Memory | At most 6% growth in median loading peak, fast-travel peak and settled footprint including graphics. Also pass the existing [memory limits](35-graphics.md#memory) enforced by the harness. |
| Time to play and fast travel | At most 10% longer at the median. No new reloads, missing meshes or persistent increase after repeated trips. |
| Rendering work | No extra draws or shadow casters for matched visibility. Start with a 2% allowance on both median and p95 triangles per frame. Above that, require a direct comparison against the lower-cost version showing a visible win and passing every timing and memory check on affected devices. |

Triangle count is a diagnostic. Expensive shading, overlapping transparent effects, scene traversal and per-frame animation can cost more than an extra contour. Profile both the processor and graphics work if a result is close to a limit. Never offset a regression by lowering resolution, shrinking view distance, removing traffic or shadows, or silently changing the preset.

### Comparison and release checklist

- [ ] **Scenes.** Run `npm run perf -- street drive flight summit watershed --seconds 30 --census --out baseline.json` and repeat on the candidate with a separate output file. Set `--quality` explicitly when testing other presets. Add the same paths at night and in rain where affected, a dense forest crossing, T. rex pursuit, a busy paddock, a reef dive and the Lytton Square race start. Include a cold first encounter and two return trips. Exercise the map-wide Ultra view and transitions to and from the seat.
- [ ] **Devices.** Compare desktop High and Ultra, and touch Medium and Low on representative supported hardware. Include the M1 Mac, iPad mini 6 and iPhone 15 Pro where available. Use `npm run memory` and its travel mode on macOS. Record device, browser, thermal state and unsupported measurements. A desktop simulation alone cannot establish mobile performance. Keep an unverified expensive path disabled on the untested tier.
- [ ] **Method.** Pair each baseline run with a candidate run on the same device, alternating which runs first. Warm for 8 s and sample at least 30 s for steady scenes using `--seconds 30`. Measure cold starts separately. Take the median of three paired percentage changes for each metric. If baseline repeats vary by more than the allowed change, repeat on a quiet machine and mark inconclusive results as unverified. Keep raw results, frame times, draw counts and the comparison captures together.
- [ ] **Implementation.** Write failing unit tests before each batch, starting with benchmark aggregation, unavailable timers, backend selection and skinning in phase 0, then geometry, motion, level selection and budgets. After implementation add browser checks for backend selection and fallback, rendered meshes, animated joint positions, visibility, shading and counts. Run the matching existing suites, typecheck, lint and unit tests. Update the family specs, roadmap and comparison record as each batch lands.
- [ ] **Decision.** Report a visual verdict, paired numbers, selected geometry and tested presets for each batch and the combined build. If a version misses a limit, simplify it or narrow its use to closer views, then measure again. Retain the previous version where the improvement disappears or performance remains unverified.

## Review log

- [x] **Blade motion, 14 December.** [Compare the plane and helicopter](../docs/model-review-2026-12-13/index.html#blades). Arc length follows the simulated engine or rotor, independently of the displayed spin cap. Increase the visible sweep as collective rises, taper opacity away from the hub, and preserve the tip colors. An unattended grounded plane with zero engine power now stops turning. [Coverage](../tests/unit/blade-sweep.test.ts) includes all eight aircraft with rotating parts.

- [x] **Civilian vehicles, 14 December.** [Compare the sedan, pickup and Maluch](../docs/model-review-2026-12-13/index.html#craft-sedan). Recess the reflectors and seat the switched faces in their surrounds. Give the sedan separate lower openings, fog lenses and grille blades. Preserve the reference silhouettes and the moving parts.
- [x] **People and animals, 14 December.** [Compare the cap, laces, folded ears and mane](../docs/model-review-2026-12-13/index.html#craft-face). Reuse the current skinning, head and neck transforms.
- [x] **Predator close-ups, 14 December.** [Inspect the jaws and eyes](../docs/model-review-2026-12-13/index.html#craft-raptor). Seat the teeth against each jaw and complete the rows around the front of the snout. Check roots, tip exposure and triangle ceilings for all three predators. Keep the original gait, roar and attack timing.
- [x] **Gorge bridge, 14 December.** [Compare the bearings, shafts and bases](../docs/model-review-2026-12-13/index.html#craft-below) and [review the counts and timings](../docs/model-review-2026-12-13/refinements.md). Scale the supports to the drop where crossings are clear, seat them below the terrain and carry the slope of the deck through the connection.

- [ ] **Model performance follow-up, 14 December.** The [three live High street pairs](../docs/model-review-2026-12-13/refinements.md#frame-times) land at +1.56% median frame time. Baseline spread leaves p95 and p99 unverified. Repeat those on a quiet machine and check the other presets and scenes.

- [x] **Coastal terrain, 14 December.** [Review the five new shoreline views](../docs/model-review-2026-12-13/index.html#coast-high-beach) and [read the Stinson findings](../docs/model-review-2026-12-13/shore.md). Blend gaps in the beach mask across detail levels, carry wet sand under the water and break up the bright rim using existing foam streaks. Preserve physics and geometry. All fourteen Low and High camera pairs match their previous submissions.
- [x] **Ultra rendering, 14 December.** [Compare pass timings, live downtown frames and seven fixed views](../docs/model-review-2026-12-13/ultra.md). Limit only the extra depth pass to potential contact occluders and retain the whole map in the main view.

- [x] **Street, sky and landscape audit, 13 December.** [Compare the captures and open the morning plan](../docs/model-review-2026-12-13/field-audit.md). Fixed Low vehicle contact, unused shadow submissions, the open zenith, cloud edges over the storm deck and streetlight coverage. Controlled views start at `3f00275d`. Treat the measurements as geometry counts only.
- [x] **Combined build and morning visuals, 14 December.** [Review ten matched views](../docs/model-review-2026-12-13/index.html#morning-low-bay) and the [fire, travel and frame-time results](../docs/model-review-2026-12-13/morning.md). All eight Fire Season browser scenarios passed on `c8894541`. The ridge hid the ground fire while the upper column remained visible. Rain ends the ordinary job. Checked fog and storm terrain separately.
- [x] **Ground and canopy, 14 December.** Both sides of each sword fern share the same arch. Leaf widths, tilt, tip light and redwood foot colors vary. Cool sky fill separates shaded redwood tiers in the close, standard and distant meshes. Preserve tree locations, collisions, fog and instance counts.
- [x] **Displays, 14 December.** Vary glass by bay and dim one jamb using the existing lit window batch. Keep ordinary room brightness, shop hours, light spill and depth projection.
- [ ] **Release verification.** Live High flight and Ultra street passed the cumulative frame-time checks against `d89d9af7`. Medium WebKit memory and Bolinas travel passed. Repeat the controlled flight p95 and the isolated audit comparison. The harness records the aircraft position, mode and airborne flag after timing. Check that all flights end in the plane, airborne, with at most 55 m between endpoints (one second at launch speed). Legacy results lack this check. Retain the full preset and hardware matrix above.

- [x] **Cloud shadows and street samples, 13 December.** Keep the nearest 16 projected shadows in reusable buffers and apply falloff once per fragment. Fixed a spurious shadow at the origin with partly filled lists. The [street and memory comparisons](../docs/model-review-2026-12-13/README.md#desktop-street-measurements) cover the six changes from civilian exteriors through predator motion. One street pair per preset stayed within the frame limits and three WebKit Medium pairs passed the median memory limits. The full release matrix remains open.

- [x] **Predator motion and live chase, 13 December.** [Review the scripted motions and the running roar](../docs/model-review-2026-12-13/index.html#actors). Watch settles into a narrow gaze. Hunting and chasing use the same call periods as the audio. Foot placement and bite events stay on their existing clocks. Raptor head rotation narrows while stalking and the tail tip follows the base on launch. Tested poses at 30, 60 and 120 Hz, host and guest unit fixtures and the actual escape chase in Chromium. Live two-device timing and uneven terrain remain open.

- [x] **Conversation, animals and street detail, 13 December.** Centered the speaker’s gaze, varied gestures across sentences, added seated dog head tilts and coupled galloping neck motion to the stride. Joined open porch and awning edges and added storefront sills, cornices and contrasting hems. Verified the seated dog pose in the live renderer, leash and foot placement, single skinned body draw and building batches in Chromium.

- [x] **Nearby foliage, 13 December.** [Close crowns](23-parks-and-trees.md#close-trees) now sway with the wind on High and Ultra using one shared uniform. The same shader calculation runs for depth and color. Checked the radius switch, expanded culling bounds, clock, Old Mill Park and watershed flight. Distant trees, the shadow proxy and tree locations stay fixed. The comparison includes the valley fog work from b6b41f77.

- [x] **Civilian aircraft and boats, 13 December.** [Compare the Cessna and flybridge cruiser](../docs/model-review-2026-12-13/index.html#detail-fleet-wing). The wing bands follow the airfoil and the saloon has framed glazing and supported rails. Both preserve the existing rig and dimensions. Checked silhouettes and a single Cessna body draw during the flap test.

- [x] **Crowns, clouds and hills, 13 December.** [Inspect four blue gums, the cloud bank and Mount Tamalpais](../docs/model-review-2026-12-13/index.html#detail-land-gum). Split the crowns along the fork and varied open hills, scrub and rock while keeping trunk positions, tree counts and terrain geometry. Cloud silhouettes use 118 triangles each, down from 128, with the same drift anchors, cover thresholds and single mesh. Checked adjacent terrain levels, the watershed flight, drift, clear weather and storms. [Wet sand at Stinson Beach](../docs/model-review-2026-12-13/index.html#detail-land-sand) reduces the abrupt change in color while preserving the terrain grid and its visible steps. The four timing limits still need a quiet run.

- [x] **Spray, dust and powder, 13 December.** [Compare three staged trails](../docs/model-review-2026-12-13/index.html#detail-effects-snow). Snow and boat spray arc back down, road mist settles more slowly and dust hangs in the air. Each puff fades with age on the existing shared mesh and material. Particle limits and simulation stay fixed. Verified independent fades, reuse, wet tires and bowrider spray. [Replay the scripted suspension and particle comparison](../docs/model-review-2026-12-13/index.html#tires).

- [x] **Traffic suspension and exterior motion, 13 December.** [Three loaded suspensions](../docs/model-review-2026-12-13/index.html#detail-suspension-sedan) keep wheel centers on the road plane while preserving lean, steering and spin. Fixed rear-wheel steering on remote bikes and a frozen sail pose after the wind drops. Verified the parked-vehicle shortcut, braking, bike lean, sailing and travel limits.

- [x] **Faces and hair, 13 December.** [Adult, profile and child close-ups](../docs/model-review-2026-12-13/index.html#detail-face-portrait) cover frame fit, gaze, beard, hairline and ponytail. Ray checks verify the pupils and smile stay visible. Specialty masks keep their original face path.

- [x] **Clothing and motion, 13 December.** [Review outfits](../docs/model-review-2026-12-13/index.html#detail-outfit-front) and [compare acceleration, braking and turns](../docs/model-review-2026-12-13/index.html#people). Fitted cuffs, hems, lapels and pockets share the skinned body draw. Tested speed transitions at 30, 60 and 120 Hz with the same leg cycle and ground height. No new joints or changes to distant runners. The full four-tier timing comparison remains open.

- [x] **Civilian exteriors, 13 December.** [Six matched views](../docs/model-review-2026-12-13/index.html#detail-exterior-bus) cover the bus, canopy, runabout, floatplane and two bikes. Fixed the open rim seam on all three pedal bikes, clipping on both floatplanes and the pilot visibility flag on the MD 500. Kept the original draws, wheel transforms and collision. See the [assembled counts](../docs/model-review-2026-12-13/README.md#civilian-exteriors).

- [x] **Light and materials, 13 December.** [Check the daylight and night views](../docs/model-review-2026-12-13/index.html#detail-light-lane). Cool open shade, preserve pale paint, tint glass according to angle and tighten contact shade on High and Ultra. Keep the existing snow and seat flags, sample counts, lights and passes. Check visibility in wet weather and after dark.

- [x] **Flight comparison, 13 December.** [Watch both versions](../docs/model-review-2026-12-13/index.html#flight) and [review the whole-frame counts](../docs/model-review-2026-12-13/README.md#fixed-slope-across-presets). With the simulation running, the fixed slope added 0.02–1.64% to median submitted triangles depending on the preset. With the clock stopped on High, wider tree bounds kept four more submissions across all passes. Paired timing and memory measurements remain open.

- [x] **Rear trim and wheels, 13 December.** [Compare the three cars](../docs/model-review-2026-12-13/index.html#detail-rear-sedan). Repaired floating trim and hidden plates. Reused buried wheel faces for recessed rims and tire shoulders. The three bodies gain 26–58 triangles each, spoked wheels gain four each and the draw count stays the same. Checked the original fitted silhouettes and drove with the new wheels in Chromium.

- [x] **Water sampling, 14 December.** Fade the contribution of each wave to the rendered slope between six and two screen pixels per cycle. Preserve the physical waves, shoreline depth, foam inputs and grid. Break up the leading edge of the foam with the existing lace sample. Check both banks over Richardson Bay on Low and High and inspect Stinson separately for remaining terrain steps.

- [x] **Waterline, 13 December.** Fixed a half-texel offset toward the edges of the depth and swell maps. Preserve dry bank elevation through interpolation, then clamp. Skip foam noise in deep water without wakes and on the far sheet. [Compare the breakers at Stinson Beach](../docs/model-review-2026-12-13/index.html#detail-tide). The terrain itself still has angular steps. Checked storms, docks, diving and Pacific swell in Chromium.

- [x] **Mammal anatomy, 13 December.** [Compare four profiles](../docs/model-review-2026-12-13/index.html#detail-golden). Reshaped the rib cage, shoulders, haunches and muzzles. Fawn spots follow the skin. Keep the existing foot contacts, grazing and riding positions, twelve parts and 900-triangle limit. Checked the gallery, gait tests and live herds, leashes and riding in Chromium.

- [x] **Watershed, 13 December.** [Compare four fixed flight views and the detail switch](../docs/model-review-2026-12-13/index.html#watershed). Three staggered whorls replace the single distant cone within 18 triangles. The same spatial pattern now drives redwood shape, tone and woodland ground color. The [flight notes](../docs/model-review-2026-12-13/README.md#watershed-flyover) record unchanged tree counts, increased crown overlap, a ten-second hold and up to one more visible tree batch in the four views. The 150 m switch retained the trunk and crown shape in both directions. Repeat frame-time measurements before release.

- [x] **Shader validation.** Checked the custom color functions against the bundled PlayCanvas GLSL definitions. The shared material and the sky now declare the 1.57 chunk contract for `diffusePS` and `emissivePS`. A High development build rendered on WebGL 2 without the previous version warning.
- [x] **Frame-time checks.** The comparator now reads the actual preset and enforces 6% on Low, Medium and High, and 10% on Ultra. Unit tests and synthetic file pairs cover all four presets and a mismatch. Real paired measurements remain open.

- [x] **Movement and anatomy, 13 December.** The [leg tests](../tests/unit/dinosaur-actions.test.ts) sample eleven combinations of species, state and speed at 30, 60 and 120 Hz. Added the raptor's lowered approach, spring and separated toes, the compy's smaller head and darting glances, a trike stamp, phased paddles and a glide into the dive. The [browser test](../tests/e2e/62-models-and-motion.spec.ts) injects three bite events and checks that the rex keeps feeding.
- [x] **Close detail.** Tapered paws and hooves, and added [jointed swimming](20-water.md#under-the-bay) on High and Ultra. Test the one-mesh switch close, within the boundary band, at distance and on return. Low and Medium keep their earlier sea meshes.
- [x] **Faces.** Shape pupils, brows, mouth and cap brim within the existing skinned mesh. Check that the cheeks do not hide the whites. The player gains two triangles, and the child in the gallery loses six.
- [x] **Cabins.** Confirmed the steering wheel was cut off by the painted shell below the windows. [The seat view](58-seat-view.md#interiors) now hides that panel with the glass and closes the footwell.

- [x] **Streets and landscape, 13 December.** Balanced the shop windows around the door, grounded downhill storefronts, varied awnings, and detailed house doors and porches. Changed oak and bay crowns, cloud silhouettes and the color and foam of shallow water. The original cheap distant houses and shadow proxies remain.
- [ ] **Repeat performance comparisons on a quiet machine.** Another session was active during the 13 December checks. Discard elapsed times for release decisions. In the original Ultra street diagnostic, removing ambient occlusion and its depth pass reduced median draws from 7,448 to 4,272. Disabling sunlight shadows instead gave 6,451. Both effects stay enabled. Test reducing redundant depth work before spending additional GPU time.

- [x] **Forest culling, 13 December.** Compute [tree visibility](35-graphics.md#tree-visibility) for each existing draw. Retain tree counts, detail distances and the shadow proxy. The original boxes included whole blocks, sometimes from the sea floor to above Mount Tam, and could miss the end of a felled redwood.

- [x] **Rendering research.** Tested the four presets on desktop, compared rigid parts with two skinned variants, and exercised WebGPU and WebGL 2 fallback. The [results](../docs/model-review-2026-12-12/rendering.md) distinguish diagnostics from repeated comparisons. The experimental paths remain out of normal builds.
- [x] **T. rex.** Added knee and sole contact checks, continuous takeoff and landing, a staggered roar and tail follow-through. Broadened the skull, shaped the mouth, added three toes and kept ten parts. 694 → 1,328 triangles. The original footfall cadence is unchanged.
- [x] **Trees.** Opened the eucalyptus fork and varied redwood spacing and close bough notches. Same triangle counts, trunk meshes and colliders.
- [x] **Props.** Recessed the water under the trough rim, opened the can handle and darkened the bale ties. All three keep their original solid bounds.

- [x] **Gallery.** 92 of 145 registered groups were left at the origin by the old row list. Layout now uses each registered footprint, suppresses overlapping labels, and supplies the snow and cloud uniforms. No shipped gallery code.
- [x] **Stop signs.** Four rectangular blocks became readable flat lettering at the [actual junction](../docs/model-review-2026-12-12/approach0.jpg), 86 → 68 triangles.
- [x] **Animation loops.** The young brachiosaur previously reset after 13⅓ local strides. Count its shorter steps before the eight-stride wrap. The mosasaur now completes whole tail and paddle cycles through that wrap.
- [x] **Sea meshes.** Compare [before](../docs/model-review-2026-12-12/prior.jpg) and [after](../docs/model-review-2026-12-12/more.jpg). The shark's tail joins the body and its markings follow the skin, 176 → 141 triangles. The ray's open edges are closed, 16 → 20 triangles. Both retain a single mesh.
- [ ] **Remaining issues.** Check foot slip on uneven ground, compare host and guest bite timing in a live pursuit, and check long, slow swims across the detail boundary. Some five-metre shoreline steps remain visible at Stinson. A future change to the underlying terrain requires coordinated collision, swimming and vehicle checks. WebGPU shader validation blocks adoption. Physical mobile comparisons remain outstanding.

## Eight-phase refinement pass

Approved 14 December 2026. Start from 6a4fded8. Keep gameplay, network state, settings, content options and camera controls unchanged. The following checks describe the finished pass. Record partial results separately until the visual and performance comparisons pass.

1. **Dinosaurs.** Replay standing, walking, turning both ways, braking, stalking, lunging, swimming and recovery. Expect a weighted, delayed response from hips to tail tip, different by species, with planted feet, terrain clearance and no snap on a heading wrap, pause or first appearance. Shape the neck, haunches and tail as connected volumes. Compare three to five segments up close against the existing two joints before adding draws.
2. **Encounters.** Replay the full rex grab, mosasaur capture and pteranodon lift locally and as a guest. Show anticipation, contact, lift, struggle and recovery. Keep the held torso within a hand width of the animated grip, even at peak shake. Keep the existing release, damage, sound and separate prey-feeding events. Check both content settings.
3. **Animals.** Compare dog, horse, deer, cat and bird at rest, in turns, over slopes and at gait transitions. Shape shoulders, hooves, paws and hindquarters. Give tails, ears and wings distinct lag, alert and settling behavior. Keep rider, leash and planted feet aligned.
4. **People.** Compare conversations, surprise, pursuit, running, jumping and landing. Show gaze, blinks, expressive brows, hand and shoulder movement, clothing response and weight transfer. Retain one skinned draw, seat and hand contact and distant crowd costs.
5. **Vehicles.** Compare stationary and moving exteriors and interiors, steering through full travel, braking, takeoff, landing and waves. Refine wheels, panels, glass, suspension, control surfaces and wakes. Check against existing wheel, gear, cockpit and propeller clearances.
6. **Landscape.** Walk a forest trail and beach, then fly over both. Vary trunks, crowns, understory, wind, roadside edges and wet sand. Preserve irregular placement, instance batching, geography, colliders, waterline and distant silhouettes.
7. **Town and light.** Walk Miller Avenue in sun, rain and at night. Recess doors and windows, shape roof edges and ground foundations. Compare near contact shade and distant ridge color without losing street, sign or doorway readability.
8. **Review and optimize.** Repeat the paired capture protocol above for each phase, including synchronized normal and slow playback. Check draws, triangles, memory and frame times. Keep WebGL 2 as the default. For median, p95 and p99 separately, limit regression to 6% each on Low, Medium and High and 10% on Ultra. Mark noisy, unpaired or missing results as open.

Near-camera experiments may use 3,000–4,000 triangles for rex, 2,000–2,800 for raptor, 1,200–1,600 for compy, 1,800–2,500 for horse, 1,400–2,000 for dog and 2,500–3,500 for a passenger car. These are allowances. Keep the cheaper mesh if the difference is invisible at play distance. Preserve distant costs and test the transition both ways.

### 14 December implementation checklist

See the [synchronized grab and model comparisons](../docs/model-review-2026-12-13/index.html#grip) and [High rex measurements](../docs/model-review-2026-12-13/refinements.md#14-december--first-pass-through-the-eight-phases). Checked entries describe the implemented scope. Open entries still need work or acceptance review.

- [x] **1 · Dinosaur movement.** Layer species-specific turn lag, tip follow-through and acceleration onto two existing tail joints. Keep sleep and the stegosaur swing authored. Shape predator necks, thighs and tail taper. Compare 30, 60 and 120 Hz, wrapped headings and settled poses.
- [ ] Test a longer chain, slope-aware tail clearance, body breathing and foot contact in uneven terrain. Review herbivore silhouettes.
- [x] **2 · Encounters.** Use the drawn head and jaw or both feet for local and remote player placement while held. Add the rex dip, lift, shake and close, the mosasaur's surface rise and submergence and the pteranodon's leg reach and swinging passenger. Keep the simulation grip, camera, damage and release clocks. Chromium checks rex and mosasaur pelvis contact within 8 cm and the pteranodon carry below the knees. A separate rig test checks shoulder alignment within 1.5 cm for short and tall characters.
- [ ] Verify the release into a tumble, first-person framing, water effects and live guest timing in all three encounters. Check both content settings. Review limb contact through the entire shake.
- [x] **3 · Animals.** Broadened the upper legs, curved the horse's tail, shaped the neck through the breast and added turn response for all five quadruped styles.
- [ ] Review ears, gait changes on slopes, individual idle behavior and bird flight.
- [x] **4 · People.** Added civilian blinks on one extra bone within the same draw and impact-sensitive landing recovery. Classic masks retain the earlier skeleton.
- [ ] Review emotional expressions, independent brow movement, fabric motion and reactions in crowds.
- [x] **5 · Vehicles.** Swept and beveled the alloy spokes on both sides, under 300 triangles per wheel. Rechecked steering, wheel travel and rolling in Chromium.
- [ ] Compare other exterior panels, cabins, aircraft controls and boats under way.
- [x] **6 · Forest.** Varied redwood bark above eye level and cooled the undersides of the boughs without changing tree positions, bounds or mesh counts.
- [ ] Review forest floor, wind, road edges and shoreline at walking speed and from the air.
- [x] **7 · Architecture and light.** Added projecting frames with shaded returns to detailed entrances and a light gradient to the foundation. Preserve existing building batches, night lights and far geometry.
- [ ] Compare in rain and at night, including distant ridge separation and silhouette readability.
- [x] **8 · Rendering.** Reuse joint storage per dinosaur, remove the duplicate body turn and avoid temporary lists during animal and dinosaur posing. Check successive hold, sleep, walk and graze poses against fresh evaluations.
- [ ] Repeat High rex on a quiet machine. All six samples had 975 draws, but baseline variation exceeded 6% for all three frame metrics. Complete other paired scenes, memory, mobile and full preset checks before release.

### Second pass · close animation

Continue the approved eight phases in the requested order. Exercise a flat surface, a cross slope and a rising bank with an adult and juvenile. Expect the supporting leg on the high side to compress, the tail to lift and settle, and breathing to leave head and foot anchors alone. Compare a three-joint tail to the existing two-joint pose. At close range the ear and tail skin may replace the existing mesh in place. Keep triangle and draw counts unchanged, return to the rigid part at distance, and leave no animation running on a downed animal. Check contact and the transition out of a grab with the same simulation state on host and guest. Track the remaining people, environment and vehicle work under the same budgets above.

- [x] Add a third bend on nearby land tails, bounded bank lift at the tip, cross-slope leg placement, an isolated breathing torso and pteranodon wrist lag. Preserve the two original tail draws. The third joint shares the outer draw and eases to neutral at distance.
- [x] Drive both ears independently on close quadrupeds. Use gait and alertness for floppy ears. Adjust wild animals and horses to local ground. Keep dogs on their owner's walking surface. Test both sides of the distance transition and adult and young brachiosaurs.
- [ ] Review steep banks, obstacle and bridge transitions, dense herds and the live guest view. There is no ambient bird rig in the wildlife renderer. This pass covers pteranodon flight.
- [x] Blend from the last visible grip into the actual ragdoll for 180 ms. Apply the same path to local and remote walkers, cancel on hidden bodies, recovery or teleport. Check the initial and final position after a simulated two-metre grip mismatch in Chromium.
- [x] Give uncovered faces independently moving brows that respond to gestures, conversation and a fall. Keep glasses still, one draw per person and the original mask rig. Verify the face bones, blink, walking and bite in Chromium.
- [ ] Verify timing with live network jitter, first-person framing, full prey feeding and clothing movement.
- [x] Break up the woodland floor at a smaller scale than the canopy, vary the damp line within the existing beach band and delay the upper crown's response to gusts. Keep tree positions, terrain heights, waterline and the wind envelope fixed. Modulate warm light in detailed rooms using the existing window batch and bedtime.
- [x] Rotate car wheels in the cabin around the inclined steering column. Show stick or yoke input in equipped aircraft and cyclic input in helicopters. Move the controls only in the built, visible seat interior. Keep instruments and exterior meshes stationary. Open up the bowrider and speedboat helms with a rim, hub and three spokes.
- [ ] Examine the reach of each control at the extremes, the view over the dash in narrow and wide windows, wake interaction, aircraft exterior panels and distant haze. The helm geometry in boats is static. The camera and HUD are unchanged.
- [x] [Review the second pass](../docs/model-review-2026-12-13/index.html#close) against 7040cb67 and [check the High rex scene](../docs/model-review-2026-12-13/refinements.md#second-pass--14-december). All three paired frame-time metrics passed. One 42.6 ms outlier needs monitoring. Other scene and device gates remain open.
- [x] Keep the runabout within its 1,108-triangle, two-draw allowance. Replacing individually capped rim segments with a two-sided beveled strip brought the assembled count from 1,246 to 1,106.

### Close model geometry experiment

Compare the existing model with two purpose-built levels of detail before changing any shipping budgets. Use the adult rex, adult brachiosaurus, chestnut horse and assembled Cessna. Each input is a model and a level (current, rich or maximum). Default to current. Expose alternatives only in the development gallery. Keep the same rig, anchors, scale, materials and draw groups. Preserve the current sources for distant views and all shipping presets.

| Model | Current triangles | Rich target | Maximum target |
| --- | ---: | ---: | ---: |
| Rex | 1,554 | 4,000 | 6,000 |
| Brachiosaurus | 546 | 2,500 | 3,500 |
| Horse | 810 | 2,500 | 3,500 |
| Cessna | 1,352 | 4,000 | 6,000 |

- [x] Shape silhouettes, joints and focal details. Require increasing counts within the upper targets, finite geometry, unchanged part counts and compatible attachment points. Record actual assembled counts.
- [x] Produce a synchronized comparison at identical angles, framing, lighting and pose, including a full view and a close view for each subject.
- [x] Screen both isolated and repeated subjects in WebGL, reporting counts, frame times, device and limitations. Recommend the least costly level with a visible gain by model.
- [ ] Before rollout, separately validate real gameplay, distance transitions, memory and startup using the release gates above. Keep Low and Medium at current detail for this trial. Evaluate High and Ultra independently within their respective 6% and 10% frame-time limits.

[Compare the 60 matched views](../docs/model-review-2026-12-13/geometry.html) and [inspect the WebGL measurements](../docs/model-review-2026-12-13/geometry.md). Rich and Maximum reached 3,798 / 5,850 triangles on the rex, 2,412 / 3,456 on the brachiosaurus, 2,476 / 3,326 on the horse and 3,392 / 5,368 on the assembled Cessna. The existing budgets continue to apply to the base shapes. The trial recommended a single close level on the two dinosaurs and horse, plus the cabin, spinner and step with cheaper repeated wheels on the Cessna.

### Integrate Rich on High and Ultra

The approved rollout uses the same Rich level for both presets. Maximum stays in the comparison gallery. The order below supersedes the experiment's suggested sequence. Ship geometry through the existing model builders and drawing paths. Keep the base model for far views and unsupported variants. Change only presentation.

Since 22 December 2026 Low and Medium draw the close vehicles, people, animals and dinosaurs too ([what each level gets](35-graphics.md#up-close-by-level)). They swap by distance as on High. The deeper street entrances stay on High and Ultra.

- [x] Vehicles first. Start with the Cessna cabin, step and spinner, retain the cheaper wheels and preserve propeller blur. Improve road wheels up close without replacing deformable car bodies. Check a stationary vehicle, throttle changes and returning to the seat.
- [x] People. Enrich the player and nearby townspeople in the existing skin. Preserve eye and brow ranges, clothing choices, poses and attachments. Check changing a look and swapping quality while moving.
- [x] Buildings. Integrate extra street-facing depth into the close building batch. Keep the simple version, emissive surfaces, day/night controls and chunk work limits. Check returning to Medium.
- [x] Animals. Improve the near outlines of dogs and wildlife. Keep all coats, gait, leashes, ear motion and foot contacts.
- [x] Dinosaurs. Reuse the Rich rex and brachiosaurus on the same rigs. Check a juvenile, an approaching group, the mouth and the flexible tail.
- [x] Horses last. Adapt the study to horse coats and markings. Keep the saddle and rider on the existing body joint. Check transitions while mounted.

Given a graphics preset, camera and supported actor, choose Rich only at a substantial projected size. Allow a wider exit threshold to avoid flicker. Limit simultaneous close actors in groups, especially dinosaurs and horses. Cache meshes and switch in place. Keep draw groups, skeletons, physics, save data and network state unchanged. Use the existing close chunk boundary for batched buildings. Verify the base geometry after lowering quality, finite triangles and normals, preserved pivots and ownership of moving vertices. Capture live comparisons and report measured triangle and timing changes. The cumulative 6% / 6% / 6% / 10% limits and all remaining device, memory and loading gates above still apply.

The first batch switches the local Cessna body and propeller, the rolling wheels of player vehicles built from car profiles, the visible player and at most three nearby townspeople. Masks retain the original fit. Close skin uploads have a twelve-entry cache that evicts only unused skins. The gallery keeps its higher-cost experimental Cessna tires. The Chromium check exercises the same body through repeated switches, including blade blur and the local player's animation bones. Dents and seats use the original rig.

The second batch adds paired supports under porches and commercial awnings for 16 triangles per eligible entrance, with no separate draw. It rounds all nine dog and wildlife models, reuses the study's rex and brachiosaurus, and adapts the chestnut study to all ten horse coats. The close groups allow three wild animals, two leashed dogs, two dinosaurs per herd and two horses. At 60° an actor enters within eight times its size and returns to base at ten. Flying higher also reduces detail. The saddle and mouth remain on the original joints. See [production counts, live comparisons and performance results](../docs/model-review-2026-12-13/rich.md).

The checked items above describe integration. Release validation continues separately.

- [ ] Check mounted transitions, gait, blink, outfit changes, dog leashes and dinosaur encounters in motion on the target devices.
- [ ] Repeat the High street and Ultra paddock comparisons under steady load. The short live runs exceeded the limits on High street and Ultra paddock p99. Check the High street triangle increase and retained memory across travel and repeated preset changes.
- [ ] Complete the cumulative four-preset timing, memory, startup and travel checks against the original release reference.

### Vehicle likeness and working flight controls

**Approved 14 December 2026.** Start with the Cal Fire C-130 and Cessna. The tanker makes it easy to see the wing and tail in the chase camera. The Cessna exercises both base and Rich geometry. First show these two aircraft in matching ground and flight views, then extend the approach across the fleet.

#### Starting point

[Compare the four C-130 propellers](../docs/model-review-2026-12-13/vehicles/index.html) at rest, 40% and full speed. Both Hercules variants already share the engine-driven sweep. The small unintended openings at the nose and tail were closed separately with 20 triangles and no additional draws per aircraft.

The [50-model baseline](../docs/model-review-2026-12-13/vehicles/baseline.csv) records the default parked models after closing the two small openings at the ends of the Hercules fuselage. Counts use the [gallery assembly](../tests/fixtures/vehicles/project.ts). Passes count assembled parts, which can differ from rendered draws. Hubs count propellers only. Percentages use the [existing sheet comparisons](../tests/fixtures/vehicles/sheets.ts) in front, side and rear order. Blank cells have no applicable dense score. The tanker's shape shares the Hercules reference. Glass masks can misclassify blue paint and tint. Treat these scores as clues and check the corresponding views before editing.

| Review first | Evidence | First comparison |
| --- | --- | --- |
| Hercules | Four propellers already respond to engine speed. The cockpit reads as one pale band head-on. | Trace the individual windscreens, round the nose and engine housings and check the wing roots, ramp and tail in a rear three-quarter view. |
| Cessna, Cub and Beaver | The Beaver has 78.2% side outline overlap and 48.0% side glass overlap. | Check the cabin roof, glazing, cowling and float connections. Verify that the Cessna retains its close cabin details. |
| Sedan, pickup, Maluch and sports coupe | The sedan has 95.9% side outline overlap but only 44.0% rear glass overlap. The pickup has 91.7% rear outline overlap. | Compare roof curvature, pillars, rear glass, wheel arches and lamp shapes in chase view. Preserve the brake-light contrast. |
| Remaining fleet | The dense sheets cover 44 IDs. Six have no separate dense comparison. | Check each against its intended counterpart or design sheet, including jets, helicopters, buses, service vehicles, bikes and boats. Retain fictional designs. Record a reason for each change or decision to keep the existing model. |

#### Pass and acceptance checks

1. **Reference fit.** Use [the fleet references](50-vehicle-silhouettes.md#closer-fit) and record the model year or variant where known. Verify disputed proportions against manufacturer three-views or photos before changing them. For each edit, name at least two visible features to improve, measure them in fixed-scale front, side and rear views, and include matched chase and parked three-quarter comparisons. Improve the target landmarks or silhouette with no loss against the existing per-view limits. Keep gameplay dimensions, wheel contacts, glass cutouts, damage, seat and camera positions, lights, liveries and collision shapes intact.
2. **Animated panels.** Drive the local aircraft from the final normalized roll, pitch and yaw commands after flight assistance. Keep actual flap travel, extension and jam state independent. Neutral commands restore the authored neutral pose. A right roll raises the right aileron and lowers the left. Nose-up raises the conventional elevator trailing edge. Right yaw moves the rudder trailing edge right. Reverse inputs reverse travel. Use the appropriate moving surfaces per airframe, including combined inputs for mixed surfaces and rotating the whole panel for an all-moving tail. Document travel limits for each model. Keep the hinge endpoints fixed within 1 mm. Cut the moving section out of the fixed mesh so no second trailing edge shows through.
3. **Coverage.** Exercise all seven fixed-wing IDs with flaps (`plane`, `cub`, `beaver`, `tanker`, `spooky`, `jet`, `f16`). Check float steering and the gyro's rudder separately. Keep weight-shift and rotorcraft controls distinct. Use existing replicated commands where available. If a remote or ambient aircraft lacks a command, show neutral for that axis and document the limitation. Keep this pass visual, with no new flight forces, save fields or network messages.
4. **Rendering.** Make player control motion readable on all presets. Share geometry, retain existing flap draws and prototype a single rigidly skinned draw for the remaining panels. Allow at most one additional draw on a nearby active aircraft and none for distant aircraft or parked traffic. Preserve each of the four independent propeller rotations, the shared sweep mesh and the sharp stopped pose. Keep close geometric upgrades on High and Ultra. Spend extra triangles only where the gameplay comparison shows a gain.
5. **Verification after approval.** Write failing unit checks first for neutral, half, full, reversed and combined inputs, fixed hinges, limits, mirrored motion and returning to neutral. Then test the rendered result in Chromium and Firefox with manual and assisted controls, power changes, flap deployment, gear travel, cockpit and chase views, quality switches and two simultaneous aircraft. Capture a normal-speed roll, pull-up, rudder reversal and landing. Compare the same flights and dense street on each preset. Apply the cumulative 6% / 6% / 6% / 10% frame-time limits at p50, p95 and p99 and the existing memory and loading checks. Keep the earlier open performance findings visible.

#### Aircraft implementation and review · 14 December 2026

[Compare six views per aircraft and play the flight](../docs/model-review-2026-12-13/vehicles/flight/index.html). The earlier build is `8de1e161`. Each pair uses the same model, camera, commands and engine state. The isolated views select close geometry in both builds. The eight-second clip shows the Cessna at 24 simulated frames per second, with a cut to a separate runway approach at five seconds. It records motion, not renderer throughput.

- [x] Cut out the moving sections on the local aircraft. Assign each vertex to one joint in the existing body draw. Keep independent palettes on shared geometry. Restore ordinary bodies when parked. Drive from the final plane commands, including assisted flight and local autopilot. Remotes and ambient traffic retain their existing neutral surfaces and any replicated flap travel. The hang glider and helicopters retain their own rigs. Flight forces, saved state and replication are unchanged.
- [x] Limit motion to these **visual** angles. On all seven fixed-wing aircraft, roll commands move the outboard panels up to 20° in opposition. Positive pitch raises conventional elevators up to 24°. The F-16 rotates its entire left and right tailplanes with 20° pitch plus up to 10° differential roll, clamped to ±25°. The inboard flaps continue to use actual extension, including a jam. The seven rudders and the gyro rudder turn up to 28° with yaw. Each floatplane's two water rudders turn up to 32° with steering.
- [x] Reserve close-up detail for High and Ultra. The C-130 and AC-130 share a rounder, narrower nose, framed windscreen, shaped engine housings and tapered gear fairings. The tanker's number clears the hinge. The Cessna 172 gets a rear window surround, lift-strut fairings and a clearer windscreen. On the Super Cub and Beaver, tip stripes follow the ailerons, pins connect the steering blades and the float decks gain boarding treads and mounting shoes. The Beaver also gets a visible radial engine.
- [x] Check controls in both directions, steering, mixed tail travel, neutral recovery, mesh validity and the original per-view limits. The two visibility tiers share actuator geometry. The near body and the standard body each cache their own skinned version when flown. No new aircraft draws are required. The geometry changes add vertex work and cached memory.

| Aircraft | Previous default triangles | Active standard | Active close | Assembled passes |
| --- | ---: | ---: | ---: | ---: |
| Cessna 172 | 1,352 | 1,528 | 3,036 | 10 |
| Super Cub | 1,058 | 1,302 | 1,530 | 7 |
| Beaver | 1,150 | 1,394 | 1,762 | 7 |
| C-130 tanker | 3,274 | 3,422 | 4,458 | 17 |
| AC-130 | 2,034 | 2,182 | 3,218 | 19 |
| Iskra | 1,840 | 1,984 | same | 12 |
| F-16 | 1,728 | 1,832 | same | 12 |
| Gyro | 1,292 | 1,304 | same | 6 |

Counts follow the gallery assembly with sharp propellers. The previous default column excludes the Cessna's earlier close option. The spinning sweep stays in the same draw. The following close comparisons use the spec 50 masks, with the aircraft at rest in their hinged mesh. The Hercules uses the AC-130 sheet. The tanker has no independent dense mask.

| Aircraft | Outline overlap, front / side / rear | Glass overlap, front / side |
| --- | --- | --- |
| Cessna | 66.3 / 93.0 / 54.0% | 87.1 / 79.6% |
| Hercules | 74.1 / 87.8 / 64.0% | 76.3 / 66.9% |
| Super Cub | 64.8 / 91.3 / 62.6% | 96.0 / 69.9% |
| Beaver | 77.0 / 78.0 / 70.7% | 84.4 / 47.3% |

The Hercules change in glass overlap includes removing a blue cast that made the old nose count as glazing. The close Cessna and Beaver frames obscure a few pixels of glass. All measured views retain their limits. The Beaver still needs a closer look at cabin proportions before any airframe dimensions change.

- [ ] Repeat quiet-machine frame-time, memory and loading comparisons across the four presets. Retain the cumulative thresholds above. Unit geometry counts and browser checks cannot close this gate.
- [x] Compare submitted draws and triangles in matched Chromium frames, `8de1e161` against `10cfc6b8`. Use the graphics menu for each preset at 1280 × 720 with traffic disabled and clear midday light. The street is the start view. Both flights start 3 km west of town and head east. Camera positions match within each pair. Count actual submissions across all passes, including instances. The largest difference is 0.452%. These are single views while other tests ran, not timed samples or a dense traffic run.

| View | Low | Medium | High | Ultra |
| --- | ---: | ---: | ---: | ---: |
| Street draws, unchanged | 934 | 1,142 | 1,750 | 2,491 |
| Street triangles, unchanged | 1,299,196 | 1,670,151 | 2,596,059 | 3,728,133 |
| Cessna draws, unchanged | 641 | 728 | 884 | 1,427 |
| Cessna triangles, before → after | 596,844 → 597,020 | 795,424 → 795,952 | 1,028,536 → 1,029,272 | 1,528,172 → 1,529,092 |
| Tanker draws, unchanged | 652 | 750 | 942 | 1,526 |
| Tanker triangles, before → after | 604,106 → 604,254 | 836,380 → 837,000 | 1,165,441 → 1,170,705 | 1,891,496 → 1,897,944 |

#### Road vehicles · 14 December 2026

[Compare the door and rear details](../docs/model-review-2026-12-13/vehicles/flight/index.html#sedan) with the previous build, `10cfc6b8`. Check both sides of each car against the door count and position of the existing window pillars. Fit the handles below the windows, with the grips 18 mm above the skin and the recess edges 6 mm above. Door seams follow the changes of slope at the waist. Keep the details in the deformable body at every preset and the same nine assembled passes. Test denting, restoring and switching wheel detail with no body replacement. The road changes are subsequent to the aircraft measurements above.

| Model | Reference decision | Body triangles before → after | Outline overlap, front / side / rear |
| --- | --- | ---: | --- |
| 2012 BMW 3 Series F30 | Divide the doors below the centre pillar and flare the twin grille surrounds. The reference has conflicting rear glass heights, so retain the existing deck. | 1,600 → 1,600 | 93.8 / 95.9 / 91.5% |
| Honda Civic Si EM1, 1999 | Add the long door cut and frame the plate below the spoiler. | 1,488 → 1,530 | 93.1 / 95.3 / 93.4% |
| Toyota Hilux Xtracab | Add silver grips and mark the edge ahead of the rear side glass. Retain the wider wheel track for handling. | 1,690 → 1,714 | 91.9 / 92.0 / 91.7% |
| Polski Fiat 126p | Fit the lever, vent slats, repeater and crease to the leaning flanks. The old vertical strips stood off the doors. | 1,638 → 1,510 | 94.1 / 92.8 / 93.8% |
| Porsche 718 Cayman GT4 | Follow the door edge toward the side intake and raise the marked plate above the dark rear panel. | 1,514 → 1,548 | 94.1 / 94.4 / 95.0% |

- [x] Retain all existing view limits and glass scores. Maluch front and rear outline overlap improved by 0.4 percentage points each. Cayman side overlap improved by 0.1 points. The remaining outline scores are unchanged to one decimal place.
- [ ] Continue reviewing the remaining fleet against the individual reference sheets, including service vehicles, bikes and boats. Retain fictional designs and flag disputed measurements for separate verification.

#### Recognisable body shapes · 14 December 2026

- [x] [Inspect six matched views of the 1999 Civic Si](../docs/model-review-2026-12-13/vehicles/fleet/index.html#coupe) against the [EM1 sheet](../docs/vehicle-references/coupe-honda-civic-si.png). The original headlamp started at 0.425 m behind a bumper ending at 0.570 m. The new lower edge sits at 0.580 m. The quarter window ends 3.4 cm earlier, the crown above 1.32 m runs 1.11 m instead of 1.00 m and the deck drops 49 mm instead of 110 mm. The spoiler, side strips and rear light clusters follow that body. The factory red game paint and handling are unchanged.
- [x] Front / side / rear outline overlap moved from 93.1 / 95.3 / 93.4% to 92.8 / 94.5 / 93.3%. Glass overlap moved from 71.2 / 68.5 / 57.0% to 74.1 / 68.4 / 68.2%. The small outline losses remain inside the original limits. The common damage mesh grew from 1,530 to 1,736 triangles, with nine assembled passes as before. Check the matched views alongside the masks. Surface intersections can hide an entire headlight without affecting the outline score.
- [x] [Compare the helicopters](../docs/model-review-2026-12-13/vehicles/fleet/index.html#apache). Seat the Apache mast 44 cm lower into the roof and use the shared glass gradient so both canopies reject snow on all presets. Close High and Ultra add a raised fairing and stepped canopy edging (1,390 → 1,922 body triangles). The MD 500 gains curved bubble framing, a fairing outlet and skid steps (876 → 1,308). Both retain the original moving hubs and blur meshes.
- [x] [Compare the service vehicles](../docs/model-review-2026-12-13/vehicles/fleet/index.html#fireEngine). Give both pumpers ribbed shutters and daylight tail clusters. Frame the bus doors, bring the city bus lights ahead of the skirt and outline the school bus exit. Add a visor and cab steps to the plow, grille ribs and lamp pods to the tractor and twin door mouldings and a slatted grille to the Crown Victoria. These parts share the existing damage mesh on every preset. Body totals are 1,022 / 776 (pumpers), 504 / 798 (buses), 1,448 (plow), 494 (tractor) and 1,724 (patrol). Keep the original per-view limits and draw counts. Frame-time acceptance remains open pending a quiet paired run.

#### Motorcycles, boats and visible lamps · 14 December 2026

[Compare the second group](../docs/model-review-2026-12-13/vehicles/fleet/index.html#sport). The viewer contains 132 before/after pairs across 22 vehicles. Each model has a matching camera and light between builds. The sloop is framed on deck details. Measurements come from the mesh projections used by spec 50, independently of the perspective cameras. [See the triangle counts, assembled passes and front, side and rear outline and glass percentages](../docs/model-review-2026-12-13/vehicles/fleet/measurements.csv). Blank scores indicate no applicable dense comparison. The close model column uses the detailed body with standard gallery wheels. Gameplay can additionally select close road wheels.

- [x] **Porsche 718 Cayman GT4.** Follow the fenders with raked four-point lamps, open the lower centre duct and splay the corner ducts. Connect the rear apron to the lower lip and seat two outlets in it. Body triangles rise from 1,548 to 1,714. The new outline scores are 94.1 / 94.0 / 95.0%. The earlier side score was 94.4%.
- [x] **Motorcycles.** Close the step-through saddle gap and carry its chrome rail around the pillion. Fill the motocross frame triangle, expose the engine covers and move the rear lamp beyond the rising mudguard. Give the sport bike two swept lamps and match their glowing faces. Use thinner four-sided stalks and flat casing inserts to keep it at 1,658 assembled triangles against a 1,663 limit. Connect the cruiser tank to the frame and separate the V-twin fins. Retain the rider attachment points and all seven assembled passes.
- [x] **Boats.** High and Ultra select close hulls near the camera. Fit boarding pads astride the drives, a grab loop and mirrors to the jet ski, a bow rail and winches to the sloop and a ladder and swim platform rails to the cruiser. Retain the fictional Sea Pickle layout. On all presets, seat both speedboat drives against the transom and stop the hood breaking through the jet ski visor. Leave hull physics, deck collisions, moving sails, seats and light locations alone.
- [x] **Occlusion.** Check the first surface intersected by light rays across each lens. The snowmobile headlight was mostly inside the hood and the dirt bike mudguard obscured most of its running light. Match the lamp rake to the hood and carry the tail lens on the end of the mudguard. The same tests cover the Civic, sport bike, Cayman and transit bus.
- [ ] Review the remaining road bodies separately, especially the pickup lamp edges. The passenger car pass below corrected the compact. The wildland brush guard and snowplow also mask parts of their lenses head-on. Check those from driving height before moving any lights. No frame-time or load-time sign-off is implied by the geometry checks.

#### Passenger car bodywork · 14 December 2026

Continue the approved likeness pass using the passenger car sheets in [vehicle references](../docs/vehicle-references/index.html). Start with the 1999 Civic Si. Compare each revision with 5b7a2478 from an orthographic side camera and matching front and rear three-quarter cameras. Use the same paint, wheel centres, lighting and framing in both builds.

- [x] Restore the Civic's side outline overlap to at least 95% while keeping rear glass overlap above 65%. Round the shoulders, seat the mirrors at the front of the side windows and remove daylight through the wheel wells.
- [x] Check the other passenger cars for mismatched roof, hood, deck, window and wheel arch contours. Record the before and after measurements and any remaining differences. Keep all existing spec 50 limits, body meshes below 1,800 triangles and render passes within their existing budgets. Preserve collision, suspension, driver views, damage and moving parts.

The Civic now measures 94.0 / 95.2 / 94.2% outline overlap (front / side / rear), up from 92.8 / 94.5 / 93.3%. Rear glass is 67.8%, down 0.4 points. The body uses 1,798 triangles and still assembles in nine passes. In all thirteen sheet-based road bodies the dark backing now meets the arch overhead. A 768-column side projection checks both axles for visible gaps. The gap was present in every one of the thirteen baseline meshes.

[Compare each car and open its reference sheet](../docs/model-review-2026-12-13/vehicles/bodywork/index.html#coupe) or [download measurements](../docs/model-review-2026-12-13/vehicles/bodywork/measurements.csv). The gallery covers nine individual exterior revisions plus four vehicles with only the common wheel-well correction. Use the slider to compare the same point on either model. Profile overlap uses spec 50’s independent projections of the meshes at the standard wheel detail. The sheets are illustrations scaled to the game dimensions. The overlap scores indicate contour agreement, not real-world measurement accuracy.

| Body | What to inspect | Change in the reference check |
| --- | --- | --- |
| Civic Si | Rounder fenders, front lip, raised rear roof section, mirror bases, plate surround and tucked exhaust | Side glass 68.4 → 69.8%. All three outline scores improve. |
| BMW F30 | Rear window descends 65 mm farther to meet the flatter trunk. The lower valance slopes under the bumper. | Rear glass 44.0 → 64.4%, rear outline 91.5 → 94.0%. Side outline 95.9 → 95.5%. |
| Cayman GT4 | Reshaped quarter window, swept wing, end plates and side ducts behind the door seams | Side glass 60.8 → 64.4%, rear outline 95.0 → 96.0%. |
| RS 6 Avant | Rails follow the roof, wheel arches follow the tires and a swept visor shades the rear window. The nose now carries sloping lamps. | Side outline 93.4 → 94.0%. Rear glass 85.9 → 80.1%. The dark side glass on the reference still makes the glass mask unreliable. |
| Neon | Raked working headlights, rounded shoulders and a shifted roof peak | Rear outline 94.9 → 95.7%. All 140 sampled points on the new lit lens clear the body. |
| Sienna | Remove the notch between the hood and windshield. Fit the lamps to the sheet metal, slope the grille, put the handles either side of the door join and add a tailgate visor. | Side outline 95.4 → 95.7%. Side glass 84.0 → 80.9%. |
| Explorer, S123, Golf GTI | Explorer roof and hood proportions, wagon chrome and rear apron, Golf bumper depth and long doors. Match the pulls and seams to each car's pillars. | Side outlines within 0.1 percentage point of their earlier scores. All remain above the existing limits. |

A second side projection checks ten civilian car bodies for detached trim between bumper and hood height. The Crown Victoria, Land Rover and Hilux have protruding accessories outside that check. Front visibility still needs a separate review at driving height for the patrol car and pickup guards. Wheel centres, steering limits, spring travel settings and driver eye points are unchanged. The visual compression limit follows each fender. At full lock the Sienna has 183 mm under the front fender for 160 mm of spring travel. The Civic still clears 47 mm before the drawn tire stops.


**Matched draw submissions.** Local Chromium at 1280 × 720, clear noon with traffic enabled. Park the BMW, Audi, Civic, Cayman and Sienna in that order, 2.5 m apart across the starting street, centred 7 m ahead of spawn. Advance 240 ms and switch through the four presets in order, updating twice with zero delta. Frame the row from 12 m away and 3.9 m above the Civic, looking 0.4 m above the row centre. Count the device draws and submitted triangles including instancing and extra passes with the helper in `scripts/perf-stats.ts`.

| Preset | Draws in both builds | Triangles in 5b7a2478 | Revised triangles | Change |
| --- | ---: | ---: | ---: | ---: |
| Low | 488 | 1,145,004 | 1,147,754 | +0.240% |
| Medium | 804 | 1,693,032 | 1,697,498 | +0.264% |
| High | 1,693 | 2,952,895 | 2,961,977 | +0.308% |
| Ultra | 2,155 | 3,962,503 | 3,974,523 | +0.303% |

- [ ] Repeat the paired frame-time and load checks on a quiet machine for the 6% / 6% / 6% / 10% limits. Submission counts only describe geometry and draw volume in this one scene.
