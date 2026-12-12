# 62 · Model and animation review

**12 December 2026 · Proposal for human review.** The small repairs below are separate from the proposed art and animation work. Wait for approval before starting that work or its tests.

**Start with how the dinosaurs move.** At chase speed the T. rex can jump almost a metre vertically in one frame. Giving it a heavier, continuous stride and a readable pause before it strikes will matter more than increasing detail across the fleet. Spend the first extra triangles on the head, feet and shoulders that players see approaching them.

## What I inspected

I rendered the 145 entries registered in the development gallery in the working tree, including 50 vehicle IDs, all nine dinosaur species, example people, outfits, wildlife, park equipment, buildings and props. An entry can contain several models. I also inspected Hero HQ separately, the sedan from its seat, all four variants of each close tree, and the game on Miller Avenue and at a junction. The count includes concurrent work on the beacon pole. The gallery omits some live-only models and shows only four horse coats. This is a review of the library and representative states, not an exhaustive playthrough of every outfit, location or transition.

I sampled the game's PlayCanvas actors in a fixed camera with their own animation code. These are posed game meshes. Screen size varies between subjects. The three columns in the [run, trot and swim samples](../docs/model-review-2026-12-12/more.jpg) are eight frames apart at 60 Hz after 65 warm-up frames. For vehicles, crowds and seasonal characters I also reviewed the builders, animation paths and test coverage. I did not play every vehicle animation.

| Priority | Assessment | Decision |
| --- | --- | --- |
| 1 | [Dinosaurs at rest](../docs/model-review-2026-12-12/sheet2.jpg) have clear crests, plates and horns. The three land predators share a scaled body, box feet, small dark eyes and similar jaw profiles. Seen head-on, the T. rex loses much of its character. | Correct ground contact first, then distinguish the predators by stance, face and timing. Keep the herbivores' recognizable silhouettes. |
| 2 | [Dogs and horses in motion](../docs/model-review-2026-12-12/more.jpg) show convincing opposing leg motion and good changes of pace. Straight-sided paws, slab hooves and abrupt shoulder joints make the strides look mechanical. Deer and cats share these parts. | Retain the gait planner, inverse kinematics and leash/rider attachments. Improve the visible anatomy around them. |
| 2 | [Close foliage](../docs/model-review-2026-12-12/sheet7.jpg) occupies much of the [street view](../docs/model-review-2026-12-12/street.jpg). Redwood tiers repeat like stacked cones. Eucalyptus trunks disappear into single oval crowns. Oak and bay colors and shapes are easier to tell apart. | Vary the existing outlines first. Preserve the distant canopy, instancing, trunk colliders and shadow proxies. |
| 2 | [Sea life](../docs/model-review-2026-12-12/more.jpg) looks rigid while diving. A ray rolls its whole body, and the seal and shark yaw as a unit. The fins stay fixed relative to the spine. | Give the ray a wingbeat and the larger swimmers a tail stroke. Keep fish schools cheap. |
| 3 | The [sedan at −12°](../docs/model-review-2026-12-12/cab.jpg) shows two readable dials but only a sliver of wheel above a broad flat surface. The wheel and needles are baked into the interior. | Verify in live first person, including a downward glance. If confirmed, expose more of the rim and spokes without raising the dash. Keep functional instrument animation out of this pass. |
| 3 | The [water trough](../docs/model-review-2026-12-12/sheet5.jpg) reads as a solid box with a blue lid. The fuel can lacks a handle opening. Hay bales and the base buildings rely on plain rectangles. | Spend detail on objects approached on foot. Leave distant utility structures alone. |
| Keep | Road vehicles, bikes, aircraft and boats have distinct profiles. Wheels, gear, flaps and sails already have moving parts. Playground equipment, the park gate, Hero HQ and seasonal costumes read clearly. | Retain [the vehicle comparisons](../docs/vehicle-comparison/index.html), wheel travel and anti-strobing limits, and existing pivots. Review gear, flap and sail clearance whenever adjacent geometry changes. |
| Keep | The runner has a clear push-off, knee drive and counter-swing. People use a single skinned draw. Zombies and gestures use the shared body system. Reindeer rock in a staggered gallop. | Preserve clip blending and the cheaper distant crowd. Check for foot sliding at transitions and synchronized clones in a live race before adding any new motion. |

## Dinosaur findings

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

## Proposed work in order

### 1. Ground the dinosaurs and give the predators distinct behavior

- [ ] **Contact first.** Write failing tests for the table above at 30, 60 and 120 Hz, with several starting phases. Keep hip height continuous across takeoff and landing, blend from loading through extension into flight, then compress on contact. Use the planted sole and body pitch to solve the knee, borrowing the two-link solution from [animal motion](../src/gameplay/animal-motion.ts). Counter-rotate the foot within the existing mesh or rig before considering another joint. Keep the existing distances, contact schedule and audible steps for the first comparison.
- [ ] **Pass conditions.** On level ground the lowest point of each supporting foot stays within 5 cm of the floor for large dinosaurs and 2 cm for raptors and smaller animals. Per 60 Hz sample, vertical change is at most 12 cm at a run and 5 cm walking, scaled by elapsed time. At a contact boundary, samples 1 ms apart differ by less than 1 cm. Maintain current horizontal slip tests. Check starts, stops, turns, slopes, gait wrap and shared play. If the chase still looks floaty, show a second cadence option for approval before changing spec 45 or footstep timing.
- [ ] **Threat and release.** On alert, hold the gaze while the chest settles. At roar onset compress briefly, lift the neck, then open the jaw, let the tail counterbalance and settle back into the next state. Let the tail tip follow the base by about one eighth of a stride. A raptor should creep low, freeze, then spring with a quick recovery. Give compys short scanning head turns and a lighter, quicker step. Use state time and existing deterministic phase offsets. Avoid random motion per frame.
- [ ] **Match sound and action.** Reuse the authoritative bite event for a brief jaw closure and recoil. In the three-bite scene show exactly three closures within 80 ms of the corresponding sound on host and guest, then sustained feeding. Keep the mouth attachment aligned, the escape window and all gameplay timing unchanged. Check a late join and dropped snapshots. Do not delay an existing hit to fit new poses.
- [ ] **Silhouette.** In [predators.ts](../src/world/models/predators.ts) give the rex a deeper rear skull, a heavier brow framing a small contrasting eye, a clearer mouth interior, stronger thigh taper and three splayed toes. Narrow the raptor's muzzle and preserve its crest and raised claw. Make the compy's head and forearms lighter. Taper the plant eaters' feet, vary grazing pauses, and check the triceratops' stamping foot actually leaves the ground. For the pterosaur, ease between beating, gliding and diving. Keep the mosasaur's tail lag and stagger its front and rear strokes.
- [ ] **Visual review.** Compare side, head-on and low three-quarter views at 5, 15 and 35 m, by day and in the storm. At normal speed and half speed check that the player can distinguish watching, pursuing, roaring and recovering with sound off. Use the same route, light and camera for both versions. Keep readable eyes and jaws against trees without an extra glow pass.

### 2. Improve the models seen at walking distance

- [ ] **Mammals.** Start with the golden retriever and chestnut horse in [animals.ts](../src/world/models/animals.ts). Shape the upper leg into the shoulder or haunch, narrow the ankle, taper paws forward and bevel hooves. Fit the muzzle into the cheeks and lay ears closer to the skull. Check a dog at 1.3 and 3 m/s, a horse at 1.6, 5 and 15 m/s, then deer and cats. Preserve straight-leg ground contact, grazing reach, planted-foot tolerances, saddle clearance and existing rig pivots for every variant. Reject new gaps in crouch or gallop.
- [ ] **Trees.** In [nature.ts](../src/world/models/nature.ts) vary redwood tier spacing, offset the widest boughs and make the lower skirt less regular. Show more of the eucalyptus fork through two unequal crown lobes. Use existing deterministic variants. Compare Old Mill Park, Miller Avenue and a low flight through the close-tree boundary. Keep identical trunks between levels, height and spread within 3%, existing seasonal colors, usual-tree shadow casters and zero changes to far trees.
- [ ] **Swimming.** Replace rigid roll on nearby rays with both tips flexing together, center steadier than the tips. Keep the shark's nose steady as the tail sweeps and let the seal's rear flippers follow a small spine bend. Test a bounded set of shared pose meshes with the existing material, one active mesh per animal. Reject visible stepping or memory growth beyond the gate below. Verify smooth entry and exit at 15–25 m, a stationary diver at 3 m, and surfacing. Keep the current cheap distant motion, school behavior and belly-up state.
- [ ] **Small objects and cabin.** Recess water beneath a metal rim, give the can a handle with visible space under it and strengthen bale ties with vertex colors. Require recognition at 5 m, unchanged collision bounds and no flicker at 25 m. For the sedan compare level, −12° and −25° from the actual seat and gallery. Show the hub and two spokes when looking down, preserve the clear road view and the [seat tests](58-seat-view.md). Apply to shared builders only after checking all affected cabins.

### 3. Spend triangles selectively and verify each change

These are **proposed first-pass ceilings** for an assembled model at its most detailed level, in triangles. They allow modest growth where an outline or motion benefits. Existing stricter tests and per-variant limits still apply. No global budget increase is needed to start.

| Model | Measured now | First pass | Rendering rule |
| --- | ---: | ---: | --- |
| T. rex / raptor / compy | 694 / 760 / 694 | 820 / 860 / 720 | Keep 10 existing parts each. First try the animation corrections with zero added faces. |
| Brachiosaurus / parasaur / triceratops / stegosaurus | 546 / 496 / 546 / 532 | 620 / 560 / 620 / 600 | Keep all existing joints. |
| Pterosaur / mosasaur | 314 / 306 | 360 / 350 | No new draws for membranes or paddles. |
| Golden retriever / chestnut horse | 412 / 554 | 460 / 620 | Other coats and wildlife at most 12% over their own baseline, always under 900. Keep 12 parts. |
| Close redwood / eucalyptus | 362 / 352 | 378 each | Reshape first. No growth for usual, far or shadow meshes. |
| Shark / ray / seal after repairs | 141 / 20 / 152 | 160 / 32 / 170 | One draw each. Count every cached pose toward memory. |
| Trough / fuel can / hay bales | 24 / 44 / 108 | 40 / 60 / 108 | Keep existing world batches. |
| People / cars / sedan interior | 1,462–1,754 for eight ordinary people, 1,474 for the sedan body | No growth | Preserve one skin per person. Keep the interior seat-only. |

The potential T. rex increase is 126 triangles once per visible adult per pass. Adding just 16 to each of 1,000 visible trees would add 16,000 per pass. Count visible instances, shadow submissions and CPU work separately. Do not spend unused budget on hidden surfaces.

**Baseline before the fixes.** One run of `npm run perf -- street drive flight --census` on 12 December, High, Chromium on Metal, 1440 × 900 at 2×, 8 s settling and 10 s sampling per scene. The tree included concurrent changes and machine load was high. These numbers describe this session. They do not establish a regression or prove a future improvement is free.

| Scene | Median fps | Median frame | p95 | p99 | Median draws |
| --- | ---: | ---: | ---: | ---: | ---: |
| Miller Avenue | 84.0 | 11.9 ms | 16.5 ms | 31.4 ms | 1,054 |
| Downtown drive | 69.4 | 14.4 ms | 29.7 ms | 32.1 ms | 2,439 |
| Low flight | 79.4 | 12.6 ms | 20.5 ms | 30.8 ms | 2,413 |

The street census found 45 animal bodies plus 495 other animal parts, all moving, and 1,331 enabled tree mesh instances. These are scene counts, not the number of draws seen on screen. Avoid extra entities, material switches, per-frame mesh rebuilds and new shadow passes. Keep the shared low-poly material, contact points, gameplay bounds, culling ranges, saves and network format.

**Definition of a negligible impact, proposed for approval**

1. Before each batch, capture the same build with and without that batch. Hold traffic, seeds, camera, time and weather fixed. Run the existing three scenes and add a replay of the T. rex chase with a pack nearby, a busy paddock, a dive by the reef and a crowded start at Lytton Square. Use High and Medium, plus a Low smoke test on a phone or tablet. Repeat after all batches together.
2. Alternate baseline and candidate three times on a quiet machine. Compare the median of the paired changes per scene. Require median frame time growth **≤3%**, p95 growth **≤5%**, and no recurring new p99 spikes. Repeat noisy pairs before attributing a change. For identical visibility require **no extra draws or shadow casters** and at most **2% more total scene triangles**. Compare peak loading and steady memory with [spec 35](35-graphics.md) and `npm run memory`, allowing **≤1%** growth and no breach of the existing device limits.
3. Write unit tests first for geometry, state transitions, foot placement and deterministic poses. After implementation add browser tests for displayed joints, materials and counts at the relevant graphics levels. Compare matching stills and short full-speed clips. Keep a change only if the intended feature is visible from the gameplay camera and the gates pass. If it fails, trim geometry or limit it to near views, rerun, then drop the change if the gain disappears.

## Review log

- [x] **Gallery.** 92 of 145 registered groups were left at the origin by the old row list. Layout now uses each registered footprint, suppresses overlapping labels, and supplies the snow and cloud uniforms. No shipped gallery code.
- [x] **Stop signs.** Four rectangular blocks became readable flat lettering at the [actual junction](../docs/model-review-2026-12-12/approach0.jpg), 86 → 68 triangles.
- [x] **Animation loops.** The young brachiosaur previously reset after 13⅓ local strides. Count its shorter steps before the eight-stride wrap. The mosasaur now completes whole tail and paddle cycles through that wrap.
- [x] **Sea meshes.** Compare [before](../docs/model-review-2026-12-12/prior.jpg) and [after](../docs/model-review-2026-12-12/more.jpg). The shark's tail joins the body and its markings follow the skin, 176 → 141 triangles. The ray's open edges are closed, 16 → 20 triangles. Both retain a single mesh.
- [ ] **Remaining issues.** The contact, bite timing, rigid swimming and possible steering-wheel obstruction above need review. PlayCanvas also logs an API-version warning for the shared `diffusePS` shader chunk in development. Rendering succeeded. Check the shared shader contract separately before altering it across the game.
