# A living town

**Status** — Approved and implemented

Mill Valley is busy. Cars drive the real streets and stop for each other and for you. People stroll the sidewalks and hike the fire roads. Small airplanes fly the pattern at Richardson Bay Airfield and sightsee over Mt. Tamalpais. Sailboats ride at anchor in the bay.

## Traffic

- **Road graph.** OSM ways are split at shared nodes into a graph. NPC cars use motorways, primary, secondary, tertiary, residential, and link roads. They skip driveways, parking aisles, fire roads, trails, and the runway. Nor do they, or townspeople, go onto [Mesozoic Mountain](45-mesozoic-mountain.md#the-island).
- **One-way streets.** Ways tagged `oneway=yes`, roundabouts and motorways are one-way; `oneway=-1` ways run against their drawn direction, so the build reverses them. NPC cars only ever enter a one-way edge forward, and spawn facing its way. A car that reaches a one-way dead end is taken out of traffic and respawns, rather than turning around against the flow.
- **Lanes.** The build reads `lanes`, `lanes:forward` and `lanes:backward` into each edge's lanes: forward, backward, and the total (which also counts a center turn lane). Untagged two-way roads have one lane each way; untagged one-way roads fit as many 3.6 m lanes as their width allows. Roads tagged with three or more lanes are drawn wider, at 3.3 m a lane plus 1 m, if their class's width is narrower.
  - Lane width is the road's width over its total lanes, at most 3.6 m. Seen in the direction of travel, the oncoming lanes are on the left, then any center lane, then this direction's lanes, numbered from 0 on the left. So a car on a two-way street keeps right of the center line, 1.8 m from it on a wide street.
  - Primary to tertiary two-way roads, and any two-way road with more than one lane in a direction, get a double yellow center line (on both sides of a center turn lane). Lanes going the same way are split by white dashes, 3 m on and 9 m off. Motorways keep their white right and yellow left edge lines.
- **Lane discipline.** On a road with more than one lane in its direction, a car moves to the leftmost lane before turning left and the rightmost before turning right, planning its turn up to 100 m ahead. It moves to a lane only when the next 10 m ahead of it and 8 m behind it in that lane are clear of other cars, and slides over at 1.2 m/s. Stuck behind a stopped or slow car with a free lane beside it, and no turn needing its lane, it changes lanes to pass. Turning onto a multi-lane road, it enters the nearest lane: the leftmost after a left turn and the rightmost after a right turn. Going straight on, it keeps its lane number when both roads have as many lanes, and otherwise takes the lane nearest the line it's on.
- **Speed.** Edges tagged with `maxspeed` (in mph, or km/h without a unit) keep that limit. Others use their class's: 29 m/s on the freeway, 18 m/s on primary roads, 15 on secondary, 13 on tertiary, 10 on residential, and 14 on links. Cars slow for bends ahead and to 6 m/s before a turn at a junction. The [wanted](32-wanted.md) speed check uses the same limits.
- **Routing.** At each junction a car picks a random allowed exit. It avoids U-turns unless the road is a dead end.
- **Right of way.**
  - **Left turns yield to oncoming traffic.** A car about to turn left waits before its turn while an oncoming car, going straight or turning right through the same junction, is in the junction or will reach it within 4.5 s. Oncoming cars that are also turning left don't make it wait. After 10 s of waiting it goes anyway.
  - **Stop signs yield to cross traffic.** After its full stop, a car also waits for moving cars approaching the junction on approaches without a stop sign or red light that will reach it within 4 s. It goes anyway after 6 s.
  - **Junctions without signs or signals.** First come, first served: within 30 m of the line, a car gives way to a car crossing its path that's already in the junction, will reach it at least 0.5 s sooner, or arrives within 0.5 s of it from its right. Cars coming the other way only make it wait while they're turning left in front of it. It goes anyway after 4 s.
  - **Merging.** A car waits at the line while another car from a different approach is already turning onto the road it's turning onto.
  - **Right on red.** A cautious or bold driver turning right at a red light stops fully at the line, waits 2 s, then turns once nothing is turning through the junction and no cross traffic is coming as above. Reckless drivers behave as at any red light.
- **Following and yielding.** Each car looks ahead along its heading for other NPC cars, the player's vehicle, and people in the road. It keeps a gap of at least 6 m plus 1.2 s of travel. It stops for anything within its stopping distance. Another car counts as in the way by its width when it's heading the same way and its length when it's crosswise, so cars in the next lane don't hold it up. Through a junction it also measures along its path, so it sees a car further round the same turn or already on the road it's turning onto, which a straight look ahead misses round a tight corner. A car that has waited more than 6 s behind another stopped NPC eases through to break any gridlock. It never eases through the player.
- **Your parked cars.** NPC drivers stop behind your vehicle in their lane, and wait for you while you're in it. One you've left empty they treat like a double-parked car: after waiting 2 s behind it, any driver steers round it on the left once no oncoming car is within 40 m (bold drivers go round straight away, as before). They don't turn into a street, or appear on one, where your empty vehicles stand in every lane going their way, if there's another way to go. They don't honk at an empty car. Never mid-turn: a car stuck 10 s behind one, more than 60 m from you, goes back to traffic elsewhere. Downtown, the curb spots where your cars wait are narrow streets' parking lanes, so this keeps traffic moving past them.
- **Wrecks.** A car shot up, burnt out or flattened never moves again, so drivers treat it like your empty parked car: on a road with one lane their way they steer round it on the left after waiting 2 s, once nothing is coming; with more lanes they change lane. In the middle of a junction, where there's no going round, a driver stuck 6 s behind one goes through it. A wreck doesn't hold up cars waiting to merge.
- **Being hit.** NPC cars are solid to the player's vehicle. A car the player hits stops for 3 s: at once, except that one bumped from behind rolls on as it brakes (8 m/s²), so a nudge at speed isn't a crash into a wall. An NPC car moving faster than 3 m/s that hits you on foot, or a townsperson, knocks them down as a [rag doll](34-ragdolls.md), and its driver stops.
- **Temperaments and carjacking.** Drivers are cautious, bold, or reckless around you, and you can take any slow car. See [spec 08](08-player-and-carjacking.md).
- **Population.** About 70 cars keep circulating within 800 m of the player. Cars that fall more than 900 m behind respawn on a random road 250 to 800 m away, out of sight in the haze. This keeps the town busy wherever you go. Away from every road, as when flying out over the ocean, there's nowhere to respawn. A search that comes up empty is made at most once per step for cars and once for people, and not again for a second unless the player has gone 50 m. Those left behind with nowhere to go wait where they are, neither driving nor walking, once they're more than 1.8 km (twice the despawn range) from every player; nearer, they go on as before. So a step at sea costs almost nothing. After a fast trip (or **Start at**) the town is filled in around where you arrive at once: cars, people, wildlife and monsters too far from there to be kept go, and new ones take their places nearby. A car or person sent back into traffic elsewhere starts afresh: no bench visit, panic, web or crossing carried over, and no school bus lights left flashing.

About one NPC vehicle in ten is a motorcycle, and one pedestrian in eight rides a bicycle (see [bikes](17-bikes.md)). NPC traffic never uses the airfield's runway, taxiways or access road, and some pedestrians walk dogs (see [animals](15-animals.md)). Drivers also stop for [traffic lights and stop signs](11-traffic-control.md) and honk when you're in their way (see [sound](10-sound.md)).

### Pulling over

- A driver with a siren close behind on the same street (within 70 m, going the same way) or just ahead coming the other way (within 45 m), and within 12 m of its own line, so not one a block over on a parallel street, eases 1.6 m over to the right and stops, and stays there until it's gone by (1.5 s after last hearing it close). So does a driver within 45 m of the junction ahead when a siren is on its way into that junction along a cross street, within 80 m of it, so cross traffic doesn't drive into its path. Any siren counts: a police cruiser or fire engine a player drives with its lights on, a chasing cruiser, or one of the town's own patrol cars running its lights. A driver in the middle of a turn finishes it first, and a car with its own siren on doesn't pull over.

### Emergency stops and crashes

- **Emergency stops.** Drivers brake at up to 8 m/s² as usual, but when stopping in time for something in the lane ahead would take more than 6 m/s², they stamp on the brakes at 11 m/s², and keep at it until it would take less than 2 m/s². Their brake lamps show it ([graphics](35-graphics.md#headlights)).
- **Crashes.** When a vehicle a player drives hits something at over 8 m/s, drivers within 40 m slow to a crawl (2.5 m/s) for 4 s going past, and honk.

### Buses

- **City buses.** Three white city buses with a red stripe and a lit route sign (one when traffic is light) run in town traffic on the big roads, choosing big roads at junctions far more often than other drivers do. Along the big roads, each way, there's a bus stop every 400 m on a long stretch, or in the middle of a shorter one (at least 60 m), but never within 300 m of another stop the same way: a pole with a blue sign by the curb. A bus pulls in 1.2 m toward the curb, stops with its front at the stop, waits 6 s, and drives on.
- **The school bus.** One yellow school bus runs anywhere in traffic, stopping at the schools: each school's stop is on the nearest road within 60 m, both ways, with a yellow sign. There it waits 10 s with its red lights flashing in turn and its stop arm lit, and traffic both ways stops for it as for a siren (see Pulling over).
- Both are drivable vehicles too (12 seats), and keep their own colors. Their drivers are always cautious: they never swerve round people or charge at you.

### Parking and pulling out

- **Pulling out.** Playing alone, now and then (a 4% chance each half second) a car parked at a curb 70–160 m from you pulls out into traffic: the parked car comes to life in the street as one of the town's cars (the one farthest from it, which is out of everyone's way), stopped at the curb in its own model and color, and eases over into the lane going the way it faced as it sets off. Its spot stays empty.
- **Parking.** A car (not a motorcycle, a bus or a cruiser running its lights) coming onto a street with an empty spot more than 30 m ahead its way decides, one time in four, to park there: it slows, pulls 2 m over toward the curb and stops at the spot. Then it's parked: the spot shows it there, in its model and color, and the car goes back to traffic elsewhere.
- In a shared town the server keeps the parked cars, and none pull out or park.

## People

- About 80 pedestrians walk footways, trails, fire roads, and the sidewalks beside residential and larger streets, 1.2–1.6 m/s. Mill Valley has kids too: one in six is a child.
- **Going places.** Most head somewhere: a shop, café, restaurant, park, playground, school, library or the like within 500 m. At each junction they take the way that brings them closest to it, 85% of the time (otherwise any way, so they don't all march in lines). Within 30 m of it they've got there: they stop and look around for 4 s, then head for somewhere else nearby. With nowhere near, they wander, turning at junctions at random.
- **Turning.** Round a corner onto a new path, someone is drawn easing over to its sidewalk at 2.5 m/s rather than jumping there; at a dead end they turn back on the same side of the street.
- **Crossing the street.** One time in five, turning onto a street, they cross to its other side at the corner. First they wait at the curb until no car moving faster than 1 m/s is within 18 m, then step briskly across (1.6 m/s sideways). If the street stays busy for 12 s, they give up and stay on their side.
- They stop rather than walk into you. If a vehicle comes at them faster than 3 m/s, they hop out of its way, once they see it in front of them or hear it close behind and have had time to react. Too late, and it knocks them flying as a [rag doll](34-ragdolls.md#cars-hitting-people).
- Limbs swing in step with walking speed.

## Aircraft and boats

- Two airplanes fly continuous circuits at Richardson Bay Airfield. Each circuit climbs out, flies the downwind leg at 300 m, turns base and final, touches and goes on the runway, and repeats. If the player is on the runway, they fly a low pass at 60 m instead of touching down.
- One airplane flies a sightseeing loop over downtown and Mt. Tamalpais at 400–700 m.
- NPC airplanes bank into their turns and spin their propellers. They are not solid.
- **Shooting one down.** Each is a Cessna 172 and takes 70 points of damage (its toughness), from rounds, rockets, shells and blasts alike; a heat-seeker locks onto one like any vehicle. Then it catches fire, leaves its loop trailing flames and smoke, and goes down in a steepening, turning dive. It explodes where it meets the ground or the water, a vehicle's blast. A new one takes its place on the same loop 60 s later.
- In the shared town the server flies them: hits go to it like hits on townspeople, and every device sees each airplane flying, going down or gone.
- Fourteen sailboats lie at anchor out in Richardson Bay, away from the airfield. They're real sailboats (the marinas' sloop, in three hull colors): you can swim out and sail one, run into one, or shoot one up and sink it ([watercraft](40-watercraft.md#where-they-are)).

## Acceptance checks

These checks are unit tests in `tests/unit/traffic.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Pulling over (`traffic.test.ts`) | With a player's cruiser coming up behind at 12 m/s, lights on, a car ahead stops (under 1.5 m/s) over to the right (more than 0.8 m) within 3 s, and once the cruiser has gone 80 m past it, it's driving on (over 5 m/s) back in its lane within 5 s. Lights off, it carries on. A town patrol car with its siren on behind it makes it pull over too. |
| Emergency stops (`traffic.test.ts`) | Someone stepping into the lane 14 m ahead of a car at 14 m/s: it loses more than 4.5 m/s in half a second, stamping on the brakes, and stops short of them. |
| Crashes (`traffic.test.ts`) | A crash 8 m off its lane ahead slows a car at 10 m/s to under 3.5 m/s within 2 s, with a honk; 6 s on it's back over 5 m/s. One 300 m away does nothing. |
| Going places (`traffic.test.ts`) | On a grid of streets, someone headed for a place two blocks over gets within 35 m of it, then picks the next place. |
| Crossing (`traffic.test.ts`) | Someone about to cross at a corner waits while a car is just setting off by them, then crosses once it's gone. With cars passing right by them for 12 s, they give up and stay on their side. |
| Going places (e2e, `06-living-town.spec.ts`) | Downtown, most townspeople on foot are headed for a place within 500 m. |
| Buses (`traffic.test.ts`) | Buses only come when asked for: on a long tertiary road, of four cars, two are buses and one the school bus; there are at least 8 bus stops along it and 2 school stops by the school. A bus nearing its stop waits there for about 6 s and drives on. The school bus stops at the school with its lights flashing, a car behind it stops, and 15 s later it's off again with its lights off. |
| Careful bus drivers (`traffic.test.ts`) | Asked for reckless drivers, the buses and the school bus still get cautious ones; the other car gets its reckless one. |
| Bus models (`models.test.ts`, `colliders.test.ts`) | Both buses pass every car model check: their lamps, brake lamps and halos, their wheels' room, their colliders, and no trim lying flush. |
| Pulling out (`traffic.test.ts`) | A wagon parked at the curb pulls out as one of the town's cars (the count doesn't change), in its color, going the way it faced, stopped at first right where it was parked; 6 s later it's driving (over 3 m/s) back in its lane. |
| Parking (`traffic.test.ts`) | A sedan coming up to an empty spot ahead, sure to park, stops there and is reported parked in its model and color, and goes back to traffic. |
| Parked spots (`parked-cars.test.ts`) | Alone, with the dice falling right, the curb car pulls out: its spot is empty (and not drawn), and a car in its color is in traffic. A car parking there fills it with that car's model and color, drawn again. |
| Pulling out (e2e, `06-living-town.spec.ts`) | Downtown, a parked car pulls out into traffic and its spot is left empty. |
| Buses (e2e, `06-living-town.spec.ts`) | Downtown, there are city buses and a school bus in traffic, and bus stop signs by the road. |
| Pulling over (e2e, `06-living-town.spec.ts`) | Driving a police cruiser with lights and siren on up behind a car in town traffic, the car pulls over to the right and stops. |
| Shooting down an airplane (`air-traffic.test.ts`) | A hitscan round along the line to an NPC airplane hits it. 70 points of hits set it going down: it leaves its loop, burning, descends faster and faster, explodes on the ground, and comes back on its loop 60 s later, unhurt. Fewer leave it flying its loop. |
| Airplanes over the network (`town-net.test.ts`) | Each airplane's state (flying, going down, gone) goes out with the town and comes back; a hit on one from a device reaches the server's airplane. |
| Road graph | Building the graph from a synthetic grid connects every junction. One-way edges are only entered forward. |
| Lane layout | On a 7 m two-way street the lane is 1.75 m right of center. A three-lane freeway's lanes are at −3.6, 0 and 3.6 m. On a 14.2 m road with two lanes forward, one back and a center lane, forward lanes are at 1.775 and 5.325 m, the backward lane at 5.325 m on its own right, and the center lines at −3.55 and 0 m (right of forward). |
| Lanes before turns | On a two-lane-each-way street, a car heading for a left turn is in lane 0 before its turn starts, and one heading for a right turn in lane 1. Both enter the nearest lane of the road they turn onto. |
| Merging needs a gap | A car never moves into a lane with another car alongside it, and after the other car passes, it merges. |
| Passes a stopped car | On a two-lane one-way street, a car behind a stalled car in its lane changes lanes and passes it within 20 s. |
| Goes round a wreck | On a two-way street, a car behind a wreck in its lane steers round it within 30 s without touching it, and returns to its lane. A wreck halfway round a junction doesn't stop a car from another road turning the same way. |
| Bumped from behind | A car doing 15 m/s, closed on from behind at 1 m/s, is still doing over 8 m/s 0.3 s later and your car stays above 95% condition; it then comes to a stop. |
| No jumps (`traffic.test.ts`) | A pedestrian walking a grid round corners, and to a dead end and back, never moves more than 10 cm in a step. |
| Left turns yield | A car turning left stops and waits for an oncoming car on a two-way street to go through the junction, then turns. With no oncoming car it turns without stopping. Two cars turning left from opposite sides both turn. |
| Stop sign cross traffic | A car at a stop sign on a side street waits for a car coming along the main road within 4 s, and goes after it passes. |
| Right on red | A cautious car turning right at a red light stops, waits, then turns while the light is still red. One going straight waits for green. |
| Posted limits | An edge with a 25 mph limit holds cars to 11.2 m/s; the wanted check uses it too. The real map has maxspeed on at least 500 edges, lanes on at least 500, and no NPC edge that's both one-way and backward. |
| One-way dead end | A car reaching the end of a one-way edge with no way out respawns somewhere else, never driving the edge backward. |
| Stays on the road | Over 60 s of simulated driving on a test grid, every NPC car stays within 0.5 m of its lane line and never exceeds its road's limit by more than 5%. |
| Keeps its distance | A car behind a stopped car stops at least 4 m behind it and does not overlap it. |
| Stops for the player | A cautious car approaching the player's vehicle in its lane slows almost to a stop behind it. With the player in it, it waits there. Empty, it passes it on the left, never within 1.8 m of its middle. |
| Real town traffic (soak) | 70 cars on the real map for 4 minutes downtown: no car stands still for 30 s or more, and none drives a one-way street backward. |
| No gridlock | Two cars waiting head-on at a junction resolve within 10 s. |
| Pedestrians dodge | A pedestrian in the path of a vehicle at 10 m/s steps aside before the vehicle arrives, whether it comes from in front or from behind. Faster cars from behind can hit them (see [rag dolls](34-ragdolls.md)). |
| Pattern flight | The airfield circuit is continuous and closed. It touches the runway centerline on final and climbs back to 300 m. |
| Population follows the player (unit) | After the player moves 2 km, at least 80% of NPC cars are within 900 m of the player. |
| Afresh (`traffic.test.ts`) | Someone on the way to a bench, panicking, webbed and crossing, and a car with its lights on, sent back into traffic far away, have none of it. |
| Filled in after a fast trip (`traffic.test.ts`) | Jumping 2 km and filling the town there leaves every car within 900 m and every person within 420 m of you, with none missing. |
| No roads in range (`traffic.test.ts`) | With the player in the far corner of the test world, away from a 30 × 30 grid, a step reads the road network less than a tenth as much as in town, and the cars left behind more than 1.8 km off (over 90% of them) don't move; back in town, 80% of cars and people are round the player within 1 s. |
| No spot near a road (`traffic.test.ts`) | With the only road 850 m off and a car left behind on it 1.3 km away, the network is scanned for a spot at most twice in a second, and the car drives on. |
| Open water (e2e) | Swimming 8 km out on the Pacific on the real map, a simulation step averages under 8 ms (it took over 30 ms when every NPC scanned the network, and about 4 ms locally, 12 on CI, while the town went on driving; now under 1 ms locally), and back downtown 80% of the cars return within 1 s. |
| Rules in the browser (e2e) | Over 20 s downtown, no NPC car drives a one-way edge backward, each keeps within 0.5 m of its lane line between junctions (unless steering round something), and each is in a lane its road has. |
| In the browser (e2e) | Within 5 s of play starting downtown, at least one NPC car and one pedestrian are within 150 m of the player. |
