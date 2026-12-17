# 53 · Vindicators Viewtower (Hero Headquarters)

**Requested 2026-12-08. Status: approved 2026-12-08; phases 1–3 built.** **Vindicators Viewtower**, a 1,750 ft (533.4 m) hero tower on the wooded knoll at the end of the paved Meadow Club Road, beside the Meadow Club near Fairfax. It takes over the **Meadow Club** fast-travel place, and the club's clubhouse buildings stay as they are. This spec covers the **building**: its site, earthworks, model, collision, garage, elevator, decks and launcher. Missions and other gameplay come later, in their own spec.

## References

- [Exterior](../docs/hq-references/exterior.jpg) and an [earlier exterior sketch](../docs/hq-references/exterior-sketch.jpg)
- [Grand lobby](../docs/hq-references/lobby.jpg)
- [Crown, aircraft level and lounge](../docs/hq-references/observation-deck.jpg)
- [The site on the big map](../docs/hq-references/site-map.jpg)

The renderings set the **forms and arrangement**: the shaft's zigzag frame, the collar, the eight legs, the arch, the runway, the two aircraft platforms, the crown, the glass elevator tube, and the lobby and lounge layouts. We build them in the game's low-poly style, with flat-shaded faces and simple materials. We don't model the renderings' fine detail: carved stone joints, individual mullions everywhere, furniture beyond what's listed, or crowds.

The design is our own. The launch platform takes its idea, a hero's tower with a landing pad, from comic-book towers, but it copies no real or fictional building, logo or name.

## Phases

Each phase is committed when it works; the user playtests after all three.

1. **Site and shell.** Map rebuild: the turning circle at the road's end, the driveway, the rerouted track, the cut inside the building's walls, the footings where the layout puts them, and tree clearing. The tower's exterior on the real ground, the raised lobby with its terrace and steps, and the garage below it with its stair, all with collision. The fast-travel place.
2. **Up top.** The elevator (lobby ↔ observation deck), the observation lounge and terrace, the side stairs, and the aircraft level: the runway, the apron with two F-16s and the helipad with two Apaches.
3. **The launcher.** The launch platform as the elevator's middle stop, and the launch.

## Coordinates

These are world meters, as in the rest of the specs: x runs east and z runs **south**. Local positions are relative to the tower's axis **T = (-6115, -7458)**, with +x east, +z south, and y above the **entry plaza, P = 229.25 m**: the lobby's floor and the terrace before its doors. Everything on the tower is measured from there. The forecourt and the garage are 4.4 m lower, level with the paved road's end (224.85 m). The rules live in `src/world/hero-hq-site.ts`, which the map build and the game share.

**The runway's line** runs from T at **bearing 145°**, straight at Mt. Tam's East Peak: the map's summit, 782 m high, is 6.06 km away at 144.7°. Up top, positions are given along that line:

- **along**: positive toward the peak (south-east)
- **across**: positive to the north-east; the elevator and the F-16 apron are on the negative, south-west side

## The site

The building is set into the hill: the ground changes only inside the podium's walls and under the forecourt. The legs, the terrace and the steps stand on the ground as it is. [The placement sketch](../docs/hq-references/placement-sketch.jpg) shows it from the real map (drawn before the track was cut back instead of rerouted).

- **Where.** The paved Meadow Club Road (residential, 6.5 m) leaves Fairfax–Bolinas Road at (-6313, -7443) and ends after about 120 m at (-6195, -7470), local (-80, -12), 224.85 m up on its surface, where the dirt Meadow Club Road carried on east. The clubhouse stands south-west of the road's end, and the course spreads south and south-east. East of the road's end, a wooded knoll rises to 256 m. The podium stands on the knoll's west shoulder, the ground under it climbing 20 m from west to east.
- **The forecourt** is paved in pale stone at the road's own height, local x -80…-55, z -27…+18, from the road's end to the podium's west wall. The ground under it is leveled to just under the paving. You drive straight on from the road, turn round on it, and drive into the garage's door in the podium's west wall. The road stops 1.5 m short of its west edge, at an angle to it, so a paved apron in the forecourt's stone joins them: from the road's full width 13 m back, widening to 14 m at the forecourt's edge. Town traffic keeps off this last stretch of paved road; it only ever led to the doors.
- **The entry terrace and steps.** The terrace before the lobby's doors is level at P (x -66…-55, z -27…-13), on a stone base rising from the forecourt, with a glass parapet. Broad steps climb 4.4 m to it from the forecourt (x -74…-66, z -25…-15), with bollards at their foot so no car can climb them.
- **The podium** (x -55…+20, z -27…+18, its edges on the terrain's 5 m grid) holds the lobby at P over the garage. Inside its outline the ground is cut to 0.5 m under the garage floor. Outside, the hill is kept: on the east and the east half of the north and south sides it buries the walls, and above the roof on the east. The roof overhangs the north, east and south walls by 5 m, over the steep bank between the cut and the hill.
- **The dirt Meadow Club Road** no longer reaches the paved road. Its stretch through the site goes, and it now ends on its bench south of the tower, at local (-11, +37). A reroute round the building was measured and dropped: the knoll's south flank there climbs about 40%, too steep for a track without cutting into the hillside the clubhouse and its outbuilding stand on.
- **Trees** are cleared from the forecourt, the podium and its overhang, the terrace and steps, and 10 m around each footing. Trees under the legs' spans stay.
- **What the build checks.** The forecourt's leveling and the podium's cut may not change the ground under any building (the clubhouse's stay) or any road but the paved road's end and the rerouted track. The build fails if they do. It records the site in the map (`hq`).

## The tower

Heights are above the plaza.

| Height | What |
| --- | --- |
| −4.4 m | The forecourt and the garage floor, level with the paved road's end |
| 0 – 10 m | Grand lobby (double height), in a low stone podium. Its roof slab's top is at 11.4 m |
| 11 – 400 m | The shaft: blue glass inside a pale stone-and-silver frame of angled braces that zigzag up its faces, about 28 m across at the foot and tapering to 22 m |
| 177.8 m | **The collar** (one-third of the height): a faceted silver ring 40 m across. The eight legs spring from it |
| 355.6 m | **The launch platform** (1,167 ft, two-thirds of the height): the elevator's middle stop |
| 400 – 452 m | The shaft splits into two pillars, north-east and south-west of the runway's line, flaring apart into **an open arch** 32 m wide and 12 m high, with the aircraft level running through it |
| 440 m | **The aircraft level**: runway, F-16 apron and helipad |
| 454 m | **The observation deck**: the circular glass crown, 88 m across, with its outdoor terrace |
| 470 m | The crown's shallow domed roof, with a wide overhanging rim |
| 533.4 m | The tip of the spire (1,750 ft): a main spire with two shorter spikes beside it |

- **The legs.** There are exactly eight: four on the north-east side and four on the south-west side, either side of the runway's line, which stays clear between them.
  - Each leg is an open triangular lattice truss (three chords with zigzag bracing, about 7 m deep), in pale silver.
  - **All eight are the same leg**: a short fixed hip piece out of the collar, a femur up to a distinct **knee** (about 90 m out and 55 m above the collar on level ground), and a long lower leg with a slight ankle bend, down to its own **footing**: a truncated concrete pyramid, 125–170 m from the axis.
  - **They stand like a spider on a slope.** Every leg has the same segment lengths; what differs is how it pivots. Each leg turns at the hip and bends at the knee to put its foot on its own ground: a foot on higher ground bends the knee more and lifts it, a foot on lower ground straightens the leg. A footing whose ground is out of reach moves in or out along its bearing until the leg reaches it.
  - Nominal bearings are 20°, 38°, 72° and 90° on the north-east side, and 200°, 218°, 252° and 270° on the south-west, leaving a wide gap round the elevator's tube (bearing 235°): no leg comes within 17° of it, so every truss keeps at least 1 m from the tube. The layout turns each leg up to 15° and moves its footing in or out (125–170 m) to find ground that keeps 8 m from every road, building, the forecourt and the other footings, and 4 m from cart paths. The crowded west (clubhouse, cart paths, Fairfax-Bolinas Road) is placed first. On the measured ground the layout is 20° 165 m, 38° 144 m, 71° 165 m, 90° 167 m, 199° 165 m, 211° 165 m, 254° 165 m, 270° 144 m, with footings from 43 m below the plaza to 1 m above it.
  - Each footing stands on a 10 m square pad, level at the mean of the ground under it, blending into the ground over 8 m.
  - On the measured ground, every bearing window has such a spot. The north-east footings stand on the knoll's wooded north slope. The south-west ones stand on the course's open grass, as in the rendering.
- **Seen from afar.** The exterior is in the always-drawn prop mesh, so the tower shows across the whole map at every quality setting. On Ultra it's in the far view too. It is solid ([collision](#collision-and-floors)).
- **At night,** the lobby and crown glow warm. The shaft's glazing shows lit windows. Red obstruction beacons blink on the spire tip and on the tops of both pillars. The runway has edge lights and lit dashes. The apron is lit, and so is the elevator tube and cabin.

## Floor by floor

### Garage (−4.4 m)

- **Size.** 74 × 19 m (local x -55…+19, z -2…+17), under the lobby's south half, level with the forecourt. Clear height is **3.4 m everywhere** (the lobby slab's underside is at −1.0 m). That's enough for every car-kind vehicle in town, though the bays are marked for cars.
- **The door** is in the podium's west wall, 9 m wide (z +3…+12) and 3.4 m high, straight off the forecourt.
- **Layout.** One **drive aisle** 8 m wide runs east from the door (z +3.5…+11.5). Marked **bays** (2.7 × 5.5 m, painted lines and numbers) line it on both sides, except where the stair stands. At the aisle's east end there's a clear **turnaround**, 21 × 19 m, with no bays, where a car can U-turn in one sweep or a three-point turn.
- **Parked cars.** An SUV and a coupe stand in bays. The rest are free.
- **The stair.** Along the garage's north wall near the door, a straight stair 2.5 m wide (x -50…-42, z -2…+0.5) climbs 4.4 m east into the lobby, through an opening with a railing round it. A bollard at its foot leaves room to walk past but not to drive, and a low wall stands along its open side.

### Grand lobby (0 – 10 m)

Following the [lobby rendering](../docs/hq-references/lobby.jpg).

- **Size.** The podium's inside, 73 × 43 m (x -54…+19, z -26…+17), at P. The shaft's foot, flared and faced in pale stone, rises through the hall's east half, so the hall wraps round it: its open part is the west half, before the doors.
- **Walls and ceiling.** The front façade (west, over the terrace) is glass between stone piers, with **double doors 4 m wide** onto the terrace (z -22…-18). The north and east walls are pale stone. The **south wall is glass** from floor to ceiling for its western 30 m, looking out over the course toward Mt. Tam. The ceiling is **warm wood** 10 m up, with a big ring light over the model.
- **The express elevator** stands outside the shaft's south-west face, at local (-21.7, +15.2). Its glass tube comes down the outside of the shaft into the hall, with bronze-framed doors at floor level on its uphill side, facing back toward the front doors. It's in clear view from the front doors, ahead and to the right, about 50 m away, and nothing taller than waist height stands between them.
- **Mt. Tam model.** A terrain model of Mt. Tamalpais, 7 m across, on a round stone plinth, waist high and edged with a glowing strip, at local (-38, +5). It's in the low-poly look: the East and West Peaks and the ridge.
- **Hero gear displays.** Along the north wall, lit glass cases hold the heroes' suits on stands. A closed door marked TRAINING is reserved at the wall's east end for the [training room](#training-and-mission-rooms).
- **Collision.** You walk in through the doors. Walls, glass, cases, the model's plinth, the shaft's foot, the elevator tube and the stair's railing are solid. The stair opening is in the floor's north-west part.

### Elevator

- **Where.** One external express elevator runs up the outside of the shaft's south-west face. Above the arch's springing, it runs up the outside of the **south-west pillar**, past the F-16 apron's edge, into the crown.
  - Its tube is glass on the outer side, looking south-west over the golf-course valley, and steel-framed toward the tower.
  - The cabin is 3 × 3 m, with a glass front and bronze trim, lit. It's always visible in the tube.
- **Stops.**

  | Stop | Height | Doors open onto |
  | --- | --- | --- |
  | Grand Lobby | 0 m | The lobby, facing the front doors |
  | Launch Platform | 355.6 m | The walkway to the [launch platform](#launch-platform-3556-m) |
  | Observation Deck | 454 m | An enclosed vestibule flush with the lounge floor |

- **The doors.** At each stop the doors are plain to see: a bronze frame on the tube with two glass leaves, a lit strip over them, a lit call button on the jamb, and a lit square on the floor in front, 2.4 m across, where you stand to ride. In the lobby, glass closes the rest of the tube's foot.
- **Riding.** Stand within 2.5 m of the elevator doors and press **E** (the prompt reads **E · Elevator**). A small floor panel appears, listing the three stops with the one you're at greyed out. Pick one with **1**, **2** or **3**, a click, or a tap. E again, or walking away, closes it. The cabin rides there, and you step out standing where you stood on the square, facing out.
  - In phase 2, with only two stops, E rode straight to the other one with no panel.
  - Rides go up or down from any stop to any other. Top speed is 60 m/s, speeding up and slowing down at 15 m/s² (an express), so the lobby ↔ deck trip takes **at most 12 s** (11.6 s).
  - While riding, you see from your own eyes, in first person, looking out through the cabin's glass; a third-person camera squeezed into the tube shook and saw the inside of your head. Esc pauses as usual. E does nothing until the doors open.
- **People only.** Vehicles, horses and carried dinosaurs can't be taken in. Riding cancels a jet pack's thrust, and puts away what you hold. You get in on foot, not flying, falling or swimming.
- **Riding together.** Anyone standing on a stop's lit square when a ride leaves it goes too, if it left at most 1.5 s ago: in multiplayer, your pose carries your ride (from, to, seconds in), and other players on the square join it in step. Riders keep their places in the cabin (up to 1 m off its middle), so friends ride side by side and step out side by side. Riders sharing a ride share one cabin; separate rides each get their own, drawn at their heights in the tube.

### Launch platform (355.6 m)

- **The walkway.** The elevator's middle stop opens the other way from the lobby's and the deck's, onto a level walkway 5 m wide with a glass railing that runs 9 m along the shaft's south-west face to the platform.
- **The platform** is a cantilevered pad 16 m long and 10 m wide, sticking out of the shaft's south side, on an armored wedge.
  - Its launch spot lies 28 m across (south-west) from the runway's line.
  - The launch points at **bearing 152°**, out over the golf-course valley toward Mt. Tam, 7° to the right of the runway and 84 m below it.
  - It's armored: dark-gray plates with **illuminated edges** (a cool white light strip that glows at night). A low armored rim (0.6 m) runs all the way round it but where the walkway joins, so nobody walks off the tip.
- **The launch spot.** A marked 2 m circle (a lit ring and a chevron pointing along the launch) sits 3 m from the tip. **One launch button** stands on a short pillar beside it, lit, at hand height.
- **Launching.** Standing on the spot (within 1.2 m of its middle), any character can press **E** (the prompt reads **E · Launch**): a human or any hero, with or without a jet pack or other gear. You're flung out along 152°, clear of the rim. See [the launch](#the-launch).

### Observation deck (454 m)

Following the lower half of the [crown rendering](../docs/hq-references/observation-deck.jpg).

- **The vestibule.** The elevator's tube rises through the crown's floor into a stone core in the lounge, 7 × 10 m and 12 m tall (runway frame across −30…−23, along −7…+3). Its doors open into an enclosed vestibule in front of them, flush with the lounge floor, with a doorway 2.5 m wide in the core's inner face into the lounge.
- **The lounge** is circular, 74 m across inside, with panoramic glazing all around.
  - Subtle **web-like braces** cross the glass: slim steel struts leaning in alternate directions, so they meet in V's around the ring.
  - A wood ceiling rises in radial slats to the middle, with a ring light.
  - Leather benches face the glass, and potted trees stand in round metal planters.
  - The floor is gray stone.
- **The terrace.** Four glass doors (one panel of the 32 round the lounge each, about 7 m wide, framed in bronze) open onto an outdoor terrace 6 m wide running all the way around the crown, under the roof's overhanging rim. It's **guarded** by a 1.3 m glass parapet with a steel top rail: you can't walk or fall off it, but you can jump or fly over it. The glass between the doors stops you too.
- **The side stairs.** The runway passes between the two pillars, so the only way from one side of it to the other is over it, through the crown. So the side stair is a pair: a glass stair tower against each pillar's back (north-west) face, 4.4 m across and 10 m long (runway frame across ±18…±22.4, along −21…−11), clear of the elevator's tube. Its top opens into the lounge's floor, walled round 3 m high, with a way in at its inner lane's pillar end. Inside, four flights of 3.5 m in two 2 m lanes, 6 m long (about 30°), turn at 2 m landings at each end, down 14 m to the aircraft level:
  - **South-west stair** → out of its foot's outer wall straight onto the F-16 apron.
  - **North-east stair** → out of its foot onto a 2 m walkway with a railing, onto the helipad.
  - **Seeing the way.** The towers' glass has silver mullions every 2.5 m and a rail at each landing, so it reads as a wall. The doorway at each foot is open (no glass in it) in a bronze frame with a lit strip over it. The crown's underside and the lounge's floor are both cut open over each stairwell, lined with stone through the slab, so climbing you see the lounge's ceiling ahead rather than a solid lid.

  You reach either aircraft platform from the lounge without setting foot on the runway.

### Aircraft level (440 m)

The level sits directly below the observation deck, as in the renderings: the runway goes through the arch, the F-16 apron is on one side (the elevator's) and the Apache helipad is on the opposite side.

- **The runway** runs along the runway's line at **bearing 145°**, toward Mt. Tam and down over the golf-course valley. It's 24 m wide (across -12…+12).
  - It **starts** at along -70, north-west of the arch: the uphill start. It's **level** from there, through the open arch, to along +70.
  - From there it **slopes down** at 8° for 70 m, ending in open air at along +140, 9.8 m lower.
  - It's marked like a runway: edge lines, a dashed center line, threshold bars and a painted runway number "15" (its heading, 145°, rounded up).
  - Low 0.5 m curbs run along its edges, which stop rolling wheels but sit under the wings. They open only where the apron joins.
  - Nothing is parked on it.
  - The deck is part of the tower. Angled stone-clad braces run under it, in the vertical plane along the runway's line, down to the shaft at about 300 m.
- **The F-16 apron** is a flat parking apron cantilevered off the **south-west** pillar, beside the runway's start: 50 × 65 m (across -62…-12, along -75…-10), at exactly the runway's height.
  - Two **F-16s** stand in **two marked bays** (yellow bay outlines, nose-wheel marks and a lead-in line).
  - Each bay's lead-in line joins the runway's start on the level, so you taxi out of the bay, turn onto the runway, line up and go.
  - The F-16s stand fully off the runway.
  - A 1.3 m parapet runs around the apron's open edges.
- **The helipad** is a separate, level pad on the **opposite (north-east)** side of the arch, cantilevered off the north-east pillar: 48 × 60 m (across +24…+72, along -30…+30), with a 1.3 m parapet all around, open only where the north-east stair's walkway joins it.
  - **Two Apaches** stand on two marked circles (20 m across, with an "H") at across +58, along ±15.
  - Each rotor's disc is at least 25 m from the runway's edge and 10 m from the tower, and 5 m clear of the crown's rim overhead (its roof reaches 47 m from the axis), so it can lift straight off. (Nearer in, a rotor climbing off the pad struck the crown's floor slab.)
- **Boarding.** The aircraft are the game's own F-16 and Apache ([spec 39](39-military-vehicles.md)), boarded with E as anywhere else. Getting out on a deck puts you on the deck, using the usual door and exit rules.
- **Pedestrian routes stay off the runway.**
  - Vestibule → lounge → south-west stair → apron (F-16 bays).
  - Vestibule → lounge → north-east stair → helipad.

  No walking route crosses the runway's surface.

## The launch

- **Hands-off flight.** The launch fires you out along **152°** at 115 m/s, 30° up. You fly a streamlined arc: gravity with light drag (0.0004 per m of speed), without free fall's horizontal braking. It tops out about 145 m over the platform.
- **The parachute.** Anyone who can't fly or glide is launched wearing one (the message says so: **Parachute on · E to open it**), and can open it with **E** any time after the launch. If you don't, it **opens by itself** as the arc turns over and you're falling at 25 m/s, about 640 m out and 600 m above the ground; or sooner, if you come down within 150 m of the ground. (Opening it only 150 m up, at the arc's 80 m/s, didn't leave it time to fill: you hit the ground hard.)
- **The landing meadow.** The canopy flies **itself**, hands-off, to a landing meadow **1.66 km (about a mile) out** along the valley: a gentle patch (slopes under 15%, 30 m round) at bearing 142°. It heads for it crabbing against the wind, circles down over it while still high, and lands into the wind. Steer (the stick or WASD) and it's yours from then on. In calm and moderate wind it lands within 30 m of the meadow's middle; in a storm stronger than the canopy's 10 m/s, the wind carries you short and you land wherever it takes you, still under a full canopy.
- **Why this valley.** A mile out, the only gentle, dry ground near the tower lies down the golf-course valley. The other headings a mile out end on steep slopes (30–100%) or in the drowned valleys' water.
- **Flying heroes take over.** At any moment in the arc:
  - **Steelsuit** presses **Space** to fly, as after a jump.
  - The **Brooding Benevolent Billionaire** presses **Space** to open his glide.
  - A worn **jet pack** fires on **Space** as usual.

  Taking over ends the launch arc. If they don't, they get the self-opening parachute like a human. Heroes who can't fly (Wolfclaw, Eyeblast, Webshot, Mr. Hangreen) are launched wearing the parachute.
- **Clear of the building.** The arc keeps at least 25 m from every part of the tower, the legs, the runway and its braces, the apron and the helipad. It starts 28 m across from the runway's line and 84 m below it, and veers 7° further away; the closest it comes is the runway ramp's edge, 24 m across and 24 m up (34 m away).
- **Multiplayer.** Others see you fly the arc and your canopy, as with any skydiver.

## Collision and floors

- **Floors.** A new layer of walkable surfaces: level or sloped rectangles (forecourt, lobby, garage, terrace, entry steps, garage stair, podium roof, walkway, platform, lounge, terrace ring, apron, runway with its ramp, helipad, stairs). `MillValley.ground` takes the highest surface at or below your height + 0.5 m, as it does for bridge decks and docks. So a car in the garage drives on the garage floor while the lobby is above it, and an F-16 rolls on the runway 440 m up.
- **Flights of steps** (the entry steps, the garage stair, and the side stairs up top) are solid down to their foot, as the ground is: anything sunk into one stands on it. Under each, a solid step every meter is level with the flight where it starts, so you walk up over them but a car meets them as a wall instead of riding up the slope. The garage and entry steps use stacked horizontal collision layers. A car caught on a lower riser is pushed out of the flight without hitting the hidden side of the next step.
- **Solids.** The core, shaft, pillars, walls, columns, cases, parapets, curbs, the lounge's glass (round, open at its doors), the stair towers, legs (as chains of short boxes) and footings are solid for people, vehicles, animals, rag dolls and aircraft, each over its own height range.
- **Ceilings.** The undersides of the garage ceiling, lobby ceiling, decks and crown stop the third-person camera, which pulls in under them instead of looking through. They also stop Steelsuit flying and a jet pack climbing up into them (`MillValley.ceiling`): a hero flying up into the runway's underside stops with his head under it. You're never shoved sideways out of a slab. A deck is solid through its 2.5 m slab, so a wheel or hull that dips into it stands on it.
- **Asking from the sky.** The game asks `ground(x, z, 10 km)` for "the surface" when it places things (cars, people, trees, fast travel). From that high (4 km or more over the plaza), the floors up the tower don't count, so the forecourt under the apron is still the forecourt.
- **The legs** are solid along their trusses (a chain of upright posts every 3 m, as deep as the truss), and each footing's plinth from below the ground to where its leg lands. Each plinth reaches down below the lowest ground under its 14 m square, so on a slope the hill rises into it rather than a corner floating.
- **Aircraft.** Flying into the tower, a leg or a deck crashes you, as into a building. The town's air traffic keeps well clear: its loops pass more than 3 km from the tower.

## Fast travel

- **Meadow Club** becomes **Vindicators Viewtower**, listed under **Emergency & bases** ([spec 13](13-navigation.md#places)), and on the big map's label. Its working name, Hero Headquarters, stays in the code (`heroHQ…`).
- You arrive on the forecourt facing the entry steps, with a car waiting beside you.
- Anything that still names an old name (a saved start point or `?at=` naming the Meadow Club or Hero Headquarters) goes to the new one.

## Training and mission rooms

**Proposal: not in the first pass.** They belong with the gameplay scenarios that will use them. The shell reserves them so they slot in later without rework:

- **Training room**: a closed door marked TRAINING in the lobby's seating nook, with a 30 × 20 m space left under the knoll behind the podium's east wall.
- **Mission room**: a closed door marked MISSIONS off the lounge, with a slice of the crown's core behind it.

## Activities

Nothing to do was added in phases 1–2, apart from exploring. With the launcher (phase 3), the Activities tab has a row under its places section, **Launch off Vindicators Viewtower**, whose button takes you to the forecourt ([rule 7](46-activities-tab.md#keeping-it-current)).

## Budgets

- The exterior is at most **14,000 triangles** in at most 3 draw calls. Interiors (lobby, garage, lounge, stairs) are at most 10,000 triangles, drawn only within 300 m of the podium or the crown.
- Building it adds **at most 4 MB** to the iPad's footprint ([memory](../docs/development.md)) and **at most 0.3 ms** to a High-quality frame with the tower in view.

## Acceptance checks

| Check | Pass when |
| --- | --- |
| Map (`hero-hq-site.test.ts`, build) | The map records `hq`. On the terrain grid, the ground under the forecourt is within 0.15 m under its paving, and inside the podium at least 0.5 m under the garage floor. No track comes within 3 m of the forecourt or podium, and the dirt track ends within 6 m of its new end. No building (the clubhouse's included) stands within 3 m of the forecourt or podium, and every footing keeps 8 m from roads and buildings and 4 m from paths. No scanned tree stands on the forecourt, podium, terrace or steps, or within 10 m of a footing. |
| Heights (`hero-hq.test.ts`) | Plaza to spire tip is 533.4 m ± 0.1. The collar's middle is 177.8 m ± 1 and the launch platform's floor 355.6 m ± 0.1 above the plaza. The aircraft level is below the observation deck, and the deck is below the crown's roof. The runway's line is within 1° of the bearing to the East Peak's summit. |
| Legs | Exactly 8: 4 north-east and 4 south-west of the runway's line, all with the same segment lengths (to 1 cm), bending more at the knee the higher their footing stands. Each has a knee higher than the collar, and each footing is 125–170 m from the axis, at least 8 m from every road, building, the forecourt and the other footings, and 4 m from cart paths. |
| Garage (`hero-hq-site.test.ts`) | The forecourt, the garage floor and the paved road's end are level with each other (± 0.05 m). The garage has at least 20 marked bays, a drive aisle at least 8 m wide and a clear turnaround at least 18 m across; 3.4 m of clearance everywhere in it. |
| Driving in and out (sim) | From the paved road's end, a hatchback, the SUV, the sport car and the Humvee each drive onto the forecourt, through the door, along the aisle, U-turn in the turnaround and drive back out onto the road. Nothing stops them short. A car driven at a wall or the stair is stopped, and none can climb the entry steps. |
| Walking (sim) | From a car parked in a bay, the walker reaches the stair, climbs to the lobby (ending at P ± 0.05), and walks to within 2.5 m of the elevator doors. From the forecourt, the walker climbs the steps and walks in through the front doors. A straight line from the front doors' middle to the elevator doors at eye height meets nothing solid. |
| Elevator (sim, `hero-hq-up-top.test.ts`) | Within 2.5 m of the lobby's doors, E offers the Observation Deck; the ride arrives within 12 s, standing in the vestibule at the lounge's floor height, and partway up you're in the tube with nothing to do on E. E on the deck → Grand Lobby comes back. Away from the doors it isn't offered. Phase 3: E opens the floor panel instead; **Launch Platform** can be picked from the lobby (going up) and from the deck (going down), and arrives on the walkway at 355.6 m. The stop you're at can't be picked. E again, or walking off, closes the panel. |
| Deck and aircraft level (sim) | From the vestibule, the walker crosses the lounge, goes out onto the terrace and can't walk off it, and can't walk out through the glass between the doors. It takes the south-west stair down to the apron and reaches both F-16s, then goes back up and takes the north-east stair down to the helipad and reaches both Apaches. It never stands on the runway's surface. The vestibule floor and the lounge floor are level with each other (± 0.02 m). |
| Runway (sim) | Both F-16 bays are at the runway's height (± 0.02 m) and joined to its start. Nothing is parked on the runway. An F-16 on the runway's start, at full throttle with afterburner and pulled up past the ramp's end, leaves the runway and is climbing above stall speed before dropping 120 m below the deck, without crashing or rolling off the runway's sides. Each Apache spools up and lifts straight off its pad, more than 20 m up within 15 m of it, without crashing. The F-16s and Apaches are in the game's fleet. Asked from the sky, the ground under the apron is the forecourt's, not the deck's. Both board with E as anywhere else. |
| Launch (sim, `hero-hq-launch.test.ts`) | A hands-off **human** launched from the spot lands **1.45–1.75 km** horizontally from it, mostly along the launch's heading, on the meadow (within 30 m of its middle), on dry ground with a slope under 25%, under the canopy (the last 10 m take over 1.5 s): not knocked out, health unchanged. The parachute opens by itself at 25 ± 1 m/s of sink, more than 150 m up. Steering the canopy ends its self-flying. A launched **Wolfclaw** is offered **E · Open the parachute**, and E opens it. A **Steelsuit** launch followed by Space flies; the **Billionaire**'s Space glides. The arc keeps at least 25 m from the tower, the legs and the decks. A plane flown into a leg crashes; walking into a footing stops you. |
| Riding together (sim, `hero-hq-launch.test.ts`) | Standing on the lobby's square 0.8 m off its middle, another rider's ride to the deck leaving 0.3 s ago takes you along, 0.5–1.1 m off the cabin's middle, and you step out 0.8 m off the deck's stand spot. Off the square, at another stop, or 3 s after it left, it doesn't. Your ride shows in your pose (`lf`), and a pose's ride that doesn't look like one is dropped. |
| Footings (`hero-hq-site.test.ts`) | Every footing's bottom is at or below the ground across its 14 m square, and its top is 5 m over the leg's foot. |
| Town traffic (`hero-hq-site.test.ts`) | Town cars keep off the paved Meadow Club Road, the one road dead-ending at the forecourt (they drove up only to turn round at the doors, and honked at anyone in their way), and off no other road near it. |
| Collision (sim) | A car driving at the core, a column or a garage wall is stopped. The camera behind a car in the garage stays under the ceiling. Steelsuit flying up under the apron stops with his head under its slab. A plane flown into the shaft crashes. |
| Budgets (`models.test.ts`) | The triangle and draw-call budgets above. |
| In the browser (e2e, `53-hero-headquarters.spec.ts`) | Fast-travel to **Vindicators Viewtower**: you're on the forecourt facing the steps. Drive the waiting car into the garage, park in a bay, get out, climb the stair into the lobby, ride to the Observation Deck and back, ride to the Launch Platform, and launch: you land about a mile away, conscious, under the canopy. Fast-travel back, drive out of the garage onto Meadow Club Road. Screenshots, on Ultra, beside each rendering's angle: the tower from the road, the lobby from the doors, the garage, the lounge, and the crown with the aircraft level. |

## Decisions (2026-12-08)

- The runway points at Mt. Tam's East Peak (bearing 145°).
- The clubhouse buildings stay.
- The renderings guide forms and layout only; the models stay low-poly.
- All eight legs are the same leg, pivoting at hip and knee to reach their own ground, for a spider's look.
- Built into the hill: the ground changes only inside the building, under the forecourt and along the track. The lobby is 4.4 m over a garage at the road's level, so you drive straight in.
- The training and mission rooms wait for the gameplay that uses them (doors reserved).
- All three phases are built in one go, committed after each.
