# Driving physics

**Status** — Approved and implemented

Every car and truck is a real rigid body. It has mass, a center of gravity, rotational inertia, and four sprung wheels. A car squats when it accelerates, dives when it brakes, and leans in corners. It skids when the tires run out of grip and can roll over if you try hard enough. Their numbers in `src/gameplay/vehicles.ts` make each one feel different.

The game uses [Physical handling](67-dynamics-lab.md#phase-2-physical-handling) for cars, trucks, buses, bikes and the snowmobile. Tire load and combined braking, drive and cornering forces determine grip. Speed-sensitive steering and lateral drag help the car settle after short corrections. The [Driving Model](82-driving-model.md) setting puts flick handling over it on the car you drive (Default), or leaves it as it is, with aids or without. Bikes use [load-sensitive linked brakes](68-vehicle-calibration.md#3a-bike-braking-and-handling). Every wheeled vehicle uses this model from construction, including police and mission vehicles. AI drivers use their own aids.

The [Formula 88](64-formula-racing.md#handling) uses the four-wheel model with the same setup in races, free driving and the lab. Its chassis downforce and tire temperature change both available grip and the steering limit. Other cars retain their usual settings.

## Model

The [independent tire model](81-tire-model.md#sports-car-calibration-after-review) covers the 25 four-wheel vehicles and seven bikes. Wheels retain speed in the air and after a skid. Axle differentials distribute torque on four-wheel vehicles. A bike has one driven wheel and shares its rate between two tread samples. The brake acts on wheel speed, and tire slip produces longitudinal force. A lock disconnects rear drive. The shared suspension and body model below still apply. The earlier direct force and rotation rules describe vehicles without a profile.

- **Rigid body.** Each vehicle tracks position, orientation (a quaternion), linear velocity, and angular velocity in 3D. Roll inertia uses the box dimensions. [Yaw and pitch inertia](67-dynamics-lab.md#inertia) use the mass and axle distances to the center of gravity. Tracks keep box inertia. Physics runs at 120 Hz or a little faster, with semi-implicit Euler integration: each game step is split into equal substeps of at most 1/120 s. Splitting off whole 1/120 s substeps left a sliver at the end of a frame (1.7 ms of a 100 Hz frame), and since the dampers work from how fast the springs move over a substep, the sliver made them spike: a truck's rear wheels flickered to no load, and its grip with them.
- **Center of gravity.** Every vehicle specifies its CG height and its position between the axles. The suspension responds to forces applied at the wheel hubs. For very low cars, keep the braking force at least 12% of the resting CG height below the CG at rest. This prevents a high hub from reversing the braking moment. Bikes have their own rider model.
- **Suspension.** Each wheel casts a ray down along the body's up axis to find the ground, including bridge decks. A linear spring tuned to the vehicle's natural frequency and a damper push back. A stiff bump stop limits travel. Cars use 35% of critical damping. The minivan and compact use 40%, the pickup and SUV 45%, and the off-roader 48%. With their long suspension travel (20 cm on the SUV, 32 cm on the off-roader and 34 cm on the trail pickup, against 10–16 cm for cars) and soft springs (1.1 Hz on the off-roader and the trail pickup, 1.2 Hz on the SUV), trucks and the SUV keep all four wheels down over small bumps and rock about a third less than the small cars. Their firmer shocks keep them from bouncing into the air on rutted fire roads: held at the same speed over them, they spend less time with all four wheels off the ground than the compact. Their springs are no softer than that: on the off-roader's tall body, 0.9 Hz let it roll about 9° in a brisk lane change.
- **Bigger wheels on the trucks.** The off-roader (85 cm tires), trail pickup (87 cm) and SUV (81 cm) ride on the biggest wheels in town, with their bodies raised to match; the pickup sits 5 cm higher still, so it clears the crests on the Old Railroad Grade.
- **Tires.** Each wheel computes longitudinal and lateral slip at its contact patch. Lateral force rises with slip angle up to a peak at about 8°. The sports car on clean pavement builds the same force by 4°, reducing the delay before its path turns. Past the peak it falls to 70%, which lets the car slide and drift. The [contact model](67-dynamics-lab.md#tires) responds to load and steering compliance. Drive and brake forces share grip with cornering.
- <a id="launch"></a>**Launch.** A launch force limit stands in for gearing and launch control. In Physical it stays in effect while steering. From rest the sports car reaches 60 mph in 4.28 s with aids (0.78 g initial pull easing to 0.52 g), the RS Wagon in about 3.75 s (0.83 g) and the [RS Tron](51-rs-tron.md) in about 3.4 s (0.87 g). Vehicles with low launch limits have extra torque available uphill, still subject to power and grip. The sport bike reaches 60 mph in about 3.8 s. Front lift limits the initial pull, then the next gear reduces demand from 1 g to 0.68 g over 13–15 m/s.
- **Power and traction.** The [playground calibration](68-vehicle-calibration.md#playground-tuning-follow-up) increases peak land power by 15% and gives the hatchback and off-roader 25% each. In Physical the extra power tapers from 90% to 100% of rated speed. The driven wheels split the available force, so the corresponding wheel torque is that force at each wheel times its radius. The simulation has no engine RPM curve or gear selector.
- **Heavy vehicle speeds.** The [governed vehicles](68-vehicle-calibration.md#large-vehicle-top-speeds) balance engine power at rated speed against rolling resistance, the normal 2% brake demand and drag on level dry pavement. After rolling resistance and brake demand, half the remaining base power goes to aerodynamic drag and half is tapered away starting at 95% of rated speed. This gives the buses room to build speed. Hills can carry the vehicle faster downhill.
- **Tread.** On bare dirt, grass, sand and mud, each Physical wheel scales surface grip by the vehicle's tread multiplier. Rain still affects the surface. Winter conditions keep the snow and ice table. Use the current contact for rolling drag, wetness and off-road grip. Ice gets no off-road bonus, including ice over loose material. On all four bare loose surfaces, tires that slip under power [dig in](67-dynamics-lab.md#tires) under braking and during a sideways slide. Braking and steering still compete for grip. A car straddling a road edge can have two wheels on pavement and two on slick grass.
- **Sustained turns.** Road cars and the Humvee in both Physical setups use the [sports car approach](68-vehicle-calibration.md#sports-car-sustained-cornering) to retain their initial response in a lane change. Over a long hard bend the tires settle toward the grip measured on a full lap. Unwinding or reversing the turn lets the grip recover.
- **Service braking.** All [25 wheeled cars and utility vehicles](68-vehicle-calibration.md#fleet-calibration) have individual pedal forces and front brake shares in Physical. ABS and available tire grip still limit each wheel with the driving aids on or off.
- **Brake keys in a turn.** When steering above 3 m/s with more than 0.1 g of lateral acceleration, S or ↓ starts at 8% pedal and rises to full pressure in about 0.32 s. Releasing the key ends the request immediately. Straight stops, analog pedals, the handbrake and an already held full brake stay direct. On bikes the key ramp applies only when both wheels have full pavement contact. A loose trail, snow, a road edge or a lifted wheel keeps the immediate linked brake. This input behavior applies with either aid setting. [Fleet checks](../tests/unit/corner-braking.test.ts) measure the first 100 ms as well as the settled response to 20% pedal at 0.5 g.
- **Steering.** A and D build steering progressively. At high speed the first part of a tap asks for less steering. On four-wheel vehicles a [held key](81-tire-model.md#keyboard-stick-and-pedals) also uses a speed-dependent travel limit, including with assistance disabled. Releasing or reversing the key unwinds the rack faster as speed rises. Ackermann geometry keeps the two front wheels on concentric arcs. [Light aids](67-dynamics-lab.md#light-aids) limit slip without reversing the driver's command. Pulling the handbrake leaves steering to the driver.
- **Slides.** The coupe, sports car, police cruiser and Nightcar can break rear traction under power. Releasing power and unwinding the wheel lets the rear recover. The handbrake locks the rear wheels. Locked tires oppose sliding and contribute no thrust, even at rest. Steering release or reversal on the same step as handbrake engagement unwinds from the actual road-wheel angle on keys and stick. The tires squeal above 105% of the loaded peak slip or when spinning above 3 m/s.
- **Trail braking.** Under heavy braking on pavement, powerful rear-drive cars can reserve grip for steering. Formula and AI direct pedal requests keep their full demand. Tire grip limits the result.
- **Cornering ratings.** These are steering references in g. Read the [measured results](../docs/dynamics-lab/index.html#limit) for actual skidpad grip.

| Vehicle | g | Vehicle | g |
| --- | --- | --- | --- |
| Sports car | 1.06 | Wagon | 0.92 |
| RS Tron ([spec 51](51-rs-tron.md)) | 1.05 | | |
| RS Wagon | 1.04 | | |
| Hatchback (a hot hatch) | 1.0 | Compact | 0.91 |
| Coupe | 0.98 | SUV | 0.85 |
| Police cruiser | 0.96 | Minivan, trail pickup | 0.83 |
| Sedan | 0.94 | Off-roader | 0.8 |
| Fiat 126p | 0.75 | Sport bike | 1.04 |
| Dirt bike, road bike | 0.75 | Cruiser, scooter, BMX, mountain bike | 0.7 |

<a id="grip-at-speed"></a>**Grip at speed.** The steering reference rises by up to 12% between 12 and 30 m/s, capped at 85% of nominal grip. The tire forces themselves follow surface conditions and load.

- **Drivetrain.** The engine pushes through the driven wheels. Front drive uses front grip to accelerate and tends to run wide. Powerful rear drive can slide the tail outward. AWD shares drive between both axles according to static weight and throttle bias. The same tires have the same surface multipliers on any drivetrain.
- **Brakes (ABS).** Service braking uses up to 90% of the available braking grip per tire before combined slip. Turning reduces the braking force and braking leaves less lateral grip.

- **Reverse.** It pulls at up to 0.4 g, easing off over the last 1.5 m/s before its top speed of 9 m/s (20 mph). Holding `S` asks for full reverse.
- **Surfaces.** Grip multipliers are pavement 1.0, dirt 0.72, grass 0.6, sand 0.5, the race mud 0.45, and water 0.3. In water deeper than 0.7 m the engine floods until reset.
- **Wet ground.** Rain wets the ground as it does the roads' look ([graphics](35-graphics.md#wet-roads)): soaking up rain over about 5 s and drying over about 30 s after it stops. Grip and rolling drag blend from dry to wet by how wet it is:

| Surface | Grip dry → wet | Rolling drag dry → wet | Feel |
| --- | --- | --- | --- |
| Pavement | 1.0 → 0.7 | 0.012 → 0.012 | longer stops, a bit more sliding at the limit |
| Dirt | 0.72 → 0.5 | 0.03 → 0.045 | slick |
| Grass | 0.6 → 0.4 | 0.05 → 0.06 | wet grass is very slippery |
| Mud | 0.45 → 0.3 | 0.08 → 0.12 | slippery and boggy |
| Sand | 0.5 → 0.55 | 0.12 → 0.09 | damp sand packs firmer |
| Water | 0.3 → 0.3 | 0.25 → 0.25 | |

  On wet pavement tires also let go more suddenly past their peak: the lateral force falls to 55% instead of 70%, so turning in hard or a handbrake turn slides further. (Not on loose ground, which slides enough already: there it spun cars out.) The steering help and stability control work from the grip of the ground under the tires, so full steering on a wet road is still a steady turn, wider than in the dry: most cars corner at 80–90% of their rating on wet pavement (the gentlest, rated 0.8 g or less, keep theirs), sliding about twice as far sideways turning in, and their tires squeal less (wet roads hiss rather than squeal). Very fast on wet grass or mud (25 m/s and up), floored at full lock, the lightest cars and the sports car can spin, as the sports car already does on dry mud. The driving details read "Wet pavement", "Wet grass" and so on once the ground is over a third wet. In multiplayer each player works the wetness out from the shared weather.
- **Body contacts.** The corners of the body push out of the ground, so an upside-down car rests on its roof. Resting on its side or roof it comes to a stop and stays put, even on a slope (it used to creep downhill for good), and **R** turns it back onto its wheels where it lies, facing the way it was, as R does for a capsized boat. Footprints of buildings and other vehicles collide with impulses. A car that hits a wall bounces and spins depending on where it hits. Each circle is tested where the pushes before it have left the car, so a car backs out of a wall, or two cars come apart, by as far as they overlap, not once for every circle touching (nose-on, three circles used to push a car out three times as far). Sliding along a traffic car, friction acts on the speed between the two, so a car alongside going your way doesn't drag on you. A car's footprint is a row of circles as wide as the body, spaced closely enough that its sides dip in by under 1/12 of the half-width. A small circle in each corner fills out the body's square corners. Without them, a corner would poke 40% of the half-width out of the row and sink into trees and posts. NPC traffic uses the same footprint. Obstacles in the world (trunks, poles, park equipment, props) are upright circles or turned boxes, each with a top and, for parts held up overhead like an arch, an underside.
- **Parking.** A vehicle that nobody drives and that has settled sleeps until something hits it. Parked vehicles start settled on their suspension, level with the ground under them.

## Controls

| Input | Result |
| --- | --- |
| `W` or `↑` | Throttle. Stays effective uphill on the steepest Mill Valley streets in every vehicle. |
| `S` or `↓` | Brake while rolling forward, then reverse once nearly stopped, up to 20 mph. |
| `A` / `D` or `←` / `→` | Steer. Steering eases in and out and narrows with speed so the car stays stable on the highway. |
| `Space` | Handbrake. This locks the rear wheels: the car slides and the back steps out in a turn. |
| Mouse | Look around. In third person, the chase camera follows the car's heading. |
| `R` | Return the vehicle upright to its parking spot. |

The arrow keys and WASD do the same and mix freely: both keys for one thing count once, and opposites cancel. [Boats](40-watercraft.md#driving-a-powerboat), [horses](44-horses.md#riding), the parachute and the zip lines take the arrows too. In an aircraft `↑` and `↓` stay the [pitch keys](59-flight-controls.md#bindings), and walking is on WASD alone.

## Handbrake and mixed-surface regression checks

These checks cover the existing handbrake, wheel contacts and [slide recovery](68-vehicle-calibration.md#recovering-a-slide-on-grass-and-dirt).

| Input | Expected response |
| --- | --- |
| Accelerate the sports car to 50 mph with either aid setting on keys or stick, steer for 0.5 s, then press Space while releasing or reversing steering | The wheels unwind from their actual angle immediately in both directions. Holding Space and a direction still reaches mechanical lock. |
| Hold W and Space on level pavement from rest or at 0.02 m/s | A locked rear wheel never supplies positive thrust. A rear-drive sports car stays still from rest. The hatchback can still pull with its fronts. |
| Mirror a right turn across a pavement and grass boundary into a left turn with the surfaces swapped | Mirror the path, yaw and sideslip with aids enabled, including the sports car's different pavement and loose-ground slip peaks. Check keys and stick. A sideways slide at zero initial yaw has no fixed left or right brake preference. |
| Cross from pavement to loose ground or back | Each wheel uses its current contact for tread, off-road grip and rolling drag in the same physics step. A dry contact uses dry drag even in rain. Keep the snowmobile's powder exemption. |
| Brake from 40 mph or slide sideways from 10 m/s on dry sand or mud with the sports car or cold Formula 88, either aid setting | Stop below 0.3 m/s within 48 m under braking and 21 m sideways. Both distances must beat bare ice. Preserve the trail tires' advantage, and reach over 2 m/s from rest in six seconds on level dry sand with W. Keep the current dirt climbing limits. |

## Acceptance checks

These checks are unit tests in `tests/unit/car-physics.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Settles at rest | Dropped onto flat ground, each car comes to rest within 2 s. All four wheels touch, the body is level within 0.5°, and the weight on each axle matches the CG position within 5%. |
| Accelerates and squats | Under full throttle the nose pitches up and the rear wheels compress more than the fronts. Top speed is within 10% of the spec. |
| Launching from a stop | With the normal 2% brake demand, the sports car reaches 60 mph in 3.7–4.3 s, the RS Wagon in 3.4–3.8 s and the sport bike in 3.6–4.0 s. See the [fleet bands](68-vehicle-calibration.md#fleet-calibration) and separate road-test rollout conventions. |
| Dives under braking | Braking from 20 m/s pitches the nose down. The car stops in under 40 m on pavement. On mud the same stop takes at least 12% more distance. |
| Leans in a turn | In a steady turn at 15 m/s, the body rolls toward the outside and the outside wheels carry more load. |
| Braking in a turn (`car-physics.test.ts`) | The sedan turning at 18 m/s, on pavement or grass, braking fully while still steering, keeps its path turning at over 60% of the prior rate on pavement and 55% on grass, loses more than 3 m/s in 0.8 s, and slides sideways less than 8°. |
| Grip limit and skids | Steering hard at 25 m/s produces lateral acceleration between 0.8 and 1.3 × the sedan's rating. A handbrake turn at 15 m/s rotates the car more than the same turn without the handbrake. At full steering and full throttle with the handbrake, the police cruiser skids. |
| Cornering ratings | Test held steering at 10, 18, 26 and 34 m/s for cars and 6, 12, 20 and 30 m/s for bikes up to 85% of rated speed. Expect at least 80% of the reference and at most 105% of tire grip, adjusted for Formula temperature and downforce. |
| Arrow keys (`vehicle-switching.test.ts`, e2e) | Each arrow gives a car the same controls as its WASD letter, alone, together and mixed with WASD. Holding both keys for one thing is no more than one; opposites cancel. `↓` brakes a rolling car, then reverses it. |
| Steering keys | From pressing D to 90% of the way to full steering in a car: under 0.2 s at 3 m/s, 0.35–0.40 s at 30 m/s; letting go at 30 m/s is at least 20% quicker. |
| Composed off the pavement | On dirt and grass check recovery on lift and [stopping and sideways slides](68-vehicle-calibration.md#recovering-a-slide-on-grass-and-dirt). Check the [gravel and mud limits](68-vehicle-calibration.md#handbrake-and-runoff) too. |
| A little skidding | At 20 m/s the sedan, sports car and SUV can scrub the front tires. After releasing steering and then throttle, squeal stops and body slip falls below 2° within one second. |
| Composed in turns | Check full-lock acceleration and recovery with both aid settings in the [fleet tests](../tests/unit/fleet-calibration.test.ts). With aids, peak sideslip stays below 15°. |
| Climbs hills | Every car climbs a 25% grade from a standstill. |
| Wet ground | Wetness 0 changes nothing; wetness 0.5 is halfway between dry and wet. Out-of-range wetness is clamped. Past the peak a wet tire's lateral force falls to 55%. Braking from 20 m/s, the sedan takes at least 15% further to stop on wet pavement than dry. Turning in hard at 20 m/s on wet pavement, the sedan slides at least 1.25° further sideways than on dry (1.5° before the wheel turned in quicker at speed, 2026-12-05), and is going straight within 2 s of straightening. At full lock on wet grass, the sedan corners at under 0.75× its dry-grass g. At full steering on wet pavement, each wheeled car holds 75–100% of its wet grip in lateral g with under 10° body slip. Individual tires may scrub. On wet loose ground, traction control reserves up to 80% of the usual rear drive allowance as tire slip builds. Straight launches and unassisted driving retain their normal limits. On wet grass and wet mud at 15 m/s, the sedan, SUV, Fiat 126p and sports car slide at full lock and are going where they point within 2 s of straightening. The sedan at full steering and full throttle from 18 m/s on wet pavement: no rear skidding, under 12° sideways, cornering at over 0.6× its rating. Up a 20% grade of wet dirt, the pickup climbs less far in 6 s than on dry. |
| Drivetrains | On grass and dirt, an AWD sedan accelerates faster than the same sedan with only one driven axle. Check power-on understeer and oversteer on the skidpad. |
| Reverse | Check that the first-gear limit still applies to heavy vehicles. Reverse reaches 8–9.3 m/s within eight seconds, with a separate limit on the articulated rig. |
| Substeps (`car-physics.test.ts`, `mill-valley.test.ts`) | Game steps from 1/144 s to 1/50 s run as equal substeps of at most 1/120 s that add up to the step. Pulling away from the trailhead at full throttle, the trail pickup keeps over 500 N on every wheel and passes 12 m/s within 2 s at 50 to 144 frames a second. |
| Walls | Driving into a building at 10 m/s stops the car outside the footprint without passing through it. A nose 30 cm into a wall backs out 30 cm, and two cars side by side 30 cm into each other come apart by 30 cm. Drifting 2 m/s into a traffic car alongside at the same 15 m/s pushes you off sideways without slowing you. |
| Footprints (`colliders.test.ts`) | Every car's footprint reaches within 0.13 m of each corner of its body and never past the body. Up to the roof, no part of a car's body model is more than 0.13 m outside its footprint. |
| Box obstacles (`colliders.test.ts`) | A circle beside a turned box is pushed straight off its face, one past its end is pushed off the corner, and one inside it is pushed out of the nearest side. |
| Parked cars | A parked car on a slope stays put. A moving car that hits a parked car pushes it. |
| Bumpy roads | On small bumps at 15 m/s, the pickup, off-roader and SUV keep their wheels down over 97% of the time and rock less than 70% as much as the calmest small car. On a rutted fire road at 14 m/s, each spends less time with all four wheels in the air than the compact. |
| Truck wheels and travel (`car-physics.test.ts`) | The off-roader, trail pickup and SUV have bigger wheels than every other car (radius 42.5, 43.5 and 40.5 cm), and the off-roader and pickup have at least 32 cm of travel, over 5 cm more than any other car. |
| On its roof (`vehicle-switching.test.ts`) | A compact upside down on a 15% slope moves under 10 cm in 10 s once settled, and sleeps. **R** in a flipped car puts it upright within 3 m of where it lay; in an upright one R does nothing to it. |
| Feel it in the browser (e2e) | Drive the Maluch down Throckmorton Avenue, brake, then exit and enter another car. In a storm the ground soaks up the rain, the details read "Wet pavement", and the Maluch takes further to stop than in the dry. |
