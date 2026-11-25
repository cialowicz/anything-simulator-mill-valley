# A living town

**Status** — Approved and implemented

Mill Valley is busy. Cars drive the real streets and stop for each other and for you. People stroll the sidewalks and hike the fire roads. Small airplanes fly the pattern at Richardson Bay Airfield and sightsee over Mt. Tamalpais. Sailboats ride at anchor in the bay.

## Traffic

- **Road graph.** OSM ways are split at shared nodes into a graph. NPC cars use motorways, primary, secondary, tertiary, residential, and link roads. They skip driveways, parking aisles, fire roads, trails, and the runway. They respect one-way streets.
- **Lanes.** Cars drive on the right side of two-way roads, 1.8 m from the centerline. On one-way roads they keep to a lane chosen from the road's lane count.
- **Speed.** Target speeds are 29 m/s on the freeway, 18 m/s on primary roads, 15 on secondary, 13 on tertiary, 10 on residential, and 14 on links. Cars slow for bends ahead and to 6 m/s before a turn at a junction.
- **Routing.** At each junction a car picks a random allowed exit. It avoids U-turns unless the road is a dead end.
- **Following and yielding.** Each car looks ahead along its heading for other NPC cars, the player's vehicle, and people in the road. It keeps a gap of at least 6 m plus 1.2 s of travel. It stops for anything within its stopping distance. A car that has waited more than 6 s behind another stopped NPC eases through to break any gridlock. It never eases through the player.
- **Being hit.** NPC cars are solid to the player's vehicle. A car the player hits stops for 3 s. An NPC car moving faster than 3 m/s that hits you on foot knocks you into a tumble.
- **Temperaments and carjacking.** Drivers are cautious, bold, or reckless around you, and you can take any slow car. See [spec 08](08-player-and-carjacking.md).
- **Population.** About 70 cars keep circulating within 800 m of the player. Cars that fall more than 900 m behind respawn on a random road 250 to 800 m away, out of sight in the haze. This keeps the town busy wherever you go. Away from every road, as when flying out over the ocean, there's nowhere to respawn. Cars and people then wait where they are, and the game looks for a spot at most once per step for cars and once for people, so the search never slows the frame.

About one NPC vehicle in ten is a motorcycle, and one pedestrian in eight rides a bicycle (see [bikes](17-bikes.md)). NPC traffic never uses the airfield's runway, taxiways or access road, and some pedestrians walk dogs (see [animals](15-animals.md)). Drivers also stop for [traffic lights and stop signs](11-traffic-control.md) and honk when you're in their way (see [sound](10-sound.md)).

## People

- About 80 pedestrians walk footways, trails, fire roads, and the sidewalks beside residential and larger streets, 1.2–1.6 m/s. Mill Valley has kids too: one in six is a child.
- They turn at path junctions at random. They stop rather than walk into you. If a vehicle comes at them faster than 3 m/s, they hop out of its way.
- Limbs swing in step with walking speed.

## Aircraft and boats

- Two airplanes fly continuous circuits at Richardson Bay Airfield. Each circuit climbs out, flies the downwind leg at 300 m, turns base and final, touches and goes on the runway, and repeats. If the player is on the runway, they fly a low pass at 60 m instead of touching down.
- One airplane flies a sightseeing loop over downtown and Mt. Tamalpais at 400–700 m.
- NPC airplanes bank into their turns and spin their propellers. They are not solid.
- A dozen sailboats lie at anchor in Richardson Bay and rock gently.

## Acceptance checks

These checks are unit tests in `tests/unit/traffic.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Road graph | Building the graph from a synthetic grid connects every junction. One-way edges are only entered forward. |
| Stays on the road | Over 60 s of simulated driving on a test grid, every NPC car stays within 0.5 m of its lane line and never exceeds its road's limit by more than 5%. |
| Keeps its distance | A car behind a stopped car stops at least 4 m behind it and does not overlap it. |
| Stops for the player | A car approaching the player's parked vehicle in its lane stops behind it. |
| No gridlock | Two cars waiting head-on at a junction resolve within 10 s. |
| Pedestrians dodge | A pedestrian in the path of a vehicle at 10 m/s steps aside before the vehicle arrives. |
| Pattern flight | The airfield circuit is continuous and closed. It touches the runway centerline on final and climbs back to 300 m. |
| Population follows the player (unit) | After the player moves 2 km, at least 80% of NPC cars are within 900 m of the player. |
| No roads in range (unit) | With the player 8 km from a 30 × 30 grid, each step scans the road network at most twice more than the same step in town (once for cars, once for people), not once per NPC. Back in town, 80% of cars and people return around the player within 1 s. |
| Open water (e2e) | Swimming 8 km out on the Pacific on the real map, a simulation step averages under 8 ms (it took over 30 ms when every NPC scanned the network), and back downtown 80% of the cars return within 1 s. |
| In the browser (e2e) | Within 5 s of play starting downtown, at least one NPC car and one pedestrian are within 150 m of the player. |
