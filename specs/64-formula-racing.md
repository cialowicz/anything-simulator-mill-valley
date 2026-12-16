# Formula racing

**Status** — Circuit and grounds approved for construction, 2026-12-15. Start with a driveable course and an existing sports car in the pits. Sections 3 and 4 remain proposals for the Formula car and race modes.

## Free driving build

**Locations → Around Marin → Lagunitas Ridge Racetrack** puts the player beside a sports car in pit lane. Follow the lane to its merge on the left. **Ridge Paddock** leads to three of the ten dirt bikes. The same vehicles are available from **Activities → Around town**. The 18-wheeler remains available at Richardson Bay Airfield and in the Specialty picker while the course is tested.

The loaded map uses the survey below. The roadbed is independent of the 5 m terrain grid, with a tapered pit lane and open spans where the ground falls away. The public approach has its own junction, two lanes, a walkway, a 6.3 m tunnel ceiling and a one-way visitor loop. The public traffic graph ends at the turnaround. The course has five stands, twelve garage bays, a timing booth, a planted turnaround, a team van and five paddock awnings. Four dirt spurs and six walks use the survey with shorter paths to the stands, paddock and garages. The racing surface, stands and trailheads are open for free exploration.

Walkers, cyclists and their dogs stay off the old trails that cross the asphalt. Keep the spectator paths and the walkway under the straight open. Wildlife can roam the surrounding hillside. Neither herd spawns nor movement may put animals inside the barriers or in pit lane. Keep roaming monsters outside the same boundary after dark. Keep wildfire off the venue and Red Flag Day starts at least 150 m from the circuit centerline.

### Track surface and pit parking

- Show a checkered flag for the racetrack. Preserve old Lagunitas Ridge links and saved starts. Keep Ridge Paddock as a separate destination.
- Use the road material on the circuit and pit pavement, including the fine asphalt detail on High and Ultra. At every quality level, feather rubber into the surface along an outside–apex–outside line. Increase wear under braking, at the apex and on exit. Join across station zero without a seam. Leave the driving surface, grip and controls unchanged.
- Park six driveable cars facing out of the numbered bays. Keep bay 01 free. Give two team transporters room to pull out behind the garages and park pickups at the ends of the apron. Keep the pit lane, arrival and bike access clear.

### Forgiving edges

Widen the whole racing surface by 0.8 m per side, to 14.2 m between shoulders and 16.8 m in the passing zones. Keep the centerline and elevation profile. Allow 5.5 m of flat recovery space, growing to 14 m along the outside of the faster bends and braking zones. Keep the bridge narrower, with a protected shoulder. Preserve the pit entry and exit. Keep tree centers another 4 m beyond the barrier face, except well below the bridge. Check the model height and widest crown across all detail levels, including the lean and spread of redwoods, against the circuit and approach. Only keep trees under elevated spans if the crown clears the underside with room for the road grade. Use low, muted green padded sections with pale marker panels, leaving the treetops and ridge visible.

In the arcade physics model, let a car running wide scrub speed on gravel, then absorb the normal impact with almost no rebound. On a direct hit at 40 or 80 m/s the car must stay inside the barrier. The impact passed on to the damage model stays below the 8 m/s driver injury threshold. Keep the crash audible and allow bodywork damage. Ordinary walls, trees, public roads and vehicle contacts keep their usual response.

### Build checks

- [x] Check the renamed location and saved links, garage and truck departures, and the racing line through right and left bends. Inspect the pit lane, team trucks and first apex on High in Chromium.
- [x] In both the detailed road meshes and distant terrain textures, stop old trails outside the barriers, including the runoffs and pit lane. Keep the portions through the woods visible on both sides and show the same breaks on the map. Check Rocky Ridge Fire Road from the air and at track level.
- [x] Test cross sections every 2 m, mesh elevations, grade, sightlines and clearance at both levels.
- [x] Simulate a sports-car lap at a target 16 m/s and the truck approaching and leaving via the underpass at a target 9 m/s.
- [x] Check boarding and driving the sports car and paddock bike in Chromium, then driving the truck below the straight.
- [ ] Check the full transporter turnaround, directional signs and walking routes in each season. Finish race-day scenery, pit bike numbers, additional trackside furniture and the transporter bay before racing.
- [ ] Build and validate the Formula car, solo events and LAN races after racing review.

## 1. Where to race

### Lagunitas Ridge

![A proposed lap above Lagunitas Fjord, with the approach from Phoenix Ridge Road and both profiles](../docs/formula-racing/lagunitas.png)

The suggested area on Mt. Tam's north slope has a long crest above Lagunitas Fjord. It offers a natural pit straight, a high shoulder for a blind descent and a ravine on the way back up. **Lagunitas Ridge** is a working name. Pink shows the trial circuit and orange the public road. Thin pale lines on land include trails and fire roads.

**One lap.** Run southeast along the crest, brake for a climbing right turn past the paddock, then use the skyline marker to line up a downhill change of direction. Sweep back through the woods, climb to a tight left, descend to the ravine bridge and accelerate uphill onto the straight. The bridge and climb are the fast section. If we want fewer structures, pull the western return toward the middle and recheck length and corner radii.

| Measured from the [concept centerlines](../docs/formula-racing/lagunitas.csv) | Implication |
| --- | --- |
| 5.24 km in plan, proposed surface 302–413 m above sea level, maximum absolute grade 13.9% | Enough room for the full lap and about 111 m of relief. Check vertical transitions at racing speed. |
| 816 m straight from (−5850, −4760) to (−5370, −4100). Ground at the ends is 373.7 and 375.3 m, with a 364.7–381.9 m range in between. | The ridge is well aligned. Smooth out the local bumps before driving it. A 20 m stretch rises or falls by as much as 4.8 m on raw terrain. |
| Median absolute difference between trial surface and ground is 3.3 m. About 87% of the lap is within 10 m. The largest gap is 49 m over the western gully. | Cut and bank the hillside locally. Test a bridge around km 4.32–4.66 on the drawing, with the ends adjusted to meet the banks. |
| 2.21 km approach from Phoenix Ridge Road at (−3613, −4332) to the infield visitor loop at (−5582, −4040). The road rises from 244 to about 368 m with a peak grade of 7.8%. | Follow the hillside south of the inlet. Use a viaduct around km 0.70–1.10, up to 45 m above ground. Smaller dips may need shorter spans or a revised line. |
| At km 1.97 of the approach, near (−5373, −4105), the road is about 370.4 m above sea level and the track about 378.8 m. | Roughly 8.5 m between surfaces allows the public road to pass below the straight. Deduct the thickness of the deck and lights when checking headroom. |

The [earlier site comparison](../docs/formula-racing/sites.png) and [coastal alternative](../docs/formula-racing/lap.png) are retained for reference. Lagunitas Ridge is the chosen site.

## 2. Arriving at the circuit

![Infield detail with the main straight running left to right, the public road under the track, spectator paths and the existing tree survey](../docs/formula-racing/grounds.png)

### Through the ridge

The approach from town gives a glimpse of the circuit through trees. Follow the signs to a short, softly lit underpass beneath the end of the straight. Hear the cars go by overhead. Emerge among the trees inside the circuit, turn past the paddock tents and arrive at the visitor loop. The road stays open during races.

- Split Phoenix Ridge Road at a junction in the [road graph](06-living-town.md#traffic). Continue as a two-way paved tertiary road with a planted turnaround and parking bays. Navigation, fast travel and the Activities tab lead to the infield entrance. Ordinary traffic can visit and return. Keep the garages, pit lane and race surface off the public traffic graph.
- Carry the straight across the lowered access road on a [bridge deck](03-mill-valley-map.md#bridges-over-roads), with planted banks and stone-faced portals. Cover about 110 m of approach and exit through the ridge. Keep the racing line at its original grade and the view down the straight open. A public overpass would interrupt that view and require a higher approach.
- Provide a 7 m carriageway, a separated pedestrian path at least 2 m wide and at least 5.5 m of clear height above both vehicle lanes. Light the walls and portals at night. The two levels share no turn, collision, timing gate or map junction. Keep the chase camera inside the underpass when driving through it.
- The footpath from the visitor loop follows the road through the underpass, then branches along the back of the stands. A second woodland path stays inside the circuit and connects the paddock to the back of the garages. Neither walk crosses live track or pit traffic.

### A small race meeting in the woods

**Infield gathering place.** Put race entry, car and livery selection, the results board and a low podium beside the visitor loop. Use the narrow shelf around (−5621, −4085) for team awnings, a few transport vans, a food stand, toilets, benches and a water station. Step the area into the land in small terraces. Leave the hollow between the team tents and garages wooded. Park in small gravel bays tucked between trees.

**Pit straight.** Twelve numbered garage bays face a separated pit lane. Give them open fronts, tire racks, carts and overhead team colors. Add a pit wall, start lights, painted grid, a modest timing booth and a checkered stripe. Drivers can see their livery on the parked car at selection. A garage apron gives the car room to pull out without using a public road.

**The two trackside stands on the straight.** Seat the main stand on the rising bank opposite the grid, with a shallow timber canopy over the rear rows. Leave a gap of trees before the smaller open stand facing the braking zone. The two proposed footprints cover just five scanned tree centers in total before paths and clearance. Keep both stands low enough to see the wooded ridge over them. On race day, add spectators, local cheers as cars pass, marshals at key turns and flags at the finish. Between events, leave the grounds quiet.

**Team transporter.** Move the [18-wheeler](65-team-transporter.md) from Richardson Bay Airfield to the paddock and park it in a pull-through bay just inside the circuit, before the visitor loop. Leave a planted center island, with the turning space on the outside. The truck must be able to travel both ways through the underpass. Keep its swept path clear of the team tents, pit bikes and walking routes.

**Loop clearance.** A flat-ground check with the game’s loaded transporter at 5 m/s and 53% steering input put the front axle on a 17.73 m radius and the trailer tandem on 13.21 m. The innermost collision point traced 11.89 m and the outer front corner reached 19.40 m. Start with a 10 m island and a 22 m outer radius. Check entry, exit, rear swing, curbs and the pull-through bay in both directions once the road is driveable. Keep the fast-travel and Activities shortcuts next to the cab.

**Approach bends.** A first pass along the access CSV held the kingpin 1.75 m to the right of the centerline and projected the tandem 10.93 m behind it in both directions. The 2.6 m box extends just over 30 cm past the lane edge near km 1.33. At the last bend near km 2.19 the same estimate reaches 1.41 m past the outside of the pavement. Ease the bend into the loop and test local shoulder widening before moving trees. Under the straight, the axle estimate leaves just 1 cm of lane margin at the tightest point. Check the whole body including the rear swing on both approaches before setting the portal walls. This is a plan-view estimate and assumes a perfectly centered hitch.

### Exploring the circuit on foot or by pit bike

![The five stands, four dirt roads, six additional walking paths and ten pit bikes](../docs/formula-racing/spectators.png)

**Three more stands.** Each occupies a natural bank on the inside of the lap. Use stepped, open timber benches, at most six rows deep and 4 m above local ground. Leave the treetops and the gaps between stands visible. No roofs, PA towers or illuminated signs at these three spots. Let the engine sound arrive before the car comes into view.

| Stand | View | Proposed seating footprint | Approach |
| --- | --- | --- | --- |
| Crest, km 1.63 | Watch the cars tip into the blind descent. | 36 × 14 m, about 5 m above the racing surface | Take the dirt road from the visitor loop uphill. Leave the bike and walk the last 77 m. |
| Kent, km 2.93 | See two cars run side by side around the western sweeper. | 48 × 14 m, about 5 m above the track | Fork west off the Crest road, follow the contour through the woods, then walk 75 m. |
| Ravine, km 4.73 | Hear the cars accelerate up from the bridge before they turn past the stand. | 30 × 14 m, about 7 m above the track | Turn behind the garages from the infield side of the underpass. Park at the end and walk 72 m. |

The three preliminary rectangles contain four surveyed tree centers combined, before approaches, sightlines and clearance. Keep the benches within these small footprints where possible. Move a row or shorten a bank before taking out a mature grove.

**Getting around.** The fourth dirt road branches before the underpass and serves both stands along the straight. Use compacted earth and gravel, about 3.5 m wide, with occasional passing pockets. Ordinary traffic stays on the paved approach. Put small wooden direction signs at the forks. Give players a walking route beside each dirt road and keep the final walks free of parked bikes. Add three more footpaths to Ridge Lookout, Woodland Bend and Rocky Ridge. Keep these spots simple, with a bench or a rail and room to stand. No route requires crossing the racing surface.

The [route sketches and parking locations](../docs/formula-racing/spectators.csv) are in map meters. Each named road or path lists points in travel order. These are preliminary lines over the existing terrain. Smooth their turns, join the ends to the actual entrances and check grades with the dirt bike. Retain the existing Kent and Stocking trails as walking routes. Where alignments overlap, separate walkers and riders and keep each trail connected.

**Ten pit bikes at seven stops.** Use the existing [dirt bike](17-bikes.md) with a numbered plate and matching race-ground colors. Three wait beside the paddock, two behind the garages, one behind each of the two stands on the straight and one at each of the three outer trailheads. Park on level gravel pull-offs facing the way out. Show a bike marker when at least one is available at a stop. Use **E** or the usual touch action to ride one. Keep them usable between events and during other players' races. Follow the [fleet return](25-your-car.md#vehicles-go-home) and [LAN ownership](31-multiplayer.md#vehicles-everyone-shares) rules. A bike never becomes a race entrant or trips a timing gate.

**The rest of the lap.** Let tree trunks, patches of light, rocky cuts, native grass and views of the fjord mark the sectors. Keep sponsor panels and flags near the pits. Keep the padded walls low, with grass shoulders and larger gravel beds on the outside of bends. Widen runoff locally at fast exits and hard braking zones. Preserve trees close behind the barriers where sightlines permit. Use the existing seasonal foliage, keep rock and brush under the ravine bridge, and limit artificial lighting to the grounds, junctions and underpass.

### Circuit and landscape criteria

- Aim for a 5.0–5.5 km loop with 100–115 m of relief and grades within ±14%. Provide at least 14.2 m of asphalt across, 16.8 m at both passing zones, at least 800 m of uninterrupted straight, 12 starting positions, contrasting curbs, braking boards and gravel runoff where needed.
- Use a single centerline and height profile for the visible surface, wheel contact, map, AI and timing. Round the hollow and crest transitions. Check the baked 5 m terrain grid against the profile and use a dedicated road surface where the grid leaves bumps.
- Follow existing contours. Keep at least 85% of circuit centerline samples within 10 m of original ground. Use local cuts, short retaining walls and open spans where the hillside drops away. Keep terrain and surveyed trees outside the mapped works unchanged. Define the works from pavement, sightlines, barriers, runoff, paths, buildings and their grading limits. Avoid a fixed-width clearing around the entire lap.
- Keep the paddock, garages and stands to two stories or less. No continuous ring of stands, perimeter floodlights or advertising through the forest. Review from the cockpit, back row of each stand, the access viaduct and a flyover in summer, autumn and winter.

**Still to verify.** The CSV samples both lines about every 5 m on the committed game terrain, using the map's triangle split. Distances start at the northwest end of the circuit and at the road junction. The profiles and site footprints are preliminary. Survey the full width of the pavement, runoff, paddock and bridge approaches before locking the layout. Keep Rocky Ridge Fire Road, Stocking Trail and Kent Trail continuous with crossings or short diversions. Check the access road against Lagunitas-Rock Spring Fire Road, Collier Trail and other paths. Keep Serpentine Point and the nearby [hiker rescue](57-rescues.md) accessible.

## 3. How the car feels

One original, low-poly F1-style single-seater with exposed slicks, front and rear wings, a halo, a helmeted driver and a high-revving engine with audible automatic shifts. **V** switches between chase and cockpit views. Keep the apex, braking boards and steering wheel readable. Use the existing keyboard and touch driving controls.

Build on the [four sprung wheels](04-driving-physics.md) in `src/physics/car.ts`. Keep the new handling specific to this car. The existing steering assistance limits cornering, so let both the assist and the tire forces use the grip available at this instant. A held key should produce a smooth turn. Lifting off the throttle or easing the steering should catch a small slide.

| Input in a dry, level test | Proposed observable result |
| --- | --- |
| Full throttle from rest on warm tires | Reach 100 km/h in 2.5–3.5 s. Settle between 305 and 325 km/h on a long straight. |
| Drive straight at 0, 100, 200 and 300 km/h in still air | Added downward force as a fraction of car weight is `min(1.6, 0.20 × (speedKmh / 100)²)`. Expect 0, 0.20, 0.80 and 1.60 respectively. Apply force through the chassis. Airborne wheels produce no tire force. |
| Hold a steady turn with warm tires | On flat asphalt, maximum sustained lateral acceleration at 200 km/h exceeds that at 100 km/h by at least 25% with assistance enabled. Braking still consumes some of the same grip. |
| Start a race, drive hard, then park | Start with one shared heat gauge at 0. For tire workload W from 0 to 1, the change per second is `W / 45 − (1 − W) / 90`, clamped to keep heat between 0 and 1. Full workload warms the tires in 45 s. At rest they cool in 90 s. Grip rises linearly from 88% to 100%, then stays there. |
| Drive the reference lap | W is the fraction of available tire force used across the four contact patches for braking, acceleration and cornering. Set W to zero when stationary or airborne. A clean race-pace lap reaches full grip before the finish. Standing on the grid or spinning wheels in the air adds no heat. |

Show **Cold**, **Warming** and **Ready** with a filling bar, so the driver can read it without color. Use Cold below 25%, Warming from 25% to below 100% and Ready at 100%. A shared gauge makes the opening lap easy to learn. Separate tire temperatures, overheating, wear, pit strategy and setup adjustments can wait.

## 4. From the menu to the flag

1. Drive to the paddock, use **Locations**, or choose **Formula racing** on the [Activities tab](46-activities-tab.md). At the paddock, preview six original liveries on the actual car. Save the selected design on this device. Liveries have identical performance. Give every entrant a distinct number even when colors match.
2. Choose **Practice** for unlimited timed laps, **AI race** for a three-lap sprint against seven drivers, or **LAN race** in the shared town. Practice and AI races are available offline. Start each run with fresh cold tires. Keep the race surface dry and clear in each season without changing the weather elsewhere.
3. Hold the grid until five red lights go out together. Show speed, lap, position, lap time, best clean lap, tire heat and a small course map. On a standing start, the first forward crossing starts lap one and awards no completed lap. Until then, recovery returns the car to its grid slot. Race time runs from lights out.
4. Count forward crossings of ordered gates using the whole movement between updates. Only a full sequence followed by the finish counts a lap. A missed gate points back to the required gate. Reversing over the line, jumping the start, resetting or cutting across the infield awards no progress. Leaving the asphalt and curbs with all four wheels invalidates the best time for that lap.
5. **Delete** or the touch recovery action places a stranded racer facing forward at the last valid gate, stopped, with the clock running and heat unchanged. Recovery invalidates the lap for best time. **X** twice or its touch equivalent retires the driver. Show finishing order, time and best clean lap. Offer race again or return to the paddock.

**Rivals.** AI follows a racing line with braking points based on curvature, grade and available grip. Drivers use the same car limits as the player, vary their braking points, pull out to pass slower cars and recover from excursions. Offer Rookie, Club and Pro pace. Start on Club. No speed boosts based on player position.

**Contact choice.** Start with non-contact racing against both people and AI. Cars fade when overlapping, so two friends can race side by side even on uneven Wi-Fi. Curbs, gravel and walls still matter. AI seeks clear space to pass. Light wheel-to-wheel contact is an alternative if defending a line matters more than avoiding network bumps. It adds collision synchronization and recovery work.

**LAN.** Follow the [Dipsea](60-dipsea.md#together) model in the [shared town](31-multiplayer.md). One player opens a grid. Others opt in and pick their own liveries. The organizer starts with 2–12 ready humans and can fill empty places with Club AI up to eight total, never displacing people. Without fill, two friends can race alone. Lock the grid at countdown. Late arrivals wait for the next race. Nonparticipants keep playing.

The server owns the grid, clock, AI, gate validation, laps and results. The device drives its own car. Compare ordered progress between updates, reject implausible jumps and use server crossing times for the finish, breaking exact ties by grid slot. Never trust a client-supplied place. A disconnect lasting 15 s retires that car. Continue for remaining racers and release the session when everyone finishes or retires. A lone remaining human can finish.

## 5. Delivery and review

- [x] **Circuit review.** Build the Lagunitas Ridge course, crossing and grounds.
- [ ] **Racing review.** Confirm handling and race defaults before TDD for the racing modes.
- [x] **Site selection.** Lagunitas Ridge with public access into the infield.
- [ ] **Course and car.** Write failing unit tests for the route, surface and car first. Build an unadorned drivable lap. Validate the climb, braking cues, warm-up and recovery on keyboard and touch before detailing the scenery.
- [ ] **Grounds and access.** Test grade separation, traffic, paths, tree retention, bike availability and sightlines before building the crossing, terraces, five stands and race-day scenery. Check the transporter route with the truck from spec 65.
- [ ] **Solo racing.** Test gate order, starts, resets, livery persistence, results and AI first. Add the paddock, menus, practice, rivals, car visuals, sound, trackside detail and HUD.
- [ ] **LAN.** Test lobby, synchronization, departures and results first. Connect the shared grid and AI. Verify with two browsers and a full simulated field.
- [ ] **After implementation.** Add Playwright coverage in `tests/e2e/64-formula-racing.spec.ts`. Update the player guide, Activities list, related specs and roadmap. Check desktop and iPad performance with a full grid.

### Acceptance checks

| Given | Expected |
| --- | --- |
| Navigate from downtown, then follow an NPC through the crossing and around the visitor loop | Both can return to Phoenix Ridge Road. Neither route enters the pits. A racer crossing overhead at the same time stays on the deck. The public car triggers no gate or collision. |
| Walk from the paddock to all five stands, the three lookouts and the garages during a race | Each destination is reachable without stepping on the track or live pit lane. Front and back rows of all five stands see their intended part of the lap. |
| Ride the four dirt roads from their paved entrances and walk the six new paths | All destinations are reachable in both directions without a jump, reset or track crossing. A parked bike blocks neither the path nor the road. |
| Start a fresh LAN town. Two players take bikes from the same stop. | Both see the same ten distinct bikes initially. Taking the last one hides the stop marker for both. No duplicate rider or respawn under a player. The marker returns with the first available bike. |
| Browser playthrough after implementation | Take a bike at the paddock, follow signs to the Kent stop, dismount, walk up the stand and see a race car pass. Repeat the mount and dismount on touch. |
| Compare the built map with the current survey | At least 85% of centerline samples meet the 10 m terrain target. Outside the works, tree positions and terrain heights are unchanged. No tree intersects a lane, a seat or an essential sightline. |
| Sample both wheel paths every 2 m around the reference line and drive three race-pace laps | Render and contact heights differ by at most 3 cm. No scenery intersects the pavement. No unintended launch at the crest or bottoming out in the hollow. Both camera views reveal the crest marker before braking. |
| Run the car tests above at 30 and 60 frames/s | Both meet the targets. Existing vehicles retain their handling and have no tire heat gauge. |
| Cross two gates in one update, cross backward, skip a gate, then recover | Count both valid gates in order and no invalid ones. Recovery never advances position along the route or produces a best time. Three complete laps produce one finish. |
| Run seven AI opponents for three laps with a fixed seed | All finish in order of crossing with no skipped gates. A faster car behind a slower one on a clear straight changes line and passes. Pro beats Club and Club beats Rookie in identical solo runs. |
| Two browsers choose the same livery and start with AI fill | Both show eight cars, distinct numbers, identical liveries per driver and the same AI field. Starts differ by at most 100 ms on a local test network. Both receive identical results, including a close finish. |
| Twelve humans join, a driver disconnects, another retires | No AI added. After the grace period both departures are recorded, remaining players can finish, and a new race can start. |
| Browser playthrough on keyboard and touch | Enter through Activities, change livery, start, see heat rise, recover and finish a race. Return to the paddock and reload. The chosen livery remains selected. |
