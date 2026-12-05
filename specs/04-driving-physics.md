# Driving physics

**Status** — Approved and implemented

Every car and truck is a real rigid body. It has mass, a center of gravity, rotational inertia, and four sprung wheels. A car squats when it accelerates, dives when it brakes, and leans in corners. It skids when the tires run out of grip and can roll over if you try hard enough. The same rules apply to all twelve ground vehicles. Their numbers in `src/gameplay/vehicles.ts` make each one feel different.

## Model

- **Rigid body.** Each vehicle tracks position, orientation (a quaternion), linear velocity, and angular velocity in 3D. Inertia comes from the vehicle's box dimensions and mass. Physics runs at 120 Hz or a little faster, with semi-implicit Euler integration: each game step is split into equal substeps of at most 1/120 s. Splitting off whole 1/120 s substeps left a sliver at the end of a frame (1.7 ms of a 100 Hz frame), and since the dampers work from how fast the springs move over a substep, the sliver made them spike: a truck's rear wheels flickered to no load, and its grip with them.
- **Center of gravity.** Every vehicle specifies its CG height and its position between the axles. Weight transfer is not scripted. It emerges because the tire forces act at ground level, below the CG.
- **Suspension.** Each wheel casts a ray down along the body's up axis to find the ground, including bridge decks. A linear spring tuned to the vehicle's natural frequency and a damper push back. A stiff bump stop limits travel. Cars use 35% of critical damping. The minivan uses 40%, the pickup and SUV 45%, and the off-roader 50%. With their long suspension travel (20 cm on the SUV, 32 cm on the off-roader and 34 cm on the trail pickup, against 10–16 cm for cars) and soft springs (1.1 Hz on the off-roader and the trail pickup, 1.2 Hz on the SUV), trucks and the SUV keep all four wheels down over small bumps and rock about a third less than the small cars. Their firmer shocks keep them from bouncing into the air on rutted fire roads: held at the same speed over them, they spend less time with all four wheels off the ground than the compact. Their springs are no softer than that: on the off-roader's tall body, 0.9 Hz let it roll about 9° in a brisk lane change.
- **Bigger wheels on the trucks.** The off-roader (85 cm tires), trail pickup (87 cm) and SUV (81 cm) ride on the biggest wheels in town, with their bodies raised to match; the pickup sits 5 cm higher still, so it clears the crests on the Old Railroad Grade.
- **Tires.** Each wheel computes longitudinal and lateral slip at its contact patch. Lateral force rises with slip angle up to a peak at about 8°. Past the peak it falls to 70%, which lets the car slide and drift. The rear tires grip 10% more than the fronts, so at the limit the nose runs wide (understeer) instead of the tail stepping out, as on real road cars. Drive, brake, and lateral forces share one friction circle scaled by the load on that wheel and the surface grip. Cars have sticky, arcade-friendly tires: friction coefficients of about 1.2 to 1.5 on dry pavement, 30% above real street tires. Bikes keep their own grip of about 1.
- **Steering.** A and D turn the wheel in over about 0.12 s at low speed, easing to 0.45 s at 30 m/s (bikes 0.14 s to 0.5 s), so a tap at speed is a small correction; letting go brings it back to center in 60% of that time. The front wheels follow at up to 7.7 rad/s (bikes 6.6 rad/s). These are 10% quicker than the first tuning, and every wheeled vehicle's full lock is 10% wider than its listed angle (the sedan's 34.7°, the BMX's 37.8°), so it turns a tighter circle when slow (2026-12-04). Rolling forward faster than 1–3 m/s, the front wheels turn only so far past the way the front of the car is actually travelling: by the tires' slip angle for a turn at the vehicle's cornering rating (below), or at most 85% of what the front tires can hold on the ground under them (counting the weight on them now, smoothed over about 0.2 s). Full steering is therefore a steady turn at the rating at any speed, without skidding, and the wheels steer into a slide by themselves. Stability control backs the steering off if the car rotates more than 10% faster than its rating (or the ground) allows at that speed, which keeps the rear planted under power. The front wheels follow Ackermann geometry: each points square to a line from one turning center beside the rear axle, so the inside wheel turns further and neither scrubs in a tight turn.
- **A little skidding, for fun.**
  - *At the limit:* turning in hard, a car's front tires bite past the rating for a moment (up to 15% past their peak slip) and squeal, with a small slide (about 4–5°), easing back to the rating over half a second as you hold the turn.
  - *Loose ground:* on dirt, grass, sand and mud a car's front tires run past their grip at full lock: it slides wide, kicking up dirt, and grips again as you ease off. The rear keeps its extra grip, so it doesn't spin.
  - *Power slides:* the powerful rear-drive cars (over 90 W/kg: the sports car, coupe and police cruiser) have a looser traction control on pavement, so flooring it in a slow corner kicks the tail out (20–30°); stability control allows the rotation while you're on the throttle, and the steering catches it when you lift.
  - The handbrake still locks the rear wheels for drifts.
  - A car's front tires squeal and leave marks once they're 15% past the slip a steady turn at the rating needs; other tires (rear tires, bikes) once well past their peak (1.6× its slip angle).
- **Cornering ratings.** How hard each vehicle corners at full steering on dry pavement, in g. The cars sit at the top of real skidpad figures, about 0.06 g above typical road tests, so full lock at 50 mph turns as hard as a driver expects (raised 2026-12-04):

| Vehicle | g | Vehicle | g |
| --- | --- | --- | --- |
| Sports car | 1.06 | Wagon | 0.92 |
| Audi RS 6 Avant | 1.04 | | |
| Hatchback (a hot hatch) | 1.0 | Compact | 0.91 |
| Coupe | 0.98 | SUV | 0.85 |
| Police cruiser | 0.96 | Minivan, trail pickup | 0.83 |
| Sedan | 0.94 | Off-roader | 0.8 |
| Fiat 126p | 0.75 | Sport bike | 1.04 |
| Dirt bike, road bike | 0.75 | Cruiser, scooter, BMX, mountain bike | 0.7 |

  On dirt, grass or mud the surface sets the limit instead, when it's lower.
- **Drivetrain.** Engine force is limited by tire grip and by the vehicle's power (force × speed ≤ power). Traction control gives the engine only the grip that cornering leaves on each tire, so full throttle in a turn doesn't break the tires loose. The handbrake still locks the rear wheels for slides and drifts. Front-, rear-, and all-wheel drive split the force between the axles. Aerodynamic drag sets the top speed. Rolling resistance slows a coasting car.
- **Brakes (ABS).** Every vehicle's brakes get only the grip cornering leaves on each tire, as anti-lock brakes do. Braking hard in a turn, the car keeps turning while it slows, and the tail doesn't step out; in a straight line it brakes as hard as the tires allow. The handbrake still locks the rear wheels.
- **How each drivetrain feels** (`drivetrains` in `src/physics/car.ts`). The effects scale with how hard the engine pulls: throttle × the drive force available at this speed, as a share of half the car's weight times its grip. They're strongest flooring it at low speed and fade at the top end.
  - *Front drive* (compact, hatchback, sedan, wagon, minivan) understeers a little. Its rear tires grip 14% more than the fronts, against 10% for the others. On the throttle the steering asks up to 14% less slip of the front tires, which are pulling as well as steering, so the nose runs a little wide.
  - *Rear drive* (Fiat 126p, coupe, sports car, police cruiser) oversteers a little. On the throttle the steering asks up to 8% more slip, as the push from behind tightens the line, and stability control allows up to 20% more rotation.
  - *All-wheel drive* (Audi RS 6, SUV, off-roader, trail pickup) is neutral. It grips 15% better on dirt, grass, sand and mud, and with four driven wheels it climbs steep loose hills that two-wheel drive spins out on.
  - Bikes keep their own balance and aren't affected.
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
| `W` | Throttle. Stays effective uphill on the steepest Mill Valley streets in every vehicle. |
| `S` | Brake while rolling forward, then reverse once nearly stopped, up to 20 mph. |
| `A` / `D` | Steer. Steering eases in and out and narrows with speed so the car stays stable on the highway. |
| `Space` | Handbrake. This locks the rear wheels: the car slides and the back steps out in a turn. |
| Mouse | Look around. In third person, the chase camera follows the car's heading. |
| `R` | Return the vehicle upright to its parking spot. |

## Acceptance checks

These checks are unit tests in `tests/unit/car-physics.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Settles at rest | Dropped onto flat ground, each car comes to rest within 2 s. All four wheels touch, the body is level within 0.5°, and the weight on each axle matches the CG position within 5%. |
| Accelerates and squats | Under full throttle the nose pitches up and the rear wheels compress more than the fronts. Top speed is within 10% of the spec. |
| Dives under braking | Braking from 20 m/s pitches the nose down. The car stops in under 40 m on pavement. On mud the same stop takes at least 25% more distance. |
| Leans in a turn | In a steady turn at 15 m/s, the body rolls toward the outside and the outside wheels carry more load. |
| Braking in a turn (`car-physics.test.ts`) | The sedan turning at 18 m/s, on pavement or grass, braking fully while still steering, keeps its path turning at over 60% of the rate before, loses more than 3 m/s in 0.8 s, and slides sideways less than 8°. |
| Grip limit and skids | Steering hard at 25 m/s produces lateral acceleration between 0.8 and 1.3 × the sedan's rating. A handbrake turn at 15 m/s rotates the car more than the same turn without the handbrake. At full steering and full throttle with the handbrake, the police cruiser skids. |
| Cornering ratings | Every car and bike at full steering, its speed held steady, corners within 0.07 g of its rating at 10, 18, 26 and 34 m/s (bikes 6, 12, 20 and 30), up to 85% of its top speed, without skidding. Every rating is under 95% of the vehicle's tire grip. |
| Steering keys | From pressing D to 90% of the way to full steering in a car: under 0.2 s at 3 m/s, 0.4–0.47 s at 30 m/s; letting go at 30 m/s is at least 20% quicker. |
| Composed off the pavement | The sedan, pickup, dirt bike, sport bike and mountain bike at full steering and full throttle on dirt and on grass, from 12 and 25 m/s: under 0.1 wheel-seconds of skidding, and still cornering at over 0.3 × the surface's grip g. |
| A little skidding (`car-physics.test.ts`) | Turning in hard at 20 m/s, the sedan, sports car and SUV squeal their front tires within 1.2 s, then go quiet, with no rear skidding and under 10° sideways. On dirt and grass, the sedan, SUV, Fiat 126p and sports car slide at full lock (over 0.2 wheel-seconds of skidding, 4–40° sideways) and are going straight again within 2 s of straightening. Flooring it at full lock from 10 m/s, only the sports car, coupe and police cruiser kick the tail out (over 0.2 s of rear skidding, over 10° sideways), and lifting catches them within 2 s. |
| Composed in turns | Every car but the three power-sliders at full steering and full throttle for 1.5 s from 12 and from 25 m/s, then straight on: under 2 wheel-seconds of front-tire squeal and no rear skidding, never more than 8° sideways to its path, cornering at over 0.75 × its rating, and the heading swings back at under 3°/s once the wheel is straight. From a standstill at full steering and full throttle, every car and bike but the power-sliders pulls away with at most a chirp from the front tires (under 1 wheel-second in 3 s) and no rear skidding. Turning right, the right front wheel turns further than the left, both square to one turning center. The path's turn rate matches the yaw rate in a steady turn. |
| Climbs hills | Every car climbs a 25% grade from a standstill. |
| Wet ground | Wetness 0 changes nothing; wetness 0.5 is halfway between dry and wet. Out-of-range wetness is clamped. Past the peak a wet tire's lateral force falls to 55%. Braking from 20 m/s, the sedan takes at least 20% further to stop on wet pavement than dry. Turning in hard at 20 m/s on wet pavement, the sedan slides at least 1.5° further sideways than on dry, and is going straight within 2 s of straightening. At full lock on wet grass, the sedan corners at under 0.75× its dry-grass g. Every car holding full steering at 18 m/s on wet pavement corners at 75–100% of its rating without skidding once settled. On wet grass and wet mud at 15 m/s, the sedan, SUV, Fiat 126p and sports car slide at full lock and are going where they point within 2 s of straightening. The sedan at full steering and full throttle from 18 m/s on wet pavement: no rear skidding, under 12° sideways, cornering at over 0.6× its rating. Up a 20% grade of wet dirt, the pickup climbs less far in 6 s than on dry. |
| Drivetrains | One sedan three ways, holding 15 and 25 m/s at full steering and full throttle: front drive corners at least 0.02 g under all-wheel drive, rear drive at least 0.01 g over it, each within 10% of it, with no rear skidding. On dirt (10 and 15 m/s) and grass (12 m/s), all-wheel drive corners at least 0.1 g harder than either. Up a 35% dirt grade, all-wheel drive climbs more than twice as far in 6 s. |
| Reverse | Every car backs up past 6 m/s within 2 s of full reverse, and tops out within 1 m/s under 9 m/s. Holding `S` in the game backs up past 6 m/s in 2.5 s (`vehicle-switching.test.ts`). |
| Substeps (`car-physics.test.ts`, `mill-valley.test.ts`) | Game steps from 1/144 s to 1/50 s run as equal substeps of at most 1/120 s that add up to the step. Pulling away from the trailhead at full throttle, the trail pickup keeps over 500 N on every wheel and passes 12 m/s within 2 s at 50 to 144 frames a second. |
| Walls | Driving into a building at 10 m/s stops the car outside the footprint without passing through it. A nose 30 cm into a wall backs out 30 cm, and two cars side by side 30 cm into each other come apart by 30 cm. Drifting 2 m/s into a traffic car alongside at the same 15 m/s pushes you off sideways without slowing you. |
| Footprints (`colliders.test.ts`) | Every car's footprint reaches within 0.13 m of each corner of its body and never past the body. Up to the roof, no part of a car's body model is more than 0.13 m outside its footprint. |
| Box obstacles (`colliders.test.ts`) | A circle beside a turned box is pushed straight off its face, one past its end is pushed off the corner, and one inside it is pushed out of the nearest side. |
| Parked cars | A parked car on a slope stays put. A moving car that hits a parked car pushes it. |
| Bumpy roads | On small bumps at 15 m/s, the pickup, off-roader and SUV keep their wheels down over 97% of the time and rock less than 70% as much as the calmest small car. On a rutted fire road at 14 m/s, each spends less time with all four wheels in the air than the compact. |
| Truck wheels and travel (`car-physics.test.ts`) | The off-roader, trail pickup and SUV have bigger wheels than every other car (radius 42.5, 43.5 and 40.5 cm), and the off-roader and pickup have at least 32 cm of travel, over 5 cm more than any other car. |
| On its roof (`vehicle-switching.test.ts`) | A compact upside down on a 15% slope moves under 10 cm in 10 s once settled, and sleeps. **R** in a flipped car puts it upright within 3 m of where it lay; in an upright one R does nothing to it. |
| Feel it in the browser (e2e) | Drive the Maluch down Throckmorton Avenue, brake, then exit and enter another car. In a storm the ground soaks up the rain, the details read "Wet pavement", and the Maluch takes further to stop than in the dry. |
