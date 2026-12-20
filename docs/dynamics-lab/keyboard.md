# Why the sports car pushes wide and slides are hard to hold

19 December 2026 · [Current handling and comparison](rotation.md) · [Fleet report](index.html) · [Current replay](keyboard.mjs)

This study records the earlier direct-force model and the first runoff corrections. The [wheel rotation rollout](../../specs/81-tire-model.md) followed this study. Use the current report for steering, slides and braking distances.

**Keep the pavement grip calibration for now.** Two things can feel like the same push through the front tires. With aids on, accelerating through a bend costs turning room and the steering aid can unwind all the way to center as the rear slides. With aids off, holding a steering key can put the fronts many times past their best slip angle. In the sports car, the same one-second turn at approximately 50 mph changed travel direction by 30° assisted and 22° unaided, even after matching exit speeds.

**The Nightcar and coupe can hold light powered slides.** The Nightcar was the most consistent on a wide, fast bend. The coupe worked at lower speeds too. The sports car could slide and recover, but the stability system cut essentially all engine torque during the useful part of a handbrake slide. In the front-drive hatchback on dirt, a 25 ms difference between handbrake taps could separate a controllable slide from a spin.

**The gravel really could feel like ice.** Fresh Formula slicks needed more room to stop on dry gravel than on ice. The gravel now absorbs much more speed under braking and sideways travel. Both the sports car and Formula 88 made it back to the circuit in keyboard runs. Fast, late exits can still hit the barrier.

> These are the measurements before independent wheel rotation. See [the sports car pilot](rotation.md) for the updated keyboard, braking and drift results. The replay now runs the current catalog.

## How to read the tests

- **In the game.** Chromium ran the built game with `?quality=low&traffic=off&lab`. I placed cars at rest, accelerated with W, steered with A/D, braked with S and used Space. I varied the timing between attempts after checking the path, tire contacts, telemetry and rendered frames. Playwright sent real key-down and key-up events with a controlled game clock. This tests the game's input path, without measuring human reaction time, frame pacing or touch feel. The [permanent browser cases](../../tests/e2e/68-vehicle-calibration.spec.ts) also include a repeatable rolling start in gravel.
- **In isolation.** Run `node docs/dynamics-lab/keyboard.mjs` from the repository root. It uses the [lab rig](../../src/lab/maneuvers.ts) at 120 Hz, fixed entry speeds, binary driver commands and the normal 2% idle brake. These runs isolate the physics from the UI. A full pedal in this rig acts immediately. Holding S while steering in the game can take 0.32 s to reach full braking.
- **What was measured.** Travel direction comes from velocity. A rotating car can still be sliding straight toward the wall. Radius is speed divided by absolute path turn rate at the stated instant. Body sideslip is the angle between travel and the car's longitudinal axis. The front / peak column gives absolute mean front *angle* divided by the loaded peak angle, averaged over the last quarter second. A ratio of 1 is near the best lateral bite. A ratio of 9 means nine times the angle, never nine times the force.
- **Comparison.** Before/after measurements use the same game assets and inputs, starting from commit `d234cfb6`. The [fleet report](index.html) is a separate run of `npm run lab` across 33 vehicles in both modes. Historical [regression references](../../tests/fixtures/driving/physical.json) remain fixed. All proposed thresholds below are gameplay targets.

## 1. Where the understeer comes from

Start on dry, level pavement, pointing straight ahead at 50 mph. Apply the indicated keys for exactly one second. Positive direction changes mean a right turn.

| Sports car | Exit mph | Travel turned | Radius | Lateral acceleration | Front / peak | Rear / peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| D, aids on | 46.7 | 32.8° | 32.1 m | 1.38 g | 0.98 | 0.95 |
| W+D, aids on | 55.8 | 26.1° | 48.3 m | 1.31 g | 0.95 | 1.75 |
| D, aids off | 43.7 | 23.7° | 44.0 m | 0.88 g | 7.49 | 0.61 |
| W+D, aids off | 55.5 | 20.8° | 64.3 m | 0.98 g | 9.11 | 1.93 |

On the Bolinas Mesa runway, W for 3.52 s reached 49.7 mph with aids. Another 960 ms on **D alone** gave 46.5 mph and 1.38 g. **W+D** gave 55.5 mph and 1.30 g. With aids off, W for 3.36 s and W+D for 960 ms gave 55.1 mph and 0.98 g. The keyboard reproduced the lab ordering.

### Three effects combine

1. **More speed needs more room.** Radius scales with speed squared at a given lateral acceleration. On the assisted car, most of the 32 to 48 m difference follows directly from speed. Under power the rear tires are also past their peak. The [steering aid](../../src/physics/car.ts) reduces the request to preserve grip and avoid winding up oversteer. In the last quarter second, the rack averaged 0° even with D held. The wheels still have slip because the car is moving across them. This can *feel* like an unresponsive front end while the rear is actually sliding.
2. **Too much lock loses grip.** With aids disabled, a tap starts progressively but a held key ultimately requests the full 32.8° rack. The [dry tire curve](../../src/physics/vehicle.ts) falls toward 70% of peak beyond the optimum. At high lock part of that sideways tire force also points backward. Repeatedly coasting with D down for 150 ms and up for 50 ms turned the sports car 24.8° in one second, versus 23.7° holding it down, while retaining 3.2 mph more speed. Small changes in tap length have large consequences.
3. **The car deliberately gives up grip in a sustained turn.** The [1.2 s filter](../../specs/67-dynamics-lab.md#tires) blends the sports car's grip coefficient from 1.495 to 1.17 as filtered lateral demand crosses 0.8–1.05 g. Coasting with D, the radius grew from 32.1 m at one second to 33.8 m at two seconds even while slowing. The current tune preserves both quick lane changes and the long skidpad target. This transition deserves a separate constant-speed test before changing it.

The measured low-acceleration understeer gradient was only 0.154°/g in both modes. On the assisted skidpad the car achieved 1.105 g and held steering achieved 1.106 g. Unaided it achieved 1.136 g with careful steering and just 0.863 g at full lock. The available grip and what a player can use with a held key are different quantities.

### Does this carry over to other cars?

The last two columns match **exit speed** as a second check. Hold D and pulse W at the start of each 200 ms interval. Sweep from zero to 24 powered physics steps per interval, keeping the choice that finishes nearest 50 mph for each car and mode. All matched exits are within 0.3 mph of 50. Different throttle histories still change load transfer, so retain the identical-input comparison too.

| Car | W+D turn on / off | Unaided front / peak | Matched turn on / off | Powered steps on / off |
| --- | ---: | ---: | ---: | ---: |
| Sports car | 26.1° / 20.8° | 9.11 | 29.7° / 21.7° | 7 / 11 |
| Coupe | 22.8° / 18.7° | 5.15 | 24.6° / 19.8° | 13 / 17 |
| Nightcar | 27.5° / 22.5° | 5.18 | 29.4° / 25.0° | 12 / 14 |
| RS Wagon | 24.2° / 23.7° | 4.63 | 27.8° / 23.5° | 8 / 15 |
| Formula 88 | 32.2° / 25.8° | 9.12 | 33.8° / 26.6° | 8 / 11 |
| Hatchback | 21.8° / 22.6° | 4.25 | No match | 15 / 24 |

The hatchback illustrates the trap in judging by turn angle alone. Even with W held throughout, the unaided car slowed to 45.8 mph against 52.7 mph assisted. The RS Wagon finished 6.2 mph slower unaided. At matched speed its steering loss becomes clear too.

## 2. A slide, a powered drift and a spin

For comparison, count time with the tail out 8–25°, yaw into the turn above 5°/s and speed above 8 m/s. For a powered rear-drive slide also require **net forward tire force at the rear above 5% of vehicle weight**. These are diagnostic choices. Squeal, skidding flags and a large yaw angle alone can all occur while the car is losing speed.

### What worked with WASD

**Try the Nightcar first.** With aids enabled, enter a wide paved area at 47 mph. Hold W+D for two seconds, then release both. Keep Space up. On the runway the car held 8.4–10.6° of sideslip under power for at least 1.36 s. The lowest sampled net rear thrust during that interval was 34% of vehicle weight. After 0.96 s coasting the angle was 1.2°. This produced the clearest sustained slide I could reproduce with simple keyboard inputs.

For room to finish the turn, start 225 m along the military runway, 11 m right of center, angled 0.60 radians left of the runway heading. Hold W for 3.04 s to enter the turn. A 50 mph attempt aimed farther left clipped the grass and triggered a full power cut.

| Two seconds into the turn | After releasing W and D |
| --- | --- |
| ![Nightcar sliding on pavement at 54 mph with 10 degrees of sideslip](nightcar-slide.png) | ![Nightcar gripping again at 51 mph with 1 degree of sideslip](nightcar-exit.png) |

The lab comparison on level pavement used three seconds on W+D and 1.2 s coasting. These are the longest uninterrupted powered intervals in the 8–25° range with default aids.

| Vehicle | 30 mph entry | 40 mph entry | 50 mph entry |
| --- | ---: | ---: | ---: |
| Sports car | 0 s | 0 s | 0 s |
| Coupe | 0.60 s | 1.16 s | 1.18 s |
| Nightcar | 0.72 s | 1.48 s | 2.41 s |
| RS Wagon | 0 s | 0 s | 0 s |

All four settled to less than 0.4° sideslip after release in these level runs. The sports car and RS Wagon stayed below the 8° threshold throughout.

### Other keyboard runs

- **Coupe, default aids.** From rest, W 2.88 s to 33 mph, W+D 0.96 s, W 0.24 s, W+D 0.40 s, then coast 0.64 s. The rear stepped out 9.3° on the first pull and settled to 0.7° at 39 mph. The AWD RS Wagon reached only 4.7° after a similar 0.96 s pull starting at 35 mph.
- **Sports car and coupe, aids off.** Accelerate to about 31 mph. Keep W down, steer right for 448 ms, then repeat four times with D up for 80 ms and down for 240 ms. Switch from D to A for 224 ms in the sports car or 208 ms in the coupe. Release everything for 880 ms. The cars reached 9.9° and 11.4° before the correction, then 13.3° and 12.8° at its end. Both straightened to within 0.1° on pavement at 43 and 36.5 mph. A longer attempt with the sports car exceeded 35°. A driver needs to catch the slide *before* it looks large.
- **Hatchback, aids off.** Start at Lagunitas lap station 520 m, offset −10.7 m. W for 4.08 s reached 34.5 mph on dirt. With W held, D 240 ms, D+Space 144 ms, A 112 ms, straight 160 ms, D 144 ms, D+Space 144 ms, A 112 ms, straight 640 ms. The first tap gave 7.7° of slip. The right front reached pavement during the second tap and the car pulled straight at 41.8 mph. The shoulder is too narrow there to judge repeated dirt slides.

![Sports car on the runway at 44 mph. The lab strip shows 10 degrees of slide and both axles sliding before the correction.](sports-car-slide.png)

### What stops the sports car from holding a drift?

At 14 m/s on dry pavement coast with D for 500 ms, add Space for 150 ms, release both and press W for two seconds. These measurements cover the two seconds after Space.

| Assistance | Peak sideslip | Time in range | Powered time in range | Time above 99% power cut | Exit speed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Default | 15.7° | 0.73 s | 0 s | 0.86 s | 12.6 m/s |
| Only traction control disabled | 15.8° | 0.73 s | 0 s | 0.87 s | 12.8 m/s |
| Only stability control disabled | 89.0° | 0.38 s | 0.38 s | 0 s | 1.0 m/s |
| All aids disabled | 7.8° | 0 s | 0 s | 0 s | 22.3 m/s |

The [stability system](../../specs/67-dynamics-lab.md#light-aids) starts cutting power at the sports car's 4° nominal rear pavement peak and can cut it all by 10°. Excess yaw can trigger it earlier. It also applies the outside front brake with a request up to 40% of vehicle weight. Space suspends the intervention, then releasing Space immediately restores eligibility. Power can take a third of a second to return. Disabling traction control alone barely changes the result. Removing stability alone makes the same input spin out. Disabling everything also changes turn-in and the initial condition of the slide.

The tire model adds another constraint. Unlocked wheel speed follows road speed divided by radius. There is no independently integrated driven-wheel inertia or longitudinal slip ratio. Lateral slip progressively reduces forward force through the combined-slip calculation. More engine power alone is a poor lever for controlling the balance here.

### Periodic handbrake on dirt

On level dry dirt enter at 14 m/s. Hold W throughout. Start with D for 300 ms, then repeat four cycles of D+Space for the listed pulse, A for 100 ms, straight for 100 ms and D for 200 ms. Measure the longest uninterrupted interval in the slide range after 0.55 s. This is rotation sustained by periodic rear locking. The front tires can still pull.

| Vehicle and aids | 125 ms peak / duration | 150 ms peak / duration | 175 ms peak / duration |
| --- | ---: | ---: | ---: |
| FWD hatchback, on | 7.4° / 0 s | 9.2° / 0.30 s | 13.5° / 1.26 s |
| FWD hatchback, off | 8.7° / 0.17 s | 17.4° / 1.96 s | 59.3° / 0.89 s |
| AWD RS Wagon, on | 11.6° / 1.57 s | 12.3° / 1.91 s | 16.4° / 1.96 s |
| AWD RS Wagon, off | 85.9° / 0.56 s | 89.5° / 0.50 s | 89.4° / 0.47 s |

The assisted wagon was the most forgiving of these two in this test. A single perfect replay overstates what a player can reliably do. Even keeping the unaided hatchback's Space timing fixed at 150 ms, changing entry speed from 12 to 14 to 16 m/s gave peak angles of 9.7°, 17.4° and 43.4°. The 14 m/s run ended at 15.6° of slip and settled to 0.38° after one second of coasting. With 175 ms pulses the same car was still 87.8° sideways after that second. With aids on, both cars settled within 0.2° for all three timings.

## 3. Gravel and mud

The [track surface query](../../src/world/lagunitas.ts) uses dirt at the edge, then sand beyond 2 m where the runoff is wider than 6 m. That sand is the visible gravel trap. For slicks the old surface × tread products were 0.50 × 0.21 = **0.105** on sand and 0.45 × 0.22 = **0.099** on mud. Standard tires on bare ice get **0.12**. These factors apply before car grip, tire load and temperature. Grass and dirt already recovered braking and sliding force as a tire dug in. Sand and mud had no such effect. High rolling resistance also made it hard to drive out.

Full braking starts at 40 mph. The sideways test starts with 10 m/s sideways and zero forward velocity, with steering and gas released. Both end below 0.3 m/s. The last column is a separate six-second W launch from rest. Dry, level ground, default aids, Formula 88 on cold tires.

| Vehicle and surface | Stop, m | Sideways travel, m | Launch speed, m/s |
| --- | ---: | ---: | ---: |
| Sports car, sand | 68.6 → 37.0 | 28.2 → 15.1 | 2.58 → 3.70 |
| Sports car, mud | 78.2 → 41.1 | 32.2 → 16.8 | 2.82 → 4.00 |
| Formula 88, sand | 95.1 → 40.1 | 41.8 → 17.2 | 0.62 → 2.60 |
| Formula 88, mud | 100.4 → 44.4 | 44.2 → 19.1 | 1.27 → 2.95 |

Direction changes improved too. From 14 m/s with D held for one second, the sports car turned 13.5° on sand and 12.2° on mud, up from 6.1° and 5.5°. Compare 51.4° on pavement, 19.9° on dirt, 15.4° on grass and 4.8° on ice.

| Full-brake stopping distance, m | Pavement | Dirt | Grass | Sand | Mud | Ice |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Sports car, dry | 14.9 | 27.8 | 33.5 | 37.0 | 41.1 | 95.9 |
| Sports car, soaked | 17.1 | 39.8 | 49.8 | 33.7 | 61.0 | 95.9 |
| Formula 88, dry | 10.7 | 27.2 | 37.3 | 40.1 | 44.4 | 84.1 |
| Off-roader, dry | 19.2 | 18.9 | 20.0 | 20.5 | 23.0 | — |

Damp sand packs firmer under the [existing weather rules](../../src/physics/world.ts). Saturated mud still bogs the sports car down to 0.3 m/s after six seconds on W from rest. Grades matter because dry sand alone has rolling drag equal to 12% of the wheel load. Preserve an advantage for trail tires. Review the other extreme too. The RS Tron stops in 15.0 m on dry sand versus 15.9 m on pavement. Braking, rolling resistance and its off-road multiplier all contribute.

### Does the barrier still catch the car?

Run both cars at seven Lagunitas stations per speed, 4 m beyond the paved edge, pointing 0.10 radians outward. Immediately hold full service brake and steer toward the track. Count contacts until the car gets 1 m inside the road edge, slows below 0.8 m/s forward or reaches eight seconds. The [script](keyboard.mjs) lists the exact poses. A stop in gravel can pass this test. Actual rejoins are checked separately.

| Entry speed | Barrier contacts before | After |
| --- | ---: | ---: |
| 18 m/s · 40 mph | 14 / 14 | 1 / 14 |
| 21 m/s · 47 mph | 14 / 14 | 6 / 14 |
| 24 m/s · 54 mph | 14 / 14 | 11 / 14 |

At 18 m/s the remaining contact was the Formula 88 at station 4810. These are deliberately difficult fixed entries, so the counts describe these cases only.

**Keyboard recovery.** Start from rest at lap station 3775 m, offset +3 m and yaw 0.18 radians below the road heading. In the sports car use W for 2.64 s, S+A for 1.76 s, A for 1.28 s, W+A for 0.72 s and W for 4.16 s. The car entered the shoulder at 35 mph, reached 16.57 m from the centerline and was fully on pavement by 9.76 s with 100% condition. For Formula 88 the corresponding holds were 2.48, 1.76, 1.36, 0.96 and 4.16 s. It also returned by 9.76 s without damage. Straightening the Formula car 0.24 s earlier left wheels in the gravel.

| Sports car under braking at 19 mph | Rejoined at 40 mph |
| --- | --- |
| ![Sports car slowing in the gravel at Lagunitas Ridge](braking-in-gravel.png) | ![Sports car back on pavement beyond the gravel](rejoining-track.png) |

## 4. Changes made and remaining decisions

- **Steering on Space.** On the runway, W for 3.52 s then W+D for 480 ms left 0.88° of right lock. Switch to W+A+Space. At 48 ms the old rack had turned *further right* to 9.23°. It now points 4.76° left. Dropping D with Space centers it. The handbrake exposed a stored steering request much larger than the actual angle. Releasing or reversing now starts from the actual rack position, including on the stick with aids off. Holding a direction with Space retains full lock.
- **Locked wheels.** Below 0.05 m/s the former lock branch could fall through to driven tire forces. W+Space produced about 4,080 N per rear wheel on the first step in the sports car. Locked wheels now only oppose motion, fading to zero at rest. The hatchback's driven fronts can still pull.
- **Road edges.** Previous-step drag and off-road multipliers could disagree with current contact grip. All contacts are now sampled before force allocation. Sheltered wheels use dry rolling drag. Ice loses the unintended off-road bonus. Steering demand and the stability threshold use both contacting tires on each axle instead of a preferred side. A zero-yaw slide uses lateral velocity to select a brake. Mirrored 50 mph grass-edge turns now agree within numerical tolerance.
- **Loose surfaces.** [Tread changes](../../src/gameplay/vehicles.ts) give performance tires a 0.40 factor on sand and mud, and slicks 0.31. The [braking and sideways recovery](../../src/physics/vehicle.ts) only applies to exposed material and never boosts engine thrust. The old grass and dirt factors stay in place. To preserve previously clean descents after contact timing changed, the coupe gains 2.5% off-road grip, including non-icy winter layers. The Humvee sends one percentage point more drive forward at full throttle, fading with throttle squared on all surfaces.
- **Fleet checks.** The regenerated report retained every previous lane-change speed, all 924 downhill stops and every previously clean trail run. Two extra assisted road-bike runs finished cleanly. The previous report predates a separate Formula top-speed change, so its Formula pavement differences cannot all be attributed to this work.

### Recommended order

1. **Make unaided keyboard steering usable at speed.** Try a speed-dependent range for held keys while preserving quick countersteer, full low-speed lock, Space and the lab's direct input. Compare at matched speed and measure actual path curvature. Keep the current default aids and tire coefficients as controls.
2. **Allow a deliberate, modest slide.** Test a progressive return of stability intervention after Space and a smaller engine cut during a controlled, low-speed countersteered slide. Keep strong intervention for accelerating yaw and high speeds. Let driven wheels supply measurable force. Use separate FWD dirt and RWD pavement tests and vary timing. Simply disabling stability caused spins.
3. **Review sustained turns and difficult surfaces independently.** Plot curvature against time at fixed speed through the 0.8–1.05 g transition. On wet mud and uphill gravel measure pull-away force separately from stopping distance. Test the RS Tron's strong loose-ground braking before raising any global grip values.
4. **Only then consider a larger tire model change.** If the slide still collapses despite useful rear drive, prototype driven-wheel inertia and longitudinal slip in the lab. Check launch, braking, mixed-surface transitions and recovery before considering a fleet change.

The [follow-up checks](../../specs/68-vehicle-calibration.md#keyboard-cornering-and-drift-tests) now cover these recommendations. The first patch kept the existing pavement grip, raw full-lock behavior and stability thresholds.
