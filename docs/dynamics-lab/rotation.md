# Driving with independent wheel speeds

[Handling specification](../../specs/81-tire-model.md) · [Earlier keyboard study](keyboard.md) · [Fleet report](index.html) · [Replay the inputs](keyboard.mjs)

**The biggest steering improvement came from limiting how much lock a sustained key press requests at road speed.** The sports car used to turn its nose much farther than its path could follow with assistance off. At 50 mph, holding W+D for one second now changes the direction of travel by 24.5° unaided, up from 20.8°. With assistance on, the same command turns 26.2° and exits 2.1 mph faster than before. For a tighter corner, lift before turn-in and add power as the steering comes off.

**A short lock can now become a powered slide.** On a wide, dry surface with aids on, enter at about 31 mph. Lift, hold D for half a second, add Space for about 0.13–0.15 s, then release both and hold W. Mirror with A. Countersteering immediately shortens the slide. Longer locks and faster entries cost speed. In the coupe and Nightcar try W+D without Space at about 40 mph. In the hatchback, keep W down on dirt and use short, separate rear locks.

## What changed the turn

The [replay](keyboard.mjs) compares the same 50 mph entry on level pavement. Read travel from the unwrapped velocity heading. Front use is the absolute front slip angle divided by the corresponding loaded peak angle over the last quarter second. A high ratio means the wheels are pointing farther sideways than needed for peak cornering.

| Sports car input | Earlier turn | Current turn | Current exit | Earlier front use | Current front use |
| --- | ---: | ---: | ---: | ---: | ---: |
| D, aided | 32.8° | 32.8° | 46.7 mph | 0.98 | 0.97 |
| W+D, aided | 26.1° | 26.2° | 57.7 mph | 0.95 | 0.99 |
| D, unaided | 23.7° | 31.1° | 47.0 mph | 7.49 | 1.08 |
| W+D, unaided | 20.8° | 24.5° | 58.1 mph | 9.11 | 1.10 |

At matched exit speed the assisted car turns 30.40° at 49.92 mph and the unaided car 29.04° at 49.89 mph. The replay searches 25 throttle duty cycles in five equal 200 ms intervals. The historical unaided car turned about 22° in the same comparison. The improvement is most apparent with the aids switched off.

**Isolating the changes.** This table holds W+D for a second. Direct commands bypass the player key range. The first three rows use the original 0.72 g launch limit. The last two add the measured [sports car gearing and pitch response](../../specs/81-tire-model.md#sports-car-calibration-after-review).

| Configuration | Aided travel | Unaided travel | Unaided exit | Unaided peak sideslip |
| --- | ---: | ---: | ---: | ---: |
| Previous model, direct | 26.07° | 20.75° | 55.53 mph | 7.39° |
| Independent rotation, open rear | 25.31° | 18.49° | 51.52 mph | 28.82° |
| Independent rotation, sport rear LSD | 25.29° | 18.15° | 51.02 mph | 30.83° |
| Calibrated drivetrain, direct | 26.17° | 18.17° | 55.32 mph | 2.16° |
| Calibrated drivetrain, player keys | 26.17° | 24.52° | 58.13 mph | 3.19° |

Adding wheelspin alone made this corner worse. The limited-slip differential helps most when the two sides have unequal grip. The [split-surface test](../../tests/unit/tire-model.test.ts) measures both the impulse at the grippy contact and the speed difference across the axle. No extra yaw force is applied.

**A coasting spin at 45 mph.** A first attempt allowed more steering whenever the front axle travelled in the direction of the steering key. That also happens as the car starts to yaw, before the rear follows. It could add steering on a normal bend. With help off, a one-second D hold at 45 mph in the sports car could spin it even with no throttle. The extra correcting travel on rear-drive cars now uses only motion shared by both axles. The Maluch's short wheelbase needs less travel as speed rises. [Coast and recovery tests](../../tests/unit/keyboard-cornering.test.ts) cover both directions from 25 to 70 mph on five rear-drive cars.

## How much can the player slide?

On dry pavement, use the entry above at exactly 14 m/s. Apply W for two seconds after the lock and coast straight for one second. These are 120 Hz physics steps. Left and right runs agreed to the displayed precision. A qualifying second needs 8–20° outward slip, over 8 m/s forward speed, over 5°/s turn yaw and 5° or more of travel change. Count power only while the rear wheels are loaded and unlocked, rear thrust exceeds 5% of vehicle weight, and at least one tread runs over 5% faster than its hub. The requirement is 0.75 s of power in the same qualifying second.

| Space | Peak slip | Longest in range | Powered in qualifying second | Speed at lift | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| 125 ms | 14.3° | 1.07 s | 1.00 s | 16.16 m/s | Pass |
| 133 ms | 15.0° | 1.08 s | 1.00 s | 15.90 m/s | Earlier frame passes |
| 150 ms | 17.5° | 1.18 s | 1.00 s | 14.59 m/s | Pass |
| 167 ms | 22.2° | 0.39 s | — | 9.11 m/s | Later frame recovers |
| 175 ms | 24.8° | 0.32 s | — | 8.37 m/s | Overshoots, recovers |

All five settle below 3° by one second after lift. The previous sports car produced no appreciable positive rear thrust during its 150 ms handbrake slide. A fixed 150 ms countersteer at release now catches the slide early. At 12 m/s the original 150 ms pulse held only 0.68 s. Using lateral speed as well as angle for stability intervention extended that to 1.93 s with a full powered second. At 16 m/s the same tap still overshoots to 29.9° and slows to 6.77 m/s. A shorter tap of about 100–115 ms works better. With aids disabled, staying at full throttle after release spins the car. The [replay](keyboard.mjs) also records failures, both directions, speeds and separate TC and ESC runs.

Try these [timing variations](../../tests/unit/powered-slide.test.ts) on a wide straight. With aid settings at their defaults, the sports car accepts 150 ms at 12 m/s, 125–150 ms at 14 m/s and 100–117 ms at 16 m/s. The tests include a short delay between releasing Space and pressing W. The recipe remains sensitive to speed. At 16 m/s delaying W after a 150 ms tap can take the car past 30°.

**Without Space** from 31 mph the assisted sports car peaks at 4.3° with W+D held, or 3.1° with the repeated steering taps in the original study. With all aids off those same taps and a late correction can spin it. A steering correction that used to work at the very end of the slide can be too late once wheelspin has built up.

## How the road cars differ

The [catalog](../../src/gameplay/vehicles.ts) specifies inertia per wheel in kg·m². Axles without a motor are omitted. No driver aid changes the hardware or reallocates unused drive when Space locks a rear axle.

| Car | Inertia | Drive and differential | What to try |
| --- | ---: | --- | --- |
| Sports car | 1.20 | Rear sport LSD | Turn, tap Space and use power to maintain the slide |
| Coupe, Nightcar | 1.00, 1.50 | Rear sport LSD | W+D from 40 mph on dry pavement |
| Hatchback | 1.25 | Front open | Four short locks while pulling through a dirt bend |
| RS Wagon | 1.55 | Front open, rear mild LSD | Compare the same sequence on dirt |
| Sedan, compact | 0.85, 0.80 | Front open | Lift on entry, then apply throttle as the steering unwinds |
| Minivan, wagon | 1.45, 1.15 | Front open | Compare turn-in and body motion with the sedan |
| Maluch, police cruiser | 0.50, 1.15 | Rear open, rear mild LSD respectively | Compare rear and front engine placement on a quick reversal |
| SUV | 1.70 | Both open | Brake into a corner and feel the pitch |
| RS Tron, Webcar | 2.70, 1.35 | Front open, rear sport LSD | Launch on ice with TC off |

The sports car uses 65% of driven wheel torque for the additional pitch reaction. The coupe, Nightcar and cruiser use 40%, 50% and 39%. The RS Wagon ramps to 45% with its AWD torque bias. On the Maluch the reaction ramps to 60% at full throttle to preserve its rear-heavy balance during gentle corrections. The sedan pulls at 0.55 times body weight in first gear, easing to 0.39 over 10–12 m/s. Six cars release more rear brake pressure as lateral slip builds on loose material. This preserves steering on steep downhill bends. The compact also uses 40% damper ratio to limit rebound.

At a matched 50 mph exit the sedan turned 23.39° assisted and 24.93° unaided, the hatchback 22.75° and 24.91°, the RS Wagon 27.95° and 29.59°. The coupe and Nightcar still need care without aids, especially with both full throttle and sustained steering. At the same exit speed the coupe turned 24.59° assisted and 21.85° unaided. The Nightcar turned 30.19° and 27.44°. Steering help now has enough rack travel before the rear tires start to turn the car. A shorter range reduced the coupe's coasting turn at 50 mph from 27.3° to 21.3°.

On a level dirt entry at 14 m/s with W held, turn for 300 ms, then turn and lock, countersteer for 100 ms, straighten for 100 ms and turn for 200 ms. Repeat the cycle four times. The hatchback held 8–25° for 1.18, 1.76 and 1.82 continuous seconds with 125, 150 and 175 ms locks. The RS Wagon held 1.48, 1.63 and 1.97 s. Both kept positive average front drive between locks and recovered. The hatchback misses at 12 m/s with a 150 ms lock and loses forward pull at 16 m/s. The RS Wagon passed both. With aids off, a long tap can spin either car. See [the mirrored checks](../../tests/unit/road-drifts.test.ts).

## Weight, surface and recovery

The rear-engine Maluch carries about **62%** of its weight on the back axle at rest. The mid-engine sports car carries **54%** and the front-engine sedan **41%**. The wheelbase and center of gravity determine the static split. As the vehicle pitches and rolls, each spring and damper sets a new load. The tire gains force with load but the gain per newton falls. Braking moves load forward and consumes part of the same grip needed to turn.

| Sports car after 0.375 s from 15 m/s | Front load | Front capacity | Front lateral reserve | Rear capacity |
| --- | ---: | ---: | ---: | ---: |
| Coast | 5.87 kN | 8.86 kN | 8.86 kN | 10.19 kN |
| 20% brake | 5.98 kN | 9.00 kN | 8.87 kN | 10.06 kN |
| Full brake | 6.41 kN | 9.57 kN | 5.97 kN | 9.50 kN |
| Full throttle | 4.67 kN | 7.21 kN | 7.20 kN | 11.70 kN |

The [terrain check](../../tests/unit/tire-grip.test.ts) repeats a small steering input at 20 m/s over a smooth road, a 0.65 m crest and the corresponding dip. On the crest, minimum combined load was 35% of static weight. Peak sideslip rose from 1.05° to 3.20° and peak yaw from 29.4°/s to 36.4°/s. In the dip minimum load in the measured section was 136% and peak slip was 0.62°. The result depends on the driver's line, speed and throttle.

The [Lagunitas curbs](../../tests/unit/lagunitas.test.ts) now follow the raised red and white panels. A clip at 18 m/s increased left-front peak load from about 3.35 kN to 4.09 kN. The car feels the change through the hub and suspension. The ground before and after a panel retains its surveyed height.

**Hook-up.** When the driver lifts, road torque decelerates the spinning wheel. As the tread comes back toward its peak ratio, the force available to the contact recovers. At 15 m/s with the rear treads initially doing 35 m/s the 1.20 kg·m² wheels crossed back under peak in six ticks, compared with eleven ticks at twice the inertia. Solving the recovering part of the curve at an estimated midpoint avoids missing the grip increase in a single step. Locking the rears is the deliberate exception.

**Compounds.** At equal load, slicks have the least peak force in loose material, then performance, touring, street and trail tires in increasing order. Soaked pavement changes how each road tire lets go. Performance, touring and street compounds peak at 8%, 9.5% and 11% longitudinal slip respectively and keep 68%, 73% and 78% of peak at four times that slip. Snow and ice select their own curves. These are calibrated game parameters.

## Runoff at Lagunitas

A dry sports car on level ground gave these distances with aids on. The last column starts from rest under full throttle. Sand and mud let the road push back against the tire even when the tread has little traction to accelerate.

| Surface | Full stop from 40 mph | Pure sideways slide from 10 m/s | Speed after 6 s |
| --- | ---: | ---: | ---: |
| Pavement | 15.44 m | 4.83 m | 33.98 m/s |
| Dirt | 26.25 m | 10.93 m | 14.92 m/s |
| Grass | 32.49 m | 13.65 m | 9.33 m/s |
| Sand | 35.77 m | 15.14 m | 5.18 m/s |
| Mud | 39.68 m | 16.82 m | 5.13 m/s |
| Ice | 92.90 m | 39.69 m | 4.52 m/s |

In [free drive](../../tests/e2e/81-tire-model.spec.ts), the original steering sequence ended with three tires on gravel and one on dirt. Keeping W+A down for another 1.28 s brought all four tires back onto pavement without damage. Entering the gravel too fast still leaves little room before the barrier. Brake on the straightest available line and feed in steering as speed falls.

## Long-travel trucks and utility vehicles

The first truck trial added too much power-induced pitch. The nose unloaded during a sustained 30 mph turn. The off-roader turned 18% less and the pickup 12% less. Removing the extra driveline pitch reaction restored front grip. Both keep their spring rates, mass, wheel travel and center of gravity. The pickup keeps its dampers. The off-roader's damping changed from 50% to 48% of critical. The mild front and trail rear differentials can continue to drive the loaded side of an axle when the other wheel is in the air.

| Assisted W+D, 1.5 s from 30 mph | Earlier turn | Current turn | Earlier exit | Current exit |
| --- | ---: | ---: | ---: | ---: |
| Off-roader on pavement | 47.7° | 45.9° | 36.2 mph | 37.7 mph |
| Off-roader on dirt | 42.8° | 41.3° | 37.8 mph | 39.2 mph |
| Pickup on pavement | 47.1° | 45.6° | 37.7 mph | 38.9 mph |
| Pickup on dirt | 43.2° | 41.7° | 38.5 mph | 40.0 mph |

The [truck tests](../../tests/unit/utility-rotation.test.ts) repeat the comparisons at 50 mph. All eight entries kept their turns and exit speeds within 4.5% of the earlier vehicles. From a standing start the off-roader reached 60 mph in 6.72 s and the pickup in 5.98 s. In the 22 m/s whoops test the off-roader kept contact for 70.4% of wheel samples, previously 71.6%. Both versions can still roll at 23 m/s on that severe profile.

| Vehicles | Inertia per wheel in kg·m² | Driven differentials |
| --- | --- | --- |
| Off-roader, pickup, Humvee, wildland engine, tractor | 1.15, 2.70, 3.80, 14, 9 | Mild front, trail rear |
| Fire engine, plow | 22, 22 | Mild rear |
| Bus, school bus, 18-wheeler | 16, 15, 28 | Open rear |

The Humvee's off-road multiplier rose from 1.35 to 1.45. With the new tires, 1.40 still reached 39.4° of slip and 1.43 reached 33.3° on the first fire road at 8 m/s with assistance. At 1.45 it peaked at 26.5°. This retained all six assisted fire-road passes and raised the unaided count from three to five. The first 8 m/s run unaided still exceeds 30°. The wildland engine uses 47% damping. The tractor retains its climbing gear. On the [18-wheeler route](../../tests/e2e/65-team-transporter.spec.ts) the new bay points the cab toward the tower on the former right turn. Both drivetrain versions hit the building. Turning left toward the through lane preserves full condition. The same test checks trailer articulation, reversing and the high-speed pull.

## Formula 88

The race car shares the [four-wheel calculation](../../src/physics/drivetrain.ts) with the road cars. Its slicks use a sport rear LSD, 1.28 kg·m² per wheel and 65% driveline pitch reaction. The center of gravity moved down 5 mm to 0.31 m and nominal grip increased from 1.82 to 1.84. Both settings retained the 82 km/h lane change. Full W releases the standing brake as the pedal opens. Otherwise downforce amplifies even that small drag. The earlier car reached 210.3 mph with W and 215.1 mph with a zero brake command. Keyboard and zero-brake trials now agree at 213.5 mph.

A solo cold-start run on the map followed the same line at 83% of the pace reference. Time to the finish line after a full circuit changed from 113.48 s to 112.61 s. Full heat arrived at 69.16 s, previously 69.61 s. The new car kept over a meter of margin to the track edge and had no impacts. For context the first finishes in separate seven-rival runs were 132.7 s on Rookie, 116.1 s on Club and 104.8 s on Pro. The AI retains its own pace model.

Browser checks cover a [sprint and practice recovery](../../tests/e2e/64-formula-racing.spec.ts) and [two connected drivers including host rejoin](../../tests/e2e/31-multiplayer.spec.ts). The long race segments use scripted poses and the ghost uses a sample recording. The separate solo run integrates the car for the full lap.

## Cost

[Run the paired benchmark](rotation-bench.mjs) with Node from the repository root. It alternates the original and rotating contact paths in the same build. Each batch uses two 120 Hz steps per frame, with map loading, placement, lab recording, rendering and inter-car collisions excluded. On an Apple M1 Max with Node 24.15, 40 paired batches after 10 warmups gave the following repeat run. Units are milliseconds per simulated 60 Hz frame.

| Workload | Original median | New median | Difference in 95th percentiles |
| --- | ---: | ---: | ---: |
| One on pavement | 0.049 | 0.056 | +0.010 |
| Eight on pavement | 0.635 | 0.653 | +0.136 |
| One spinning and braking | 0.057 | 0.067 | +0.042 |
| Eight spinning and braking | 0.678 | 0.763 | +0.128 |

Sleeping cars skip the solver. Eight sleeping cars measured about 0.00012 ms on both paths. The first concurrent run had a noisy +0.366 ms eight-car spin/brake difference at the 95th percentile, over the +0.30 ms budget. A profiling run and the repeat were below budget. The profile was dominated by terrain and collision queries. These timings measure physics only. Desktop frame pacing and physical iPad performance remain unverified.
