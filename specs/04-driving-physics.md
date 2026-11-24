# Driving physics

**Status** — Approved and implemented

Every car and truck is a real rigid body. It has mass, a center of gravity, rotational inertia, and four sprung wheels. A car squats when it accelerates, dives when it brakes, and leans in corners. It skids when the tires run out of grip and can roll over if you try hard enough. The same rules apply to all eleven ground vehicles. Their numbers in `src/gameplay/vehicles.ts` make each one feel different.

## Model

- **Rigid body.** Each vehicle tracks position, orientation (a quaternion), linear velocity, and angular velocity in 3D. Inertia comes from the vehicle's box dimensions and mass. Physics runs at 120 Hz with semi-implicit Euler integration.
- **Center of gravity.** Every vehicle specifies its CG height and its position between the axles. Weight transfer is not scripted. It emerges because the tire forces act at ground level, below the CG.
- **Suspension.** Each wheel casts a ray down along the body's up axis to find the ground, including bridge decks. A linear spring tuned to the vehicle's natural frequency and a damper push back. A stiff bump stop limits travel. Cars use 35% of critical damping. The minivan and off-roader use 40%, and the pickup and SUV 45%. With their long suspension travel (20–28 cm against 10–16 cm for cars) and soft springs, trucks and the SUV keep all four wheels down over small bumps and rock about a third less than the small cars. Their firmer shocks keep them from bouncing into the air on rutted fire roads.
- **Tires.** Each wheel computes longitudinal and lateral slip at its contact patch. Lateral force rises with slip angle up to a peak at about 8°. Past the peak it falls to 70%, which lets the car slide and drift. Drive, brake, and lateral forces share one friction circle scaled by the load on that wheel and the surface grip. Cars have sticky, arcade-friendly tires: friction coefficients of about 1.2 to 1.5 on dry pavement, 30% above real street tires. Bikes keep their own grip of about 1.
- **Drivetrain.** Engine force is limited by tire grip and by the vehicle's power (force × speed ≤ power). Front-, rear-, and all-wheel drive split the force between the axles. Aerodynamic drag sets the top speed. Rolling resistance slows a coasting car.
- **Surfaces.** Grip multipliers are pavement 1.0, dirt 0.72, grass 0.6, sand 0.5, the race mud 0.45, and water 0.3. In water deeper than 0.7 m the engine floods until reset.
- **Body contacts.** The corners of the body push out of the ground, so an upside-down car rests on its roof. Footprints of buildings and other vehicles collide with impulses. A car that hits a wall bounces and spins depending on where it hits.
- **Parking.** A vehicle that nobody drives and that has settled sleeps until something hits it. Parked vehicles start settled on their suspension, level with the ground under them.

## Controls

| Input | Result |
| --- | --- |
| `W` | Throttle. Stays effective uphill on the steepest Mill Valley streets in every vehicle. |
| `S` | Brake while rolling forward, then reverse once nearly stopped. |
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
| Grip limit and skids | Steering hard at 25 m/s produces lateral acceleration capped near grip × g, with lateral sliding. A handbrake turn at 15 m/s rotates the car more than the same turn without the handbrake. |
| Climbs hills | Every car climbs a 25% grade from a standstill. |
| Walls | Driving into a building at 10 m/s stops the car outside the footprint without passing through it. |
| Parked cars | A parked car on a slope stays put. A moving car that hits a parked car pushes it. |
| Bumpy roads | On small bumps at 15 m/s, the pickup, off-roader and SUV keep their wheels down over 97% of the time and rock less than 70% as much as the calmest small car. On a rutted fire road at 14 m/s, each spends less time with all four wheels in the air than the compact. |
| Feel it in the browser (e2e) | Drive the Maluch down Throckmorton Avenue, brake, then exit and enter another car. |
