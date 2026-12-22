# Formula racing

**Status** — Approved and implemented. The Formula car, timed practice, AI sprints and shared LAN grid are available alongside free driving. Physical iOS checks and a full human grid remain open.

[Paddock Road and the spectator walks](66-race-access.md) connect the approach, visitor tents, garage apron and both grandstands on the main straight.

## Free driving build

Pick **Your car → Performance → Formula 88** or drive the one in the [vehicle lab](67-dynamics-lab.md#the-drivable-lab-lab).
Both use the race car's single seat, slick tires, downforce, engine and default white and vermilion number 12.
The garage's saved race livery and the grid belong to race sessions. The free-driving model uses
`formula` and the race session uses `formula-88` so other players see one car per driver.
In free driving, the driver and other players use the same collision outline around the rear slicks
and the narrower rear wing.

**Locations → Around Marin → Lagunitas Ridge Racetrack** puts the player beside a sports car in pit lane. Follow the lane to its merge on the left. **Ridge Paddock** leads to three of the ten dirt bikes. The same vehicles are available from **Activities → Racing & time trials**. The 18-wheeler remains available at Richardson Bay Airfield and in the Specialty picker while the course is tested.

The loaded map uses the survey below. The roadbed is independent of the 5 m terrain grid, with a tapered pit lane and open spans where the ground falls away. The public approach has its own junction, two lanes, a walkway, a 6.3 m tunnel ceiling and a one-way visitor loop. Town traffic continues to the Visitor Loop. Turn right after the tunnel for the paved service road to the truck turnaround behind the garages. The course has five stands, twelve garage bays, a timing booth, a planted turnaround, a team van and five paddock awnings. Four dirt spurs and six walks use the survey with shorter paths to the stands, paddock and garages. The racing surface, stands and trailheads are open for free exploration.

Walkers, cyclists and their dogs stay off the old trails that cross the asphalt. Keep the spectator paths and the walkway under the straight open. Wildlife can roam the surrounding hillside. Neither herd spawns nor movement may put animals inside the barriers or in pit lane. Keep roaming monsters outside the same boundary after dark. Keep wildfire off the venue and Red Flag Day starts at least 150 m from the circuit centerline.

### Track surface and pit parking

- Show a checkered flag for the racetrack. Preserve old Lagunitas Ridge links and saved starts. Keep Ridge Paddock as a separate destination.
- Use the road material on the circuit and pit pavement, including the fine asphalt detail on Medium, High and Ultra. At every quality level, feather rubber into the surface along an outside–apex–outside line. Increase wear under braking, at the apex and on exit. Join across station zero without a seam. Leave the driving surface, grip and controls unchanged.
- Carry the approach road’s asphalt color, wear, grain and wetness around the Visitor Loop. Give the tent plaza a warm compacted dirt surface with ground mottling and fine grain. Reuse the surface detail's settings. Keep the island, tent positions, collision and grip unchanged.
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
- [x] Build the Formula car, solo events and LAN races after racing review.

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
- Keep the walkway through the underpass. From the tents, Paddock Walk crosses the creek on a timber bridge and winds through the trees to the garage bikes. Take Garage Walk to the apron or the Spectator Bridge over pit lane and the main straight. Stand Walk links the Grid and Braking entrances.

### A small race meeting in the woods

**Infield gathering place.** Put race entry, car and livery selection, the results board and a low podium beside the visitor loop. Use the narrow shelf around (−5621, −4085) for team awnings, a few transport vans, a food stand, toilets, benches and a water station. Step the area into the land in small terraces. Leave the hollow between the team tents and garages wooded. Park in small gravel bays tucked between trees.

**Pit straight.** Twelve numbered garage bays face a separated pit lane. Give them open fronts, tire racks, carts and overhead team colors. Add a pit wall, start lights, painted grid, a modest timing booth and a checkered stripe. Drivers can see their livery on the parked car at selection. A garage apron gives the car room to pull out without using a public road.

**The two trackside stands on the straight.** Seat the main stand on the rising bank opposite the grid, with a shallow timber canopy over the rear rows. Leave a gap of trees before the smaller open stand facing the braking zone. The two proposed footprints cover just five scanned tree centers in total before paths and clearance. Keep both stands low enough to see the wooded ridge over them. On race day, add spectators, local cheers as cars pass, marshals at key turns and flags at the finish. Between events, leave the grounds quiet.

**Team transporter.** Move the [18-wheeler](65-team-transporter.md) from Richardson Bay Airfield to the paddock and park it in a pull-through bay just inside the circuit, before the visitor loop. Leave a planted center island, with the turning space on the outside. The truck must be able to travel both ways through the underpass. Keep its swept path clear of the team tents, pit bikes and walking routes.

**Loop clearance.** A flat-ground check with the game’s loaded transporter at 5 m/s and 53% steering input put the front axle on a 17.73 m radius and the trailer tandem on 13.21 m. The innermost collision point traced 11.89 m and the outer front corner reached 19.40 m. Start with a 10 m island and a 22 m outer radius. Check entry, exit, rear swing, curbs and the pull-through bay in both directions once the road is driveable. Keep the Activities shortcut next to the cab.

**Approach bends.** A first pass along the access CSV held the kingpin 1.75 m to the right of the centerline and projected the tandem 10.93 m behind it in both directions. The 2.6 m box extends just over 30 cm past the lane edge near km 1.33. At the last bend near km 2.19 the same estimate reaches 1.41 m past the outside of the pavement. Ease the bend into the loop and test local shoulder widening before moving trees. Under the straight, the axle estimate leaves just 1 cm of lane margin at the tightest point. Check the whole body including the rear swing on both approaches before setting the portal walls. This is a plan-view estimate and assumes a perfectly centered hitch.

### Laps in any vehicle

The pit lane's **ANY CAR** board hands over any vehicle in the game, and crossing the line starts a [timed lap with a ghost](83-ridge-lap-times.md). The race weekend's cars and timing are separate.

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

## 3. The 1988 Formula car

### Shape and sound

Use the supplied MP4/4 side and front three-quarter photos to set the proportions of one shared low-poly chassis. Keep the nose low and pointed, with a broad front wing close to the road, exposed wishbones, small mirrors, a reclined helmeted driver, open cockpit and a simple roll hoop behind the helmet. No halo or raised modern airbox. The top of the engine cover sweeps down toward the gearbox. Broad, low sidepods have dark recessed intakes and taper inward ahead of the rear wheels.

Use the two scarlet No. 28 photos to check details, especially from the chase camera. Leave daylight between the rear slicks and the body. Show the rear suspension links, central gearbox, red rain light and diffuser beneath a tall, narrow multi-plane wing with flat endplates. Rear slicks are visibly wider than the fronts. Keep the rear wing clear of the road ahead in chase view. In the cockpit show both front tires steering, the mirrors and the tops of the suspension arms. Keep the apex and braking boards readable.

The onboard recording serves as a listening reference only. The game synthesizes twelve firing pulses per 720° cycle, from a 3,600 rpm idle to a 14,500 rpm redline (2,850 and 12,600, with a turbo's whistle, until 2026-12-21). By request it sounds like a raw, high-revving [V12](10-sound.md#your-vehicle) with open pipes: a scream that climbs and hardens with the revs, a cut and a bang on each automatic upshift, a blip of the gas on each downshift, and a crackle and [pops](73-formula-runoff-and-effects.md#2-make-the-cars-movement-visible) on lifting off. **V** switches between chase and cockpit views. Use the existing keyboard and touch controls. In Practice and races, [underbody sparks and exhaust flames](73-formula-runoff-and-effects.md) follow braking, suspension movement and shifts.

### Sponsor-free liveries

| Design | Default number | Color placement |
| --- | --- | --- |
| White and vermilion | 12 | Default. White nose tip, front wing and sidepods. Fluorescent red-orange chevron on the nose, matching rear flanks and endplates, black rear wing. |
| Golden yellow | 2 | Yellow nose, wings, bodywork and wheel rims with deep blue numbers and cockpit trim. |
| Four colors | 20 | Green nose and cockpit, yellow engine cover, red diagonal side panels and blue rear corners. Black wings. |
| Scarlet | 28 | Solid scarlet body, black wings and wheels, white outlined numbers and small amber wing accents. |
| Blue and white | 5 | White upper body, cobalt sidepods, yellow nose cap and red number. |
| Black and gold | 11 | Satin black body, thin gold lines tracing the nose and sidepod edges, gold rims and numbers. |

The first four schemes follow the supplied photographs. The last two are additional period-inspired choices. Keep the panels clean, with only race numbers on the nose and both rear endplates. Omit sponsor and manufacturer marks, driver names, tire lettering and fictional advertisements. Give each helmet a simple contrasting stripe pattern. Retain the same handling, wheel locations and collision shape across all six designs.

Preview the actual model in the garage, including side, three-quarter and rear views. Selecting a design changes the preview immediately. Confirming saves it locally and applies it to the car. Cancel restores the previous choice. For duplicate numbers on a grid, reserve each distinct default for its first entrant in grid order, then assign the smallest unused positive number to each remaining entrant in order. Keep the saved design intact.

Share one chassis mesh across visible cars and one wheel mesh per rim color. Paint and race numbers stay individual. Rain changes the circuit and access road shade and gloss together with town roads. Pavement receives shadows without casting them.

### Rear rain light

Flash the central red lens below the rear wing twice per second whenever the town lights are on, rain is falling or the road is still wet. Show a dark lens in dry daylight and between flashes. Use the same timing for free driving, Practice, AI and LAN cars. Leave the translucent practice ghost unlit.

### Driver gear

The [driver gear picker](75-formula-driver-gear.md) opens from You, the garage
or the timing panel (**G**). Each piece follows the car unless the player
chooses a fixed design. A live LAN edit uses the existing lobby look message.
The driver mesh changes independently of the chassis and timing data.

### Race map and frame rate

In Practice, AI and LAN races, draw the circuit on the timing panel and skip the hidden town minimap, including work on pending tiles. Opening the big map still shows the current position. Leaving the session restores the town map. Free driving in a Formula 88 keeps the normal minimap. Verify on Low with touch controls, including the tile boundaries near stations 1,530 and 2,730 m.

### Handling

In [Physical](68-vehicle-calibration.md#fleet-calibration), Formula 88 blends the launch limit from 0.84 g on cold slicks to 1.12 g at full heat. The race and free-driving car share this setting. Grip, traction control and wheel load can reduce the actual acceleration.

The [independent tire model](81-tire-model.md) uses 1.28 kg·m² per wheel, a sport rear limited-slip differential, 65% driveline pitch reaction, a 0.31 m center of gravity and nominal grip of 1.84. The handbrake retains the normal stability thresholds. Full forward throttle releases the standing brake, which would otherwise be multiplied by downforce and slow the car even with W held. The [keyboard and heat tests](../tests/unit/formula-tire-model.test.ts) exercise the drive path and the workload from the delivered forces.

Build on the [four sprung wheels](04-driving-physics.md) in `src/physics/car.ts`. Keep the new handling specific to this car. The existing steering assistance limits cornering, so let both the assist and the tire forces use the grip available at this instant. A held key should produce a smooth turn. Lifting off the throttle or easing the steering should catch a small slide.

| Input in a dry, level test | Observable result |
| --- | --- |
| Full throttle from rest on warm tires | Reach 100 km/h in 2.5–3.5 s. Settle at 215 ± 2 mph (about 346 km/h) on a long straight. |
| Drive straight at 0, 100, 200 and 300 km/h in still air | Added downward force as a fraction of car weight is `min(1.6, 0.20 × (speedKmh / 100)²)`. Expect 0, 0.20, 0.80 and 1.60 respectively. Apply force through the chassis. Airborne wheels produce no tire force. |
| Hold a steady turn with warm tires | On flat asphalt, maximum sustained lateral acceleration at 200 km/h exceeds that at 100 km/h by at least 25% with assistance enabled. Braking still consumes some of the same grip. |
| Release the throttle at 70 mph and apply full steering, then repeat with braking for the first 0.5 s | Log actual lateral acceleration, speed, path and front slip at 0.1, 0.25, 0.5 and 1 s. Both runs must turn in the requested direction. On the same line into Turn 2, braking and steering together must allow a tighter exit than coasting. Test both directions on level pavement and replay Turn 2 on the circuit. |
| Start a race, drive hard, then park | Start with one shared heat gauge at 0. For tire workload W from 0 to 1, the change per second is `W / 45 − (1 − W) / 90`, clamped to keep heat between 0 and 1. Full workload warms the tires in 45 s. At rest they cool in 90 s. Grip rises linearly from 88% to 100%, then stays there. |
| Drive the reference lap | W is the fraction of available tire force used across the four contact patches for braking, acceleration and cornering. Normalize driven force against the lesser of rear grip and available engine force. Normalize braking and cornering against total grip. Set W to zero when stationary or airborne. A clean race-pace lap reaches full grip before the finish. Standing on the grid or spinning wheels in the air adds no heat. |

Show **Cold**, **Warming** and **Ready** with a filling bar, so the driver can read it without color. Use Cold below 25%, Warming from 25% to below 100% and Ready at 100%. A shared gauge makes the opening lap easy to learn. Separate tire temperatures, overheating, wear, pit strategy and setup adjustments can wait.

## 4. From the menu to the flag

1. Enter **Formula racing** from the [Activities tab](46-activities-tab.md) or the paddock. Use garage 01 for the selected car. Spawn it only for the session. Keep the existing racetrack fast-travel spawn next to the sports car. Keep the paddock bike arrival clear.
2. **Practice** starts in garage 01. Drive out on cold tires. The first forward crossing of the start line on the circuit starts the clock. A pit-lane crossing does not count. Run unlimited laps with current time, last lap and best clean lap. Return to the garage to switch liveries. Practice and AI races work offline.
3. **AI race** is a three-lap sprint against seven drivers. **LAN race** is a three-lap sprint in the shared town. Start each session on cold tires. Keep the race surface dry and clear in each season without changing the weather elsewhere. Hold the grid until five red lights go out together. Show speed, lap, position, lap time, best clean lap, tire heat and a small course map. On a standing start, the first forward crossing starts lap one and awards no completed lap. Until then, recovery returns the car to its grid slot. Race time runs from lights out.
4. Count forward crossings of ordered gates using the whole movement between updates. Only a full sequence followed by the finish counts a lap. Practice gates and best-time eligibility allow 1.6 m beyond the asphalt edge. In AI and LAN races the [timing gates](73-formula-runoff-and-effects.md) extend across the available runoff on each side, including the finish. Running wide still counts toward the race without a time penalty. Bypassing the finish in the pits shows a missed gate. Sliding back across the previous gate clears the prompt without restoring a clean lap. Reversing over the line, jumping the start, resetting or cutting across the infield awards no progress. Leaving the asphalt and curbs with all four wheels invalidates the best time for that lap.
5. **Delete** or the touch recovery action places a stranded racer facing forward at the last valid gate, stopped, with the clock running and heat unchanged. Recovery invalidates the lap for best time. **X** twice or its touch equivalent retires the driver. Show finishing order, time and best clean lap. Offer race again or return to the paddock.

**Rivals.** The player starts fourth in a solo sprint. AI uses a simplified speed and lateral offset model on the survey profile, with the same timing gates as the player. AI follows a racing line with braking points based on curvature, grade and available grip. Drivers use the same car limits as the player, vary their braking points, pull out to pass slower cars and recover from excursions. Offer Rookie, Club and Pro pace. Start on Club. No speed boosts based on player position.

At lights out each rival takes a short, repeatable reaction time. Launch straight on cold slicks, then steer progressively toward the racing line or pull out to pass. Rookie leaves more room for error through the lap, Club stays competitive and Pro runs closest to the car’s limits.

**Race contact.** Active drivers can make [wheel-to-wheel contact](70-formula-contact-and-ghost.md#racing-wheel-to-wheel) in AI and LAN sprints. Each impact changes both cars’ motion. AI drivers brake if both passing lanes are blocked. Recovery protects overlapping cars until clear.

**Practice ghost.** The [fastest clean Practice lap](70-formula-contact-and-ghost.md#beat-your-best-lap-in-practice) plays back as a translucent blue car, synchronized to the current lap. The recording and time are saved together. The ghost has no physical presence.

**LAN.** Follow the [Dipsea](60-dipsea.md#together) model in the [shared town](31-multiplayer.md). One player opens a grid and uses **E** or **Use** to start. Others opt in and pick their own liveries. While the garage is open, refresh the LAN button with the town connection and grid status. Show how many drivers are ready, disable entry when the feed stalls and enable it again when an open grid returns. The organizer starts with 2–12 ready humans and can fill empty places with Club AI up to eight total, never displacing people. Without fill, two friends can race alone. Lock the grid at countdown. Late arrivals wait for the next race. Nonparticipants keep playing.

The server owns the grid, clock, AI, gate validation, laps and results. The device drives its own car. Compare ordered progress between updates, reject implausible jumps and use server crossing times for the finish, breaking exact ties by grid slot. Never trust a client-supplied place. Judge every update as it arrives, not only the newest at each server tick: over Wi-Fi several are often held up and land together, and the gates are in the ones between. For the same reason, check the ground a car has covered against all the time it has had, up to 3 s of it, instead of the instant since the last update. A car can never average more than 106 m/s, or move more than 220 m in one update. After a rejected position jump, resume from the new sample without granting gates and invalidate the lap. Flag a missed gate only if the jump went past one. A disconnected driver has 15 s to reconnect. Paused or frozen drivers enter the same grace period when their last pose goes stale after 3 s. Continue for remaining racers and release the session when everyone finishes or retires. A lone remaining human can finish.

## 5. Delivery and review

- [x] **Circuit review.** Build the Lagunitas Ridge course, crossing and grounds.
- [x] **Site selection.** Lagunitas Ridge with public access into the infield.
- [x] **Grounds and access.** Build the crossing, visitor loop, five stands, trails, garages and service apron. Remaining seasonal checks are listed above.
- [x] **Review.** Sections 3 and 4 approved before implementation.
- [x] **Car and practice.** Garage 01, six liveries, persistence, sound, both views, dynamics, timing and recovery.
- [x] **AI sprint.** Seven rivals at three pace levels, passing, finish order and results.
- [x] **LAN.** Test host control, starts, duplicated liveries, disconnects, retirement and a simulated twelve-person field. Check a two-player start in Chromium and Firefox.
- [x] **Browser coverage and player guide.** See the Formula cases in 31 and 64, [Activities](46-activities-tab.md) and [how to play](../docs/how-to-play.md#formula-racing).
- [ ] **Field checks.** Verify close finishes and countdown skew with twelve physical clients. Check sustained frame rate and memory on an iPad during a full race.

### Handling checks

Run `FORMULA_TRACE=1 npx vitest run tests/unit/formula.test.ts --silent=false --reporter verbose` for both steering directions. Each row gives direction, brake flag, seconds, lateral g from the change in velocity, speed in m/s, x and z in metres, and left and right front slip in degrees. At 70 mph on warm tires the right turn measured 1.93 g coasting and 1.91 g braking at 0.5 s. The separate Turn 2 replay measures lateral position on the real circuit.

### Memory check

Compared with `5741964c` on macOS Playwright WebKit, Medium, touch, traffic off. Values are medians in MiB, with ranges where shown. The page peak excludes graphics. The travel and loaded readings include graphics. Project budgets are 2,100 peak and 1,600 held. Each build had two phone runs and five tablet runs in alternating order.

| Profile and event | Free driving | Formula build |
| --- | ---: | ---: |
| iPhone 15 Pro downtown page peak | 1,855 | 1,906 |
| iPhone downtown loaded | 1,332 | 1,368 |
| iPhone travel to the circuit, highest sample | 1,365 | 1,392 |
| iPad Mini direct circuit page peak | 1,926 (1,833–2,015) | 1,829 (1,802–1,894) |
| iPad circuit 4.5 s after Play enabled | 1,645 (1,461–1,848) | 1,721 (1,681–1,772) |

Both iPad medians exceed the held budget at the early reading. After three practice exits the two tablet session runs measured 1,496 and 1,514. In both profiles the graphics counter rose by 0.42 during practice and held at +0.21 after each exit. Eight cars added 2.55 and twelve added 3.44, with +1.09 after each grid exit. Twelve is a rendering probe with four extra cars, not twelve connected devices. The sample cannot establish equivalence or predict physical iOS crash rates.

### Acceptance checks

Compare memory against the current free-driving build (`5741964c`). Share geometry across liveries, load the preview and race assets on demand, and release session resources on exit. On Medium, alternate baseline and candidate WebKit runs with the iPhone and iPad profiles. Report both absolute [memory budgets](35-graphics.md#memory) and changes against run-to-run variation, including any pre-existing overrun. Measure startup, direct travel to the track and three repetitions of entering and leaving practice. Repeat with eight and twelve cars when available. Check that retained graphics memory stops growing after warm-up.

| Given | Expected |
| --- | --- |
| Inspect all six designs in the garage and switch between them on keyboard and touch | The same chassis, wide rear tires, open cockpit and exposed rear assembly appear in each view. Numbers read correctly on both sides. No advertising is visible. Cancel and reload retain the last confirmed design. |
| Leave garage 01, pass the line in the pits, merge and complete an out lap | The first crossing on the circuit starts the timer at zero. The next full valid lap sets the best time. A pit shortcut cannot set a time. |
| Navigate from downtown, then follow an NPC through the crossing and around the visitor loop | Both can return to Phoenix Ridge Road. Neither route enters the pits. A racer crossing overhead at the same time stays on the deck. The public car triggers no gate or collision. |
| Walk from the paddock to all five stands, the three lookouts and the garages during a race | Each destination is reachable without stepping on the track or live pit lane. Front and back rows of all five stands see their intended part of the lap. |
| Ride the four dirt roads from their paved entrances and walk the six new paths | All destinations are reachable in both directions without a jump, reset or track crossing. A parked bike blocks neither the path nor the road. |
| Start a fresh LAN town. Two players take bikes from the same stop. | Both see the same ten distinct bikes initially. Taking the last one hides the stop marker for both. No duplicate rider or respawn under a player. The marker returns with the first available bike. |
| Browser playthrough after implementation | Take a bike at the paddock, follow signs to the Kent stop, dismount, walk up the stand and see a race car pass. Repeat the mount and dismount on touch. |
| Compare the built map with the current survey | At least 85% of centerline samples meet the 10 m terrain target. Outside the works, tree positions and terrain heights are unchanged. No tree intersects a lane, a seat or an essential sightline. |
| Sample both wheel paths every 2 m around the reference line and drive three race-pace laps | Render and contact heights differ by at most 3 cm. No scenery intersects the pavement. No unintended launch at the crest or bottoming out in the hollow. Both camera views reveal the crest marker before braking. |
| Run the car tests above at 30 and 60 frames/s | Both meet the targets. Existing vehicles retain their handling and have no tire heat gauge. |
| Cross two gates in one update, cross backward, skip a gate, then recover | Count both valid gates in order and no invalid ones. Recovery never advances position along the route or produces a best time. Three complete laps produce one finish. |
| Launch from both grid columns at 10 and 120 Hz | Hold the grid through lights out. Keep the first second in lane and steer smoothly into the merge. After five seconds, compare distance from each slot to a cold, full-throttle player. The quickest Pro stays within 12% behind to 1 m ahead. Club and Rookie cover successively less ground. |
| Run seven AI opponents for three laps with a fixed seed | All finish in order of crossing with no skipped gates. A faster car behind a slower one on a clear straight changes line and passes. Pro beats Club and Club beats Rookie in identical solo runs. |
| Two browsers choose the same livery and start with AI fill | Both show eight cars, distinct numbers, identical liveries per driver and the same AI field. Starts differ by at most 100 ms on a local test network. Both receive identical results, including a close finish. |
| Twelve humans join, a driver disconnects, another retires | No AI added. After the grace period both departures are recorded, remaining players can finish, and a new race can start. |
| Browser playthrough on keyboard and touch | Enter through Activities, change livery, start, see heat rise, recover and finish a race. Return to the paddock and reload. The chosen livery remains selected. |
