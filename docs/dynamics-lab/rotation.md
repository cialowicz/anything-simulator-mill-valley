# Driving with independent wheel speeds

[Handling specification](../../specs/81-tire-model.md) · [Earlier keyboard study](keyboard.md) · [Fleet report](index.html) · [Replay the inputs](keyboard.mjs)

**For a tighter entry, lift or brake before turning.** At 50 mph with the sports car's default aids, holding D for a second changes the direction of travel by 33.2°. W+D gives 25.6° and a faster exit at 58.2 mph. The rear can swing out while the car still runs wide. Leave room to accelerate.

**For a small power slide on dry pavement,** aim for 45–55 mph as you pass the inside of the bend. Add W with A or D still down. Give the rear about a quarter second to respond, then release the steering key to straighten or tap it again to extend the turn. If you wait until the car is straight, W will just accelerate it. In tighter linked turns, enter at 35–40 mph and briefly lift when reversing direction.

**For a bigger slide, try a short handbrake pull.** On a wide, dry surface with aids on, enter at about 31 mph. Lift, hold D for half a second, add Space for about 0.13–0.15 s, then release both and hold W. Mirror with A. Countersteering immediately shortens the slide. Longer locks and faster entries cost speed. In the coupe and Nightcar try W+D without Space at about 40 mph. In the hatchback, keep W down on dirt and use short, separate rear locks.

## First right from the pits

**The sports car now holds the first right with W down from 80 mph.** Start at Lagunitas Ridge, get into the sports car by the garages, accelerate past the pit wall and merge left. Start braking at about 130 mph on the outside. Turn right as you brake. At about 80 mph, release S and press W while holding D. Let go of D as the nose points toward the exit.

![Two measured paths from the pit straight. The previous car runs through the gravel and hits the wall. The revised car clips the inside curb and exits at 80.7 mph.](first-right.svg)

I replayed the same WASD events in Chromium on both builds with the default aids and no handbrake. Each run started in the parked car. The [browser regression](../../tests/e2e/81-tire-model.spec.ts) covers the first entry. These are speeds from the magnitude of the velocity. Exit direction compares the path with the track tangent at 1,320 m.

| Accelerator timing | Speed at W, revised | Previous wall impact station | Revised exit speed | Revised exit direction error |
| --- | ---: | ---: | ---: | ---: |
| Immediately after 1.79 s of braking | 80.4 mph | 1,304 m | 80.7 mph | 1.0° |
| Just before the apex, after 1.25 s of coasting in the turn | 80.6 mph | 1,312 m | 79.9 mph | 0.5° |
| Release the brake 96 ms earlier than the first run | 82.7 mph | 1,298 m | 81.8 mph | 1.9° |

All three revised runs stayed on pavement. On the first run, the earlier car accelerated to 90 mph and crossed the outside edge at 1,279 m, already travelling 22.6° wide. The revised car reached 5.9° of sideslip and spent a total of 1.26 s above 4° with rear drive and wheelspin before the exit. It reached 88.6 mph on W alone, with less than 0.1° of sideslip by 1,361 m.

**Why this turn exposed the problem.** The [previous approach](#braking-in-and-accelerating-past-the-apex) started at 60 mph and reapplied W near 48 mph. The previous throttle-steering assistance faded out at 76 mph. In the faster run the tires had already spent almost two seconds cornering under heavy braking. Power transferred load rearward just as the crest lightened the car and its sustained cornering calibration reduced grip. At 1,244 m the front axle carried only 21% of the car's weight.

The [fast turn calibration](../../specs/81-tire-model.md#lagunitas-first-turn-from-the-pits) meters drive at high cornering demand, reduces the added driveline pitch and lets transient grip last longer. Full W still accelerates freely as the steering unwinds. Grip still follows actual wheel load over the crest. No track position or target line enters the driving aids.

## Cornering across the fleet

**The RS Wagon and RS Tron used to accelerate into the outside wall.** In the [first-turn replay](../../tests/unit/lagunitas.test.ts) they now exit on pavement. The coupe clears the outside edge too. The sedan and hatchback were already making it through but had little room left at the exit.

These five runs start rolling at the outside of the braking zone, 4.3 m left of center, pointing 0.03 radians right of the tangent. Hold S for about a quarter second, add D, then switch directly to W+D and hold through 1,320 m. Aids are on throughout, with no handbrake. The table compares the same 120 Hz inputs before and after the fleet changes, starting from the sports car fix (`59b19fbf`). Positive offsets are inside the bend.

| Car | Brake from | Speed at W | Previous exit | New exit offset | New exit speed |
| --- | ---: | ---: | ---: | ---: | ---: |
| RS Wagon | 130 mph | 78.8 mph | Wall at 1,299 m | +1.2 m | 78.5 mph |
| RS Tron | 123 mph | 76.0 mph | Wall at 1,317 m | −4.2 m | 83.2 mph |
| Coupe | 100 mph | 74.7 mph | Off at 1,312 m | +4.4 m | 74.7 mph |
| Sedan | 92 mph | 73.7 mph | −5.1 m | +1.7 m | 68.1 mph |
| Hatchback | 90 mph | 75.1 mph | −4.8 m | −1.9 m | 69.0 mph |

All five stayed on pavement when the switch to W moved about 33 ms earlier or later. In [Chromium and Firefox](../../tests/e2e/81-tire-model.spec.ts), the same approach with keyboard events and a steering release near the exit also stayed paved. Only the sports car test above starts from rest in the pits.

**What changes under your fingers.** At 50 mph on flat pavement, steer for a quarter second, then add W for 1.5 s. The first column measures the initial response. The second measures just the powered interval. Both use the actual direction of travel. A car can yaw sideways without tightening its line.

| Vehicle | Initial turn, before → after | Powered turn, before → after | Exit mph, before → after |
| --- | ---: | ---: | ---: |
| Sedan | 3.86° → 4.61° | 37.24° → 40.91° | 54.6 → 51.1 |
| Hatchback | 3.95° → 4.51° | 35.79° → 38.84° | 54.2 → 51.3 |
| Coupe | 3.81° → 4.24° | 40.24° → 41.99° | 54.5 → 53.5 |
| RS Wagon | 4.49° → 5.37° | 40.97° → 45.23° | 63.4 → 57.0 |
| Nightcar | 4.41° → 5.06° | 45.66° → 52.04° | 60.2 → 53.6 |
| Off-roader | 3.15° → 3.36° | 35.33° → 35.51° | 50.6 → 50.6 |
| Pickup | 3.52° → 3.74° | 33.25° → 33.48° | 54.6 → 54.4 |

**The tradeoff is acceleration under heavy steering.** The [shared aid](../../specs/81-tire-model.md#assisted-cornering-across-the-fleet) meters drive while the tires are working hard. At 80 mph the RS Wagon now turns 31.0° under power and exits at 80.7 mph. Previously it turned 26.2° and exited at 90.5 mph. The steering response changes on keys and near the rim of the stick. The sports car keeps its own low-speed gearing. Utility vehicles and Formula use 15% of the adjustment. The tractor only reaches the bottom of the steering ramp.

**Straightening on W alone.** I repeated the quarter-second entry and 1.5 s powered turn with keys, full stick and half stick across 16 road and trail vehicles. Entries were 45, 55 and 65–95 mph in 5 mph steps, skipping speeds at or above each vehicle's rating. After releasing steering, 30 of 417 runs previously exceeded 3° of sideslip or 5°/s of yaw at 1.2 s, all in the coupe or Nightcar. All 417 now settle within those limits. The coupe, Nightcar and police cruiser ease drive as the stick nears center, including [small thumb offsets](../../tests/unit/keyboard-cornering.test.ts). The handbrake slide window still takes priority.

**Runway placement.** The Nightcar's 40 mph browser test now starts on the centerline of the 45 m runway. From the old 6 m offset, a wheel reached 24.9 m from center during the coast, about 1.09 s after releasing W+D. From center it stays within 19 m. The heading, three seconds on W+D, 1.2 s coast and requirement that all four tires stay on pavement are unchanged. The coupe keeps its previous start.

**Other surfaces and controls.** In the 33-vehicle comparison the recorded positions, speeds, travel direction, yaw, sideslip and steering matched frame for frame with aids disabled, direct commands, wet pavement or dirt. The full dynamics lab also reproduced all 33 saved vehicle reports.

## Braking in and accelerating past the apex

The first runway tune (`6452db8e`) worked best when the player held W and a steering key together for a full second. A driver making shorter corrections could miss that response. At the first upshift, around 46–51 mph, the pull limit fell from 0.78 to 0.52 times the car's weight. In a failed exit the driven wheels reached only about 8% slip and neither traction nor stability control was cutting power. Releasing a steering key could also unwind the last few degrees of lock in one or two physics steps.

**Same line on entry, same keys.** Start on Lagunitas Ridge at 1,195 m, offset −1 m, facing 0.12 radians right of the tangent at 60 mph. Use W for 250 ms, S for 250 ms, D for 500 ms, coast for 750 ms and steer right for 250 ms. W comes back on about 0.37 s after the closest approach to the inside edge, at about 48 mph. Hold W for 1.5 s, keeping D down for the first 250 ms and tapping it again from 500 to 750 ms. No handbrake. Measure at 120 Hz with default aids.

| Vehicle | Peak sideslip after W | Powered time above 4° | Exit direction error | Exit speed |
| --- | ---: | ---: | ---: | ---: |
| Sports car, first runway tune | 4.37° | 0.15 s | 6.99° | 57.7 mph |
| Sports car, current | 5.32° | 0.70 s | 0.46° | 57.8 mph |
| Coupe before the fleet changes | 7.26° | 1.20 s | 0.43° | 54.3 mph |

Time here is cumulative with positive drive, rear overspeed and yaw into the turn. Direction error compares the velocity with the road tangent at the exit. All three stayed on pavement. The [browser regression](../../tests/e2e/81-tire-model.spec.ts) uses real key events at nearby frame boundaries and requires a continuous powered interval. In Chromium the peak was 5.41° with 1.03° exit error.

**Steering by the road.** On a second approach from 70 mph at 4,750 m, a scripted driver looked about a second ahead. It braked to below 55 mph and waited until 4,824 m to accelerate. For the earlier low-speed tune (`7988b0c7`) I varied the time between WASD decisions from 192 to 320 ms in 16 ms steps in Chromium. The same driver reacted to each car's line, so the actual keys differed. All 18 drives stayed on pavement.

| Sports car | Exits with powered slip above 4° | Median peak slip | Median longest powered interval above 4° | Median exit direction error |
| --- | ---: | ---: | ---: | ---: |
| First runway tune | 3 of 9 | 3.09° | 0.00 s | 1.35° |
| Low-speed tune | 7 of 9 | 6.51° | 0.70 s | 1.08° |

At 240 ms, W arrived 0.23 s after the apex on the new tune. The car sustained over 4° on power for 1.08 s. The two quickest correction patterns kept the peak below 4°. Replaying the earlier 240 ms driver's keys without responding to the new line ran off the pavement. On that replay W arrived 0.61 s after the apex with steering centered and the peak was only 3.45°.

**Turn-in and recovery.** On level pavement from 80 mph, brake for 500 ms, keep braking while steering for 250 ms, steer alone for 500 ms and add W for a second. Travel turns 2.75° during those first 250 ms of steering, up from about 2.35°. Peak sideslip after W rises from 3.72° to 6.29°. After 1.2 s of W alone just 0.21° remains. The [unit tests](../../tests/unit/road-drifts.test.ts) mirror both approaches on flat pavement and check short lane corrections separately.

## Steering the sports car with W

I used the same keyboard events in Chromium before and after tuning, then drove the coupe before the fleet changes as a reference. Start at 40 mph on the Bolinas Mesa runway, aids on, without Space. Hold D for 400 ms, then W+D for 1,008 ms. Switch to A for 1,408 ms. Either lift for the first 304 ms of A or keep W pressed throughout. Release both keys for 1.2 s. Both directions gave the same results to the precision shown.

![Measured sideslip with a short lift and with W held through a change of steering. The tuned sports car holds a smaller slide than the coupe on both bends.](linked-bends.svg)

| Car and input | First peak | Second peak | Continuous powered time above 4°, first / second | Exit speed |
| --- | ---: | ---: | ---: | ---: |
| Earlier sports car, lift | 4.08° | 3.40° | 0.15 / 0.00 s | 56.4 mph |
| Tuned sports car, lift | 6.79° | 6.59° | 0.80 / 0.94 s | 49.9 mph |
| Coupe, lift | 10.05° | 8.90° | 0.97 / 0.88 s | 45.0 mph |
| Earlier sports car, hold W | 4.08° | 3.27° | 0.15 / 0.00 s | 59.4 mph |
| Tuned sports car, hold W | 6.79° | 6.24° | 0.80 / 0.86 s | 54.5 mph |
| Coupe, hold W | 10.05° | 8.53° | 0.97 / 0.86 s | 48.6 mph |

**What the driver controls.** The lift buys roughly 5° more change of direction on the second bend at the cost of 4.5 mph. From the furthest rightward heading to release, the path turns back 41.1° with a lift and 36.1° with W held. The body changes the direction of its rotation in 0.08–0.09 s and crosses zero sideslip in 0.26–0.27 s. Both runs finish the coast below 0.1° of sideslip. Time in a slide counts only while the rear wheels are loaded and driving, one is spinning at least 5% faster than the road, and the car is yawing into the turn. See the [criteria](../../specs/81-tire-model.md#steering-the-sports-car-with-the-throttle) and [browser test](../../tests/e2e/81-tire-model.spec.ts).

**Stay in the same bend.** At 40 mph on level pavement, hold D for 500 ms, add W for 1 s, lift for 400 ms and press W for another second. Keep D down the entire time. The peaks at 120 Hz were 6.79° and 6.94°. For a smaller adjustment, tap W. The tests check that 100 ms on, 100 ms off falls between coasting and full power for both slip and path change.

**Accelerate out.** The recovery test starts at 30, 35 and 40 mph. Lift and steer for 400 ms, add W for two seconds, then release only the steering key. Within 1.2 s on W alone, the car should return below 3° of sideslip and 5°/s of yaw.

**With aids disabled, catch it early.** I tried shorter inputs on the same runway at 40 mph. D for 400 ms, W+D for 144 ms, A for 480 ms, W+A for 144 ms and D for 160 ms gave peaks of 8.33° and 8.29°. Each peak came about 0.14 s after lifting. With 112 ms taps the peaks were about 6.4° each, and with 176 ms taps about 10.7°. All three runs settled within 1.2 s. Holding W for a full second before correcting can spin the car with the aids off. The new assistance leaves these manual controls unchanged.

**Why it works.** The steering responds faster to a key press, particularly while braking. Once the rear is loaded in a powered turn, the steering unwinds more gradually between taps. Lifting or reversing the steering still gives an immediate response. In slower bends the assisted sports car keeps a shorter effective gear, allowing up to 0.70 times its weight in drive after the upshift, subject to the existing power ceiling. At speed, the aids progressively ease that demand. Rear traction control allows a little more wheelspin. Stability control compares yaw rate with the actual turn rate of the path and anticipates a growing slide by up to 2°. The tire grip curves and yaw limit are unchanged. The extra drive and steering allowance require all four wheels loaded on dry pavement with no braking or handbrake slide.

Run `node docs/dynamics-lab/keyboard.mjs` from the repository root to reproduce the [flat-world inputs](../../specs/81-tire-model.md#steering-the-sports-car-with-the-throttle) and the 60 mph Lagunitas comparison. They use exact 120 Hz intervals, so expect small differences from keyboard events timed to browser frames.

## What changed the turn

The [replay](keyboard.mjs) compares the same 50 mph entry on level pavement. Read travel from the unwrapped velocity heading. Front use is the absolute front slip angle divided by the corresponding loaded peak angle over the last quarter second. A high ratio means the wheels are pointing farther sideways than needed for peak cornering.

| Sports car input | Earlier turn | Current turn | Current exit | Earlier front use | Current front use |
| --- | ---: | ---: | ---: | ---: | ---: |
| D, aided | 32.8° | 33.2° | 46.6 mph | 0.98 | 0.97 |
| W+D, aided | 26.1° | 25.6° | 58.2 mph | 0.95 | 1.01 |
| D, unaided | 23.7° | 31.1° | 47.0 mph | 7.49 | 1.08 |
| W+D, unaided | 20.8° | 24.5° | 58.1 mph | 9.11 | 1.10 |

At matched exit speed the assisted car turns 30.65° at 49.81 mph and the unaided car 29.04° at 49.89 mph. The replay searches 25 throttle duty cycles in five equal 200 ms intervals. The historical unaided car turned about 22° in the same comparison. The improvement is most apparent with the aids switched off.

**Isolating the changes.** This table holds W+D for a second. Direct commands bypass the player key range. The first three rows use the original 0.72 g launch limit. The last two add the measured [sports car gearing and pitch response](../../specs/81-tire-model.md#sports-car-calibration-after-review).

| Configuration | Aided travel | Unaided travel | Unaided exit | Unaided peak sideslip |
| --- | ---: | ---: | ---: | ---: |
| Previous model, direct | 26.07° | 20.75° | 55.53 mph | 7.39° |
| Independent rotation, open rear | 25.31° | 18.49° | 51.52 mph | 28.82° |
| Independent rotation, sport rear LSD | 25.29° | 18.15° | 51.02 mph | 30.83° |
| Calibrated drivetrain, direct | 26.17° | 18.17° | 55.32 mph | 2.16° |
| Calibrated drivetrain, player keys | 25.62° | 24.52° | 58.13 mph | 3.19° |

Adding wheelspin alone made this corner worse. The limited-slip differential helps most when the two sides have unequal grip. The [split-surface test](../../tests/unit/tire-model.test.ts) measures both the impulse at the grippy contact and the speed difference across the axle. No extra yaw force is applied.

**A coasting spin at 45 mph.** A first attempt allowed more steering whenever the front axle travelled in the direction of the steering key. That also happens as the car starts to yaw, before the rear follows. It could add steering on a normal bend. With help off, a one-second D hold at 45 mph in the sports car could spin it even with no throttle. The extra correcting travel on rear-drive cars now uses only motion shared by both axles. The Maluch's short wheelbase needs less travel as speed rises. [Coast and recovery tests](../../tests/unit/keyboard-cornering.test.ts) cover both directions from 25 to 70 mph on five rear-drive cars.

## A quick right-left turn from rest

Before the throttle steering change, I drove five cars on the Bolinas Mesa runway with the same sequence of key presses in Chromium. Start with aids enabled, hold W to about 35.7 mph, then use W+D for 512 ms, W for 128 ms, W+A for 576 ms, W for 224 ms, S+D for 256 ms and W for 480 ms. Coast for 640 ms. The table uses samples every 80 ms and at each key change. Both turns stayed on pavement and all five cars finished at full condition.

| Vehicle | Peak sideslip | Peak yaw rate | Exit speed | Sideslip after release |
| --- | ---: | ---: | ---: | ---: |
| Sedan | 4.50° | 51.5°/s | 41.2 mph | 0.02° |
| Hatchback | 4.23° | 46.7°/s | 44.3 mph | 0.08° |
| Maluch | 7.15° | 65.6°/s | 31.8 mph | 0.08° |
| Sports car | 3.89° | 50.1°/s | 51.9 mph | 0.00° |
| Police cruiser | 6.45° | 61.6°/s | 42.8 mph | 0.07° |

The sedan changed direction slightly faster than the hatchback, which carried more speed out. The rear-heavy Maluch swung farthest and lost speed. Start with the same entry speed when comparing these cars. The sports car reached it over four seconds sooner than the Maluch.

## How much can the player slide?

On dry pavement, enter at 14 m/s, lift, steer for half a second, then add Space for the duration below. Release both, apply W for two seconds and coast straight for one second. These are 120 Hz physics steps. Left and right runs agreed to the displayed precision. A qualifying second needs 8–20° outward slip, over 8 m/s forward speed, over 5°/s turn yaw and 5° or more of travel change. Count power only while the rear wheels are loaded and unlocked, rear thrust exceeds 5% of vehicle weight, and at least one tread runs over 5% faster than its hub. The requirement is 0.75 s of power in the same qualifying second.

| Space | Peak slip | Longest in range | Powered in qualifying second | Speed at lift | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| 125 ms | 14.3° | 1.08 s | 1.00 s | 16.13 m/s | Pass |
| 133 ms | 15.0° | 1.08 s | 1.00 s | 15.90 m/s | Earlier frame passes |
| 150 ms | 17.5° | 1.18 s | 1.00 s | 14.62 m/s | Pass |
| 167 ms | 22.2° | 0.39 s | — | 9.13 m/s | Later frame recovers |
| 175 ms | 24.8° | 0.32 s | — | 8.37 m/s | Overshoots, recovers |

All five settle below 3° by one second after lift. The previous sports car produced no appreciable positive rear thrust during its 150 ms handbrake slide. A fixed 150 ms countersteer at release now catches the slide early. At 12 m/s the original 150 ms pulse held only 0.68 s. Using lateral speed as well as angle for stability intervention extended that to 1.93 s with a full powered second. At 16 m/s the same tap still overshoots to 29.8° and slows to 6.83 m/s. A shorter tap of about 100–115 ms works better. With aids disabled, staying at full throttle after release spins the car. The [replay](keyboard.mjs) also records failures, both directions, speeds and separate TC and ESC runs.

Try these [timing variations](../../tests/unit/powered-slide.test.ts) on a wide straight. With aid settings at their defaults, the sports car accepts 150 ms at 12 m/s, 125–150 ms at 14 m/s and 100–117 ms at 16 m/s. The tests include a short delay between releasing Space and pressing W. The recipe remains sensitive to speed. At 16 m/s delaying W after a 150 ms tap can take the car past 30°.

**How precise does the tap need to be?** The [keyboard replay](keyboard.mjs) tests each speed with Space held for 5–12 frames at 60 Hz. Each cell lists only the taps that passed all 18 variations, including both turn directions, 400, 500 and 600 ms of initial steering, and 0, 50 and 100 ms between releasing Space and pressing W. A pass requires the powered second, a peak under 30°, at least 8 m/s at lift and recovery below 3° within a second.

| Entry speed | Successful Space taps in ms, rounded |
| --- | --- |
| 24 or 26 mph | None passed every variation |
| 28 mph | 150 |
| 30 mph | 117, 133, 150 |
| 32 mph | 100, 117, 133 |
| 34 mph | 100, 117 |
| 36 or 38 mph | 83, 100 |
| 40 mph | 83 |

For the easiest first attempt aim for **30–32 mph**. A quick tap of about one eighth of a second works over the widest range of inputs there. Make the tap shorter as speed builds.

**Without Space** from 31 mph the assisted sports car peaks at 6.72° with W+D held, or 6.65° with the repeated steering taps in the original study. With all aids off those same taps and a late correction can spin it. A steering correction that used to work at the very end of the slide can be too late once wheelspin has built up.

![The sports car on Bolinas Mesa pavement. The lab reports a 16° slide at 42 km/h.](sport-powered-slide.png)

This faster runway entry used W for 2.272 s from rest, D for 496 ms, D+Space for 112 ms and W again. About one second after releasing Space, the rear tires were pushing forward with 31% of the car's weight in thrust. The line later ran onto the grass. Leave extra room at 36 mph.

## How the road cars differ

The [catalog](../../src/gameplay/vehicles.ts) specifies inertia per wheel in kg·m². Axles without a motor are omitted. No driver aid changes the hardware or reallocates unused drive when Space locks a rear axle.

| Car | Inertia | Drive and differential | What to try |
| --- | ---: | --- | --- |
| Sports car | 1.20 | Rear sport LSD | Steer first and add W around 40 mph. Tap Space for a larger slide at 31 mph |
| Coupe, Nightcar | 1.00, 1.50 | Rear sport LSD | W+D from 40 mph on dry pavement |
| Hatchback | 1.25 | Front open | Four short locks while pulling through a dirt bend |
| RS Wagon | 1.55 | Front open, rear mild LSD | Compare the same sequence on dirt |
| Sedan, compact | 0.85, 0.80 | Front open | Lift on entry, then apply throttle as the steering unwinds |
| Minivan, wagon | 1.45, 1.15 | Front open | Compare turn-in and body motion with the sedan |
| Maluch, police cruiser | 0.50, 1.15 | Rear open, rear mild LSD respectively | Compare rear and front engine placement on a quick reversal |
| SUV | 1.70 | Both open | Brake into a corner and feel the pitch |
| RS Tron, Webcar | 2.70, 1.35 | Front open, rear sport LSD | Launch on ice with TC off |

The sports car uses 65% of driven wheel torque for the additional pitch reaction. The coupe, Nightcar and cruiser use 40%, 50% and 39%. The RS Wagon ramps to 45% with its AWD torque bias. On the Maluch the reaction ramps to 60% at full throttle to preserve its rear-heavy balance during gentle corrections. The sedan pulls at 0.55 times body weight in first gear, easing to 0.39 over 10–12 m/s. Six cars release more rear brake pressure as lateral slip builds on loose material. This preserves steering on steep downhill bends. The compact also uses 40% damper ratio to limit rebound.

**Where the speed went.** These runs start at 50 mph, then hold W+D for a full second with aids off. Compare the same keys in the pre-rotation build (`68004b21`) and current code. Exit speed is free to vary. Each front-use number is a multiple of the loaded peak angle.

| Car | Travel change before → now | Exit mph before → now | Front use before → now |
| --- | ---: | ---: | ---: |
| Sedan | 22.54° → 22.91° | 46.89 → 53.98 | 4.13 → 1.35 |
| Hatchback | 22.57° → 22.85° | 45.84 → 53.47 | 4.25 → 1.30 |
| Compact | 21.95° → 24.65° | 45.14 → 51.55 | 4.45 → 1.41 |
| RS Wagon | 23.66° → 25.27° | 53.88 → 59.95 | 4.63 → 1.49 |
| Coupe | 18.69° → 18.10° | 52.80 → 57.63 | 5.15 → 1.37 |
| Nightcar | 22.49° → 21.08° | 54.61 → 61.34 | 5.18 → 1.49 |
| Maluch | 17.83° → 12.04° | 46.76 → 50.84 | 4.98 → 0.69 |

The front-drive cars used to slow down even at full throttle as their front tires scrubbed. They now accelerate in the same turn. The coupe and Nightcar gain speed at the cost of some turning angle. Easing the throttle to stay around 50 mph improves their unaided angle from 19.79° to 21.85° and 24.96° to 27.44° respectively. The Maluch gives up the most steering travel. Doubling its high-speed allowance from 0.04 to 0.08 improved the 50 mph turn but brought back spins when coasting at higher speeds. This car benefits most from leaving the steering aid on.

Before the fleet cornering changes, at a matched 50 mph exit the sedan turned 23.39° assisted and 24.93° unaided, the hatchback 22.75° and 24.91°, the RS Wagon 27.95° and 29.59°. The coupe and Nightcar still need care without aids, especially with both full throttle and sustained steering. At the same exit speed the coupe turned 24.59° assisted and 21.85° unaided. The Nightcar turned 30.19° and 27.44°. Steering help now has enough rack travel before the rear tires start to turn the car. A shorter range reduced the coupe's coasting turn at 50 mph from 27.3° to 21.3°.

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

## Bikes

The [bike solver](../../src/physics/wheel-rotation.ts) sums the road torques on the two halves of each tread and solves for a single angular speed. The contacts can have different grip or one can be in the air. Each carries half the wheel inertia. The linked brakes and traction control read load-weighted slip. Straight stops and loose-trail braking keep their immediate response. A brake tap on a paved bend now builds pressure gradually, as in a car. Space locks the dirt bike's rear wheel and remains a hop on the mountain bike.

| Vehicle | Inertia per wheel in kg·m² | Rear brake reserve factor |
| --- | ---: | ---: |
| BMX | 0.080 | 1.5 |
| Road bike | 0.075 | 2.8 |
| Mountain bike | 0.120 | 2.8 |
| Scooter | 0.200 | 1.5 |
| Dirt bike | 0.300 | 2.8 |
| Sport bike | 0.350 | 1.5 |
| Cruiser motorcycle | 0.700 | 1.0 |

With the original unrestricted engine demand, the sport bike reached 60 mph in 3.09 s. A flat 0.80 g limit gave 3.80 s but lost a previously clean fire-road run at 8 m/s with aids off. Retaining wheelie-limited pull at low speed and blending to 0.68 g over 13–15 m/s gave 3.81 s and restored the descent. The [bike tests](../../tests/unit/bike-dynamics.test.ts) now require the sport bike to finish all six 8 m/s descents cleanly in both modes. In a paved bend, jumping to full pedal pressure for 100 ms left just 80–91% of the original curvature across the bikes. The [same keyboard check as the cars](../../tests/unit/corner-braking.test.ts) now retains over 94% on all seven. While braking on a loose trail, keeping direct pressure takes priority.

A higher reserve factor eases the rear brake sooner as lateral slip builds, particularly during downhill braking. The front factor is 0.65 throughout. At rest each loaded contact can support the bike on a grade. One brake holds the wheel even when [only one side touches](../../tests/unit/bike-rotation.test.ts). The scooter's nominal grip rose from 0.95 to 0.96 to preserve its 74 km/h lane change (72 since 2026-12-21, when it was given a higher top speed). The [browser checks](../../tests/e2e/81-bike-rotation.spec.ts) cover lock, release, hop, airborne force and wheel phase on landing.

## Fleet results

The [interactive report](index.html) contains 32 vehicles with rotating tires and the snowmobile with its existing skis and track. Compared with the pre-rollout report, all 66 lane-change speeds held and all 924 downhill stops passed. Each trail comparison uses the same vehicle, driver, route, speed and aid setting. A clean finish requires a completed descent, at most 6 m of path error and at most 30° of sideslip.

| Setting | Trail runs | Clean before | Clean now | Previously clean runs lost |
| --- | ---: | ---: | ---: | ---: |
| Aids on | 300 | 220 | 231 | 0 |
| Aids off | 300 | 204 | 217 | 0 |

Nine of the 24 gains came from bikes. The harder fire roads still defeat some combinations of speed and vehicle. The [reference fixture](../../tests/fixtures/driving/physical.json) and archived Classic data are unchanged. Run `npm run lab` to regenerate the current report.

The cruiser rollout exposed a [pursuit timing issue](../../tests/unit/wanted.test.ts). Rounding stretched a 250 ms sight check to 267 ms at 60 Hz. Checks now carry fractional frame time forward. A distant cruiser waits for a fresh check before repositioning, so it cannot follow a hidden player using an outdated sighting.

## Cost

[Run the paired benchmark](rotation-bench.mjs) with Node from the repository root. It alternates the original and rotating contact paths in the same build. Each batch uses two 120 Hz steps per frame, with map loading, placement, lab recording, rendering and inter-car collisions excluded. On an Apple M1 Max with Node 24.15, 40 paired batches after 10 warmups gave the following repeat run. Units are milliseconds per simulated 60 Hz frame.

| Workload | Original median | New median | Difference in 95th percentiles |
| --- | ---: | ---: | ---: |
| One on pavement | 0.049 | 0.056 | +0.010 |
| Eight on pavement | 0.635 | 0.653 | +0.136 |
| One spinning and braking | 0.057 | 0.067 | +0.042 |
| Eight spinning and braking | 0.678 | 0.763 | +0.128 |

Sleeping cars skip the solver. Eight sleeping cars measured about 0.00012 ms on both paths. The first concurrent run had a noisy +0.366 ms eight-car spin/brake difference at the 95th percentile, over the +0.30 ms budget. A profiling run and the repeat were below budget. The profile was dominated by terrain and collision queries. These timings measure physics only.

### Desktop frame times

I ran the [desktop benchmark](../../scripts/perf.mjs) against two production builds on the same M1 Max, using Chromium 148, WebGL2 on Metal, Medium quality and 2160 × 1350 rendered pixels. Each run used a fresh browser with eight seconds of warmup and 60 seconds of measured driving. The three pairs were earlier/current, current/earlier, earlier/current. All runs followed the benchmark's Maluch route at 13 m/s through town, with clear weather at noon and normal traffic. The script places the car along a fixed path. The last sport bike launch and bike brake-key adjustments came after these runs. Neither affects the Maluch on this route. Use the separate physics test above for sustained wheelspin.

| Build | Median frame times, ms | 95th percentiles, ms | 99th percentiles, ms |
| --- | --- | --- | --- |
| Earlier (`68004b21`) | 9.4, 9.6, 9.5 | 11.4, 11.5, 11.5 | 16.2, 16.3, 16.1 |
| Current | 9.7, 9.8, 9.8 | 11.6, 11.8, 11.7 | 16.0, 16.5, 16.1 |

The median 95th percentile increased from 11.5 to 11.7 ms, **+1.7%**, within the 5% budget. The median frame interval rose from 9.5 to 9.8 ms. Drawing and streaming also contribute. Median draw counts varied from 820 to 882 and one earlier run had a 342 ms hitch. Reproduce with `PERF_DIST=dist npm run perf -- drive --quality medium --seconds 60 --out .cache/drive.json` after building each revision. Physical iPad performance remains unverified.

## Recommendations

1. **Keep the default aids for the first drive.** Try the sports car at 35–40 mph, then repeat the same corner in the coupe without Space. The coupe carries more angle under power. Check how early you can catch the slide and whether the car follows the intended exit.
2. **Compare the sedan and hatchback on the same bend with a lift and a short brake tap.** Their assisted 50 mph turns under full throttle stayed within half a degree of their earlier paths. The biggest change in ordinary steering comes with aids off. If the assisted cars still feel reluctant on entry, look at how quickly the front tires reach peak slip on a partial tap. Adding more steering at that peak risks bringing back front scrub.
3. **Keep the long-travel vehicles as a reference.** Test a paved turn followed by a rough dirt exit in the pickup, then the off-roader. Their pitch and usable pulling force on rough ground are more informative than matching a sports car's steering speed.
4. **Watch the transition back to grip.** At Lagunitas, compare a single tire on the curb, both outside tires on gravel and a full excursion. The loaded contacts can bring the car back, but a fast rejoin across a surface boundary can still rotate it. Check both left and right exits.

These conclusions use timed keyboard events, measured paths and wheel forces. A player choosing when to lift, catch a slide or make the next correction remains the best check on the feel of those transitions.
