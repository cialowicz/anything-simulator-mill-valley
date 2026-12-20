# Driving with independent wheel speeds

[Handling specification](../../specs/81-tire-model.md) · [Earlier keyboard study](keyboard.md) · [Fleet report](index.html) · [Replay the inputs](keyboard.mjs)

**The biggest steering improvement came from limiting how much lock a sustained key press requests at road speed.** The sports car used to turn its nose much farther than its path could follow with assistance off. At 50 mph, holding W+D for one second now changes the direction of travel by 26.0° unaided, up from 20.8°. With assistance on, the same command turns 26.2° and exits 2.1 mph faster than before. For a tighter corner, lift before turn-in and add power as the steering comes off.

**A short lock can now become a powered slide.** On a wide, dry surface with aids on, enter at about 31 mph. Lift, hold D for half a second, add Space for about 0.13–0.15 s, then release both and hold W. Mirror with A. Countersteering immediately shortens the slide. Longer locks and faster entries cost speed. In the coupe and Nightcar try W+D without Space at about 40 mph. In the hatchback, keep W down on dirt and use short, separate rear locks.

## What changed the turn

The [replay](keyboard.mjs) compares the same 50 mph entry on level pavement. Read travel from the unwrapped velocity heading. Front use is the absolute front slip angle divided by the corresponding loaded peak angle over the last quarter second. A high ratio means the wheels are pointing farther sideways than needed for peak cornering.

| Sports car input | Earlier turn | Current turn | Current exit | Earlier front use | Current front use |
| --- | ---: | ---: | ---: | ---: | ---: |
| D, aided | 32.8° | 32.8° | 46.7 mph | 0.98 | 0.97 |
| W+D, aided | 26.1° | 26.2° | 57.7 mph | 0.95 | 0.99 |
| D, unaided | 23.7° | 32.8° | 46.7 mph | 7.49 | 1.15 |
| W+D, unaided | 20.8° | 26.0° | 57.9 mph | 9.11 | 1.17 |

At matched exit speed the assisted car turns 30.40° at 49.92 mph and the unaided car 30.29° at 50.19 mph. The replay searches 25 throttle duty cycles in five equal 200 ms intervals. The historical unaided car turned about 22° in the same comparison. The improvement is most apparent with the aids switched off.

**Isolating the changes.** This table holds W+D for a second. Direct commands bypass the player key range. The first three rows use the original 0.72 g launch limit. The last two add the measured [sports car gearing and pitch response](../../specs/81-tire-model.md#sports-car-calibration-after-review).

| Configuration | Aided travel | Unaided travel | Unaided exit | Unaided peak sideslip |
| --- | ---: | ---: | ---: | ---: |
| Previous model, direct | 26.07° | 20.75° | 55.53 mph | 7.39° |
| Independent rotation, open rear | 25.31° | 18.49° | 51.52 mph | 28.82° |
| Independent rotation, sport rear LSD | 25.29° | 18.15° | 51.02 mph | 30.83° |
| Calibrated drivetrain, direct | 26.17° | 18.17° | 55.32 mph | 2.16° |
| Calibrated drivetrain, player keys | 26.17° | 26.04° | 57.91 mph | 3.38° |

Adding wheelspin alone made this corner worse. The limited-slip differential helps most when the two sides have unequal grip. The [split-surface test](../../tests/unit/tire-model.test.ts) measures both the impulse at the grippy contact and the speed difference across the axle. No extra yaw force is applied.

## How much can the player slide?

On dry pavement, use the entry above at exactly 14 m/s. Apply W for two seconds after the lock and coast straight for one second. These are 120 Hz physics steps. Left and right runs agreed to the displayed precision. A qualifying second needs 8–20° outward slip, over 8 m/s forward speed, over 5°/s turn yaw and 5° or more of travel change. Count power only while the rear wheels are loaded and unlocked, rear thrust exceeds 5% of vehicle weight, and at least one tread runs over 5% faster than its hub. The requirement is 0.75 s of power in the same qualifying second.

| Space | Peak slip | Longest in range | Powered in qualifying second | Speed at lift | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| 125 ms | 15.6° | 1.12 s | 1.00 s | 15.55 m/s | Pass |
| 133 ms | 15.8° | 1.07 s | 1.00 s | 15.75 m/s | Earlier frame passes |
| 150 ms | 17.5° | 1.08 s | 1.00 s | 15.06 m/s | Pass |
| 167 ms | 22.0° | 0.41 s | — | 9.17 m/s | Later frame recovers |
| 175 ms | 24.8° | 0.32 s | — | 8.37 m/s | Overshoots, recovers |

All five settle below 3° by one second after lift. The previous sports car produced no appreciable positive rear thrust during its 150 ms handbrake slide. A fixed 150 ms countersteer at release now catches the slide early. At 12 m/s the central pulse stays in range only 0.68 s. At 16 m/s it overshoots to 29.5° and slows to 7 m/s. With aids disabled, staying at full throttle after release spins the car. The [replay](keyboard.mjs) also records failures, both directions, speeds and separate TC and ESC runs.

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

## Cost

[Run the paired benchmark](rotation-bench.mjs) with Node from the repository root. It alternates the original and rotating contact paths in the same build. Each batch uses two 120 Hz steps per frame, with map loading, placement, lab recording, rendering and inter-car collisions excluded. On an Apple M1 Max with Node 24.15, 40 paired batches after 10 warmups gave the following repeat run. Units are milliseconds per simulated 60 Hz frame.

| Workload | Original median | New median | Difference in 95th percentiles |
| --- | ---: | ---: | ---: |
| One on pavement | 0.049 | 0.056 | +0.010 |
| Eight on pavement | 0.635 | 0.653 | +0.136 |
| One spinning and braking | 0.057 | 0.067 | +0.042 |
| Eight spinning and braking | 0.678 | 0.763 | +0.128 |

Sleeping cars skip the solver. Eight sleeping cars measured about 0.00012 ms on both paths. The first concurrent run had a noisy +0.366 ms eight-car spin/brake difference at the 95th percentile, over the +0.30 ms budget. A profiling run and the repeat were below budget. The profile was dominated by terrain and collision queries. These timings measure physics only. Desktop frame pacing and physical iPad performance remain unverified.
