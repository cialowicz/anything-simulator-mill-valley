# Military base

**Status** — Approved; building

Bolinas Ridge Air Base is a made-up air base in the far northwest corner of the map. It stands on a flat coastal plain built out from the made-up north coast: a long runway along the shore below the headland's cliffs, and the base in the bay just east of the headland. Later phases park the Humvee, the tank, the Apache, the F-16 and the AC-130 gunship there ([roadmap](../ROADMAP.md)).

## The site

- **Where.** The runway runs east and west along the headland's north shore, about 3.7 km north of Bolinas Lagoon. Its middle is at about (-10200, -3660) in map meters. The base fills the bay east of the headland, on the runway's south side.
- **Why a plain.** The real land carries on north here, so the map ends it in a [made-up coast](03-mill-valley-map.md) whose headland drops in 50 m cliffs into 25 m of water. There's no flat ground. The build makes some: a level pad 6 m above the sea, with its edges sloping gently into the sea at 1 in 8, as beach and then a sandy shelf. On the land side the pad is cut into the hills at the usual cut slope (0.7), leaving bluffs behind the base.
- **The pad** is level, with no grade. It holds:
  - **Runway 09/27**, 2400 m long and 45 m wide, with 10 m shoulders and overruns.
  - **The flight line**: an 800 × 120 m concrete apron along the runway's south side, centered 800 m east of the runway's middle.
  - **The grounds**: a level 800 × 260 m lawn behind the flight line, where the base's buildings stand.
  - **The shelf**: a level strip 25 m wide beside the runway on the base's side, from the runway's west end to the flight line, cut into the foot of the headland for the road.
- **Air Base Road** joins the base to Shoreline Highway (Route 1). The highway runs north-west from Stinson Beach along Bolinas Lagoon to where the made-up coast ends it on the west shore below the headland. From there the road runs north along that shore just above the water, then east along the shelf beside the runway, to the gate at the flight line's west end. It is level on the shelf and eases onto the highway's height, graded like the other airfields' roads.
- No real road, building or trail is moved. The build fails if one would be. Footpaths across the pad are removed, as at Stinson Beach.

## What's on the base

All buildings are low-poly, solid to walk and drive into, and face the runway or the roads between them.

| Where | What |
| --- | --- |
| Flight line, west | Four hardened aircraft shelters: low concrete arches 24 m wide and 34 m deep, doors open toward the runway, big enough for the A-37B and the F-16. |
| Flight line, middle | The control tower. |
| Flight line, east | Two big hangars, 60 m wide and 45 m deep, doors open toward the runway, wide enough for the C-130. Two helipads, a painted H in a circle. |
| Grounds | Headquarters (two stories) with a flagpole on a parade square in front; a mess hall; three barracks; a motor pool (an open-fronted shed); three fuel tanks; a water tower; a radar dome on a lattice tower; an obstacle course (walls, hurdles, a climbing frame, a balance beam); and a firing range (a shooting bench, targets and an earth berm behind them). |
| Edges | A chain-link fence along the grounds' and the flight line's three land sides, open at the west end for the gate, and a guard house inside the gate, with a striped barrier arm raised on the road side. |
| By the runway | A windsock. |

- Traffic, townspeople and wild animals keep off the base's runway, taxiway and road, as at the other airfields ([traffic](06-living-town.md)).
- **Bolinas Ridge Air Base** is a fast-travel place, arriving just inside the gate. A car waits there. Civilian aircraft (the Cessna and the MD 500) are not parked at the base.
- In the air, the HUD points to the nearest runway as usual, and a landing on Runway 09/27 completes.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| The site (`tests/unit/mill-valley.test.ts`) | Bolinas Ridge Air Base is the map's military airfield, in the northwest (west of x = −8500, north of z = −2500). Its runway is at least 2400 m long and 45 m wide, level within 0.15 m at 6 m. North of the runway the ground slopes down into the sea within 400 m, on average no steeper than 1 in 6 and nowhere steeper than 1 in 3. The flight line, the grounds and the shelf are level with it. No building stands on the pad, and only the base's own roads cross it. Air Base Road joins Shoreline Highway, every point of it on dry land and none steeper than 10%. The base is a fast-travel place with a car, and no Cessna or MD 500 is parked on it. NPC traffic keeps off its runway and road. |
| Buildings (`tests/unit/military-base.test.ts`) | The base has 4 shelters, 2 hangars, a control tower, headquarters, a flagpole, a mess hall, 3 barracks, a motor pool, 3 fuel tanks, a water tower, a radar dome, an obstacle course, a firing range, 2 helipads, a guard house and a fence of at least 150 panels. Every one stands on the level pad, inside the flight line or grounds, and clear of the runway strip. No two buildings' solid parts overlap. Shelter and hangar doors face the runway. A C-130 fits through a hangar's door, and an A-37B fits inside a shelter. Each building is well formed and in its triangle budget. |
| Solid (`military-base.test.ts`) | Walking into a barracks wall stops you. |
| In the browser (e2e) | Fast-travel to Bolinas Ridge Air Base: you arrive on foot just inside the gate, by the guard house, on the base's level ground. |
