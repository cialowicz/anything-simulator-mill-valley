# Military base

**Status** — Approved; building

Bolinas Mesa Air Base is a made-up air base on the Bolinas mesa, west-north-west of the town of Bolinas: a long runway along the open western half of the mesa, near the cliffs over Duxbury Reef, with the base on its inland side. Three Humvees and three tanks park in front of its motor pool ([military vehicles](39-military-vehicles.md)); later phases add the Apache, the F-16 and the AC-130 gunship ([roadmap](../ROADMAP.md)).

## The site

- **Where.** The runway's middle is at about (-15400, -900) in map meters, and it runs north-north-west to south-south-east (Runway 15/33) along the mesa, clear of the Big Mesa's grid of houses south-east of it. The base lies east-north-east of the runway.
- **The mesa** is real flat ground about 55–60 m above the sea, so the base is carved into it: the whole pad is level at the mesa's mean height under the runway, so the runway and the long flight line beside it meet without a step, and cut and fill slopes meet the natural ground.
- **The pad** holds:
  - **Runway 15/33**, 2400 m long and 45 m wide, with 10 m shoulders and overruns.
  - **The flight line**: an 800 × 120 m concrete apron along the runway's inland side, centered 100 m south-south-east of the runway's middle.
  - **The grounds**: a level 800 × 260 m lawn behind the flight line, where the base's buildings stand.
- **It takes over what stood there.** The north-western stretch of Mesa Road (out to Palomarin), the sewage ponds and a few scattered buildings on the open mesa go: the build removes the real roads and buildings under the pad and its earthworks instead of refusing to move them (the user's choice). The Big Mesa's houses and streets stay.
- **Air Base Road** runs from the gate in the middle of the grounds' back fence to the nearest point of what's left of Mesa Road, which leads on into Bolinas. It is graded like the other airfields' roads.
- Footpaths across the pad are removed.

## What's on the base

All buildings are low-poly, solid to walk and drive into, and face the runway or the roads between them.

| Where | What |
| --- | --- |
| Flight line, west | Four hardened aircraft shelters: low concrete arches 24 m wide and 34 m deep, doors open toward the runway, big enough for the A-37B and the F-16. |
| Flight line, middle | The control tower. |
| Flight line, east | Two big hangars, 60 m wide and 45 m deep, doors open toward the runway, wide enough for the C-130. Three helipads, a painted H in a circle. |
| Grounds | Headquarters (two stories) with a flagpole on a parade square in front; a mess hall; three barracks; a motor pool (an open-fronted shed); three fuel tanks; a water tower; a radar dome on a lattice tower; an obstacle course (walls, hurdles, a climbing frame, a balance beam); and a firing range (a shooting bench, targets and an earth berm behind them). |
| Edges | A chain-link fence along the grounds' and the flight line's three land sides, with a gap in the middle of the back for the gate, and a guard house inside the gate, with a striped barrier arm raised on the road side. |
| By the runway | A windsock. |

- Traffic, townspeople and wild animals keep off the base's runway, taxiway and road, as at the other airfields ([traffic](06-living-town.md)).
- **Bolinas Mesa Air Base** is a fast-travel place. You arrive on the grounds just behind the row of Humvees and tanks, in the gap between them, facing the runway; the Humvees are the car waiting there. Civilian aircraft (the Cessna and the MD 500) are not parked at the base.
- In the air, the HUD points to the nearest runway as usual, and a landing on Runway 15/33 completes.

## Angel Island Barracks

A [fast-travel place](13-navigation.md#places) on Angel Island: the East Garrison's grounds, below its old barracks (37.8618° N, 122.4202° W). Two Apaches and two Humvees are parked there, on level, clear ground, and work like any other [military vehicle](39-military-vehicles.md). You arrive beside the Humvees.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| The site (`tests/unit/mill-valley.test.ts`) | Bolinas Mesa Air Base is the map's military airfield, on the mesa within 4 km west-north-west of Bolinas (west of the town's main street, north-west of the Big Mesa's houses). Its runway is at least 2400 m long and 45 m wide and level, and the runway, flight line and grounds are level with it within 0.15 m. Every point of the runway is at least 20 m above the sea. No building stands on the pad, and only the base's own roads cross it. Air Base Road joins Mesa Road, every point of it on dry land and none steeper than 12%. The base is a fast-travel place, with a car (a Humvee) within 40 m of where you arrive, and no Cessna or MD 500 is parked on it. NPC traffic keeps off its runway and road. |
| Buildings (`tests/unit/military-base.test.ts`) | The base has 4 shelters, 2 hangars, a control tower, headquarters, a flagpole, a mess hall, 3 barracks, a motor pool, 3 fuel tanks, a water tower, a radar dome, an obstacle course, a firing range, 3 helipads, a guard house and a fence of at least 150 panels. Every one stands on the level pad, inside the flight line or grounds, and clear of the runway strip. No two buildings' solid parts overlap. Shelter and hangar doors face the runway. A C-130 fits through a hangar's door, and an A-37B fits inside a shelter. Each building is well formed and in its triangle budget. |
| Solid (`military-base.test.ts`) | Walking into a barracks wall stops you. |
| Arriving (`military-base.test.ts`) | You arrive on the grounds, facing the runway, within 20 m of a Humvee and of a tank, behind the row and clear of buildings. No hatchback is parked on the base. |
| In the browser (e2e) | Fast-travel to Bolinas Mesa Air Base: you arrive on foot within 20 m of a Humvee and a tank, on the base's level ground. |
