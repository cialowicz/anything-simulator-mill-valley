# Vehicle dynamics lab

**Status** — Phase 1 (measure) implemented on 16 December 2026: see [the baseline findings](#baseline-findings-16-december-2026) and the [report](../docs/dynamics-lab/index.html). Phase 2 ([physical handling](#phase-2-physical-handling)) is the game default for cars, trucks, buses and the snowmobile. All seven bikes now use Physical too. The [drivable lab](#the-drivable-lab-lab) (`?lab`), from phase 4, was brought forward the same day so the user can drive it. [Phase 3](68-vehicle-calibration.md) covers downhill riding and the first three road-test comparisons. The three cars meet the [launch and braking targets](68-vehicle-calibration.md#braking-and-launch-calibration) in both Physical modes. The [sports car](68-vehicle-calibration.md#sports-car-sustained-cornering) also meets the sustained cornering target. The [fleet calibration](68-vehicle-calibration.md#fleet-calibration) covers all 25 wheeled cars and utility vehicles. Phase 4 is planned. Each phase ends with a check-in.

The lab measures all 35 wheeled vehicles using the same Physical model as gameplay. Each maneuver runs as in the [Driving Model](82-driving-model.md) setting's Realistic and Realistic (No Aids). The Default model's flick handling isn't measured here. The [current report](../docs/dynamics-lab/index.html) includes both. Classic was retired on 17 December 2026. Its [archived measurements](../docs/dynamics-lab/classic-archive.json) preserve the last steady-circle and step-steer figures with aids on (`asPlayed`) and off (`raw`). Earlier findings below describe historical comparisons.

## Phases

1. **Measure (no tuning).** A headless bench runs the real `Car` class through standard
   maneuvers and saves every vehicle's results. A report shows them as charts.
2. **Balance from physics.** Handling balance comes from axle loads, load transfer and per-axle tire
   stiffness. Each car gets realistic
   rotational inertia. The aids return as a lighter layer that leaves those differences intact.
3. **[Match the real world](68-vehicle-calibration.md).** Real figures (mass, axle weights, CG height, skidpad, braking, slalom)
   with sources. Each car is tuned to within a stated tolerance of them. The dirt bike's downhill
   sliding is fixed in its own physics.
4. **In-game proving ground.** A skidpad, a lane change and a downhill to drive yourself, with live
   readouts and an A/B switch between two setups.

## What the bench measures

The code is in `src/lab/`, so the in-game proving ground (phase 4) can reuse it. Every run is on a
flat (or graded) test world from `src/physics/world.ts` at a fixed step of 1/120 s. The step is the
same one the game uses (specs/04-driving-physics.md#model).

### Channels

Each sample identifies the steering source and wheel model. On [independently rotating wheels](81-tire-model.md#lab-outputs) the detailed recorder includes shaft and brake torques, axle split, entry and solved slip, signed contact forces and wheel rates. The two force limits can differ on loose surfaces. A ratio is null when unloaded. Use [the replay](../docs/dynamics-lab/keyboard.mjs) for key presses. Direct commands still reach full mechanical travel with assistance disabled.

Every step records the following:

- Time, speed and lateral acceleration in the body frame, in g.
- Yaw rate, positive to the left.
- Sideslip β: the angle between heading and travel at the CG. Results give it positive with the tail out.
- The handwheel angle: the key input after its ramp, times full lock.
- The road-wheel angle the front wheels actually reach.
- Each wheel's slip angle, load, side and drive forces, and its share of the friction circle in use.

The model has no wheel spin, so there is no slip ratio: a tire's drive and brake force is asked for
directly and held inside its friction circle. The share of the circle in use replaces it.

### Balance by slip angles

A car's handling balance at any instant is the difference between its front and rear slip angles,
each averaged across the axle: **α<sub>f</sub> − α<sub>r</sub>**. Positive is understeer: the front
tires work at a larger angle than the rears. Its slope against lateral acceleration in a steady turn
is the **understeer gradient** in degrees per g. That slope comes straight from the tires, so it
doesn't depend on how the driver steers. The bench also reports the gradient the usual way: the
road-wheel angle over and above the geometric L/R, against lateral g. The two should agree.

### The textbook reference

The [bicycle model](../src/lab/textbook.ts) predicts understeer from each axle's static load divided by its cornering stiffness. Subtract the rear term from the front and convert radians to degrees per g. The [tire model](#tires) reduces stiffness with load and allows for compliance at the front. Moving the center of gravity now changes the result. The bench checks the predicted gradient against measured slip angles below 0.4 g.

### Maneuvers

| Maneuver | Standard | How it's driven | Results |
| --- | --- | --- | --- |
| Steady circle | ISO 4138 (constant radius) | A path-following driver holds a 45.7 m radius circle (Car and Driver's 300 ft skidpad), turning left, while speed rises at 0.15 m/s² until the car can't hold the circle. A vehicle too slow to reach its grip there (a bicycle, the tractor) uses a smaller circle, never under 12 m. | Understeer gradient from slip angles and from steering, below 0.4 g (or 60% of a gentle vehicle's limit). Also the sideslip gradient, skidpad g, and front and rear slip at 90% of the limit. Each run also records what ended it: top speed, the engine's power, a wheel lifting, the front or rear axle (or both) sliding, or `aid` (the steering aid holding both axles below 90% of their peak slip) |
| Full lock | — | At the step-steer speed, full steering held for 4 s, speed held. | Lateral g for a full direct steering command, to compare with the cornering rating |
| Step steer | ISO 7401 | At 80 km/h (or 75% of top speed if lower), throttle held for a steady cruise. The handwheel steps to the angle for 0.4 g (60% of the rating for a gentle vehicle), found over four runs. | Yaw-rate gain (yaw rate per road-wheel angle, 1/s), response time from 50% of the road-wheel angle to 90% of the steady yaw rate, yaw overshoot, steady sideslip, and the delay from key press to 50% of the road-wheel angle |
| Sine with dwell | FMVSS 126 | 80 km/h, throttle off, 0.7 Hz sine with a 0.5 s dwell. The amplitude is 2×, 4× and 6.5× the handwheel for 0.3 g, then 18° at the road wheels (about FMVSS's 270° at the handwheel), capped at full lock. | Yaw-rate ratio 1.0 s and 1.75 s after the steering ends (FMVSS limits: 35% and 20%), lateral displacement 1.07 s after it starts (at least 1.83 m) |
| Lift-off in a turn | ISO 9816 | On the skidpad at 60% of the vehicle's as-played skidpad g, the same start in both modes, the driver must be within 0.5 m of the circle for 2 s. Then the steering is frozen and the throttle shut. | Balance shift: the change in front-minus-rear slip 1 s later, less what the change in lateral g explains through the understeer gradient. Positive is more understeer. Also the yaw-rate ratio, change in sideslip and path curvature ratio |
| Power-on in a turn | — | The same start, steering frozen, throttle floored. | The same figures. Front drive should push wide (shift above zero), rear drive tighten (below) |
| Braking in a turn | ISO 7975 | The same start, steering frozen, brake pedal at 0.4 and at full. | The same figures, and the deceleration achieved |
| Lane change | ISO 3888-2 ("elk test") | Cones set for the vehicle's width. The driver follows a smooth line through them with the throttle released at the entrance. It tries nine drivers (three lines easing into the lanes, three lookaheads) at each speed, from 30 km/h up by 4 km/h, then 2 km/h past the last pass. A pass keeps every body corner inside the cones in each lane and sideslip under 25°. | The fastest clean pass, in km/h. The driver is no test driver: compare vehicles with each other, not with published elk-test speeds |
| Downhill braking | — | Straight down 10%, 20% and 30% grades from 12 m/s, braking fully, on pavement and dirt, on a smooth slope and on one faceted like the game's 5 m terrain grid (nodes raised or lowered up to 0.35 m). Also across a 20% grade at 20° off the fall line. The driver keeps to the line. | Stopping distance, the most sideslip and yaw rate, sideways drift, and wheel-seconds in the air |
| Downhill hold | — | Down a faceted 25% grade of pavement and of dirt for 8 s, holding 10 m/s on the brakes. | The same, as most and RMS |
| Real trails | — | See [real trails](#real-trails). | Sideslip (most, RMS), seconds sliding past 5°, yaw rate, distance off the line, wheel-seconds in the air, and whether it got down |

The [full steering comparison](68-vehicle-calibration.md#sports-car-sustained-cornering) holds
50 or 100 mph for four seconds on dry pavement for the three reference cars. The [fleet table](../docs/dynamics-lab/index.html#fleet) repeats the maneuver at each vehicle’s braking entry speed. Record the initial half-second change in
travel direction, then calculate speed and radius from the fourth second of the path.
Only the lap test uses a path follower. In the full-lock test the unaided driver can steer
past peak grip and run wider.

The original `curvatureRatio` estimates curvature from lateral acceleration divided by forward
speed squared. For all 25 calibrated vehicles in Physical, `pathCurvatureRatio` measures the
change in travel heading per meter, averaged over the 0.10 s around the one-second mark and
divided by the same measure over the last 0.5 s before the pedal change. A ratio above one
means the path tightened. A stopped car has no measurable path curvature. `exitSpeed` is the
mean forward speed in m/s in that 0.10 s window.

The tank steers its tracks, not its wheels, and is left out. The snowmobile runs on packed snow,
and everything else runs on dry pavement unless a maneuver says otherwise. The Formula 88 runs with
cold tires.

### Real trails

Test slopes are smooth or regularly rough, and they never turn. The real complaint, bikes sliding
downhill, happens on the map. So the runner loads the committed map
(`public/data/mill-valley.json` and its terrain pack) and picks, with `steepestDescents` in
`src/lab/trails.ts`, the three steepest 150 m stretches of fire road (`Track`) and of trail
(`Path`). Each is no steeper than 35%, with at most 240° of bends, because the lab's driver can't
follow hairpin after hairpin. The driver rides each one downhill at 8 and at 12 m/s, holding speed
on the brakes: 12 runs per vehicle and mode. A run counts as a spin when sideslip passes 30°.
Trucks and buses, the 18-wheeler, the snowmobile and the Formula car don't ride the trails.

### Aids

[Light aids](#light-aids) control steering, stability, traction, trail braking and mountain bike assistance. Turning them off leaves ABS, launch limits and the same tires and inertia.

### Timestep

The game steps physics in equal substeps of 1/240 to 1/120 s. The bench repeats the step steer and
the steady circle at 1/240 s and saves both, so the report can show how far each result moves.
Results that move more than 5% are worth a look.

## Running it

- `npm run lab` runs the full bench over every vehicle, about 2–3 minutes. It writes
  `docs/dynamics-lab/results.json` and the report `docs/dynamics-lab/index.html`, whose charts
  are drawn from figures embedded in the page. `LAB_ONLY=sedan,coupe` limits it to some
  vehicles and `LAB_OUT=dir` writes elsewhere. Run only, or write elsewhere, when trying things
  out, so the saved results stay whole.
- `tests/unit/dynamics-lab.test.ts` checks the instruments on synthetic signals and on the
  textbook reference.
- `tests/unit/dynamics-lab-baseline.test.ts` runs the quick maneuvers (steady circle and step steer)
  for every vehicle at both aid settings against [the reviewed fixture](../tests/fixtures/driving/physical.json).
  Report generation cannot overwrite it. For deliberate handling changes, review the affected
  measurements and update only the corresponding fixture entries.

## Baseline findings (16 December 2026)

The [report](../docs/dynamics-lab/index.html) has the charts.

1. **Balance comes from one number per drivetrain.** A tire's grip is proportional to its load, so
   the axle loads cancel out of the balance and moving the center of gravity changes nothing. Below the
   limit every road car sits between 0.2 and 0.9°/g of understeer. That's close to neutral, and front, rear and
   all-wheel drive barely differ.
2. **Rear drive doesn't loosen the rear.** Drive force takes no cornering grip until a tire's
   friction circle is full. So flooring it at 60% of the limit makes nearly every car, front, rear
   or all-wheel drive, run wider: load moves rearward. The drivetrain character exists only in the steering
   aid's adjustment at full lock. Raw, the Nightcar and the Formula car step out under power.
3. **The aids set the limit.** Raw, most cars hold 1.1–1.6 g. As played, the steering aid holds
   them at their rating. The off-roaders have the most margin (85% of grip is 1.3–1.5× their
   rating, against 1.15–1.25× for every other car). Steering corrections re-trigger the turn-in bite,
   so a correcting driver corners about 10% past the rating.
4. **The sports car runs a different tire** (4° peak slip on pavement): half the sideslip (2.4
   against about 5.4°/g), 30% more yaw per degree of steering, 0.25 s response against 0.30–0.52 s.
   It's also driven closest to its limit.
5. **On real trails, bikes spin out** in about half of their runs, cars in about a tenth. The mountain
   bike stays composed as played and spins like the others raw: its trail aids hold it, not its
   tires. The dirt bike has no such aids.
6. **The bench checks out.** The textbook agreement holds, timestep changes move figures by at most
   5.3%, and only the snowmobile on packed snow fails FMVSS 126.
7. **Worth a look:** the police cruiser responds 40% slower than the sedan (0.52 against 0.37 s),
   and the snowmobile corners harder with its aids on than off.

## Phase 2: physical handling

User decisions (16 December 2026):

- Tire grip falls off with load.
- Drive and brake force take cornering grip before the limit (combined slip).
- The aids stay, very light, and can be turned off entirely. The game must stay fun.

### The switch

Physical is the standard model for player cars, including the Formula 88, trucks, buses, bikes and
the snowmobile. Select **Settings → Driving Model** to change the assistance without changing
the tire model. The setting starts **Enabled**, applies to the current vehicle immediately,
and follows the player into newly acquired vehicles. It is saved locally alongside the flight
controls. See [settings](09-settings.md).

All seven bikes use the same setting with [load-sensitive braking](68-vehicle-calibration.md#3a-bike-braking-and-handling). The tracked vehicle, aircraft, and computer-controlled pursuits and mission vehicles
keep their own controls. Pursuits and mission vehicles use Physical tires with independent driver aids.

### Tires

All tire-equipped vehicles use the [wheel rotation model](81-tire-model.md#stable-contact-calculation) in both modes. The two contact samples on each bike wheel share its rotational inertia, speed and brake. The snowmobile remains a separate control in the [33-vehicle comparison](../docs/dynamics-lab/rotation.md#fleet-results). It keeps the load sensitivity and lateral curve below. Its longitudinal force comes from torque and slip. ABS and TC regulate torque and replace the fixed force caps below on those tires.

Each tire's **nominal load** F₀ is a quarter of the vehicle's weight, the same for all four
wheels. A tire's own static load can't be the reference, or the weight split cancels out again.
Its load relative to nominal is dfz = F/F₀ − 1, held between −0.8 and 1.5.

- **Peak grip** D = μ · F · (1 − 0.12 · dfz). Twice the nominal load grips 12% less per newton.
  The same tire on a lighter axle grips more per newton, and in a turn the outside tire gains less
  than the inside one loses, so an axle that carries more of the load transfer grips less.
- **Cornering stiffness** C = k · (μ / α₀) · F · (1 − 0.35 · dfz). Stiffness falls off with load
  faster than grip does, as on real tires. α₀ is the tire's peak slip at nominal load: 8°, or 4°
  for motorcycles and the sports car on pavement.
- **Steering compliance.** On the steered axle k = 0.9: the steering's give lets the front tires
  build their force more slowly. It applies to every vehicle, so it isn't a per-drivetrain value.
  On the rear k = 1.
- The force at a slip angle α keeps the classic curve: rising linearly to D at the peak slip
  α<sub>p</sub> = D / C, then easing to 70% (55% soaked).
- **Combined slip on the original direct-force path.** Both directions compete for the same grip. Divide the requested longitudinal
  force by D and cap its magnitude at 0.97 for drive, 0.80 with traction control or 0.90 under ABS.
  Divide that share by √(1 + (k · α / αₚ)²), with k = 0.45 for drive and 0.65 for braking.
  The result r gives Fₓ = r · D and leaves √(1 − r²) of the pure side force. This keeps straight
  stops strong and lets a tire scrubbing sideways transmit less braking. Giving braking first
  claim to 90% at any angle used to push the car outward at full lock.
- **Loose ground.** Sample all contacts before allocating forces. Use local wetness for rolling drag.
  For tread multiplier T, use d = max(0, 1 − T) × k with k = 0.5 on exposed dirt, 0.75 on grass,
  1 on sand or mud and 0 elsewhere. Snow layers bypass the tread penalty. Keep D for drive and use
  D × (1 + d) for the braking axis and locked slides. Multiply the pure side force by
  1 + d × min(1, |sideways speed| / 2 m/s). Combined slip still reduces both components.
  Locked tires apply 85% of the braking limit against motion, fading linearly to zero below 0.5 m/s.
  Report the larger axis as the contact limit. See the [fleet tests](68-vehicle-calibration.md#recovering-a-slide-on-grass-and-dirt).
- **Sustained cornering.** On cars with a sustained grip setting, filter signed path turn rate times
  absolute forward speed in g with a 1.2 s time constant. Clamp input to the base grip in either direction and let
  it decay toward zero off pavement, on snow or with a wheel in the air. Between 0.80 and
  1.05 g of filtered load magnitude, blend from the base grip coefficient to the sustained value (1.495 to 1.17 on the sports car).
  This scales the shared tire force limit before combined slip. Steering rates, slip angles
  at peak and driver inputs keep their usual rules. Clear the history on placement or reset. This is a gameplay approximation for both Physical aid settings.
- **All-wheel drive** starts at the static weight split. The change in front share is the vehicle's
  `frontBias` times positive throttle squared. The default is six percentage points forward.
  The Humvee shifts seven points forward and the RS Tron shifts four points forward for better stability at partial lock. The RS Wagon
  shifts 7.5 points rearward, freeing front grip under power. Both Physical modes use the same split.
- **Launch** stays limited to the vehicle's rated pull regardless of steering. AWD vehicles without
  a rating use 0.8 g. A Physical launch rating below 0.4 g allows extra uphill pull up to
  a total of 0.4 g. Average the uphill component of the ground normals under the wheels in
  contact and keep the power and tire force limits. The articulated transporter retains its
  separate grade allowance. The Formula 88 blends its launch rating with tire heat. A slide no longer increases engine thrust as the car turns sideways because
  power is divided by the magnitude of velocity. Tires can still spin when demand exceeds grip.
  With analog throttle, blend any excess over one vehicle weight of available thrust back in
  proportion to stick travel. A light push gives a gentle start and full travel keeps full power.
- No more per-drivetrain `rearGrip` or the drivetrains' grip on loose ground (`loose`). A bike's
  rear tire keeps its 10% more grip (a motorcycle's is far wider than its front). Without it every
  motorcycle spins in sine with dwell, so the [braking pass](68-vehicle-calibration.md) preserves the difference. Off-road tire grip
  (`offroadGrip`), the mountain bike's trail grip, the Formula compound and aero stay.

The textbook gradient for this tire (`physicalGradient` in `src/lab/textbook.ts`), with each axle's
static share s of the weight (so dfz = 2s − 1):

  K = (α₀ / μ) · [ 1 / (0.9 · (1 − 0.35 · dfz<sub>f</sub>)) − 1 / (1 − 0.35 · dfz<sub>r</sub>) ]

A front-heavy car understeers, and the more weight is on the front, the more it understeers.
A rear-heavy car (the Maluch, 38/62) oversteers.

### Inertia

A solid box overstates how hard a car is to turn, because its mass sits at the ends. Physical
handling uses a dynamic index of 0.9 for yaw: I<sub>yaw</sub> = 0.9 · m · a · b, with a and b the
distances from the CG to the front and rear axles. Pitch uses 0.8 · m · a · b. Roll keeps the box's value.
The tank keeps its box.

### Light aids

All five flags in `Car.aids` follow the Driving Model setting: off in Realistic (No Aids), on in the others. The bench can also switch them individually.

| Aid | Behavior |
| --- | --- |
| `steering` | Use the loaded front peak. As the rear slips outward from 90% to 190% of its peak, reduce that front allowance by up to 45%. Keep the full allowance when steering into a slide. |
| `stability` | Ease the wheel toward center above 1.15 times the grip-limited yaw rate or 90% of the tip rate, whichever is lower. The correction is peak front slip times the fractional overshoot times min(3, (speed in m/s ÷ 24)²). Scale power cuts and outside-front braking with sideslip so a quick turn-in alone doesn't trigger full intervention. |
| `traction` | On rotating wheels, predict the torque limit and use measured overspeed to cut and restore drive. The earlier 80% force cap applies to the direct-force model. A motorcycle rider still eases off in a turn. |
| `trailBraking` | Reserves grip for turn-in under heavy braking in powerful rear-drive road cars. |
| `mtbTrail` | Trail push, damping, heading and bank-aware cornering |

The sports car uses a 1.065 g pedal and 56% front share. On pavement full trail-braking help
leaves 0.28 times vehicle weight of front brake demand and 0.26 at the rear.
The aid ramps up from half to full pedal, scales with steering request squared and
quickens turn-in on keyboard and stick. It fades in from 3 to 9 m/s and out from 21 to
30 m/s. In a sustained turn the upper range extends by up to 4 m/s as lateral acceleration rises from 0.6 to 0.8 g. It leaves straight stops, direct brake commands, the handbrake and Formula driving
alone. In the sports car, brake from 70 mph and steer at 40 or 45 mph. In half a second,
move at least 0.95 m into the turn, change direction by over 16° and slow by over 3 m/s
with less than 6° sideslip. Switching aids off restores the full pedal request.

In a tight turn the center of mass moves toward the inside of the bend even when the rear tires track perfectly. When lateral velocity points inside, limit the slide signal to the rear axle's inward slip angle, floored at zero. Retain the full body slip signal when the tail steps outward. This applies to both brake and power intervention.

Use the mean nominal peak slip of contacting rear tires for the stability threshold, capped at 8°.
Use the corresponding nominal front mean for stick travel and steering demand. If an axle is
airborne, average its two nominal values. Slip limiting still uses the loaded peaks.
At zero yaw use lateral motion to choose the brake side. Cut power progressively
from there to full cut 6° later. Excess yaw also requests a cut, rising to full by 20% excess,
scaled by the fraction of the sideslip threshold reached. Use the larger request. Apply the same
fraction of 0.4 times vehicle weight at the outside front brake, subject to ABS. Restore power
over a third of a second. A bike keeps its wheelie limit and skips the outside brake.

On cars configured for [deliberate slides](81-tire-model.md#driver-controls-and-aids),
a short rear lock can relax the steering, stability and traction limits. On the sports car,
full power below 16 m/s reduces the maximum steering reserve from 45% to 18%.
The slide window can halve this reserve again and increases the available outside brake
by up to 75% to catch an excessive slide. Releasing the throttle brings the usual limits back.

[Assisted cornering](81-tire-model.md#assisted-cornering-across-the-fleet) uses player steering demand
and measured rear slip to preserve front grip under power on dry pavement. The coupe,
Nightcar and police cruiser can also ease torque and bring in stability control earlier when
the driver straightens on the gas. Direct lab commands bypass these player adjustments.

### Steering and pedal checks

- Both physical aids can unwind a turn as far as center. Only the driver can reverse the steering.
  With the handbrake held the driver gets mechanical lock on keys or stick, with no stability
  braking or engine cut. Switching out of stability control drops pending intervention immediately.
- On key release or reversal, unwind from the road-wheel angle reached. Do the same for keys
  and stick when applying the handbrake, including with steering help disabled. This avoids waiting for a
  full key ramp to fall back inside a much smaller steering limit. With steering help, full stick
  gets an extra peak slip angle of travel, scaled by the fourth power of stick input to keep small
  corrections precise.
- Above 20 m/s, reduce the initial key rate in proportion to (20 / speed)², down to 14%.
  Blend back to the usual rate by 18% of lock. On cars the [keyboard range](81-tire-model.md#driver-controls-and-aids)
  limits longer holds above 5 m/s with either aid setting. Direct bench commands retain full travel.
  Stick and handbrake keep their direct turn-in. Release and reversal unwind independently of
  turn-in speed, with the road wheels able to return up to 50% faster by 60 m/s.
- Both physical modes approximate lateral air resistance half a wheelbase behind the center of
  mass. It opposes sideways speed at that point, damping slip and yaw while leaving the new
  heading alone. The effect fades in from 25 to 40 m/s, scales with side area and speed, and
  includes the Formula car's wing load. This is game tuning pending real vehicle data.
- In both physical modes, tap right for 100 ms at the lower of 135 mph and 90% of top speed
  on each of the 35 bench vehicles, coasting and at full throttle. The wheels must center in
  50 ms and yaw and path turn rates stay below 2°/s from 1.5 to 2 s after release.
  At 135 mph in the Nightcar, test both directions. Require center within 25 ms, both rates
  below 1°/s after 600 ms and a net turn of 0.3–3°. From the same angle it must unwind
  faster than at 50 mph. The unaided RS Tron must still reach full lock on a sustained direct command.
- The bench and the live strip both use the mean loaded peak slip of the tires touching down on
  each axle.
- Entering at 50 and 100 mph, the assisted sedan, sports car and RS Tron must sustain more than their
  cornering rating at full lock on keys and stick, below 10° sideslip and 1.5 times the grip-limited
  yaw rate. In the fourth second, retain at least 90% of entry speed and turn more tightly than
  the radius at the rated g for the measured speed. The sedan must keep both front wheels turned
  into a handbrake slide in either direction.
  The browser repeats the 100 mph right turn in the RS Tron with Space and D.
- Every road, performance and off-road car must stay below 20° sideslip during a two-second
  assisted full-lock acceleration from 50 mph or 75% of top speed, whichever is lower. After
  release, the wheels must center within 125 ms.
- With aids off the RS Tron, RS Wagon and Webcar must gain speed and stay below 18° sideslip over
  two seconds at full throttle from 8 m/s and 50 mph at full lock and from 50 mph at quarter
  lock. A 100 ms key tap at 50 and 100 mph must settle to less than 0.1 rad/s of yaw within
  1.5 s of release, with sideslip under 12°. On ice all four tires can saturate together.
- Keep the previous clean double lane changes in the sports car (80 km/h), RS Wagon (60 km/h)
  and wildland engine (50 km/h).
- From 30 m/s, full brake and full right for one second must bring forward speed below 22 m/s and
  add over 2 m/s to the right with rightward yaw in both modes in the sedan, sports car and RS Tron.
- In the browser, compare 100 ms right taps in the Maluch at 2 and 28 m/s from centered
  steering. The slower run reaches at least 1.8 times the road-wheel angle. Coasting into a
  full turn from 15 m/s, the path acceleration after 2 s exceeds the old 0.75 g rating and
  stays below the tire grip limit. In the assisted sports car, full throttle and right lock
  from 10 m/s produce rear tire squeal and 3–10° peak sideslip over 1.5 s.

### Lab modes

The saved keys are `physical` and `physicalRaw`. Both start the pedal-change tests at 60% of the assisted skidpad result.

### Historical comparison (16 December 2026)

- Front-drive cars understeer at 1.2–1.7°/g (classic: 0.8–0.9). The sports car and Nightcar are near
  neutral, and the Maluch oversteers slightly (−0.3°/g).
- With the wheel held and the throttle floored at 60% of the classic skidpad limit, the
  front-drive cars run wider. The coupe, police cruiser, sports car, Nightcar and Formula 88
  tighten their line. With no aids, the more powerful rear-drive cars can still spin.
- Most cars' step-steer response is 0.24–0.36 s (classic 0.35–0.52 s). The Maluch's is 0.73 s.
- At 135 mph with full throttle, the Nightcar kept turning for over 2.5 s after a 100 ms tap.
  In the first second after release it turned another 11.74° with aids and 15.07° without.
  In the repeat run both modes centered the wheels in one 120 Hz step, dropped below 1°/s of
  yaw in about 0.3 s and turned another 0.57° in that first second.
- The RS Tron was already AWD. At full throttle and full lock from 50 mph without aids, peak
  sideslip in the first two seconds fell from about 46° to 7°. From 8 m/s it previously spun
  through 90° and now stays below 6°. Tire saturation is a proxy for wheelspin in this model.

The steering-return pass matched every saved classic figure and all 33 previous lane-change
speeds in both physical modes. In 12 scripted descents per vehicle, the assisted Webcar went
from two runs above 30° sideslip to one and the dirt bike from six to five. All other counts
held steady, including zero for the RS Tron. Steep descents are still challenging, especially
for the road bike (11 of 12) and BMX (10 of 12).

#### Full-lock turns on dry pavement

These are measured paths in the fourth second of a four-second right turn, with the lab driver
trying to hold entry speed. Divide distance traveled by the change in direction of travel in
radians. A spin can rotate the body without turning the path. Both keys and stick are covered by
the unit tests. The table shows keys with the light aids.

| Vehicle | 50 mph entry, radius | 100 mph entry, radius | Mean speed during the last second at the higher entry |
| --- | ---: | ---: | ---: |
| Sedan | 45.4 m | 154.3 m | 92.8 mph |
| Sports car | 36.4 m | 143.1 m | 100.0 mph |
| RS Tron | 35.6 m | 143.5 m | 100.3 mph |

The sedan loses speed at the higher entry even at full throttle. For the sports car, at a 50 mph
entry the fourth-second lateral acceleration rose from 1.07 to 1.40 g while peak sideslip fell from
13.6° to 2.6°. The test checks speed retention along with the radius to distinguish extra grip
from slowing down.

### Checks (tests before code)

In `tests/unit/dynamics-lab-physical.test.ts`, physical handling, with aids off unless said:

- **(a) Textbook.** Each road car's low-g gradient from slip angles is within 0.25°/g of
  `physicalGradient`. Trucks, buses and tall vehicles (CG height over 0.45 of the track) get
  0.5°/g, as in phase 1.
- **(b) Drivetrain at the limit.** Every front-drive car is front-limited on the skidpad. Every
  rear-drive car with the power to break its tires loose (over 90 W/kg, `powerSlides`) shifts
  toward oversteer (below zero) on full throttle at 60% of its limit. Every rear-drive car, the
  29 W/kg Maluch included, shifts further that way than it would with front drive. All of it holds
  with the light aids on.
- **(c) Weight split.** An all-wheel-drive car with its CG moved from 40/60 to 60/40, in five
  steps, has a low-g gradient that rises at every step, from below zero to above it. At the limit
  it is rear-limited at 40/60 and front-limited at 60/40.
- **(d) Timestep.** The sedan's, the sports car's and the off-roader's low-g gradient, skidpad g and
  step-steer response agree at 30, 60 and 120 Hz: gradients within 0.15°/g, skidpad within 3%,
  response within 0.03 s.
- **Aids don't hide it.** With the light aids on, each car's low-g gradient is within 0.15°/g of
  raw.
- **Physical baseline.** Compare the assisted and unassisted results against the reviewed fixture.

## The drivable lab (`?lab`)

The drivable lab opened for development on 16 December 2026, ahead of phase 4.

- **Where:** Bolinas Mesa Air Base's runway (2.4 km × 45 m, level), past the flight line.
- **Who:** only with `?lab` in the address. Players see nothing, and there's no Activities row
  until it becomes a real place (phase 4).
- **The switch:** O steps through the three driving models for the current visit.

### What's there

Positions are in the base's frame (`baseFrame` in `src/world/military-base.ts`): t meters along the
runway from the flight line's middle, s meters out toward the base. The runway runs from t = −1300
to 1100, s = ±22.5. The apron runs from t = −400 to 400 and s = 33 to 153.

- **The place.** Address `?lab` starts you, on foot, at **Vehicle Lab** (t 385, s 38), facing the
  row of vehicles. `?at=` still wins if it's given. With `?lab` the place is also in fast travel.
- **The row.** All 35 bench vehicles, including the Formula 88 (`lab-formula`), have ids
  `lab-<model>`. The tank steers its tracks and stays out of the row. They stand side by side on the apron's east end,
  1.8 m apart, front bumpers on the line s = 46, nosed toward the runway. Cars come first from t = 392 (the base's fence runs up the apron's east end at t = 395),
  then the off-roaders, the bikes, the snowmobile, and the trucks and buses last. The row stays clear of
  the helipads (s ≥ 80) and everything else the base parks.
- **Slalom.** Ten cones 18 m apart down the runway's centerline from t = 640.
- **Lane change.** The ISO 3888-2 lanes (`elkLanes`) for a 1.9 m wide car, from t = 900, the runway's
  centerline as the first lane's middle. A cone stands every 3 m along both edges of each lane.
- **Skidpad.** 24 cones round a 20 m circle centered at t = 1040 on the centerline, and one in the
  middle. Drive round outside it. 20 m is the most that fits on 45 m of pavement, so it isn't the
  bench's 45.7 m skidpad, and the speeds are lower.
- **Cones** are street furniture (`cone` in `poleRules`): any vehicle at 2 m/s or more knocks one flat
  at no cost to its speed or condition. It makes no clang, and stands back up 5 s after it lands,
  even in sight.

### The switch and the readout

The lab starts with the saved Driving Model. **O** steps to the next model for the visit and carries the selection into the next wheeled vehicle. Changing the saved setting overrides the temporary selection. Neither action rebuilds the tires or resets motion. The strip and switch are inactive on tracks, in aircraft and in boats.

A strip at the top of the screen, only with `?lab`, shows the setup and its key while you drive. It
also shows speed in km/h, lateral acceleration in g (smoothed over 0.25 s), sideslip in degrees with
the tail out positive, and which axle is past its peak slip (front, rear or both). Bikes switch too.

### Checks

- Unit (`tests/unit/vehicle-lab.test.ts`), on the real map:
  - Every vehicle and cone stands on runway or apron pavement, level, clear of every other vehicle, the
    base's buildings and its parked aircraft and vehicles.
  - The vehicles face the runway.
  - The setups cycle and apply.
  - The gauge reads a known turn.
  - A cone tips at 2 m/s and costs nothing.
- Browser (`tests/e2e/67-dynamics-lab.spec.ts`): `?lab` starts at Vehicle Lab with the row and the
  cones there. In the sedan, O toggles the aids and the strip says so, and driving into the
  slalom knocks a cone flat. In the RS Tron on physical handling, holding Space and D at a
  100 mph entry locks the rear wheels while both front wheels stay turned right.
  Choose the Formula 88 under **Your car → Performance** and check the personal car and
  lab car both have the wider rear tires. Drive the lab car in Physical with no race timing.
  At 135 mph in the Nightcar with W held, tap D with aids and A without. Check the steering
  direction, return to center and settling of both the body and the path above 130 mph.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Aids default on | A new `Car` has every aid on. Tires and body inertia are set before entry. |
| Aids off | With `steering` off, the road-wheel angle follows the handwheel at any speed. With `stability` off, a car can yaw past its rating. |
| Metrics on known signals | On synthetic signals with known answers, the understeer gradient fit, the step response (90% time, overshoot) and the sine-with-dwell ratios are recovered within 2%. |
| The driver holds the circle | The path-following driver keeps the sedan within 0.3 m of the 45.7 m circle at 0.3 g, as played and raw. |
| Textbook agreement | Raw, below 0.4 g, each four-wheeled road car's understeer gradient from slip angles is within 0.25°/g of K from axle loads, grip, steering compliance and peak slip. Tall vehicles (CG height over 0.45 of the track) and those over 3 t are within 0.5°/g. They understeer more than K because holding speed in the turn takes drive force, which moves load off the front axle, and their steered front tires push at a larger angle. |
| Two measures agree | Raw, each car's gradient from steering is within 0.4°/g of its gradient from slip angles, on circles at least 6.7 wheelbases across. The tractor's 12 m circle is too tight for the small-angle steering geometry, so its slip measure stands alone. |
| Baseline (`dynamics-lab-baseline.test.ts`) | Each vehicle's steady-circle and step-steer results, as played and raw, match `tests/fixtures/driving/physical.json` within tolerance: skidpad g ± 0.02 g, both gradients ± 0.15°/g, response time ± 0.02 s, yaw gain ± 3%. |
| Browser test | Verify the lab toggle, live strip, cone collisions, saved preference, recovery after high-speed steering taps, slides, braking and the offline report in Chromium and Firefox. |
