# Downhill bikes and vehicle calibration

**Status** — Phase 3A, three road tests and [fleet calibration](#fleet-calibration) completed on 16 December 2026. See the [results and next decision](#results-and-next-decision) and [interactive report](../docs/dynamics-lab/index.html). The baseline below is from phase 2 of the [vehicle dynamics lab](67-dynamics-lab.md#phases).

## What changes for players

1. Make braking and turning downhill predictable on all seven bikes. A dirt bike should complete the steep fire roads without routinely swapping ends. A road bike should still have less margin on loose terrain than a mountain bike.
2. Move bikes to Physical in normal play once they meet the checks below. Keep the saved driving setting and the temporary **O** comparison in `?lab`. Remove the bike warning only when the switch ships.
3. Add directly comparable road tests for three cars, then review the measured gaps before changing car grip. The current fast steering return, driver control of steering direction and stability under power remain requirements.

The [sports car calibration](#sports-car-sustained-cornering) now covers sustained cornering and the measured high-speed turning radius. The [fleet report](../docs/dynamics-lab/index.html#fleet) compares all 25 wheeled cars and utility vehicles. The public proving ground remains [phase 4](67-dynamics-lab.md#the-drivable-lab-lab).

## 3A. Bike braking and handling

The phase 2 model requests a fixed 60/40 front/rear brake split. On steep descents a lightly loaded rear tire can spend most of its available grip braking. Confirm when this occurs by recording each axle's load, requested and delivered brake force, remaining lateral grip, slip angle and time airborne alongside the first slide. Compare identical runs with and without braking. Also check the timing of impacts and loss of contact over terrain seams.

Use the same brake model for bicycles and motorcycles, with the vehicle's own geometry, mass, tires and suspension. Distribute braking according to usable contact load, leaving lateral grip for steering. Respect each tire's combined force limit and the rear-lift limit. A wheel in the air delivers zero force. Preserve the intentional rear lock and the mountain bike's hop and tricks. No route-specific tuning, hidden steering corrections, extra downforce or new limits on player speed. Existing optional mountain-bike assistance stays behind its flag. Test both aid states independently.

### Riding footage and handling checks

The review used sampled frames from five public clips, with closer sequences around the turns and landings below. The timestamps refer to the edits on Wikimedia Commons. Use the order of events as a reference. Camera motion, perspective and unknown playback speed limit the measurements. The footage gives no direct reading of brake pressure, grip, steering input or spring rates. A dust plume alone cannot establish wheelspin.

| Clip and time | Visible movement | What to check in the game |
| --- | --- | --- |
| Mountain Biking TV, [Mountain biking Downhill](https://commons.wikimedia.org/wiki/File:Mountain_biking_Downhill.webm), 0:58–1:03 and 1:19–1:22 | The leading rider moves through successive bends, comes back across the bike and changes lean for the next turn. The following camera rolls extensively. | Judge the lead bike against the trail edges. Track the direction of travel separately from handlebar angle, body heading and camera roll. |
| Trbowle TV, [DHi Bike Park Pohorje](https://commons.wikimedia.org/wiki/File:DHi_Bike_Park_Pohorje_2011_-_TrbowleTV.webm), 2:18.4–2:20.2 | From a fixed viewpoint the bike leans through the first dusty bend, comes closer to upright, then leans the other way. The torso and bike have different inclinations. | Test the change of direction under braking. A brief rear movement is acceptable if the path follows the bend and the bike recovers for the next one. |
| Same Pohorje race, 3:14.8–3:17.0 | The rider flexes over rocks, the front wheel lifts over the step, both wheels clear the ground, then the rider continues down the chute. | Allow short gaps in contact. Check the direction of travel after landing, suspension recovery and the ability to make the next turn. |
| anotherview, [Swiss motocross from an FPV drone](https://commons.wikimedia.org/wiki/File:Motorcross_in_Switzerland_as_filmed_from_FPV_drone.webm), 0:18.9–0:20.3 and 0:22–0:25 | The bike leaves nose-up, levels in flight and appears to land rear wheel first. The rider compresses and rises again. In the next shot a bike rounds a banked dirt turn, kicks up dirt and straightens uphill. | Exercise staggered wheel contact and a powered corner exit. Allow the rear to move under power while checking for persistent yaw after the turn. |
| Frank Vincentz, [ADAC MX Cup, Radevormwald 01](https://commons.wikimedia.org/wiki/File:Radevormwald_Hahnerberg_-_Motocross_-_MX-cup_2012_01_%28mT%29_ies.ogv), 0:00.6–0:03.8 | The rider in black and white follows a tight muddy rut, puts the inside leg out, then lifts the bike toward upright on exit. The following rider takes a similar arc. | Include a low-speed, tight dirt turn. Compare path radius and exit alignment. Treat the rider's leg as a visual cue only. |

[MX Cup 02](https://commons.wikimedia.org/wiki/File:Radevormwald_Hahnerberg_-_Motocross_-_MX-cup_2012_02_%28mT%29_ies.ogv) shows the riders waiting at the gate. It provides no moving launch reference. The game has no deforming ruts or rider weight controls. Keep rider animation and surface deformation outside this physics pass.

#### Repeatable checks

Run the mountain bike and dirt bike in both Physical modes at 120 Hz. These are game test inputs and limits. They are independent of the clips' playback times.

1. **Two linked turns.** On dirt descending at 10%, enter at 8 m/s. Follow two opposite 45° arcs of 18 m radius joined by 4 m of straight, then 15 m straight. Mirror the course. Use the existing trail follower and speed hold. Apply at least 25% brake with zero throttle for the first 0.3 s of the first arc. Require the travel direction to turn both ways in sequence, less than 2 m maximum path error, and less than 5° sideslip over the final 5 m. Fail a stop or missed exit. In the browser, confirm the drawn lean changes with the path and returns toward upright on exit. The game [renders lean separately](../src/engine/actors.ts) from the [balanced physics body](../src/physics/car.ts).
2. **Uneven touchdown.** On level dirt, start at 10 m/s horizontally and 1 m/s downward, both wheels clear, with the lower tire 0.15 m up. Repeat at 5° nose-up and nose-down, controls neutral. Record first load on each axle, suspension travel, pitch, yaw and path heading. Require the lower axle to load first, both to have carried load within 0.5 s of first contact, and heading change under 5° one second after contact. Check that the bike rolls on without a second launch. Do not force every landing to use one wheel order.
3. **Tight exit.** Follow a 90° dirt bend of 7 m radius at 5 m/s, then straighten. On the dirt bike, request half throttle from the final 15° of the bend through the first second of the straight. Repeat coasting from the same point. Require both runs to exit within 2 m of the intended line, with sideslip below 5° after 1 s on the straight and higher exit speed under power. Report peak sideslip and time to recover. Avoid forcing a slide to match the appearance of thrown dirt.

For each test record front and rear **separately**. Each visible bike wheel has two simulated contact points. Sum their normal loads and count the axle as loaded when the sum is positive. A [wheel leaving the ground](../src/physics/vehicle.ts) could retain its previous contact-patch values in phase 2. The [detailed recorder](../src/lab/telemetry.ts) must report zero transmitted force and usage and mark slip unavailable for unloaded points. Include a loaded → airborne → loaded unit case. Compare the path and heading across touchdown, including any continued rotation after grip returns. Keep the existing trail scores so the results remain comparable.

### Reproducible baseline and thresholds

Use the [existing trail driver](67-dynamics-lab.md#real-trails) at 120 Hz with the same map, lines, initial poses, lookahead, throttle and brake controller, and speed targets. Pin the six 150 m descents by edge and start point from the current JSON (edges 1933, 3664, 3626, 18485, 7307 and 7929). Run each at 8 and 12 m/s. Flag a changed fixture before comparing runs.

A **clean finish** reaches the last 3 m within the existing time limit (2.5 × path length ÷ target speed), stays within 6 m of the line and never exceeds 30° absolute sideslip while moving above 2 m/s forward or backward. Count each timeout, spin or departure as a failure, even if the rider later recovers. Record time, mean speed, peak drift and seconds above 5° sideslip for every run. For the new pass criteria also require mean progress (distance along the route divided by elapsed time) of at least 80% of target speed per clean run. The historical counts below use the existing finish and slip flags, before this additional speed check.

| Bike | Classic clean, on / off | Phase 2 Physical clean, on / off | Minimum Physical clean, on / off |
| --- | ---: | ---: | ---: |
| BMX | 3 / 2 | 2 / 2 | 5 / 4 |
| Road bike | 0 / 0 | 0 / 0 | 4 / 3 |
| Mountain bike | 11 / 5 | 10 / 5 | 11 / 8 |
| Scooter | 4 / 4 | 2 / 2 | 5 / 4 |
| Dirt bike | 9 / 8 | 7 / 6 | 10 / 9 |
| Sport bike | 6 / 6 | 5 / 5 | 7 / 6 |
| Cruiser | 6 / 5 | 5 / 5 | 7 / 6 |

These are gameplay goals for the 12 runs per bike and aid state. The dirt and mountain bikes must also finish all six 8 m/s runs cleanly with aids on. Keep the failed runs in the report, broken down by route, speed and aid state.

### Other release checks

- **Stopping.** Start at 12 m/s and brake fully on all 14 existing [hill cases](../src/lab/bench.ts), including both faceted 30% slopes where the Physical road bike currently fails. Each bike in each aid state must stay below 0.3 m/s ground speed for 0.5 s within 12 s, upright and without exceeding 30° sideslip above 2 m/s. Check total speed along the ground so a sideways slide cannot count as a stop. On previously successful smooth straight runs, stopping distance may grow by at most 10% against the same Physical setup.
- **Speed control.** Run both existing 25% faceted holds at 10 m/s for 8 s. Require no spin and mean forward speed of 8–12 m/s over the last 6 s. Repeat the dirt bike's rough dirt stop at 60 and 120 Hz. Stopping distances must agree within 10%.
- **Normal riding.** Preserve flat starts, stops, lean, wheel contact, steering return, mountain-bike jumps and landings, and the [downhill riding checks](52-autumn.md#downhill-mountain-biking). Test all seven in both Physical modes. Keep the Classic comparison and the 26 other lab vehicles unchanged in this step.
- **Browser.** After the unit tests and fix, ride the dirt bike on the first fire road at 8 m/s in normal play. Use the same starting pose as the bench and hold the brake to a stop with each aid setting. Verify Physical, the saved flags and an upright stop within 12 s. Switch bikes and reload to verify the preference. Check **O** still cycles all three setups only in the lab.

## 3B. Comparable road tests

Begin with a front-drive minivan, rear-drive sports car and all-wheel-drive RS Wagon. These match the game's drivetrain and approximate shape and wheelbase. The Sienna is a neighboring model year with a different powertrain. Use it as a comparison and label that difference. A visual reference alone does not establish a match for the other vehicles.

| Game ID and instrumented test | Curb mass | 0–60 mph | 70–0 mph | 300 ft skidpad | Phase 2 lab peak, aids on |
| --- | ---: | ---: | ---: | ---: | ---: |
| `minivan` · [2017 Toyota Sienna FWD](https://www.caranddriver.com/reviews/a15092846/2017-toyota-sienna-fwd-test-review/) | 4,602 lb | 6.8 s | 184 ft | 0.73 g | 1.009 g |
| `sport` · [2020 Porsche 718 Cayman GT4 manual](https://www.caranddriver.com/reviews/a32417763/2020-porsche-718-cayman-gt4-by-the-numbers/) | 3,149 lb | 3.7 s | 148 ft | 1.10 g | 1.398 g |
| `rs6` · [2021 Audi RS6 Avant](https://www.caranddriver.com/reviews/a34631077/2021-audi-rs6-avant-by-the-numbers/) | 5,031 lb | 3.1 s | 160 ft | 0.94 g | 1.356 g |

The Sienna result includes a stability-control limitation. The published acceleration figures use rollout. The existing lab peak is the best 0.5 s during a rising-speed left turn. Do not use that peak to calculate an error against full-lap performance.

Compare static front load share (`0.5 − cgBehind / wheelbase`) separately. The [2018 FWD Sienna data sheet](https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=.PDF&FileName=Vehicle+Factors+Attachment+-+2018+Toyota+Sienna+Expert+AutoStats-Master.PDF&ID=40484575) lists 56% front and 27.8 in unloaded CG height. [MotorTrend's manual 2021 GT4](https://www.motortrend.com/reviews/2020-bmw-m2-cs-vs-2021-porsche-718-cayman-gt4-comparison-review) has 44% front and [its 2021 RS6](https://www.motortrend.com/reviews/2021-mercedes-amg-e63-s-wagon-audi-rs6-avant-comparison-test-review) has 55% front. Label secondary references and model years separately from the timed tests. Leave unsourced CG heights and slalom results blank. The existing lane change is a different maneuver.

### Inputs and outputs

Use flat, dry pavement at 120 Hz, stock configuration and no damage. Run both Physical aid states. Keep existing Classic and Physical report fields intact. Follow the [published test procedure](https://www.caranddriver.com/features/a32018270/how-we-test-cars/) and [rollout change](https://www.caranddriver.com/features/a30085446/acceleration-testing-procedure-change-rollout/) as follows.

| Measure | Input | Output |
| --- | --- | --- |
| Launch | From rest, full throttle, straight, game brake floor of 0.02. Stop at 60 mph or 30 s. | Seconds from rest, first foot, and 3 mph to 60 mph. Compare from 3 mph for the Sienna and from 1 ft for the other two. Interpolate crossings. |
| Braking | Coast straight from 72 mph, apply full brake at 70 mph, throttle off. | Distance along the path from 70 mph to first speed under 0.3 m/s held for 0.5 s. A failure to stop within 15 s is a failed run. |
| Skidpad | Hold a 45.72 m radius, one settling lap then one timed lap per direction per target speed. Search from 0.30 g to 1.80 g in 0.01 g steps for the fastest clean lap in each direction. | Stay within 1 m of the circle with no wheel lift or spin. Report lap times, each direction's g from 4π²R/(9.81 × time²), and their mean. Mark a search limit explicitly. |

Store source URL, trim, year, test conditions, units, timing convention and value alongside each reference. Use 0.44704 m/s per mph, 0.3048 m per foot and 0.45359237 kg per pound. Show measured values, signed differences and status in the JSON and HTML from `npm run lab`. Keep all inputs local so tests run offline. Use a missing-data status for absent references and a separate failure status for incomplete runs.

For review, flag absolute errors over 5% in mass, 3 percentage points in front share, 0.05 m in CG height, 0.4 s in rollout-adjusted acceleration, 10% in braking distance or 0.05 g on the skidpad. These proposed bands identify gaps to investigate. A mismatch must remain visible even where a game target deliberately differs from the reference.

### Verification and next decision

Write unit tests first for conversions, timing interpolation, synthetic circular laps, both directions, off-line laps, incomplete stops, missing references and signed differences. Repeat the three vehicles at 60 and 120 Hz. Require agreement within 0.1 s, 2% stopping distance and 0.03 g. Regenerate the full report, verify the 33-vehicle roster and check that the comparison rows and links render in the browser.

Review the three results against the [phase 2 steering and pedal checks](67-dynamics-lab.md#steering-and-pedal-checks). Reducing lateral grip can widen the high-speed turns the player just improved. Quantify the radius at matched speed before proposing changes. Keep the RS Tron, Nightcar and Formula 88 as regression cases with their own game targets. Decide which measured gaps to close before extending calibration to the rest of the fleet.

## Results and next decision

### Bike behavior

The earlier 60/40 split sometimes asked for more braking than an unloaded rear wheel could provide. On edge 3664 at 8 m/s without aids, the dirt bike requested 566 N from a rear axle carrying 318 N and delivered 174 N just as it slid. On edge 3626 the first slide came at 1.05 s with the same motion even when the brake was disconnected. At that instant both rear points together carried only 64 N, compared with 4,772 N at the front. On edge 1933 the bike crossed a dip, hit the front hard and kept rotating after losing contact again. Brake distribution alone could not resolve those landings.

- [Physical brakes](../src/physics/car.ts) request the same fraction of current load on each front contact. Full pressure uses 82% of the rear-lift ratio, capped at 1.15 N per newton of load. The ratio is the horizontal distance from the center of mass to the front axle divided by its height above the wheel centers. Rear demand per newton is 80% of front demand. The existing ABS and combined-slip limits still apply. Manual lock still slides the rear.
- [The wheel model](../src/physics/vehicle.ts) represents a rider bracing low and rearward by offsetting 55% of the nominal longitudinal pitch moment under forward deceleration. This is a gameplay approximation. The model adds no normal force. Initial placement fits the terrain using the existing 0.5 m support span. During riding, forces act at the centers of the two halves of each tire tread. Using that narrow span for the initial plane fit made the Cascade start unstable.
- Outside the MTB's existing jump model, a rider absorbs angular motion while either axle is unloaded, with the same exponential decay as the MTB in flight. There is no target heading. With steering help, bicycles reserve 15% of peak slip and use the bike's cornering rating, including the MTB's existing bank adjustment. Motorcycles already have half the peak slip angle and reserve 5%. Applying the bicycle limit to motorcycles made the dirt bike run wide on two fast fire roads despite low sideslip. Realistic (No Aids) removes this steering limit. Linked brakes, ABS, balanced roll and impact damping remain.
- The [report](../docs/dynamics-lab/index.html#trails) keeps all 168 scored rides. [JSON](../docs/dynamics-lab/results.json) also includes a repeat with the brake disconnected, using the same initial pose, controller and speed target. The speed can diverge. A null slide means no qualifying slide occurred. Each slide includes the first sample past 5°, the last braking sample, the last hull impact time and unloaded seconds per axle over the preceding half second. Loads, requests, delivered service braking and available lateral force are in N. Rise is in m and angles are in degrees. The controlled bends and landings include separate axle readings.

The [MTB checks](../tests/unit/mtb.test.ts) now run on Physical, including the four gate runs, banked corner, 25° and 30° braking, hop, flight and step-down landing. The [browser check](../tests/e2e/68-vehicle-calibration.spec.ts) starts with S on the first fire road and holds the service brake directly on the in-game bike for the rest of the stop. S alone selects reverse below 0.8 m/s. The lean check drives the rendered bike through opposite turns on the runway.

Clean finishes out of 12 rides per bike, including the 80% minimum progress check, follow below. All 196 hill stops and 28 rough speed holds passed. Both off-road bikes cleared every assisted 8 m/s run. The failed rides are retained by route and speed in the report.

| Bike | Enabled | Disabled |
| --- | --- | --- |
| BMX | 7 | 6 |
| Road bike | 5 | 4 |
| Mountain bike | 11 | 9 |
| Scooter | 5 | 5 |
| Dirt bike | 12 | 11 |
| Sport bike | 9 | 9 |
| Cruiser | 8 | 7 |

### Car measurements before calibration

These baseline measurements use the cited tests above. The [interactive report](../docs/dynamics-lab/index.html#road-tests) shows the latest results. The 50 mph columns estimate radius in meters from speed squared divided by lateral acceleration, assuming the measured acceleration is sustainable at that speed. These are sensitivity estimates for a grip change, separate from the player's steering response or a measured full-lock turn.

| Vehicle | 0–60 s, on / off / reference | 70–0 m, both / reference | Full lap g, on / off / reference | Radius m, on / reference |
| --- | --- | --- | --- | --- |
| Minivan | 7.204 / 6.804 / 6.800 | 44.41 / 56.08 | 0.760 / 0.760 / 0.730 | 67.0 / 69.8 |
| Sports car | 3.996 / 3.790 / 3.700 | 40.08 / 45.11 | 1.373 / 1.332 / 1.100 | 37.1 / 46.3 |
| RS Wagon | 3.773 / 3.773 / 3.100 | 37.44 / 48.77 | 0.904 / 0.904 / 0.940 | 56.4 / 54.2 |

All three are lighter than their references by 6.6–9.1%, but all three front load shares are within 2 percentage points. The Sienna CG comparison is within 1 cm. The minivan's launch gap drops from 0.404 s to 0.004 s with assistance off. The RS Wagon's 0.673 s gap persists in both modes. The early short-window peaks overstate the sustained result most on the RS Wagon.

The original [held-steering test](../src/lab/maneuvers.ts) estimated curvature by dividing body lateral acceleration by forward speed squared. During heavy braking the car can point across its direction of travel. On the sports car that estimate suggested a 5% decrease in curvature. Measuring the change of travel direction per meter on the same baseline instead showed an 11% increase. All comparisons below use the path directly.

### Braking and launch calibration

Apply the existing road-test bands to service braking on the minivan, sports car and RS Wagon and to rollout-adjusted launch times in both Physical modes. Use the same tests at 60 and 120 Hz. Keep the Classic reference, all other vehicles, curb masses, power, lateral grip and steering rates unchanged. The sports car's lateral discrepancy stays visible pending a separate decision about its turning radius.

- [x] Stop within 10% of each published distance and launch within 0.4 s of each applicable rollout time. Check the timing and distance tolerances above at both rates.
- [x] In the same settled 45.72 m turns, compare 40% and full braking to lift-off. Record curvature, speed and peak sideslip. Require progressively stronger deceleration, continued travel in the commanded turn and under 10° peak sideslip in the first second. Keep the phase 2 steering, handbrake, lane-change and power checks.
- [x] Test the actual road-wheel and pedal behavior on the runway in both browsers. Compare the saved 33-vehicle report with the previous run and flag changes outside these three Physical setups.

The [vehicle settings](../src/gameplay/vehicles.ts) specify full service brake demand as a multiple of vehicle weight and the fraction sent to the front axle. The old 1.30 and 60/40 split drove both minivan axles into ABS during a dry stop. The wagon could deliver almost the whole request. Reducing pressure and changing the split independently keeps [combined tire force, ABS and stability braking](../src/physics/car.ts) intact. The sports car retains 0.312 times vehicle weight per axle at maximum trail-braking assistance. Lower service pressure also reduces the drag of the game's 2% brake input during a launch. This alone brought the assisted minivan inside the acceleration band.

| Vehicle | Demand / front share | 70–0 m before → after, both modes | 0–60 s with rollout, on / off | 0–60 s from rest, on / off |
| --- | --- | --- | --- | --- |
| Minivan | 0.850 / 70% | 44.41 → 55.92 | 7.033 / 6.637 | 7.309 / 6.866 |
| Sports car | 1.065 / 56% | 40.08 → 45.11 | 3.971 / 3.762 | 4.276 / 4.058 |
| RS Wagon | 0.990 / 62% | 37.44 → 48.67 | 3.282 / 3.282 | 3.560 / 3.560 |

The wagon had unused tire capacity on both axles at launch. Its Physical launch limit increased from 0.72 to 0.81 g. At full throttle it sends about 51% forward, down from 61%, to use more of the loaded rear axle and leave the front tires room to turn. The RS Tron still wins from rest with either aid setting.

With aids enabled, each entry below compares the curvature one second after the pedal change with the settled 45.72 m circle. A ratio over one means the path tightened. The arrows show the old and new ratios. Speed changes during braking, so these ratios measure pedal response at held steering, separate from the matched-speed radius estimates above.

| Vehicle | Entry g | Full throttle | Lift | 40% brake | Full brake |
| --- | --- | --- | --- | --- | --- |
| Minivan | 0.577 | 0.679 → 0.679 | 1.038 | 1.420 → 1.208 | 1.661 → 1.515 |
| Sports car | 0.747 | 1.114 → 1.114 | 1.012 | 1.063 → 1.067 | 1.106 → 1.143 |
| RS Wagon | 0.736 | 0.684 → 0.730 | 1.032 | 1.229 → 1.170 | 1.907 → 1.471 |

[Unit checks](../tests/unit/calibration.test.ts) cover both aid settings, wet pavement, 60 and 120 Hz road tests and the RS Tron comparison. Full-brake curvature must stay between 0.9 and 1.6 times entry and wagon power-on curvature above two thirds. Peak sideslip under braking stayed below 2.5°. The [browser tests](../tests/e2e/68-vehicle-calibration.spec.ts) use W, S and S+D on the runway. The lab report lists exit speed and peak sideslip alongside each curvature ratio.

All 84 hill stops passed. Lane-change speeds held at 54, 80 and 60 km/h respectively. All 30 other vehicles and the Classic results were unchanged. On the 12 trail runs per aid setting, counting finishes below 30° sideslip, the sports car improved from 8 to 9 in each setting. The wagon stayed at 10. The minivan stayed at 9 unassisted and fell from 10 to 9 assisted. On the 34% third fire road at 8 m/s it crossed the 6 m departure threshold. Varying the front share from 65% to 72% did not recover that run. Keep the failure visible and the same calibration across routes.

**Before cornering calibration.** The sports car sustained 1.373 g with aids and 1.332 g without, against 1.10 g in the comparison. Matching the reference could widen its estimated 50 mph radius by 9.2 m with aids. Compare matched-speed turns and pedal transitions before changing grip. Retain steering release, assisted handbrake, power-on and lift-off checks, including the separate RS Tron, Nightcar and Formula 88 targets.

### Sports car sustained cornering

Preserve initial steering response and calibrate sustained cornering on pavement. Run both Physical aid settings on the existing skidpad. Keep the 80 km/h lane change, launch and stop bands, steering return, tire limits, pedal and handbrake checks. Keep the Classic reference and all other vehicles unchanged.

- [x] On the 300 ft skidpad, mean lap acceleration must be within 0.05 g of 1.10 g at 60 and 120 Hz with either aid setting.
- [x] Start at 50 and 100 mph on flat dry pavement. Hold speed with the lab driver and hold full assisted steering in both directions for four seconds. Measure path curvature and distance in the fourth second. Keep speed within 2% and sustain more than the 1.06 g rating, with peak sideslip under 10°. Compare the initial 0.5 s with the previous tune.
- [x] Check that the change is progressive and reversible, repeat the power, lift and brake transitions, and verify in both browsers. Record the radius tradeoff and compare all 33 vehicles before deciding which tune to retain.

**Why the limit varies.** In a trial, reducing the tire coefficient from 1.495 to a constant 1.21 brought the assisted skidpad to 1.122 g. It also lengthened the rollout launch to 5.054 s and missed the 80 km/h lane change by 0.68 m. The [retained setup](67-dynamics-lab.md#tires) uses 1.495 for a fresh turn and blends toward 1.17 under sustained lateral load. It filters the signed change of travel direction times speed, so a brief lane change and a long bend use different parts of the same response curve. This is an approximation chosen for gameplay. The test source provides a lap average and does not specify this transition. The coefficient applies to the shared tire force limit in both aid settings. A straight start, an immediate brake stop and a quick lane change all retain their previous grip.

**Measured turns.** The [new report rows](../docs/dynamics-lab/index.html#road-tests) use full right input throughout and a speed controller on the pedals. Each radius comes from distance divided by change in travel direction over the fourth second. The 50 mph full-lock measurement before calibration differs from the 37.1 m estimate above because the lap and full-lock tests use different steering inputs.

| Target | Aids | Previous radius | Calibrated radius |
| --- | --- | --- | --- |
| 50 mph | Enabled | 36.4 m | 46.1 m |
| 100 mph | Enabled | 143.1 m | 181.2 m |
| 50 mph | Disabled | 57.4 m | 58.7 m |
| 100 mph | Disabled | 231.0 m | 235.3 m |

With aids off, full lock takes the front tires beyond their peak slip. Less steering can turn the car more tightly. The assisted car still changes travel direction by about 14.2° at 50 mph and 5.1° at 100 mph in the first half-second. The [tests](../tests/unit/calibration.test.ts) require at least 95% of that response in either direction. They also check release, reversal, lift, power, full braking and intentional rear lock after four seconds of continuous turning.

**Results.** The 120 Hz full-lap mean fell from 1.373 to 1.103 g with aids and from 1.332 to 1.123 g without. Both rates and aid settings met the 1.10 ± 0.05 g target. Launch times and straight stops were identical to the previous run. Both modes cleared the 80 km/h double lane change, stopped on all 14 hills and retained 9 of 12 clean trail finishes. Classic and all 32 other vehicles matched the previous report.

At the original 0.747 g entry the sports car kept the same lift and braking results. Flooring the throttle increased peak sideslip from 5.61° to 6.55° with aids and from 23.08° to 24.21° without. In the unaided run it retained 91% of the original curvature one second after applying power, down from 99%. This is the main tradeoff to check in a player drive. In Chromium and Firefox the car turned in, settled into the bend and straightened after releasing D on the runway. Both browsers also passed the Lagunitas Ridge pedal transitions.

### Fleet calibration

Calibrate the remaining wheeled vehicles in Physical one at a time. Include the Formula 88, utilities, farm tractor, buses and articulated transporter. Keep the existing three instrumented comparisons. Use gameplay targets for the others based on the [vehicle descriptions](../src/gameplay/vehicles.ts), the intended drivetrain and the relative pace of the three reference cars. A matching body shape does not establish an identical powertrain. Preserve Classic, mass, peak power, steering rates, the bike work, snowmobile and tracked handling.

1. Check both aid settings from a standing start with full throttle and 2% brake. Record the time to 60 mph and distance to brake from 50 mph to below 0.3 m/s. For the Humvee, fire apparatus, plow and buses use 40 mph for both. Use 20 mph for the tractor. A timeout fails. Verify each against its own game range in the [fleet checks](../tests/unit/fleet-calibration.test.ts). Retain the published tests separately.
2. At 30 mph (20 on the tractor), hold full right and power for 1.5 s on level pavement. Release both for 1.5 s. Require assisted slides below 15° and final sideslip below 3° with either setup. Keep a visible assisted slide on the powerful rear-drive cars. Verify a manual rear lock still works. Repeat the 25% uphill start and the existing lane-change, high-speed steering and pedal checks.
3. Compare sustained turns at matched target speed with actual speed reported. Keep cold and warm Formula behavior separate. Preserve hill starts and the rally car's dirt capability. Rebuild the report and compare every model and mode. Check normal gameplay and report rows in both browsers.

**Choosing targets.** The three cited instrumented tests remain the direct comparisons. The other ranges are deliberately broad. For context, Car and Driver recorded 8.5 s to 60 mph and 0.81 g for the [1987 GTI 16V](https://www.caranddriver.com/reviews/a60895480/1987-volkswagen-gti-16v-archive-test/). This supports an eight-to-nine second hot hatch with quick turn-in. The [2017 Explorer Platinum](https://www.caranddriver.com/reviews/a15098885/2017-ford-explorer-platinum-test-review/) recorded 5.8 s and 0.83 g with a 365 hp engine. The game's 190 kW SUV should be slower, still pulling strongly with all four wheels. Published timing conventions and trims differ. Do not score those two as exact matches. For the fictional cars use the game's handling descriptions and the performance order below.

**Driving checks.** The [fleet table](../docs/dynamics-lab/index.html#fleet) reports the results for both aid settings, including the actual speed and radius together. At full lock, a heavy or underpowered vehicle can lose speed even with the throttle open. A smaller radius at a lower speed does not imply better grip. The independent [road tests](../docs/dynamics-lab/index.html#road-tests) still use rollout, interpolated braking and two complete timed laps. Fleet launches start from rest with cold tires. Fleet stops use the first 120 Hz step below 0.3 m/s and measure straight-line distance.

| Vehicle | Intended character and decision |
| --- | --- |
| RS Tron | Keep the 0.85 g launch, long travel and dirt tires. Shift four points forward under power. More rear drive made partial lock harder to catch than full lock. |
| Nightcar | Strongest road-car grip and the biggest assisted power slide. The 0.74 g launch limit gives the rear tires room to recover after lift. |
| Coupe | Light, playful rear-drive car. Keep a visible slide but reduce the spin on a hard exit with a 0.54 g limit. Retain the game's drivetrain even though the body reference differs. |
| Webcar | Short, quick and stable. Keep the six-point forward shift at full throttle. Test intermediate steering inputs with the aids off. |
| RS Wagon | Keep its tested braking, launch and torque split. Reduce sustained grip so a long fast bend requires more road than the lighter sports car. |
| Sports car | Keep the [previous calibration](#sports-car-sustained-cornering), including the quickest road-car double lane change. |
| Police cruiser | Rear-drive response midway between sedan and coupe, with more front braking to stay composed under a full pedal. |
| Sedan | A steady front-drive car with progressive acceleration and a wider line under power. |
| Hatchback | Give the front-heavy hatch sharper sustained cornering than the compact, with more braking at the front. |
| Compact | Modest launch, lighter braking and less sustained grip than the hatchback. |
| Wagon | More pull than the compact but softer launches and longer stops than the sedan. |
| Maluch | Keep its slow climb to highway speed and rear-engine agility. Move brake force forward enough to preserve the longer wet stop. |
| Minivan | Keep the established launch and family-car braking. Reduce sustained grip in an extended full-lock bend. |
| Off-roader | Short gearing for climbs and a deliberate pace on pavement. Keep the tires working through brake application on steep dirt. |
| Trail pickup | Stronger launch than the off-roader, with extra drive at the rear. Balance pavement stopping with downhill control over bumps. |
| SUV | Quicker than the off-roader, with more front brake force to match the weight transfer. |
| Humvee | Deliberate pull on pavement and plenty of traction on steep dirt. Favor keeping all six assisted fire-road runs clean. |
| Fire engine | Heavy, progressive launch and generous stopping room. Retain enough pull to start on hills. |
| Wildland engine | Quicker launch and shorter stop than the pumper. Keep its 50 km/h double lane change and AWD climb. |
| Snowplow | Retain winter tires and slower initial response than the pumper. |
| Farm tractor | Meter the low-speed torque and give a full stop from 20 mph enough distance for steering. |
| City bus | Gentle start and the longest 40 mph stop of the buses. |
| School bus | Slightly slower launch and slightly shorter stop than the city bus. |
| 18-wheeler | Keep the fifth-wheel steering and hill allowance. Leave the most braking room from 50 mph. |
| Formula 88 | Fastest cornering and shortest 50 mph stop. Blend the cold launch into its full warm rating with the existing tire heat, retaining aero and the warm 100 km/h target. |

**Guardrails.** Keep the existing power, mass, steering return, ABS and individual tire force limits. Calibrate through the vehicle's Physical settings. When the level-road limit is below 0.4 g, the drive can supply extra uphill pull up to 0.4 g, subject to engine power and traction. This represents using a lower gear. The transporter keeps its earlier separate allowance. Test both aid settings from rest with more than 10 m horizontal progress in six seconds on a 25% paved slope. Test the wet stop independently of the dry band. The final recovery check measures peak absolute sideslip over the last quarter second after release.

#### Fleet results

All 25 vehicles passed their individual launch and stop bands in both Physical modes. The 30 mph slide test left less than 0.14° residual sideslip on every vehicle in the final quarter second (20 mph for the farm tractor). In the same test without aids, before the changes, the Nightcar still had 34.7° and the coupe 53.1°. Holding the handbrake still produces a deliberate slide. Full throttle at partial lock exposed more yaw than full lock in early RS Tron and Webcar trials. Both now stay below 18° peak slip in the [intermediate-input checks](../tests/unit/fleet-calibration.test.ts).

| Selected vehicle | Standing 0–60 mph, aids on, s | 50–0 mph, m | Peak sideslip during power slide, on / off |
| --- | --- | --- | --- |
| RS Tron | 3.45 | 24.71 | 5.05° / 3.32° |
| RS Wagon | 3.57 | 25.05 | 4.55° / 3.30° |
| Webcar | 3.69 | 23.51 | 5.33° / 5.28° |
| Nightcar | 3.93 | 22.21 | 11.19° / 8.90° |
| Sports car | 4.28 | 23.26 | 5.88° / 2.83° |
| Coupe | 5.57 | 25.81 | 9.16° / 5.56° |
| Trail pickup | 6.38 | 29.06 | 1.95° / 1.62° |
| Police cruiser | 6.83 | 26.88 | 8.55° / 4.30° |

The table measures the same full steering input in both modes. With aids off the front tires can scrub at full lock, so the car can push wide and show less sideslip. The held-steering test starting on a settled circle shows a different power-on response. Use both results when judging drifting. The RS Wagon's assisted full-lock radius at a 50 mph target changed from 37.5 to 46.7 m, while its full lap averages 0.899 g. The minivan's radius increased from 49.8 to 53.0 m. All three reference cars remain in their launch, braking and full-lap bands at 120 Hz.

All 700 hill stops passed. Every previous lane-change speed held in both aid settings. The saved Classic results, bike and snowmobile runs and descent fixtures matched the prior report. Across the cars with real trail runs, count a finish below 30° sideslip with no more than 6 m drift. Assisted clean finishes changed from 178 to 177 and unaided finishes from 170 to 168. On 12 attempts each, the assisted Maluch fell from 8 to 6 and the coupe rose from 9 to 10. Unaided, the SUV, Webcar and Humvee lost one each and the hatchback gained one. The pickup and off-roader retained their previous totals after a brake balance pass. The setup stays the same across routes.

**Browser verification.** Chromium and Firefox both passed the keyboard launch order (bus, compact, pickup, Nightcar, RS Tron), coupe power slide and recovery, storm braking, high-speed steering release, handbrake direction, Formula selection and reference-car runway tests. Both also checked the 50 fleet rows and the separate published comparisons in the generated report.

### Playground tuning follow-up

This pass revises the previous power constraint at player request. Keep the existing Physical drive force, friction ellipse, steering return, AWD layout and always-on wheel contact limits.

1. From rest with the normal 2% brake, hold full power and either steering key for four seconds. In Physical with aids every lab vehicle must turn the requested way, stay upright and be moving forward above 4 m/s at the end. Retain stability intervention on a genuine slide.
2. Increase the catalog power of all land vehicles by 15%, except the hatchback and off-roader which get 25% total. Keep the speed ratings. Target 0–60 mph in under 7.5 s for the hatch and 8 s for the off-roader. Give the front-drive hatch a quicker response to a short steering input and preserve recovery after release.
3. Use the existing first-gear and tire limits. With either aid setting, start uphill on a dry 40% dirt grade and cover at least 5 horizontal meters in six seconds in the wildland engine, off-roader, trail pickup, mountain bike and dirt bike. The sports car and Formula 88 should fail the same climb. Keep the SUV capable on a moderate grade.
4. Test individual contact grip on dirt, grass and sand. The trail vehicles should have more grip than the SUV, the SUV more than a road car and the performance tires the least. Preserve the separate pavement, ice, snow and wetness rules. Check the lab keyboard controls and repeat the fleet tests.

#### What changed after the playground drive

**Tight turns.** The hatchback used to settle at 1.87 m/s with full steering and power while its rear axle tracked within about 0.1° of straight. Stability control mistook the normal inward motion of the center of mass for a slide. The [revised stability check](67-dynamics-lab.md#light-aids) discounts that motion. The hatchback also builds steering input 30% faster and launches at up to 0.52 g. Test the change in direction during the first 100 ms of steering at 10 m/s against the compact. Keep the existing quick release and check a launch from preselected full lock with the real keyboard controls.

**Power and gearing.** The [catalog](../src/gameplay/vehicles.ts) uses the original wattage as the power at rated speed. Use it to set coast-down drag, then taper the extra power over the last tenth of the speed range. First gear limits available wheel force independently of peak power. At each driven wheel, force times radius gives the equivalent torque. The tire and its load determine how much of that force reaches the ground. Four-wheel drive stays engaged automatically on the off-roader, pickup, Humvee and wildland engine. There is no separate gearbox or 4×4 control.

| Vehicle | Level launch limit | Climbing limit |
| --- | --- | --- |
| Off-roader | 0.49 g | 0.72 g |
| Trail pickup | 0.51 g | 0.65 g |
| Humvee | 0.31 g | 0.65 g |
| Wildland engine | 0.29 g | 0.62 g |
| Tractor | 0.39 g | 0.65 g |

The mountain bike's short gear reaches full pedal force at 3 m/s. For the dirt bike the rider accounts for the force spent countering gravity before easing the throttle to turn. The wheelie and tire limits remain in force. Measure the slope from tire contacts so pitching up on level ground cannot supply extra drive.

**Tires.** Each Physical wheel reads the terrain under it in the current step. The tread multiplier scales the dry or wet surface coefficient and works with the existing off-road rating. This sets baseline grip for drive, braking and steering. The [slide recovery pass](#recovering-a-slide-on-grass-and-dirt) adds resistance to braking and lateral slip. A road bicycle keeps narrower tires than the BMX or mountain bike. On cars, the trail tires have a larger advantage over road tires on sand than on packed dirt. The SUV falls between the sedan and the trail vehicles. The sports car and Formula 88 lose the most on grass and sand. Snow, ice and pavement keep their own grip rules.

#### Follow-up measurements

With aids on, standing 0–60 mph changed from 8.48 to 6.42 s for the hatch and 9.49 to 6.73 s for the off-roader. The pickup remains quicker at 5.95 s. The RS Tron reaches 60 mph in 3.36 s, followed by the RS Wagon in 3.47 s. The published reference comparisons retain their own timing conventions.

The [playground checks](../tests/unit/playground-tuning.test.ts) start from rest on a dry dirt slope at full throttle with the normal 2% brake. Distances below are horizontal meters gained or lost in six seconds with aids enabled. Grade is vertical rise divided by horizontal distance. The 40% slope rises four meters for every ten forward.

| Vehicle | 25% | 40% | 50% |
| --- | ---: | ---: | ---: |
| Off-roader | 67.2 | 48.2 | 35.4 |
| Trail pickup | 60.8 | 37.7 | 24.7 |
| Wildland engine | 32.8 | 25.4 | 18.4 |
| SUV | 24.0 | 1.2 | −0.8 |
| Mountain bike | 22.5 | 14.0 | 5.3 |
| Dirt bike | 67.4 | 43.5 | 28.6 |
| Sports car | −1.3 | −23.2 | −35.3 |

On the real map, reverse the six 150 m downhill routes and enter at 6 m/s. Both bikes finish the three paths with either aid setting. The dirt bike also finishes fire roads 2 and 3. Fire road 1 averages 35% uphill and reaches 84% over a two-meter section. Stalling there is acceptable. The [bike checks](../tests/unit/bike-dynamics.test.ts) keep that road in the downhill tests.

All 700 downhill braking runs completed across the 25 four-wheel vehicles and both aid settings. The Formula 88 takes about 47 m to stop from 12 m/s on a smooth 30% dirt descent and 59 m on the faceted version. Every previous lane-change speed held. Both Classic modes matched the previous saved figures across all 33 lab vehicles.

Loose ground now separates the fleet more sharply. Using the same clean-finish definition as the previous fleet pass, the off-roader, pickup and wildland engine each improved from 10 to 11 assisted downhill finishes out of 12. The sports car fell from nine to three, and the Nightcar from nine to one. Across the cars the total changed from 177 to 139 assisted and 168 to 125 unassisted. These runs use the same 8 and 12 m/s targets even on road tires.

### Large vehicle top speeds

Measure speed in Physical with both aid settings on level, dry pavement. Start from rest with full throttle, the normal 2% brake and no steering. The HUD should show 70 mph for the city bus, 65 for the school bus and fire engine, 60 for the snowplow and wildland engine, and 30 for the farm tractor. Reach the displayed speed within 60 seconds and stay within 0.25 mph of the target at 90 seconds. The Humvee and transporter already exceed 60 and 70 mph respectively. Leave the tracked tank and faster vehicles alone.

Keep the fleet acceleration and braking comparisons at their existing speeds even when a new rating crosses the original cutoff. Retain the previous peak power and climbing force. Coasting, braking and downhill travel must still follow the applied forces.

The [speed checks](../tests/unit/fleet-calibration.test.ts) run at 120 Hz. Both aid settings gave the same straight-line speeds. The time column measures the first time the rounded speedometer reaches the target.

| Vehicle | Previous mph | Now mph | Time from rest |
| --- | ---: | ---: | ---: |
| City bus | 53.5 | 70 | 51.9 s |
| School bus | 51.5 | 65 | 45.4 s |
| Fire engine | 61.6 | 65 | 35.8 s |
| Wildland engine | 58.5 | 60 | 23.7 s |
| Snowplow | 61.7 | 60 | 30.0 s |
| Farm tractor | 26.4 | 30 | 4.5 s |

With less drag the wildland engine carried more speed through the 50 km/h double lane change. Raising its tire grip from 1.10 to 1.16 kept it clear of the cones.

### Top speeds against the real cars

**Requested 2026-12-21.** The sports car ran out of speed at 162 mph and the RS Wagon at 174, and it took the wagon over a minute to get there. Neither was short of power: both matched the real cars to 100 and 150 mph. `topSpeed` is a rating that sets air drag from the engine's output. Rolling resistance and the standing brake demand take another 4 to 6 mph, so a car never reaches its rating. Both ratings were also below the real car's top speed.

Every road car should reach its real counterpart's top speed on level, dry pavement in Default and both Realistic models. Set the rating high enough above the real figure to cover the difference. A car whose maker limits its speed (the RS Wagon, the minivan) gets a limiter: `physical.governed` is the share of spare power it takes over the last 5% of the rating. The rest goes to air drag, so a smaller share pulls harder up to the limit.

| Car | Real car | Was | Now |
| --- | --- | ---: | ---: |
| Sports car | 718 Cayman GT4, [188 mph](https://newsroom.porsche.com:443/dam/jcr:a6e80e45-d9d7-4cb8-a43d-16a6da449e0b/2020_718_Cayman_GT4_and_718_Spyder_tech_specs.pdf.PDF) | 162 | 189 |
| RS Wagon | RS 6 Avant with its raised limiter, [190 mph](https://www.audi.com/en/the-audi-rs-6-avant-and-the-new-audi-rs-6-avant-performance-12345/engine-12348) | 174 | 192 |
| Hatchback | Golf GTI 16V, [124 to 126 mph](https://www.encycarpedia.com/volkswagen/86-golf-gti-16v-usa-halvkombi) | 111 | 126 |
| Sedan | BMW 328i, limited to about 130 mph in the US | 119 | 130 |
| Compact | Dodge Neon 2.0, [117](https://www.parkers.co.uk/chrysler/neon/saloon-1996/20-lx-4d/specs/) to 124 mph | 98 | 117 |
| Minivan | Toyota Sienna, limited to [117 mph](https://autos.yahoo.com/2017-toyota-sienna-fwd-204500043.html) | 106 | 118 |

The sports car passes 180 mph within 30 seconds of a standing start and the RS Wagon 185. Everything else already matched its counterpart or a deliberate game figure: coupe 141, police cruiser 128, SUV 118, wagon 115, pickup 113, off-roader 97, Maluch 69, RS Tron 135, Nightcar 195 (still the fastest car on the road), Webcar 131, Formula 88 209, sport bike 141, cruiser 108, dirt bike 78, scooter 53 (60 since 2026-12-21, by request, with 30% more power). The [rally cars](86-rally-cars.md) set their own.

Aircraft and boats were checked the same day, level and flat out: Cessna 131 mph, Super Cub 103, Beaver 122, tanker 309, Iskra 469, F-16 1,055 at 900 feet with the afterburner lit. The bowrider and Sea Pickle do 45 mph, the speedboat 105, the jet ski 56 and the yacht 34. None needed changing.

[The top speed checks](../tests/unit/top-speeds.test.ts) hold every wheeled vehicle to its figure within 2 mph.

**Checks that moved with it.** The sports car now reaches the first right at Lagunitas Ridge about 7 mph faster, so it needs braking earlier. It can still be held to the apex, but fewer key timings work: in one style, 12 of the 315 tried against 51 before. On the Realistic model, three fire-road descents and one lane change were on the edge of failing both before and after, where a tenth of a m/s decided it. They moved to cases with some margin. Counting descents from 0 as the checks do, that's the hatchback on descent 1 at 12 m/s, the sports car on 3 at 8 m/s and the sedan on 1 at 12 m/s. The sports car's lane change stays at 80 km/h, on a line that spreads the swerve over a little more road.

### Recovering a slide on grass and dirt

With either aid setting, brake from 40 mph to below 0.3 m/s on level dry grass and dirt. Also release the controls with 10 m/s of purely sideways velocity. For the sports car, Nightcar and Formula 88, target stops within 44 m on grass and 30 m on dirt, with sideways travel below 18 m and 12.5 m respectively. Keep the off-roader's shorter stops, and preserve the distinction between pulling uphill and braking downhill. At a tire's traction limit the service brake should develop more force than full drive even with traction control disabled. Keep the effect local to each exposed surface, including locked tires. Do not add grip to snow, ice or pavement.

The [wheel model](67-dynamics-lab.md#tires) gives a larger braking and sliding benefit to treads with less bite under power. Slick and performance tires also gain some forward traction on grass. Dirt launch grip stays the same to preserve the climbing differences. Trail and knobby tires already have good stopping and cornering grip here. The new effect leaves them unchanged.

| Vehicle | Grass stop, m | Dirt stop, m | Sideways on grass, m | Sideways on dirt, m |
| --- | ---: | ---: | ---: | ---: |
| Sports car | 53.0 → 33.5 | 35.1 → 27.8 | 21.6 → 13.7 | 14.2 → 11.3 |
| Nightcar | 48.5 → 30.5 | 32.0 → 25.3 | 19.7 → 12.4 | 12.9 → 10.3 |
| Formula 88 | 69.6 → 37.0 | 34.6 → 27.1 | 30.4 → 15.9 | 14.8 → 11.5 |
| Coupe | 36.8 → 28.3 | 26.7 → 23.1 | 14.9 → 11.5 | 10.8 → 9.3 |
| Off-roader | 20.0 → 20.0 | 18.9 → 18.9 | 7.3 → 7.3 | 6.4 → 6.4 |

The [fleet check](../tests/unit/playground-tuning.test.ts) uses a common 12 m/s entry for all 32 wheeled vehicles, including bicycles and trucks. Each stops upright within 19 m on dry grass and 15 m on dry dirt with either aid setting. The full lab retains all 700 downhill stops and all prior lane-change speeds. Across the four-wheel vehicles, clean descents on the real map rose from 139 to 160 with aids and from 125 to 151 without. Assisted finishes for the sports car rose from three to six and the Nightcar from one to seven out of twelve each.

### Physical handling consolidation

Use one tire and inertia model from construction for all wheeled vehicles. Player settings change only the aids. Mission and pursuit drivers retain their own aids. Preserve differential steering and box inertia for tracks and leave aircraft and boats independent. In the lab O alternates aids on and off without changing the saved preference.

Compare the 33 vehicles at both aid settings against the pre-cleanup Physical measurements. Preserve steady turns, response, launch, braking, lane changes, traction, hill and trail performance. Keep the saved baseline independent of report generation. Use the assisted Physical skidpad to set a shared pedal-test entry speed. Retain historical Classic measurements as data only.

On 17 December 2026 the full lab reproduced all 1,770 comparable result groups across both aid settings, including 700 successful downhill stops out of 700. Only the 66 mid-corner pedal tests changed, because their entry speed now comes from the assisted Physical skidpad. The [regression test](../tests/unit/dynamics-lab-baseline.test.ts) checks five steady-circle and step-steer figures against the [pre-cleanup measurements](../tests/fixtures/driving/physical.json).

### Braking while turning

A 17 December follow-up measured the path during the first 100 ms of braking, ahead of the lab’s one-second reading. From a steady 0.5 g turn on dry pavement, immediately applying full pedal reduced curvature by 27% on average over those 100 ms across the 25 cars and utility vehicles. Applying 20% pedal reduced curvature by about 1% initially. After half a second every car’s path had tightened under light braking.

- A tap of S or ↓ while steering in a bend now applies partial braking. A held key reaches full pedal in about 0.32 s. Analog controls and straight stops remain direct. The [keyboard and pedal tests](../tests/unit/corner-braking.test.ts) measure path curvature, front axle load share and speed.
- The Formula 88’s hubs sit 15 mm above the CG. A minimum brake lever arm prevents a reversed weight shift. This is the only car in the fleet that needs the correction. Its light-braking curvature ratio on the lab skidpad rose from 1.029 to 1.050 with aids. Its 50 mph stop changed from 16.36 to 16.33 m. All 700 downhill stops still pass. The circuit test compares lines 30 m into Turn 2 so both cars have reached the same point.
- With traction control on, wet loose surfaces reserve more rear grip as a slide develops. The [wet-ground checks](../tests/unit/wet-ground.test.ts) include recovery while maintaining 30% throttle on wet grass and mud.

### Handbrake and runoff

The [keyboard study](../docs/dynamics-lab/keyboard.md) and [replay script](../docs/dynamics-lab/keyboard.mjs) cover the December 19 handling checks. The [driving spec](04-driving-physics.md#handbrake-and-mixed-surface-regression-checks) lists the repeatable inputs. Distances use level, dry ground with either aid setting.

- [x] Release or reverse steering and engage Space together. Unwind immediately on keys and stick. Locked rears contribute no drive at rest. A front-drive car can still pull away.
- [x] Mirror a turn crossing a road edge. Use both sides for axle slip limits and current contacts for grip and drag. Exclude bare and overlaid ice from off-road bonuses.
- [x] With the sports car, Nightcar and Formula 88 stop from 40 mph within 48 m on sand and mud. Arrest a 10 m/s sideways slide within 21 m. Keep each distance shorter than on ice and longer than in the off-roader. Keep the dirt and grass tests.
- [x] At Lagunitas station 3800 m, offset +11.1 m, aim 0.1 radians outward at 18 m/s. Use S+A in the [browser](../tests/e2e/68-vehicle-calibration.spec.ts). Both the sports car and cold Formula 88 slow below 12 m/s within 2.4 s and stay inside +19.5 m at 480 ms samples.
- [x] Keep prior clean real-trail finishes, lane-change speeds and 924 downhill stops. The coupe uses 1.025 off-road grip and the Humvee shifts seven points forward under full throttle. These adjustments preserved the unaided fire-road checks.

### Keyboard cornering and drift tests

The approved [tire model](81-tire-model.md#3-keyboard-and-drift-checks) adds wheel-speed, differential, braking and recovery checks. The [handling report](../docs/dynamics-lab/rotation.md) compares the final cars with the [original keyboard study](../docs/dynamics-lab/keyboard.md). Earlier calibration tables above are historical. The [live report](../docs/dynamics-lab/index.html#road-tests) uses the existing references.

| Vehicle | 0–60 mph with rollout | 70–0 mph | 300 ft lap g, on / off |
| --- | ---: | ---: | ---: |
| Minivan | 6.834 s | 57.30 m | 0.751 / 0.751 |
| Sports car | 3.985 s | 46.64 m | 1.092 / 1.122 |
| RS Wagon | 3.470 s | 49.84 m | 0.899 / 0.899 |

The 120 Hz tests agree in both modes for launch and braking. The rollout starts at 3 mph for the minivan and after one foot for the other two. All three launch and brake within the [original tolerances](../tests/unit/calibration.test.ts).

The [sport bike launch](../tests/e2e/81-bike-rotation.spec.ts) must reach 60 mph between 3.6 and 4.0 seconds with W. The 100 ms paved corner-braking check now covers all seven bikes. A key tap must retain over 94% of the entering curvature. Full pedal pressure remains immediate on loose trails.

The seven bikes use the same one-wheel inertia and shared rate for both samples in each [front or rear pair](../tests/unit/bike-rotation.test.ts). Check that the dirt bike can lock and release its rear wheel with Space and that the mountain bike can [hop and land](../tests/e2e/81-bike-rotation.spec.ts) without a false brake request or stale contact force.

1. **Keyboard steering at speed.** Keep the direct steering option for the lab and unmodified stick, AI and racing driver inputs. For player keys, evaluate a speed-dependent range even with stability and traction off. From 50 mph on level dry pavement in the sports car, hold D for one second with those aids off. Require at least 28° of travel direction change with no throttle, and at least 24° with W held. Keep mean absolute front slip below twice its loaded peak over the final 250 ms. Mirror on A. Retain full lock below 5 m/s and during Space. Preserve release and reversal timing.
2. **Intentional rear-drive slide.** With default aids on dry pavement, start the sports car and coupe at 14 m/s. Hold D for 500 ms, add Space for 125, 150 or 175 ms, then release both and press W for two seconds. Permit a single, fixed A countersteer of up to 250 ms on release, chosen once per model for all three timings. Require at least two of three timings per model to hold 8–20° outward sideslip continuously for one second, turning above 5°/s and moving above 8 m/s. For at least 0.75 s of that second require net rear forward force above 5% of weight. For every timing keep peak sideslip below 30° and recover below 3° within one second of releasing the keys. Mirror the inputs. Compare aid-off runs separately.
3. **Repeated handbrake turns on dirt.** Start a front-drive hatchback and AWD RS Wagon at 14 m/s on level dry dirt with default aids. Hold W throughout, D for 300 ms, then repeat four cycles of D+Space, A for 100 ms, straight for 100 ms and D for 200 ms. Use 125, 150 and 175 ms for the Space phase. At least two timings per car must give a continuous second of 8–25° outward slip above 8 m/s and 5°/s of yaw into the bend. All must stay below 30° and settle below 3° within 1 s after release. Score front-drive rotation independently of rear thrust.
4. **Regression checks.** Repeat with reversed steering. Record sensitivity at 12 and 16 m/s and with the neighboring input frames at 60 Hz. Keep the sports car's 80 km/h double lane change, calibrated launch, straight stops and skidpad, plus existing fleet tap, handbrake, hill and trail limits. Verify the approved settings in both browser engines with real key-down and key-up events.
