# Bicycles and motorcycles

**Status** — Approved and implemented

Three bicycles and four motorcycles join the fleet. You ride them like cars, with W/S, A/D, Space and E, and you can see your character riding: pedaling a bicycle, or tucked over a sport bike's tank. Riders lean into turns. Townspeople ride too: motorcyclists in traffic, and cyclists and mountain bikers on the paths and fire roads.

## The bikes

| Bike | Kind | Top speed | Character |
| --- | --- | --- | --- |
| BMX | Bicycle | 9 m/s | Small and nimble, tight steering |
| Road bike | Bicycle | 13 m/s | Thin tires, fastest on pavement |
| Mountain bike | Bicycle | 11 m/s | Knobby tires, suspension fork, best grip on dirt |
| Scooter | Motorcycle | 27 m/s (60 mph) | Gentle and easy. Since 2026-12-21 (by request) it has 30% more power and does 60 mph, not 53, so it can keep up on the highway and pull a hill |
| Dirt bike | Motorcycle | 36 m/s | 39.1 kW, long-travel suspension, strong acceleration on trails |
| Sport bike | Motorcycle | 65 m/s | Very fast, rider tucked low |
| Cruiser | Motorcycle | 50 m/s | Heavy and relaxed, feet forward |

In Physical the mountain bike uses a short climbing gear. Pedal force reaches its limit at 3 m/s and is capped by rear grip and front lift. The dirt bike and mountain bike can start on a 40% dirt slope with either aid setting. Motorcycle traction assistance leaves enough drive to turn away from rest and resumes its normal cornering reserve by 9 m/s.

## Where to find them

- Beside the starting sidewalk downtown: the BMX, the road bike and the scooter.
- At the bottom of the Old Railroad Grade, next to the race pickup: the mountain bike and the dirt bike.
- Outside Quality Motorcycles near Tam Junction: the sport bike and the cruiser.
- Each one is parked upright on a clear spot, and **Delete** returns it there.

## Riding

- Bikes use the same suspension and tire model as cars. The initial ground fit uses a 0.5 m support span. In [Physical](68-vehicle-calibration.md) each axle samples the center of each half of the tread. The brakes follow the load at those points, with a lighter demand at the rear. While a wheel is on the ground the body is held upright about its length after every physics step, so they never fall over unless they crash, and the tall body can't roll out in a turn and rock back after it. Riding (above about 4 m/s), upright means vertical. Stopped (under 1 m/s), it means square to the ground, as a parked bike rests or a rider puts a foot down across a slope, with a blend in between. Bicycles are pedal-powered: modest power, low weight, and quick to stop. Traction control keeps the drive force below what would lift the front wheel, and the brakes stop short of lifting the rear one, so no bike flips over on full throttle or full brakes. On a motorcycle, traction control also eases the throttle in a turn to keep enough weight on the front tire to steer, and gives the power back over about two thirds of a second as you straighten up.
- Motorcycle tires build their grip at half the slip angle of car tires (4° against 8°), as tires that corner by leaning do, so a motorcycle crabs less through a turn. Steering eases in more gently at speed. Unless the [driving model](82-driving-model.md) is Realistic (No Aids), the rider leaves a margin below peak tire slip. The mountain bike also uses the trail surface and bank to choose its cornering rating.
- The drawn bike leans into turns by the balance angle for its speed and the rate its path turns, `atan(speed × path turn rate / g)`, up to 52° (the sport bike leans about 46° at its 1.04 g). It's the path, not where the nose points, so the lean doesn't rock as the nose lines back up with the road after a turn. It leans about the line where its tires touch the ground, so they stay on the road.
- Riders place both hands on each bike’s grips or on the flat tops of the road bike’s drop bars. They bend their elbows and lean forward as needed. Shorter riders can move toward the nose of the saddle to reach low bars.
- On a bicycle, hold **W** or push forward on the stick to pedal at a rate set by forward speed. Release to coast with the legs still while the wheels roll. Braking leaves the legs still too. Pedaling resumes from the same position. The pedals stay level on opposite ends of the rotating crankset. Each shoe follows its pedal through the full circle. The saddle lowers to fit shorter legs.
- On a motorcycle, the knees clear the bodywork and the soles rest on the pegs, forward on the cruiser and tucked back on the sport bike. The scooter rider rests both shoes on the floorboard. If a rider is too short for fixed pegs, the pose distributes the extra reach between the thigh and shin.
- While moving, [tap **E** twice to get off](72-flight-effects.md). You ride a bike rather than enter it: walking up, the prompt reads **E · Ride BMX** (not "Enter"), and stopped on it, **E · Get off BMX** (not "Exit"). The same goes for every two-wheeler, bicycle or motorcycle, and for a seat on another player's.
- E gets off at any speed, as in a car. Fast bail-outs tumble and hurt the same way.
- Motorcycles have a single-cylinder thump (scooter, dirt bike) or a twin (sport bike, cruiser). Bicycles have no engine.
- The dirt bike plays a recorded dirt bike (orationstudios, Pixabay) over its modeled single: running sped up with the revs, kicked into life as you get on and winding down as you get off. The snowmobile shares it ([specs/48-seasons.md](48-seasons.md#sound)).

- You can [shoot the pistol one-handed](18-weapons.md#while-riding) while you ride.

## Townspeople on bikes

- About one NPC vehicle in ten is a motorcycle: a scooter, dirt bike, sport bike or cruiser, with a rider.
- One pedestrian in eight rides a bicycle, at 4–5 m/s. On trails and fire roads they ride mountain bikes, and in town road bikes or BMXs. Cyclists hop aside for vehicles like walkers do.
- NPC riders lean into turns as well.

## Acceptance checks

These checks are unit tests in `tests/unit/bikes.test.ts`, `tests/unit/car-physics.test.ts`, `tests/unit/models.test.ts`, `tests/unit/animation.test.ts`, and `tests/unit/traffic.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| No flips | From a stop at full throttle, and braking fully from speed, every bike stays upright and stops. |
| Upright | Every bike settles upright when parked. At full steering at 10 m/s for 5 s it stays upright, with its up axis within 10° of vertical. Left across a 17° slope, every bike rests square to it without tipping (within 1°), and falls asleep with nothing left spinning. |
| Lean | The lean is 0 going straight, toward the inside of a turn, and never more than 52°. |
| Dirt bike | From rest at full throttle for 3 seconds, exceeds 18 m/s on level dirt and 10 m/s up a 25% grassy grade. |
| Sport bike | From a stop at full throttle it reaches 100 km/h in under 4 s, and brakes from 100 km/h to a stop in under 39 m, staying upright both ways; it corners at 1.04 g. Its center of gravity, with the rider tucked over the tank, is 0.55 m up, so it pulls about 1 g before the front lifts and brakes about 1.05 g before the rear does, on sport tires that grip 1.35. |
| No wobble (`car-physics.test.ts`) | Every bike at full steering and full throttle for 1.5 s, at about 12 and 25 m/s (or nearly top speed for a bicycle): no tire skids, it corners at over 0.35 g, and on straightening it never leans the other way by more than a tenth of its lean in the turn (or 2°), its nose swings back at under 5°/s (or a third of its turning rate, after a hard turn), and its heading changes direction at most once. |
| Speeds | On flat pavement at full throttle, each bike tops out within 15% of its listed top speed. Every bike climbs a 25% grade from a stop. |
| Mud | In mud, where tires slip, the knobby-tired mountain bike and dirt bike accelerate harder than the road bike and the far more powerful sport bike. The 40–45% knobby bonus and 15% road and sport penalty combine with the [surface-specific tread](68-vehicle-calibration.md#what-changed-after-the-playground-drive). |
| Prompts | Every two-wheeler is ridden and got off ("Ride", "Get off"); cars, boats and aircraft are entered and exited. |
| Models | Each bike model is well formed and within budget, with two wheels in line on the centerline at its wheelbase. |
| Riding pose | The riding pose bends hips and knees to sit. Riders from 1.2 to 1.95 m tall place each palm within 5 mm of the bar target with bent elbows. On all three bicycles, the thighs swing in opposite phase under forward input. Releasing it holds the leg pose until pedaling resumes. Both soles stay within 4 mm of their supports through a full turn. The motorcycle bodywork clears the legs below the saddle. |
| Fleet | Seven bikes are parked in the places listed, each on standable ground. |
| Traffic | Over many spawns, motorcycles make up 5–15% of NPC vehicles, and cyclists 8–18% of pedestrians, with mountain bikes on trails. |
| In the browser (e2e) | Walk to the BMX beside the start and ride it. It speeds up, coasts with legs still when W is released and resumes pedaling on W. Both palms and both soles are within 1 cm of their supports in world space on all seven bikes. The pedals and legs stop and resume together. |

## Model references

Bicycle wheels have open spokes and distinct tire widths. The top tubes, handlebars and motorcycle fairings vary by style. The cranks, pedals and adjustable saddle move within one skinned frame mesh. Paired physics contacts stay fixed. See [spec 50](50-vehicle-silhouettes.md) for the comparison views and budgets.
