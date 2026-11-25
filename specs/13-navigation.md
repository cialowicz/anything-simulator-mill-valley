# Directions

**Status** — Approved and implemented

Pick a place and the game finds the way. A route along real streets or trails appears on the minimap, and a sign at the top of the screen calls out the next turn. **Tab** opens a big map of the whole valley.

## Choosing where to go

- The pause menu has a **Directions** list: every fast-travel place, plus **Nearest ride** and **No directions**.
- Without a chosen place, directions follow the HUD's current goal:
  - the next race gate during the time trial
  - the runway when flying
  - the trail pickup when driving
  - the nearest vehicle on foot
- When you arrive within 20 m of a chosen place, the HUD says **You've arrived**, and directions go back to following the current goal.

## The route

- **Driving** routes use streets open to cars and respect one-way streets.
- **On foot** routes use every street, trail and footpath, in either direction.
- **Flying** shows a straight line instead, since the sky has no streets.
- A route starts at the road point nearest you and ends at the road point nearest the place. When the place is off the road network, a dotted line covers the last stretch.
- The shortest route is found with A* search over the road graph.
- If you stray more than 30 m from the route, it is recomputed, at most once a second.

## On screen

- The minimap draws the route as a bright line over the streets.
- A sign at the top center of the screen shows the next maneuver and how far away it is, for example **↰ Turn left onto Miller Avenue · 120 m**.
  - A bend of 30° or more counts as a turn. Gentler bends count as continuing along the road.
  - The sign shows **↑ Continue on …** when there's nothing to do but follow the road.
  - The last leg shows **Arrive at the trailhead**.
- **Tab** toggles a big map overlay of the whole map. It shows the route, the named places, and your position and heading. It stays open until you press **Tab** again.

## Units on screen

Everything the player reads is in US units. The game itself still measures in meters and m/s.

- **Speed** in mph, rounded to a whole number.
- **Distance** in feet under a tenth of a mile, rounded to 10 ft (for example "330 ft"), and in miles to a tenth beyond (for example "5.3 mi"). This covers directions, objectives and messages.
- **Height** in feet: an airplane's altitude, "above the sea" on foot, and depth under water.
- **Climb and descent** in feet per minute, rounded to 10.
- The minimap's screen-reader label gives your position east and north in feet.
- `tests/unit/units.test.ts` checks the conversions and roundings. The browser tests read the speedometer in mph.

## Acceptance checks

These checks are unit tests in `tests/unit/navigation.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Shortest path | On a small grid of roads, the route is the shortest one by length. |
| One-way streets | A driving route never goes against a one-way street. A walking route may. |
| Trails | A walking route can use a footpath that a driving route can't. |
| Turn calls | Leaving a road with a 90° bend to the left is called **Turn left onto** the next road's name. A bend to the right is called a right turn, and a 10° bend is not called a turn. |
| Off route | The route is recomputed after the player strays more than 30 m from it, and not before. |
| Arrival | Within 20 m of the chosen place, the instruction is **You've arrived**. |
| In the browser (e2e) | Choose a place in **Directions**, then play: the sign shows a turn instruction with a distance. **Tab** opens the big map, and pressing it again closes it. |
