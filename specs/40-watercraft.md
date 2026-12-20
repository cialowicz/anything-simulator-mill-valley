# Watercraft

**Status** — Approved and implemented

Boats wait at docks in the real marinas around Richardson Bay, Horseshoe Cove, Tiburon and Bolinas Lagoon: a bowrider with an outboard, a 38 ft offshore speedboat, a jet ski, a sailboat and a big flybridge cruiser. Once the story gets to [Dee's Boat](49-the-tide-things.md#dees-boat), Schoonmaker Point Marina also has Dee's *Sea Pickle*, a pickle-green bowrider with a machine gun on the bow. You walk out along a dock (or swim up) and press **E** to take the helm. Every boat floats on the waves you see, rides the Pacific swell, and leaves a wake.

## The boats

| | Bowrider | Speedboat | Jet ski | Sailboat | Cruiser |
| --- | --- | --- | --- | --- | --- |
| Model | A 19 ft open bowrider | A 38 ft offshore go-fast speedboat in the classic style: a long, low deep-V hull, a long closed foredeck, a low wraparound windshield, two bolster seats and a bench, and a long engine hatch | A three-seat personal watercraft | A 24 ft sloop | A 41 ft flybridge motor yacht |
| Size | 5.8 × 2.35 m | 11.7 × 2.6 m | 3.3 × 1.22 m | 7.3 × 2.6 m, its mast 10.5 m over the water | 12.5 × 4.2 m, 4.9 m to the radar arch |
| Weight | 1.3 t | 5.5 t | 450 kg | 1.6 t, half of it in its keel | 12 t |
| Power | A 150 hp (110 kW) outboard | Twin 750 hp (560 kW each) big-block V8s on sterndrives | A 180 hp (130 kW) engine driving a water jet | 25 m² of sail, and a 6 hp (4.5 kW) outboard | Twin 500 hp (370 kW) diesels on shafts and rudders |
| Top speed | 20 m/s (45 mph) | 47 m/s (105 mph), the fastest boat | 25 m/s (56 mph) | Its hull speed, about 3.3 m/s (7 mph), a little more in a storm | 15 m/s (34 mph) |
| Hull | Planing | Planing, a deep V | Planing | Displacement, with a deep keel | Planing |
| Draft at rest | 0.35 m (0.8 m to the bottom of the outboard) | 0.5 m (0.95 m to the bottom of the drives) | 0.25 m | 1.3 m to the keel's tip | 0.8 m (1.1 m to its propellers) |
| Seats | 5 | 5 | 3, one behind the other | 4 | 8 |
| Toughness ([explosions](36-explosions.md#toughness)) | 90 points | 140 points | 60 points | 100 points | 300 points |

## Floating

- **Buoyancy.** Each hull is sampled at a grid of points over its bottom. The water's surface at each point (with the waves and swell, [water](20-water.md#waves)) sets how deep that point sits, and the water pushes it up in proportion. The hull floats where that support equals its weight, at its draft. Pitch and roll come from the same points: a hull heeled or pitched pushes deeper on one side and recovers.
- **Waves move boats.** Boats bob and pitch over the wind waves and roll over the Pacific swell. Flat out over the swell, a planing boat jumps.
- **Wakes.** Every boat leaves a V-shaped [wake](20-water.md#wakes) that other boats and swimmers ride over. A cruiser's wake is big enough for a bowrider or jet ski to jump at speed.
- **Spray motion.** Bow spray and splash droplets rise, spread and fall back toward their launch height as they fade. Each puff uses its own age on a shared material. This leaves the wake, hull forces and particle limits unchanged.
- **Splashdown.** A hull landing back on the water from a jump, faster than 1.5 m/s downward, throws a burst of spray out to both sides, more the harder it lands, and sets off a ripple.
- **Boats don't sink** in deep water, unlike cars ([water](20-water.md#vehicles-in-the-water)). A boat burnt out by an explosion stays afloat as a charred hull.
- **Running aground.** On sand, mud or a beach, the hull rests on the ground and slides to a stop on it. The propeller or jet drives only while it's in the water, so the engine can't push a boat across land. **Delete** tows it back to its dock.
- **Docks and buildings** stop a boat at its sides, like any vehicle's footprint ([driving physics](04-driving-physics.md)), and you still walk along a dock's deck. A boat's footprint is a row of circles down its centreline, each as wide as the hull there and within 0.8 of its radius of the last, from the tip of the bow to the transom. Along the sides it covers at least 85% of the hull's width, so a dock's corner can't slip in between two circles and snag on the centreline, as it did when the bowrider had two circles and none reached its bow. The seaplane base's dock stays open, as before, since the floatplanes moored at it reach in over its deck. Boats bump each other and other vehicles.

## Driving a powerboat

The bowrider, speedboat, jet ski and cruiser all drive the same way:

- **W** opens the throttle, **S** reverses at 40% power, and **A/D** steer, or the arrow keys do the same. Let go and the engine idles, and the boat coasts to a stop.
- **Thrust** is the engine's power over the boat's speed, held at full speed's worth below 40% of top speed: `η·P / max(v, 0.4·vtop)`, with a propulsive efficiency `η` of 0.6 (0.45 for the jet ski's water jet). The speedboat's sterndrives drive like an outboard: the propellers and the steering are on the drive legs under the transom. The cruiser's thrust holds below 60% of its top speed, so it's slow to get going. Water resistance balances the thrust at top speed. The boat starts with resistance that rises to a **hump**, at about half the square root of gravity times its length (3.8 m/s for the bowrider). Its bow rises as it climbs over the hump. Past the hump, the hull rises **on plane**: up to half its weight is carried by the water's lift rather than buoyancy, it sits higher, and the resistance eases. The resistance that grows in step with the speed stops growing past 8 m/s, so a fast hull's top speed is set by its skin friction and spray, which grow with the square of the speed.
- **Running trim.** On the plane a planing hull tips back and runs bow up, its stern squatting, in step with how far onto the plane it is: its running trim is 4° for the bowrider, 5° for the speedboat and 3° for the jet ski and cruiser. The water holds it there the way it holds a hull level at rest: each point under the hull feels the water as deep as it would be with the hull tipped back to its trim. So waves still pitch it about that trim, nothing pushes it while it's in the air, and slowing off the plane, it settles level again.
- **Skipping over chop.** While its propeller or jet is in the water, a hull feels the water's full resistance even as it skips from crest to crest, so it's no faster in waves than on calm water.
- **Steering.** The outboard, the jet nozzle and the cruiser's rudders turn the boat toward a turning rate set by its tightest turn and its cornering limit: `min(v / R, a / v)`.

  | | Tightest turn (R) | Cornering limit (a) |
  | --- | --- | --- |
  | Jet ski | 7 m | 1.5 g |
  | Bowrider | 12 m | 0.9 g |
  | Speedboat | 30 m | 1.0 g |
  | Cruiser | 25 m | 0.4 g |
  | Sailboat | 8 m | 0.5 g |

  The steering works once the boat moves through the water or the engine pushes. With the throttle open at a standstill, the engine can pivot the boat, less as it gets going, and not at all past 5 m/s. At idle and stopped, a boat barely turns. Going astern, the steering reverses, as in a car.
- **Turning at speed**, a planing boat banks into the turn, the jet ski most of all (up to 30°), then the speedboat's deep V (up to 15°). The hull resists sliding sideways, the jet ski least, so it skids out in tight turns.
- **The cruiser** feels heavy: it takes several seconds to get going and to stop.

## Sailing

The sailboat sails on the wind ([weather](20-water.md#weather)). It trims its own sails; you choose how much sail to use and where to steer.

- **W/S** haul the sail in or let it out: the sail power, 0 to 100%, holds where you leave it, like an airplane's throttle. It starts at 0% with the sails luffing. **A/D** steer with the rudder, which needs the boat moving through the water. The arrow keys work here too.
- **Hold Space** to run the outboard: up to about 2.5 m/s (6 mph), for light air and getting in and out of the marina.
- **The wind** blows over the boat as the true wind less the boat's own motion: the apparent wind. It drives the boat by how far off the bow it comes from:

| Apparent wind off the bow | Point of sail | Drive (share of the sail's force) | Heeling force |
| --- | --- | --- | --- |
| Under 28° | In irons: the sails luff | 0 | 0 |
| 28°–55° | Close-hauled | Rising from 0.3 (0.6 at 40°) to 0.8 | 1.0 to 0.9 |
| 55°–80° | Close reach | 0.8 to 1.0 | Falling from 0.9 |
| 80°–110° | Beam reach: fastest | 1.0 to 0.95 | 0.6 to 0.35 |
| 110°–150° | Broad reach | Falling to 0.8 | Falling to 0.1 |
| 150°–180° | Running | Falling to 0.7 | Falling to 0 |

  The sail's force is `½·ρair·A·Cwind·Va²`, times the sail power. Drive pushes the boat forward. The heeling force pushes it sideways at the sail's center of effort, 4.6 m up, so it heels, and the keel resists the leeway.
- **Heeling.** The keel's ballast rights the boat. Past 22° of heel, the sails ease themselves over the next 12°, the way a crew lets the sheets out in a gust, so the boat never heels much past 30°.
- **The boom** swings out to leeward with the wind: about 10° close-hauled, 45° on a reach and 80° running. With the sail let out to 0%, or in irons, it swings loose and flaps.
- **Hull speed.** A displacement hull's wave-making builds slowly at first and then climbs steeply. It goes as the 8th power of the speed below hull speed, `0.4·√(g·L)` (3.4 m/s, 7.6 mph), where it is 2.5% of the boat's weight, and as the 6th power past it. Its skin friction is `0.0017·u²` of its weight, with a little more at a crawl (`0.001·u`). So it sails much like a real 24-footer:

| True wind | Close-hauled (45° true) | Beam reach (90°) | Running (180°) |
| --- | --- | --- | --- |
| 4.5 mph (clear) | | 2.5–3.5 mph | |
| 13 mph (a breeze) | 4–6 mph | 6–7.5 mph | 4.5–6.5 mph |
| 23 mph (windy) | 6–8 mph | 7.5–9.5 mph | 6–8 mph |

  Close-hauled in 23 mph of wind, about 8 mph is the most it can do. Hull speed holds it back, not the wind. Like a real boat, it points up to about 28° off the apparent wind, which is 40–45° off the true wind.
- **The HUD** shows the sail power, the point of sail, and the true wind's speed and direction: **Sail 60% · Beam reach · Wind 13 mph from the W**. It adds **Gusting** while a gust blows more than 15% over the wind, and **Squall** while a squall is in.
- **The wind dial** sits beside the speed while you sail. It's a ring with the bow at the top, and a faint wedge marks the 45° either side of the bow you can't sail into. An arrow across it points the way the wind is blowing over the boat. Its length grows with the wind, from 30% of the ring's width in a calm to all of it at 20 m/s (45 mph), so it stretches in a gust and lunges in a squall. It shows the wind you feel, gusts and shifts included.

### Sailing weather

Aboard a sailboat, at the helm or on deck, the weather turns livelier for you. It comes in over 20 s and fades over 30 s once you've left the boat. It's yours alone, like a plow run's snowstorm. In multiplayer the gusts, shifts and squalls follow the lobby's shared clock, so two sailors feel the same ones.

- **A sailing breeze.** The wind never drops below 5 m/s (11 mph), so a clear day still sails. The waves build with it.
- **Gusts and lulls.** The wind's speed swings by up to 30% either way, over a few seconds to half a minute.
- **Shifts.** The wind's direction swings up to 15° either way, over a minute or two, so a course that was close-hauled can lift or head you.
- **Squalls.** In about half of all 3-minute spells, a squall blows through for 50 s. It builds over 8 s and dies away over the last 20 s. At its height the wind is half again as strong, at least 12 m/s (27 mph), and veers 20°. The waves build with it.
- The wind you feel never tops 20 m/s (45 mph). Gusts and shifts move only the sail, the dial and the HUD's wind, not the waves.

## Riding

- You sit at the helm, seen from outside: astride the jet ski, at the wheel of the bowrider or in the speedboat's bolster seat, the tiller of the sailboat, and up on the cruiser's flybridge.
- **Getting on.** Walk within 3 m of a boat's side on its dock, or swim up to it, and press **E**. Swimming beside it, **Space** climbs aboard onto its deck ([swimming](20-water.md#swimming-and-diving)). **Getting off.** [Tap E twice while moving](72-flight-effects.md). Stopped at a dock, you step out onto the dock. Out on the water, at 4 m/s or slower, you stand up on the deck. Faster than 4 m/s, you jump in, tumbling into the water. Capsized or swamped, you swim from the side.
- **On deck.** You walk around the boat's deck as it floats, and it carries you as it drifts, turns and rides the waves. Its sides keep you aboard: **Space** jumps, and jumping over the side drops you in the water. **E** anywhere on deck takes the helm again. Where you stand:

| Bowrider | Speedboat | Jet ski | Sailboat | Cruiser |
| --- | --- | --- | --- | --- |
| The cockpit floor, bow to stern | The cockpit, from the windshield back to the engine hatch | Up on the saddle | The cockpit well | The aft deck behind the saloon |

- Friends ride along in the other seats ([multiplayer](31-multiplayer.md#riding-together)) and see the boat, its boom and its wake as you do.
- **R** turns a capsized boat back upright where it floats; the touch screen shows an **Upright** button. **Delete** tows a boat back to its dock.
- Boats more than 250 m from you, with nobody aboard, float on calm water and soon sleep, to save work. The waves wake them as you come near.
- **On the HUD**, a powerboat shows its throttle and **On the plane**, or **Aground**. The pointer leads straight to the nearest marina, with no roads to follow on the water.

## Sounds

- **Engines** are made with the [engine model](10-sound.md#engines), not recordings:
  - The bowrider's outboard is a V6 four-stroke.
  - The speedboat's twin big-block V8s have big, lumpy cams. At idle they play a recording of a big-cammed V8 ([sound](10-sound.md#engines)), once per engine. Off idle the modeled engine takes over: it lopes, every firing a different strength and the revs hunting, and the two engines beat against each other. With the throttle open they swell to a raspy roar, louder with the revs, though flat out under half the volume.
  - The jet ski's is a high-revving triple.
  - The cruiser's twin diesels thrum low.
  - The sailboat's little outboard is a buzzy single.
  
  A boat's revs follow the throttle more than its speed, as a propeller loads the engine. They climb as it comes onto the plane. Flat out, the propeller holds the engine at its rated revs, 93% of the redline, so it never bounces off the rev limiter.
- **Water** hisses past the hull louder and brighter with speed. The hull slaps as it pitches over the waves.
- **The sails flap** while they luff: in irons, let out, or in a gust.

## Where they are

Each marina gets a wooden dock from the shore out into water deep enough for its boats (as at the [seaplane base](05-flight.md#seaplanes)), with its boats moored along both sides, bows out toward open water. A dock is placed only where there's a shore within reach and room for every boat.

| Marina | Where | Boats |
| --- | --- | --- |
| Schoonmaker Point Marina | Sausalito | Bowrider, jet ski, sailboat |
| Clipper Yacht Harbor | Sausalito | Cruiser, sailboat |
| Richardson Bay Marina | Sausalito, by Kappas Marina | Bowrider, speedboat, jet ski |
| Sausalito Yacht Club | Downtown Sausalito | Sailboat, cruiser |
| Travis Marina | Horseshoe Cove, under the Golden Gate Bridge | Bowrider, cruiser |
| Corinthian Yacht Club | Tiburon | Sailboat, speedboat, jet ski |
| Bolinas Lagoon | Off Wharf Road, Bolinas | Bowrider, jet ski |
| Ayala Cove Marina | Angel Island, at Mesozoic Mountain's landing | Bowrider, speedboat, jet ski |
| Phoenix Landing Marina | [Phoenix Landing](#phoenix-landing), on Phoenix Inlet's south shore below the west end of Lagunitas Road in Ross, across the water from Bald Hill; beside the second [seaplane base](05-flight.md#seaplanes) | Bowrider, speedboat, sailboat, jet ski |
| Duxbury Point | The beach below [Duxbury Point Light](03-mill-valley-map.md#duxbury-point-light) | Bowrider, jet ski |

- **At anchor.** Fourteen more sailboats lie at anchor out in Richardson Bay, in water at least 2.5 m deep, at least 60 m apart, 650 m or more from the airfield and 150 m or more from any dock. They're the marinas' sloop, in three hull colors, each always in the same spot. Like any boat you can swim out and sail one, run into one, or shoot one up and sink it; one moved goes back to its spot once out of sight ([spec 25](25-your-car.md)). In winter most of them are [frozen into the ice](48-seasons.md#how-ice-behaves), held fast where they float.
- Each marina is a fast-travel place in the pause menu. You arrive on its dock, near the shore end. The exceptions are Ayala Cove Marina, since on [Mesozoic Mountain](45-mesozoic-mountain.md#the-island) the landing is the only place, and Duxbury Point's dock, since the lighthouse above it is the place.
- On foot or in a boat, the HUD points to the nearest marina.

### Phoenix Landing

A made-up landing on the made-up coast, below the west end of Lagunitas Road in Ross, near where Phoenix Lake was.

- **Where.** On the beach at the north-west corner of Ross's flat, about 120 m east of its tip, at (-1902, -6402), looking north over Phoenix Inlet, with [Bald Hill](45-mesozoic-mountain.md#bald-hills-wild-dinosaurs) across the water to the west.
- **The road.** **Phoenix Landing Road** runs north from Lagunitas Road's west end, between the houses on the flat, then down the face of the low cliff to a level car park on the beach ([made-up roads](03-mill-valley-map.md#made-up-roads)). A car waits there.
- **Two docks side by side.** **Phoenix Landing Marina**'s dock and the second [seaplane base](05-flight.md#seaplanes)'s run out from the same shore, between 30 and 150 m apart, each with what's moored at it clear of the other's by at least 10 m. Rebuilding the fleet on the same map keeps all docks in place and the car within 40 m of the seaplane arrival.
- **Two places.** Fast travel lists **Phoenix Landing Marina** under Marinas, arriving on the marina's dock, and **Phoenix Landing Seaplane Base** under Airfields, arriving on the seaplane dock ([navigation](13-navigation.md#places)).

## Acceptance checks

These checks are unit tests in `tests/unit/boats.test.ts`, `tests/unit/marinas.test.ts` and `tests/unit/models.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| At anchor (`marinas.test.ts`) | The layout has 14 sloops at anchor, each in water at least 2.5 m deep, 60 m or more apart, 650 m or more from the airfield's middle and 150 m or more from every dock, the same every time, in at least two hull colors. One set down there floats. |
| Floating | Each boat set down on calm water settles at its draft within 5 cm, level, and falls asleep. Dropped from 1 m, it bobs and settles without sinking. It rides up and down with a wave under it. |
| Wakes | A bowrider driven 15 m/s for 10 s leaves wake sources behind it, and the water 30 m behind it and off to the side is raised by its wake. Landing from a jump at 3 m/s downward reports a splashdown; settling gently doesn't. |
| Righting | Heeled 30° and let go, each boat rights itself. The sailboat rights from 60°. |
| Top speed | Flat out on calm water for 60 s, each powerboat reaches its top speed within 10%. |
| Planing | The bowrider's resistance peaks near its hump speed. At 15 m/s it sits at least 8 cm higher than at rest. Flat out on calm water, each planing powerboat runs bow up within 1.5° of its running trim, and stopped again it sits within 1° of level. |
| Footprint (`boats.test.ts`) | Every boat's footprint reaches the tip of its bow and its transom, and from 0.5 m behind the bow to its last circle covers at least 85% of the hull's half-width. |
| Steering | At full speed and full steer, each powerboat turns a circle within 30% of its turning radius. Stopped at idle, a full steer turns it less than 0.1 rad/s. |
| Reverse | **S** from a standstill backs the bowrider up. |
| Speedboat | It's the fastest boat on the water, past 100 mph (44.7 m/s) within 60 s flat out. It banks at least 8° into a full-speed turn. |
| Jet ski | It banks at least 15° into a full-speed turn. Sliding sideways, it sheds less of that speed per second than the bowrider. |
| Aground | A boat driven at a beach stops on it. On the sand, full throttle doesn't move it. |
| Sailing | With 6 m/s of wind from abeam, 100% sail drives the sailboat past 2 m/s within 60 s. Pointing 20° off the wind, it gets no drive and drifts back. With 0% sail, it gets no drive. It sails faster on a reach than close-hauled. In 16 m/s of wind it heels less than 35°. Held on course for 90 s, it sails within the hull speed table's ranges. |
| Sailing weather (`sailing-wind.test.ts`, `weather.test.ts`) | With none of it, the wind is the weather's. Aboard, a 2 m/s day blows at least 5 m/s. Over 10 minutes the gusts swing the wind at least 20% and never more than 30% either way, averaging within 5% of it. The shifts swing at least 10° and never more than 15°. Squalls blow in about half the 3-minute spells (between 30% and 70% over an hour), each building over 8 s and gone after 50 s. They are the same for the same clock. The wind felt never tops 20 m/s. The dial points the way the wind blows relative to the bow, and is longer in more wind, 30% to 100%. |
| Outboard | Holding Space on a calm day, the sailboat motors at 2–3 m/s. |
| Docks | Every moored boat and floatplane starts clear of every solid dock. At each marina the map has water for, a dock runs from dry land out over water at least as deep as its deepest boat's draft plus 0.3 m. Every boat on it floats there, clear of the dock, the shore and each other, bow toward open water. |
| Fleet | The map's layout includes each boat model at least once. Every marina with a dock, but Ayala Cove's, is a fast-travel place, with a boat within 40 m of where you arrive. |
| Phoenix Landing (`marinas.test.ts`) | On the real map, Phoenix Landing Marina's dock and the second seaplane base's both start within 60 m of the landing's car park, 30–150 m apart, and every boat and floatplane moored at one is at least 10 m from everything moored at the other and from the other's dock. A car waits within 40 m of the car park, on Phoenix Landing Road's level ground, and the road reaches the car park. **Phoenix Landing Marina** is listed under Marinas and **Phoenix Landing Seaplane Base** under Airfields, each arriving on its own dock. No dock is left below the Meadow Club. |
| At the helm | Swimming up to a boat, **E** boards it. **W** drives a bowrider past 8 m/s in 6 s, and **E** twice at speed drops you in the water. A sailboat's sail power holds where **W** leaves it, and **Space** motors it along. **R** rights a capsized boat where it floats. |
| On deck | Stopped out on the water, **E** stands you on the boat's deck, on your feet and dry, beside the helm. As the boat drifts and turns, you stay at the same spot on deck. Walking stays on the deck. **Space** jumps; jumping over the side, you swim. **E** takes the helm again. Each boat's deck lies inside its hull, at or above its waterline and below its top (`tests/unit/models.test.ts`). |
| Models | Each boat's model is well formed (no face inside out: the transoms and bows, dented inward by the chine, a cockpit floor below the waterline or a raked keel above the chines, are filled as outlines, `MeshData.outline`; the runabout, Sea Pickle, speedboat and jet ski had 2, 2, 3 and 1 faces inside out), as long and wide as its spec, its keel reaching down to the spec's, under 2,500 triangles, with the skipper's seat under the eye. The sailboat's mainsail swings about its mast and its jib about its tack. |
| Touch | A powerboat has no Brake button; the sailboat's Space button is **Motor**; a capsized boat shows **Upright** (`tests/unit/touch-layout.test.ts`). |
| Sounds | Each boat's engine is one of the engine model's profiles. Flat out, none of them reaches the rev limiter. The speedboat's is a twin: it fires twice as often as one V8 at the same revs. At idle its firings vary in strength at least three times as much as near its redline, and at full throttle it's louder near the redline than just off idle. Its revs rise with the throttle at a standstill. Water hiss grows with speed. Luffing sails make a flapping sound. |
| In the browser (e2e, `tests/e2e/40-watercraft.spec.ts`) | Fast-travel to a marina, walk to the bowrider and get in. **W** speeds it up across the water, and the HUD shows its speed. **E** at speed drops you in the water, swimming. Stopped out on the water, **E** stands you on the deck. The bowrider leaves a wake: wake sources trail behind it, and the water there is raised. At Richardson Bay Marina, the speedboat idles on its recorded V8, and **W** takes it past 15 m/s and onto the plane in 6 s, running bow up, on its modeled engine. The sailboat shows its sail power and the wind on the HUD, and the wind dial: its arrow points the way the wind blows relative to the bow, and is longer in Stormy weather than Clear. **Phoenix Landing Marina**, under Marinas, puts you on its dock with boats alongside; **Phoenix Landing Seaplane Base**, under Airfields, puts you on the seaplane dock with the Beaver and Super Cub alongside, the marina's dock in sight within 150 m. |

## Model references

Hull outlines and topside landmarks follow the five-view sheets. Chine slopes, the jet ski cowl and the cruiser’s glazed saloon are visual geometry. Buoyancy, draft, keel depth and sail pivots are unchanged. See [spec 50](50-vehicle-silhouettes.md) for the comparison views and budgets.
