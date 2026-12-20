# Directions

**Status** — Approved and implemented

Pick a place and the game finds the way. A route along real streets or trails appears on the minimap, and a sign at the top of the screen calls out the next turn. **Tab** pauses and opens a big map of the whole valley, to pan and zoom around.

## Choosing where to go

- The pause menu has a **Directions** list, under [the place picker](#the-place-picker): every fast-travel place, in [its groups](#places), after **Follow the current goal**, **Nearest ride** and **No directions**, which stay at the top. A place's signpost in the picker picks it here too.
- Without a chosen place, directions follow the HUD's current goal:
  - the next race gate during the time trial
  - the runway when flying
  - the trail pickup when driving
  - the nearest vehicle on foot
- When you arrive within 20 m of a chosen place, the HUD says **You've arrived**, and directions go back to following the current goal.

## Where you start

- Before you've played, the **Locations** tab is [the place picker](#the-place-picker), titled **Where to start**, and **Start at** beside Play names the place you'll start at. Pressing it opens the Locations tab with the picker in view. It starts at **Downtown Mill Valley**. Picking another place in the picker takes you there at once, so the town around it loads while you're still in the menu (Play waits until it has: [building in steps](35-graphics.md#memory)), and Play starts you there; its row is marked as where you start, and **Start at** names it. Loading builds the town around the saved place straight away.
- The browser remembers the choice for next time. A saved place the map no longer has falls back to downtown.
- **`?at=` in the address** starts you at a place for that visit, ahead of the saved one and without saving it: its name as the list shows it, with any case, and hyphens or `+` for spaces (`?at=richardson-bay-airfield`). A name the list doesn't have is ignored. Tests use it to begin somewhere without a trip from downtown.
- Once you've played, **Start at** is gone, and the same picker, still on the **Locations** tab and titled **Fast travel**, jumps you to a place instead.
- **Jump to from a vehicle.** Fast travel works from a vehicle or a friend's passenger seat too: you're popped out and land on foot at the place. The vehicle stays where you left it, parked (an aircraft in flight flies on empty, as after a [bail-out](05-flight.md)), and goes home once it's out of sight, like any vehicle left away from home. Fast travel still isn't allowed in a match, in jail or with the police after you.

## Jumping

- **You go at once; the town takes a moment.** The town around the place is built a few chunks at a time ([building in steps](35-graphics.md#memory)), from a moment at Low to several seconds at Ultra. Until it's done the menu stays up with **Play** or **Resume** disabled, and [the loading card](41-menus.md#loading) is back in the middle of the screen, saying **Building the town…** with its bar filling as the town is built.
- **So does the button you pressed.** A bar along its foot fills with the card's: the place's row in [the picker](#the-place-picker), the **Go** button on the [Activities tab](46-activities-tab.md#going-there), or the place's row before you've played. The pointer over it is the busy one, and it reads as busy to a screen reader. Both fill by the building done against the building left, which can grow as it goes, so they never move back. Once they're full, the card and the button's bar go and the game goes on. Picking another place moves the bar to that one's button.

## Places

[The place picker](#the-place-picker) and **Directions** list the places in six groups, each under its name, in this order:

| Group | Places |
| --- | --- |
| Mill Valley | Downtown Mill Valley, Old Railroad Grade, Community Center, Hawk Hill, Mayor's Lookout, Horse Hill Stables ([horses](44-horses.md)) |
| Around Marin | Sausalito, Tiburon, Larkspur, Corte Madera Town Park, Bolinas, Stinson Beach, Muir Beach, Muir Woods ([spec 55](55-muir-woods.md)), Mt. Tam Peak ([Gardner Lookout](43-flight-challenges.md#gardner-lookout)), Lagunitas Ridge Racetrack, Ridge Paddock, Duxbury Point Light, Mesozoic Mountain Landing |
| Schools | Every Mill Valley school: Old Mill Elementary, Park Elementary, Edna Maguire Elementary, Tam Valley Elementary, Strawberry Point School, Mill Valley Middle School, Tamalpais High School, Marin Horizon School, Mt. Tam School, Terra Marin School; then Redwood High School and College of Marin |
| Airfields | Richardson Bay Airfield, Manzanita Seaplane Base, Phoenix Landing Seaplane Base |
| Marinas | Every [marina](40-watercraft.md#where-they-are) with a dock |
| Emergency & bases | Mill Valley Police Station, Mill Valley Fire Station, Throckmorton Ridge Fire Station, Bolinas Mesa Air Base, Fort Baker, Vindicators Viewtower |

- **The schools and the other places added with them** face open ground, with room behind for the camera: never a wall up close.
- **The location panel** says **Mesozoic Mountain** on Angel Island, off its named roads ([Mesozoic Mountain](45-mesozoic-mountain.md#the-island)).
- A saved **18-wheeler** start or `?at=18-wheeler` goes to Richardson Bay Airfield. Only [Activities](46-activities-tab.md) offers the shortcut to the cab.
- **Hawk Hill** is the grassy summit north of Joyce Way (37.8836° N, 122.5301° W), about 400 ft up, facing downtown and Mt. Tamalpais.
- **A school** puts you outside it, by its street where there's room, facing it.
- **Mayor's Lookout** puts you beside its hang glider, looking down the [launch](43-flight-challenges.md#more-launches). It's still a viewpoint to [discover](22-story.md).
- **Mill Valley Police Station** puts you by the station's door, clear of the officers' posts.
- **Mill Valley Fire Station** is the downtown station where Chief Ruiz and Dana stand ([jobs](42-jobs.md#fires)): you arrive beside them, facing the fire engine.
- **Throckmorton Ridge Fire Station** is the station up on Panoramic Highway (the map's Throckmorton Fire Station), the home of the [wildfire crew](42-jobs.md#wildfires): you arrive on the station's west side, by the Hogback fire road, facing Captain Hollis with nothing in the way (no wall, tree or bush between you, nor behind you where the camera hangs), and the wildland engine behind him, both within 25 m.
- **Mesozoic Mountain Landing**, listed under Around Marin, is at Ayala Cove on Angel Island, the island's only place ([Mesozoic Mountain](45-mesozoic-mountain.md#the-island)).
- **Fort Baker** puts you by its parked aircraft.
- **Phoenix Landing** is two places, side by side ([watercraft](40-watercraft.md#phoenix-landing)): **Phoenix Landing Marina**, under Marinas, puts you on the marina's dock, and **Phoenix Landing Seaplane Base**, under Airfields, on the seaplane dock beside the Beaver and Super Cub. **Manzanita Seaplane Base**, the first, by Richardson Bay, was called *Seaplane base*; a saved start or `?at=` with that name goes there.
- **North of town:** **Larkspur** puts you downtown by Magnolia Avenue (37.93459° N, 122.53519° W). **Redwood High School** (by its street) and **Corte Madera Town Park** (37.92698° N, 122.52454° W) face the MD 500 and the gyrocopter waiting there ([aircraft around town](05-flight.md#the-helicopter)). **College of Marin** puts you on its Kentfield campus by the street (37.9515° N, 122.5488° W), and **Vindicators Viewtower** (listed under Emergency & bases) on its forecourt by the Meadow Club, facing the entry steps with a car beside you ([spec 53](53-hero-headquarters.md#fast-travel)); it took the Meadow Club's place, and a saved start or `?at=` naming the Meadow Club or its working name, Hero Headquarters, goes there. **Duxbury Point Light** puts you on the lighthouse's pad, facing the tower, with a car by the keeper's cottage ([the map](03-mill-valley-map.md#duxbury-point-light)).
- Each place has a car parked within 40 m; a marina has a boat instead, the lookouts a hang glider, and Hawk Hill an MD 500 within 60 m, on the nearest level ground below the rounded summit.

## The place picker

The **Locations** tab holds the places, laid out to find one quickly:

- **A title**: **Where to start** before you've played, **Fast travel** after.
- **Search** under it, **Search places**. Typing narrows the list to the places where each word typed starts a word of the place's name, its group or one of its keywords. Case, apostrophes and accents don't count: `mayors` finds Mayor's Lookout, `mt tam` Mt. Tam Peak. The keywords say what's there: *lighthouse* finds Duxbury Point Light, *dinosaurs* Mesozoic Mountain Landing, *horses* Horse Hill Stables, *glider* Mayor's Lookout, *Meadow Club* Vindicators Viewtower, *boats* every marina, *helicopter* the places with an MD 500 (`placeKeywords` in `src/gameplay/travel.ts`).
  - A group with no place left goes, and the counts say how many are left. **Enter** in the search box picks the first place left. With nothing left, a line says nothing matches. **Esc** in the search box empties it.
  - With a keyboard, typing a letter or digit while the tab is open and no field has the focus starts a search with it. On a touch screen the search box never takes the focus by itself, since that would bring up the keyboard.
- **The groups** in a column on the left, each with how many places it has, and beside them **one list of every place**, each group under its heading. The list scrolls by itself, and a group's heading stays at the top of the list while its places scroll under it. Pressing a group scrolls the list to its heading. The group at the top of the list is lit in the column; scrolled to the end, where the last groups can't reach the top, the group pressed stays lit if it's in view, or else the last group is.
- **A place's row** is the place's name with an arrow at the end. Pressing it jumps there, or before you've played, makes it where you start ([where you start](#where-you-start)); that row has a check at the end in place of its arrow. Pointing at a row or tapping it doesn't move or repeat its arrow or check.
  - **An icon** starts each row, an emoji for what the place is: 🏫 a school, 🎓 the college, ⛰️ Mt. Tam Peak, 🚓 the police station, 🚒 a fire station, ✈️ the airfield, 🛩️ a seaplane base, ⛵ a marina, 🦖 Mesozoic Mountain, and so on (`placeIcon` in `src/gameplay/icons.ts`; a place it doesn't name gets its group's). It's only a picture: screen readers skip it, the button's name is still just the place's, and pressing it presses the row.
  - **A signpost** at the row's end shows the way there instead: [Directions](#choosing-where-to-go) picks the place, and the signpost stays lit while Directions has it. With a mouse a row's signpost shows while the pointer is over the row or it has the focus, and always while it's lit; on a touch screen every signpost shows.
- **When fast travel isn't allowed** (in a match, in jail, with the police after you, knocked out or held), a line over the list says why, and the rows can't be pressed. Their signposts still work.
- **Under the list**: **Directions** (**New story** is on [Stories](41-menus.md#stories)).
- **Narrow** (the tab under 34rem wide, as on a phone held upright): the groups are a row of chips above the list, which scrolls sideways.
- **Before you've played** the picker sits in the scrolling start menu, so the list is at most 26rem tall (60% of the screen on a short one). In [the pause menu](41-menus.md#the-pause-menu) the list fills what's left of the screen.

## The route

- **Driving** routes use streets open to cars and respect one-way streets.
- **On foot** routes use every street, trail and footpath, in either direction.
- **Flying** shows a straight line instead, since the sky has no streets.
- A route starts at the road point nearest you and ends at the road point nearest the place. When the place is off the road network, a dotted line covers the last stretch.
- Runways and taxiways are outside the street network. Walking and driving directions between downtown and the Richardson Bay apron use Airfield Road in both directions.
- The shortest route is found with A* search over the road graph.
- If you stray more than 30 m from the route, it is recomputed, at most once a second.

## On screen

- The minimap draws the route as a bright line over the streets.
- **The minimap is sharp on any screen.** It's drawn in the units of its 180 × 130 canvas onto as many pixels as it covers on the screen, up to 2 per point, so on a Retina screen or an iPad its dots, arrow and **N** are crisp, not blown up. Checked in the browser at 2×: the canvas is twice as wide as it shows.
- **Its panel is as wide as the map,** whatever the place is called: a long name and the time wrap onto a second line under it, rather than stretching the panel past the map.
- **The minimap turns with you.** The way you're heading is always up: your vehicle's nose, or the way you face on foot. Your arrow points straight up. A white **N** in a dark circle rides the minimap's rim, inside its edge, where north is. The big map stays north up.
- <a id="straight-there"></a>**Straight there.** In an aircraft, on the water, in free fall or under a parachute there are no roads to follow: the sign says **Fly to** (or **Head to**) the place and which way it is, and the maps draw a straight line. Elsewhere the route follows the streets; for anyone who'd rather cut across, a gold tab on the minimap's edge points straight at the objective, with how far it is as the crow flies: **★ 0.5 mi**. It's laid out as [friends' tabs](31-multiplayer.md#the-map) are, its stem at the exact spot where the line from you to the objective leaves the map, and it moves round the edge as you turn.
  - It's there whenever the objective is off the minimap, on foot and in anything you drive, ride or fly. Once the gold star is on the map, the star shows the way and the tab goes. Inside an objective's search circle there's no tab either: its middle isn't where to look.
  - With a place or the nearest ride picked in **Directions**, the tab leads there, as the route and the sign do, with a flag: **⚑ 1.2 mi**.
  - It keeps its spot: friends' tabs make way for it, and it never shares a tab with one.
- A sign at the top center of the screen shows the next maneuver and how far away it is, for example **↰ Turn left onto Miller Avenue · 120 m**.
  - A bend of 30° or more counts as a turn. Gentler bends count as continuing along the road.
  - The sign shows **↑ Continue on …** when there's nothing to do but follow the road.
  - The last leg shows **Arrive at the trailhead**.
- **Tab** opens [the big map](#the-big-map).

## The big map

- [Car washes](77-car-washes.md) use turquoise bubbles on both maps. The big map labels each wash when there is room.

- **Tab**, **Map** in the touch screen's ☰ menu, or tapping the minimap on a touch screen opens a big map of the whole map. It shows the route, the places with their names (a name that would cover one already written is left off, its dot still there), the objective's star, the garages, other players, and your position and heading. It stays north up.
- **Opening it pauses the game,** as the journal does: the simulation stops, held controls are let go, and the mouse is freed to use on the map. It covers the whole screen, the pause menu included, so the menu never shows through. In a lobby only you pause, as with Esc: the town, the other players and the shared clock go on, and your character stands where you left it.
- **Tab** or **Esc** closes it and goes back into the game, as does its **Close** button. If the browser refuses the mouse, the game stays paused behind the menu, as after the journal.
- **It opens on the whole map,** fitted to the screen with a margin, each time.
- **Pan and zoom.**
  - Drag with the mouse, or one finger, to move the map.
  - The mouse wheel, a trackpad pinch or a two-finger pinch zooms, keeping the spot under the pointer (or between the fingers) where it is. A double click zooms in two times there.
  - **+** and **−** zoom about the middle, and the arrow keys or **WASD** move the map a fifth of the screen.
  - The buttons along the bottom do the same on any screen: **−**, **+**, **Me** (centers on you, zoomed all the way in), **Whole map** and **Close**.
  - It never zooms out past the whole map, nor in past 2 screen points for every 4 m (one minimap picture pixel), where the pictures would only blur. The map can't be dragged away: on a side where it's wider than the screen its edge stops at the screen's edge, and where it's narrower it stays centered.
  - Dots, arrows, stars and names stay the same size on the screen at any zoom, so zooming in makes room for names that were left off.
- **Sharper up close.** Zoomed in so that the whole map's picture would be stretched to 2 screen points a pixel or more, and with no more than 9 tiles in view, the map draws the [minimap's tiles](#map-pictures) over that picture. The whole map stays visible underneath while each tile is built.
- Its title at the top center, clear of the buttons, says how to use it: "MAP · Drag to move · Scroll to zoom · Tab to close", or on a touch screen "MAP · Drag to move · Pinch to zoom".

## Map pictures

The minimap and the big map are drawn over pictures of the land, water, roads and the Old Railroad Grade. Their colors are the terrain's own. One picture of the whole map at the minimap's detail would be 7631 × 4939 pixels, about 150 MB. iOS Safari can't hold a canvas over about 16.7 million pixels, so it would come out blank on an iPad. Instead:

- **The minimap draws tiles.** Each tile is 512 pixels (2 km) across at 4 m per pixel, made the first time the minimap needs it. Each also holds a 2-pixel border of its neighbors, so the enlarged tiles blend into each other with no seam, and only its own square is drawn. At most 16 tiles are kept, about 16 MB. When a 17th is needed, the one unused longest is redrawn as the new one.
- **Spread the work across frames.** On a cache miss, draw the overview immediately. Color up to 64 terrain rows per game frame for one tile, checking a 1.5 ms target every four rows. Finish the canvas and its roads in a separate frame. Show only complete tiles. Keep progress on a tile still in view, discard work outside the new view or on a change of palette, and let the big map use the same budget when open.
- **The big map draws one picture of the whole map at 16 m per pixel,** 1908 × 1235 pixels and about 9 MB, made at startup. Each pixel takes the color of the nearest grid point. Road and trail widths shrink to match, so it looks like the old picture shrunk to fit the screen.
- Neither is ever built from a picture of the whole grid, so startup no longer needs about 190 MB for a moment to draw it.

## Units on screen

Everything the player reads is in US units. The game itself still measures in meters and m/s.

- **Speed** in mph, rounded to a whole number. In an aircraft (airplanes, helicopters, the gyrocopter, the hang glider and the sleigh) it is the **airspeed in knots**, "85 kt", and so are its speed warnings. The jet pack, a parachute and free fall stay in mph.
- **Distance** in feet under a tenth of a mile, rounded to 10 ft (for example "330 ft"), and in miles to a tenth beyond (for example "5.3 mi"). This covers directions, objectives and messages.
- **Height** in feet: an airplane's altitude, "above the sea" on foot, and depth under water.
- **Climb and descent** in feet per minute, rounded to 10.
- The minimap's screen-reader label gives your position east and north in feet.
- `tests/unit/units.test.ts` checks the conversions and roundings. The browser tests read the speedometer in mph, and in knots in the Cessna.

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
| Groups (`travel.test.ts`) | The six groups come in order, each listing its places in the table's order: the Mill Valley schools, then Redwood High and College of Marin, under Schools. An empty group is left out, and an unknown place goes around Marin. A big map label is written only where it clears those already written. |
| Search (`search.test.ts`, `travel.test.ts`) | Each word typed must start a word of the text, in any order, ignoring case, apostrophes, accents and punctuation; nothing typed matches everything. Keywords find their places (lighthouse, dinosaurs, horses, glider, Meadow Club, boats, helicopter), a group's name finds its places, and every keyword names a place the groups list. |
| Destinations (`destinations.test.ts`) | On the real map, every Mill Valley school is a place within 180 m of it, along with the Community Center, Mayor's Lookout, the police station, both fire stations (Mill Valley's within 40 m of Chief Ruiz and facing the fire engine, Throckmorton Ridge's within 150 m of the map's Throckmorton Fire Station), Mesozoic Mountain Landing, Fort Baker, Larkspur, Redwood High School, Corte Madera Town Park, College of Marin, Vindicators Viewtower (on its forecourt, facing the entry steps) and Duxbury Point Light, each where it is, on clear, dry ground with a car within 40 m (the glider at Mayor's Lookout). Redwood High has an MD 500 and the park a gyrocopter within 250 m. Every place has a group and a name of its own. |
| Hawk Hill (`start-place.test.ts`) | Hawk Hill is a fast-travel place within 30 m of 37.8836° N, 122.5301° W, on dry ground more than 110 m up, with its MD 500 parked within 60 m and no car. |
| Start choice (`start-place.test.ts`) | A saved start place is found by name; an unknown or unreadable one, or blocked storage, gives downtown. Saving and loading a choice gives it back. |
| Renamed places (`start-place.test.ts`) | A saved start or `?at=` naming the Meadow Club or Hero Headquarters gives Vindicators Viewtower, and *Seaplane base* gives Manzanita Seaplane Base. |
| Start at by address (`start-place.test.ts`) | `?at=Hawk%20Hill`, `?at=hawk-hill` and `?at=HAWK+HILL` all give Hawk Hill over a saved place, and save nothing; an unknown `?at=` gives the saved place, or downtown. |
| Groups in the menu (e2e, `41-menus.spec.ts`) | **Directions** has an option group for each of the six groups, its three other choices first, and paused, the Locations tab has the six headings with their buttons. |
| Icons (`icons.test.ts`) | Every place the groups list has one emoji: the schools 🏫, College of Marin 🎓, Mt. Tam Peak ⛰️, the police station 🚓, the fire stations 🚒, Richardson Bay Airfield ✈️, the seaplane bases 🛩️, every marina ⛵. |
| The picker (e2e, `13-navigation.spec.ts`) | Paused on Travel, the column lists the six groups with their counts. Pressing Marinas brings its heading to the top of the list and lights it; scrolling to the end of the list lights Emergency & bases. Typing *lighthouse* leaves Duxbury Point Light alone, under Around Marin, with the other groups gone; Enter jumps there. Typing a letter on the tab starts a search. A place's signpost sets Directions to it and stays lit. Mt. Tam Peak's row starts with ⛰️ and its button is named just Mt. Tam Peak. |
| Start at (e2e) | Press **Start at**, pick **Hawk Hill** in the picker, then press Play: **Start at** said Hawk Hill, its row was marked, you're on foot within 30 m of the summit, and the browser has remembered Hawk Hill. |
| Start at by address (e2e) | With `?at=hawk-hill`, **Start at** shows Hawk Hill and Play puts you on foot within 30 m of the summit, with nothing remembered. |
| Map tiles (`map-tiles.test.ts`) | A view picks exactly the tiles it overlaps, none past the map's edge. The cache keeps at most 16, lets the one unused longest go first, and hands its canvas to the next tile. No tile or overview is over 16.7 million pixels. All 16 tiles and the overview come to under 30 MB, and the whole map at 4 m per pixel would be over 16.7 million pixels. A road is drawn into every tile its line reaches, and into no others. |
| Minimap picture (e2e, `13-navigation.spec.ts`) | Downtown, the minimap shows the land's colors, not just the water's blue, and no more than 16 tiles are kept. The big map draws the whole map. |
| Straight there (`edge-tags.test.ts`) | The objective's tab is placed before nearer friends' and stays centered on its spot, and a friend in the very same spot has a tab of their own. Behind you with no room under the panel, it lies on the map's bottom edge, clear of the forecast and the place. |
| Straight there in the browser (e2e, `13-navigation.spec.ts`) | Facing the objective from afar, a tab with a star and the distance is over the minimap's top edge; turned to the right of it, on the left side. With a place picked in Directions it has a flag and that place's distance. With the star on the minimap there is none. |
| Heading up (`minimap-turn.test.ts`) | Heading north, east, south or west, the map turns so that way is up, and the **N** sits at the top, left, bottom or right of the rim, inside the edge. A friend straight ahead is ahead on the turned map, whichever way you face. |
| Jump to from a vehicle (`simulation.test.ts`) | Driving, fast travel puts you on foot at the place and leaves the car parked where it was, brakes on. From a plane in flight, the plane flies on empty. In a match, jail or a chase you stay put. |
| Big map title (`touch-layout.test.ts`) | With a keyboard the title reads "MAP · Drag to move · Scroll to zoom · Tab to close"; on a touch screen "MAP · Drag to move · Pinch to zoom". |
| Pan and zoom (`map-view.test.ts`) | Opened, the whole map fits the screen within the margin, centered. Zooming about a point leaves the map spot under it where it was. Zoom stays between the whole map and 2 points per 4 m. Dragging moves the map with the pointer, and can't pull its edge in past the screen's; a side narrower than the screen stays centered. Centering on a spot near the edge stops at the edge. Screen to map and back gives the same point. Tiles are used only zoomed in and with no more than 9 in view. |
| Build progress (`startup.test.ts`) | Progress is the work done against the work done and left, full once none is left, and never goes back when more work turns up. |
| In the browser (e2e) | Choose a place in **Directions**, then play: the sign shows a turn instruction with a distance. **Tab** opens the big map and pauses the game (the simulation clock stands still), and pressing it again closes it and plays on. Esc closes it too. The wheel zooms in, and dragging moves the map; **Whole map** puts it back. On a touch screen ☰ **Map** opens it, paused, and its **Close** button plays on. Facing east, the minimap's **N** is on its left. In the Maluch, **Jump to** another place: you arrive there on foot, and the Maluch stays behind. |
