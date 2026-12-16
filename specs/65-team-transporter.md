# The racing team's 18-wheeler

**Status** — Implemented. The [paved paddock road](66-race-access.md) connects the circuit entrance to the garages.

Lagunitas Racing has parked its transporter at Richardson Bay Airfield. Select **18-wheeler** in Locations or **Activities → Racing & time trials → Drive the 18-wheeler**, walk up to the cab and take the wheel. Turn the view back over either shoulder to sight down the side of the trailer.

## Vehicle

- An aerodynamic high-roof sleeper tractor and an enclosed race trailer in matching colors from the circuit's original livery set. Model the grille, steps, mirrors, fuel tanks, fifth wheel, trailer skirts, rear doors, marker lights and brake lights. Fit the game's low-poly style and keep the silhouette readable at a distance.
- Five axles and **18 visible rolling tires**. The steering axle has two singles. The two tractor drive axles and two trailer axles have four tires each. Animate the steering, wheels and suspension. Give the cab a tall driving position, a low diesel idle and audible shifts under load.
- Follow the supplied side profile. Target 21.7 m long, 2.6 m wide across the body and 4.15 m tall. Measured from the front bumper, place the steering axle at 5.4%, the drive axles at 29.2% and 35.5% and the trailer axles at 79.6% and 85.1% of the length (±1 percentage point). Put the sleeper back at 24% and the front of the trailer at 28%. Allow extra space for the mirrors. Small changes to these dimensions are fine when testing how the rig turns.
- The trailer stays coupled for this first version. Transporting a playable car inside, opening the doors and swapping trailers would be separate features.

## Driving

Use the existing enter, exit, steer, accelerate, brake, reverse, camera and recovery controls on keyboard and touch. Let the player drive the rig in free roam independent of any race. Keep it out of random street traffic, curb parking, race entries and the ordinary garage upgrade pool.

The [driving model](04-driving-physics.md) uses one combined mass and brake load with a kinematic trailer joined at the fifth wheel. Project the previous tandem position onto the 10.93 m hitch radius at each step and fit the axle to the grade. Keep the kingpin attached exactly and limit the relative heading to ±1.28 radians. Let the trailer pivot in turns and follow changes of grade. The tractor supplies power and steers. Braking slows the whole combination. Both units follow the terrain and collide with the surroundings. The trailer wheels follow a tighter arc than the tractor in a steady turn. Each end of each trailer axle follows local bumps with up to 16 cm of travel. Reverse gear tapers off at 4 m/s (9 mph) to make backing the trailer around a corner manageable on a keyboard. Ease steering near extreme articulation and limit the joint before the trailer passes through the cab.

Tune for a deliberate start, strong low-speed pull up the access road, longer stopping distances than a sports car and predictable steering at parking speed. With the normal driving controls, target 60 mph in 13–16 seconds and 70 mph in 17–20 seconds on level pavement. Turning must not unlock extra launch torque. Keep the trailer axle planted on a bank. Suspension roll must never feed back into yaw, even when standing still. Filter isolated bumps at the trailer body while allowing the wheel pairs to rise immediately. Give chase view room to see the trailer. **V** selects the cab. Turning past a side window moves the view out to the mirror on that side. The mirrors do not render reflections. Exiting leaves both units parked. Recovery returns the entire rig to its clear home bay, with no other player or vehicle displaced.

Transmit trailer impacts through the fifth wheel. A sedan striking the tail sideways at 15 m/s takes the larger speed change in either collision order. Scripted traffic cannot spin a parked trailer. Check the floor against crests between the pin and the tail. The coupled rig is too large for Mr. Hangreen to lift or for the cargo ramp to load.

## Where it fits

Park the shared Richardson Bay rig at the back of the apron, 12 m along from the center and 65 m in from the runway-side edge. Keep the whole truck and its door arrival on the rear 10 m of pavement, well behind the flight line. Face along the apron. Give all the drawn paved aprons pavement grip. The location shortcut places the player next to the driver’s door. Choose **Your car → Specialty → 18-wheeler** to keep a personal rig downtown across reloads. Leave the shared rig at the airfield. Both use the same camera and stay out of time trials and garage upgrades.

Two more shared transporters park on the [Lagunitas Ridge service apron](64-formula-racing.md#track-surface-and-pit-parking). They face opposite ends of the garages so each has a clear departure.

### Future visitor loop parking

Use a pull-through bay alongside the paved approach near the visitor loop, with at least 30 m of usable straight parking length plus tapered entries. Face the cab toward the loop. The player can pull out, circle the island, pass underneath the straight and join Phoenix Ridge Road. Keep the bay and both ends clear of the public traffic lane, paths and bike racks.

Start with a 22 m outside radius and a 10 m planted island radius for the loop. In a steady turn at 5 m/s and 53% steering on flat ground, the front axle followed a 17.73 m radius and the trailer tandem followed a 13.21 m radius. The inside of the trailer passed 11.89 m from the center and the outside front corner reached 19.40 m. This estimate excludes steering transitions, mirrors and rear swing. Verify the full moving envelope through the bay, loop, junctions, viaduct and underpass. Adjust the tapers and local shoulders before widening the rest of the road.

## Shared town

One [fleet vehicle](25-your-car.md#vehicles-go-home) with one ownership claim covers the pair. Replicate the trailer pose and articulation along with the tractor so other players see and collide with both halves. A player joining midway through a turn sees the trailer already coupled. Apply the [multiplayer](31-multiplayer.md#vehicles-everyone-shares) handoff and disconnect rules to the entire rig.

## Acceptance checks

Unit coverage lives in `tests/unit/team-transporter.test.ts` and the fleet, model and shared-town suites. Browser coverage lives in `tests/e2e/65-team-transporter.spec.ts` and `tests/e2e/31-multiplayer.spec.ts`. The automated parking check starts 5° off line, backs the whole rig into a 4 m bay and tests the swept width as it crosses the entrance. The [access checks](66-race-access.md#acceptance-and-verification) cover the route through the tunnel to the paddock.

| Input | Expected result |
| --- | --- |
| Start a fresh town, approach the cab and use it | One complete five-axle rig waits in the bay. The driver controls both units together. All 18 tires are visible on close inspection. |
| Hold W on the flat Richardson Bay runway from rest | Reach 60 mph in 13–16 seconds and 70 mph in 17–20 seconds. |
| Hold the hitch still on a 6% side slope for two seconds | Tandem movement stays below 5 mm. A 14 cm lip under one side raises the tires before the box tilts. |
| Hold full steering at 5 m/s for ten seconds | The trailer turns without reaching its stop. Articulation stays below 1.15 radians. |
| Drive straight for 100 m on flat ground, turn through 180° and straighten | Hitch anchors stay within 10 cm of one another. Trailer axles track inside the tractor through the turn. After 50 m straight ahead the two headings agree within 3°. |
| Reverse into a marked 4 m wide bay from a gentle angle | Steering changes the trailer angle. The player can straighten and park both units in the bay without separation or self-intersection. |
| Drive past an obstacle that clears the cab but intersects the trailer | The trailer contacts the obstacle. Neither unit passes through it or breaks loose. |
| After the circuit opens, drive from the bay around the island to Phoenix Ridge Road and back through the underpass | Complete the trip without reversing, scraping scenery, riding over the island, bottoming out or touching the track above. Pull away from rest on the steepest paved section. |
| Two LAN players try to take the same rig. The driver turns, exits and the second player gets in. | Exactly one driver at a time. Both screens show the same connected trailer throughout the turn and handoff. A reset or disconnect never strands a trailer. |
| Browser checks on keyboard and touch | Enter the cab, switch views and exit on both inputs. Turn, reset, reverse and park on keyboard. Verify an observing LAN client sees the trailer turn. |
