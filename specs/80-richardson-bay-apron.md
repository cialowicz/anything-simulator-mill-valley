# Richardson Bay apron and taxiway

**Status** — Implemented. Based on the player's annotated overhead view, `layout.png`.

Give each airplane a straight, paved route to the parallel taxiway. Keep helicopters and road vehicles behind the airplanes, with the transporter across Airfield Road. Preserve the runway, hangar, tower, windsock and other airfields.

## Parking plan

Read left to right from the hangar toward the tower, looking at the runway. Each TS-11 has its own parking spot and can fly independently.

| Area | Left to right |
| --- | --- |
| Near the runway | Keep the Cal Fire C-130 at the left end. Line up two F-16s, two TS-11s and one Cessna 172 facing the taxiway. |
| Behind the planes | Put the two Humvees and SUV on the hangar side of the entrance. Place the jet pack rack and Swift beside the aisle. On the tower side, line up two AH-64s, the MD 500 and the gyrocopter with Kestrel. |
| Across Airfield Road | Give the shared 18-wheeler a paved pull-through bay between the picnic tables and the tower, facing the causeway. |

Keep a 12 m center aisle open. Leave a clear path for the C-130's rear ramp. Offset the gyrocopter far enough to the right of the Cessna for its rotor to clear the wing by 2 m as it taxis straight out. Keep the pump accessible outside the Apache rotor discs.

## Surfaces and access

- Pave the full 180 m frontage between the existing apron and the parallel taxiway. The strip is about 9 m deep, from 81 to 90 m off the runway centerline. Keep existing parking and building references independent of the new pavement.
- Match the apron finish and pavement grip. Keep the join level and remove blue edge lights from inside the crossing. Retain lights along the exposed edges.
- Allow at least 30 m of usable straight pavement plus entry and exit tapers for the truck. Keep the entire rig, its driver arrival and its mirrors clear of the through lane, tables, tower and sloping shore. Verify forward departure onto the causeway.
- Keep the original Iskra nearest the center aisle as the normal arrival and winter sleigh spot. Give the second jet its own shared vehicle ID and home position. Keep the second jet available in winter.
- Put the SUV at the inner end of the road vehicle row. Allow up to 40 m walk from arrival, in line with [the navigation rule](13-navigation.md#places), for cars near starting points.

## Acceptance checks

| Input | Expected result |
| --- | --- |
| Start a summer game at Richardson Bay | Six fixed-wing planes including the tanker, three helicopters, one gyrocopter and three road vehicles occupy the apron. No curb cars appear. Only the primary Iskra is within 15 m of the arrival. Pressing E boards it. |
| Taxi each fixed-wing aircraft and the gyrocopter forward with all others parked | Wheels stay on pavement through the join. Wings and rotors clear parked vehicles and obstacles by at least 2 m. The primary Iskra can turn along the parallel taxiway and reach Runway 31 with either control scheme. |
| Inspect the join at noon and at night | No grass, flicker, raised lip or row of lights crosses the paved opening. Both visible and physical surfaces span the full frontage. |
| Use the flight challenges and the tanker | Swift and Kestrel stand by their equipment. Both challenges remain reachable. The tanker can open its ramp and load a car. |
| Choose **Activities → Racing & time trials → Drive the 18-wheeler** | Arrive beside the driver's door. Board with keyboard or touch, pull out without reversing and reset to the bay. Airfields still lists only Richardson Bay and the two seaplane bases. |
| Join a shared town with two players and board separate Iskras | Both can fly independently. Resetting one leaves the other in place. In winter only the primary spot changes to the sleigh. |

The parking plan lives in `src/world/richardson-bay.ts`. The original corners anchor the buildings. Rendering, grip, curb parking and lighting use the extended pavement. Unit tests cover the placement, surface heights, lights, clearances and the truck's departure. Browser tests cover flying, the seasonal swap, shared pilots, loading the tanker and driving the truck.
