# Lagunitas Ridge visitor and team access

**Status** — Approved and implemented, 16 December 2026. Extends [Formula racing](64-formula-racing.md), [team transporter](65-team-transporter.md) and [map bridges](03-mill-valley-map.md). The Visitor Loop and plaza surface fixes are covered separately in spec 64.

![Service road, woodland walk, two spectator bridges and the separate inlet arch](../docs/formula-racing/access-plan.svg)

## What changes for players

- **Driving in** — Go through the existing tunnel. Take the signed right turn for **Paddock** before the roundabout. Follow the paved road to the truck apron behind the garages. Continue straight at the junction for the visitor tents and pit bikes.
- **Walking in** — From the tents, take **Paddock Walk** across the creek. Follow the winding woodland path to the garage bike stop. Turn toward the paddock or take the footbridge over pit lane and the main straight. On the far side, follow signs to the Grid and Braking stands.
- **Crossing the inlet** — Fairfax–Bolinas Road keeps its present line and grade. From the water or hillside, one pale concrete arch frames the channel. The other road viaducts and the circuit’s ravine bridge keep their current designs.

Keep the course, start positions, race timing, driving physics, public traffic destinations and existing travel shortcuts intact. No new activity or travel menu is needed.

## Route and terrain

Distances below are meters along the existing game profiles. Circuit offsets are positive toward the garages. The sketch uses the loaded map, with approximate curves and landing positions. The final routes follow the graded terrain and the vehicle checks below.

### Green route · Team vehicles

Paddock Road leaves the public approach at station 2,067. It runs about 336 m to the rear apron, with a 22 m radius turnaround beside the marked loading lane.

- Branch near approach station 2,070, beyond the tunnel mouth and before the final bend. Open the verge and sidewalk at the junction. Carry the approach walkway across the branch with a marked, level crossing. Keep the creek visible through a short culvert or span where the new road crosses it.
- Follow the uphill part of Ravine Spur toward circuit station 650, offset about +40. Reuse the overlapping section, retaining the dirt spur’s onward connections. Remove any buried or overlapping trail strips. Keep the center of the new road on the infield side of pit lane and its merge.
- Provide 7 m of two-way pavement, maximum 10% grade and at least 25 m centerline bend radius beyond the junction. Widen the throat and bends for the trailer. Match the approach’s asphalt, markings and wet weather response. Use low signs and limited retaining walls.
- Connect to a clear unloading area with room for a full rig to turn around or pull through. Adjust the parked vehicles locally if necessary. Preserve both parked transporters, pickups, garage cars, bike stops, timing booth and practice spawn. Keep the pedestrian route outside the truck turning area.
- Join the road graph at the actual junction so driving directions to the rear apron follow the service road. Keep ordinary through traffic on the existing tunnel and loop route. Give pedestrians a connected path graph independent of car routing.

### Pink route · Woodland walk and creek

The old walk descended from the 368 m plaza to about 336 m. The new timber crossing spans 61 m near the plaza, limiting the descent into the hollow.

- Begin at the east edge of the tent plaza near (−5597, −4077). Cross the narrow part of the hollow near (−5566, −4075) to (−5505, −4090). The final west landing at (−5564, −4075) puts the deck about 4 m above its east end. Aim for at most 65 m of raised deck and a 2 m clear walking width. A narrow timber deck and simple rails should sit among the trees.
- Wind uphill along the wooded side of the service road, easing across the contours toward the garage bikes near (−5694, −4448). Connect the path to the back of the garage apron and the overpass without crossing pit lane on foot. Keep the surface distinct from the adjacent asphalt. Limit walking grades to 12% and steps at joins to 5 cm. Preserve trees outside the clearance needed for the deck and path.
- Retain the existing visitor walkway under the straight, the outlying walks, dirt bike routes and stand entrances. Keep walkers and wildlife off the racing surface and out of the pit lane. Do not route cars over either pedestrian bridge.

### Spectator crossing

- Cross near circuit station 480, just beyond bay 01, clear of the start lights, grid and grandstand views. Span pit lane, both barriers, the racing surface and runoff with no supports in those areas. Maintain **at least 5.5 m underside clearance** above each drivable surface, including the full pit width.
- Reuse the Strawberry highway footbridge’s slim railings and walkable deck behavior. Use a 2.4 m clear deck with 1.1 m rails and compact ramps tucked along the banks. Use a curved return like Strawberry where a straight ramp would spill into a vehicle route. Keep the same grade and step limits as the woodland walk.
- On the outside, connect behind the seating to Grid Walk near station 566 and Braking Walk near 832. Reuse Stands Spur where feasible. Offer a continuous route to both stand entrances without climbing a barrier. Keep the walking deck separate from the lower road in ground queries, collision, cameras and navigation.

## Fairfax–Bolinas Road arch

The surveyed road bridge runs about 699 m from (−7540, −3942) to (−8148, −3635). Its deck rises from about 219 to 249 m above sea level. The deep water is beneath the first two thirds of the crossing. Center the arch over the water opening, away from the midpoint of the whole road.

- Replace the tall columns across the channel with paired, gently tapered concrete ribs following the curved deck in plan. Seat the ends on the two banks near stations 90 and 480. The crown approaches the underside of the deck. Short vertical posts support the deck above the ribs, leaving sky visible between posts. Retain ordinary approach piers on land.
- Keep the road profile, railings, shoulders, traffic lanes, walking surfaces and map line unchanged. Use the same bridge identity and support layout for scenery and collision. Remove all obsolete mid-channel obstacles. Avoid global changes to other bridges. Check the arch from both banks and from a boat, including across draw-distance transitions.

## Acceptance and verification

[Unit tests](../tests/unit/race-access.test.ts) use the loaded town, its actual profiles and the parked fleet. [Browser checks](../tests/e2e/66-race-access.spec.ts) cover the walk over the straight and views of the grounds and inlet.

| Input | Required result |
| --- | --- |
| Route a car from Lagunitas Ridge Road to the garage apron, then back to the tunnel | The route uses the new junction in both directions. No traversal of a footpath, race lane or dirt shortcut. An ordinary traffic trip still reaches the loop. |
| Drive a sedan and loaded 18-wheeler in both directions with the normal parked fleet present | At 5 m/s through turns, the cab and trailer clear railings, tents, signs, parked vehicles and trees. Wheels stay on the paved route. Reach the unloading area and turn back without entering pit lane, reversing onto the circuit or resetting. |
| Sample each route every meter and at every join | Meet width, grade and step limits. No vegetation, rocks, unsupported ends or dirt ribbons through the new surfaces. Check both deck edges and the full truck swept path. |
| Walk from the visitor tents to the garage bikes, Grid and Braking, then return | Complete each trip without jumping, flying, teleporting or stepping onto the circuit. Both bridges have continuous rail collision and usable ramp entrances. Signs are readable in both directions. |
| Place a walker on the overpass while a Formula car and transporter pass beneath on the straight and pit lane respectively | Each remains on the correct surface. No camera snap, rail collision, lap invalidation or gate credit for the walker. Check the 5.5 m minimum at both edges of each lane. |
| Compare the inlet bridge before and after, then cross by road and water | Same road centerline and elevations. Both feet touch land. No pier or invisible collider remains in the channel. Other viaducts retain their original supports. |
| Inspect in Chromium and Firefox at ground level and from above, in sun and rain | Capture the junction, forest crossing, apron, overpass and inlet arch. No missing spans, exposed seams, clipping, duplicate paths or change to the loop and plaza finishes. |
| Repeat the existing WebKit memory check on the same route before and after | Reuse materials and static geometry. Report median and spread over at least three runs each. Investigate a repeatable increase beyond baseline variation before accepting. Record physical iOS coverage separately. |

## Verification on 16 December 2026

The measured peak grade is 8.0% on the service road, 10.1% on Paddock Walk and 11.6% on the spectator ramps. The 2.4 m wide spectator deck crosses the straight at station 480, with about 6.2 m clear below its underside. The crossing test drives a Formula car and transporter underneath. A separate traffic check keeps dogs behind the railings on the spectator deck. The route tests drive the sedan and transporter in and out, check the parked fleet’s footprints and walk from the tents to the apron and both stands and back.

### WebKit memory

The last comparison alternated three fresh loads each of `9cd7552a` and the completed access build. Each used `npm run memory -- --travel "Lagunitas Ridge Racetrack" --runs 1` on macOS WebKit with the iPhone 15 Pro profile at Medium. The table uses the script’s combined readings, in MB, with the median followed by the range.

| Measurement | Before | Access and arch | Median budget |
| --- | ---: | ---: | ---: |
| Page peak during load | 1,781 (1,739–1,845) | 1,839 (1,728–1,864) | 2,100 |
| Settled with graphics | 1,411 (1,370–1,456) | 1,413 (1,278–1,797) | 1,600 |
| Fast travel high with graphics | 1,441 (1,402–1,478) | 1,448 (1,311–1,813) | 2,100 |

The medians in the alternating check meet budget. The new build had more variable readings. The preceding three consecutive loads of the same build recorded a 1,821 MB page peak median, **1,740 MB settled median** (over budget) and 1,762 MB travel high median. In all, three of the six settled readings exceeded 1,600 MB. The initial three baseline loads had a settled median of 1,413 MB and ranged from about 1,307 to 1,572 MB. These samples leave the cause of the high readings open.

Drawing only the visible faces of sign lettering reduced the first version’s graphics readings from 338 to 337 MB at startup and from 181 to 179 MB after travel. The baseline used 336 and 179 MB respectively. Physical iOS memory and crash behavior remain unverified.
