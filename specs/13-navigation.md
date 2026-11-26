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

## Where you start

- The start menu has a **Start at** list of every fast-travel place, beside Play. It starts at **Downtown Mill Valley**. Picking another place takes you there at once, so the town around it loads while you're still in the menu, and Play starts you there.
- The browser remembers the choice for next time. A saved place the map no longer has falls back to downtown.
- Once you've played, the list is replaced by the pause menu's fast-travel buttons.
- The places: Downtown Mill Valley, the Old Railroad Grade, Richardson Bay Airfield, Tam Valley Elementary, **Hawk Hill** (the grassy summit north of Joyce Way, 37.8836° N, 122.5301° W, about 400 ft up, facing downtown and Mt. Tamalpais), Stinson Beach, Muir Beach, Sausalito, Tiburon, the other airfields and the seaplane base. Each has a car parked within 40 m.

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

## Map pictures

The minimap and the big map are drawn over pictures of the land, water, roads and the Old Railroad Grade. Their colors are the terrain's own. One picture of the whole map at the minimap's detail would be 7631 × 4939 pixels, about 150 MB. iOS Safari can't hold a canvas over about 16.7 million pixels, so it would come out blank on an iPad. Instead:

- **The minimap draws tiles.** Each tile is 512 pixels (2 km) across at 4 m per pixel, made the first time the minimap needs it. Each also holds a 2-pixel border of its neighbors, so the enlarged tiles blend into each other with no seam, and only its own square is drawn. At most 16 tiles are kept, about 16 MB. When a 17th is needed, the one unused longest is redrawn as the new one.
- **No more than 2 new tiles a frame.** A tile not made yet shows the big map's picture, enlarged, until its turn comes. Arriving somewhere new, the minimap is blurry for a frame or two rather than the game stalling.
- **The big map draws one picture of the whole map at 16 m per pixel,** 1908 × 1235 pixels and about 9 MB, made at startup. Each pixel takes the color of the nearest grid point. Road and trail widths shrink to match, so it looks like the old picture shrunk to fit the screen.
- Neither is ever built from a picture of the whole grid, so startup no longer needs about 190 MB for a moment to draw it.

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
| Hawk Hill (`start-place.test.ts`) | Hawk Hill is a fast-travel place within 30 m of 37.8836° N, 122.5301° W, on dry ground more than 110 m up, with a car parked within 40 m. |
| Start choice (`start-place.test.ts`) | A saved start place is found by name; an unknown or unreadable one, or blocked storage, gives downtown. Saving and loading a choice gives it back. |
| Start at (e2e) | Pick **Hawk Hill** in **Start at**, then press Play: you're on foot within 30 m of the summit, and the browser has remembered Hawk Hill. |
| Map tiles (`map-tiles.test.ts`) | A view picks exactly the tiles it overlaps, none past the map's edge. The cache keeps at most 16, lets the one unused longest go first, and hands its canvas to the next tile. No tile or overview is over 16.7 million pixels. All 16 tiles and the overview come to under 30 MB, and the whole map at 4 m per pixel would be over 16.7 million pixels. A road is drawn into every tile its line reaches, and into no others. |
| Minimap picture (e2e, `13-navigation.spec.ts`) | Downtown, the minimap shows the land's colors, not just the water's blue, and no more than 16 tiles are kept. The big map draws the whole map. |
| In the browser (e2e) | Choose a place in **Directions**, then play: the sign shows a turn instruction with a distance. **Tab** opens the big map, and pressing it again closes it. |
