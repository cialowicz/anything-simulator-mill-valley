# Rescues

**Status** — Approved (2026-12-09): no finale. Building in four phases. Built (2026-12-09): all four phases. Every hero has three rescues, and the rewards are in.

Rescue missions from [Vindicators Viewtower](53-hero-headquarters.md), for heroes only. Become a hero ([superheroes](37-superheroes.md)), go up to the tower's **Mission Room** and check in with **Ops Chief Nova**. She hands you an emergency that needs *your* powers. Each hero has **three rescues**, eighteen in all, and each is built around what that hero does best: Steelsuit flies sailors out of the bay, Mr. Hangreen lifts cars off people, Webshot webs a runaway truck to a stop.

Rescues are kind to the people in them. Nobody is hurt on screen, and a rescue that goes wrong ends with someone else stepping in ("The harbor patrol picked her up"), as the [ambulance job](42-jobs.md#ambulance) does.

## Phases

Each phase ends with a commit.

| Phase | What |
| --- | --- |
| 1 | [The Mission Room](#the-mission-room), [Nova and the Rescue Board](#nova-and-the-rescue-board), [the rescue launch](#the-rescue-launch), [what every rescue shares](#every-rescue), saving and the Activities tab. The first rescue for **Steelsuit** (Capsized in the Bay) and **Mr. Hangreen** (Earthquake at Tam High). |
| 2 | The first rescue for the other four: Runaway Truck, Pile-up in the Smoke, Rockslide on the Grade, Fire on the Roof. Every hero has one. |
| 3 | Every hero's second rescue. |
| 4 | Every hero's third rescue, and [the rewards](#rewards). |

Until a hero's rescues are built, Nova tells him "All quiet for you right now. Check back soon."

## The Mission Room

- **Where:** behind the MISSIONS door off the [observation lounge](53-hero-headquarters.md#observation-deck-454-m), in the slice of the crown's core the tower set aside for it.
- **Heroes only:**
  - The door slides open for a hero walking up to it.
  - For a Human it stays shut and solid, and the prompt reads **Heroes only · Suit up at the Suit Station, or pick a hero in the menu**.
  - From inside, it opens for anyone, so nobody gets shut in.
- **Look:** a dim room lit cool blue, in the lounge's wood and stone, low-poly.
  - **The map table:** a round table in the middle with a glowing map of Marin on its top. A light marks each rescue's place: white if it's not won yet, otherwise the color of your best medal there. A rescue under way blinks red.
  - **The Rescue Board:** a screen across one wall, showing the board below.
  - **The trophy wall** fills with medals in phase 4 ([rewards](#rewards)).

## Nova and the Rescue Board

- **Ops Chief Nova** stands at the map table: an original character in a dark blue uniform with a headset. She has a blue **?** over her while your hero has a rescue he hasn't won gold in. During a rescue she's the voice on the radio.
- **E · Talk to Ops Chief Nova.** She hands you your hero's next emergency:
  - the first of his three you haven't won;
  - once all three are won, the one with your lowest medal;
  - with gold in all three, the one after the last you played, in turn.
- **She briefs you** in two or three lines: what's happened, and the fastest way there ("Launcher's two floors down. Or grab an Apache off the helipad."). Then you can **Go** (the rescue starts and the clock runs) or **Not now**.
- **Go sends you on your way.** Nova radios where to go next, for 6 s: "Nova: Take the elevator to 2 · Launch Platform and launch from there. Go, go!" (or, for one you drive to, "…down to 1 · Grand Lobby, then grab a car in the garage. Go!").
- **The Rescue Board** lists all eighteen rescues under their heroes, with where each is and your best medal and time.
  - Each hero has a card. Your own hero's comes first, outlined in gold, and its rescues can be picked there to replay one in particular, with a small **Go** (or **Again**) beside each.
  - Each other hero's card says once who its rescues need ("Needs Webshot").
  - A best medal and time sit at the right of its rescue's row.
  - The board stands alone: the pause menu behind it is hidden while it's open.

## The rescue launch

The [launch platform](53-hero-headquarters.md#launch-platform-3556-m) is the fastest way to any rescue.

- **During a rescue,** the objective's first steps walk you out of the tower:
  - On foot at any of the elevator's stops, within 70 m of the tower's axis, it points to the elevator's doors: "*the rescue's name* · elevator to 2 · Launch Platform · *time left*".
  - Riding the elevator, it says the same and points to the launcher.
  - On the launch platform, it points to the launcher: "*the rescue's name* · to the launcher · E · Launch".
  - For a rescue you drive to, it points you down to 1 · Grand Lobby instead, and leaves you to the garage from there.
  - Anywhere else (off the tower, on the aircraft level, launched or flying), it points to the scene as before.
- **The elevator's floor panel** marks **2 Launch Platform · rescue launch** in a brighter orange while a launch rescue is on, and the launch button reads **E · Launch to *the rescue's name***.
- **The launcher aims for you.** It computes an arc to a **drop point** above the rescue's **landing spot**: open, dry ground close to the scene, at least 40 m from anyone in it.
  - **The arc:**
    - It leaves along the platform's heading, as every launch does, so it stays clear of the tower ([the launch](53-hero-headquarters.md#the-launch)).
    - It curves from the start onto the scene's bearing: a smooth curve that leaves along the heading and arrives along the scene's.
    - It climbs about a fifth of the distance (300 m at least), then comes down slowing.
  - **Timing:** the flight takes 20 s plus 2 s for each km. Downtown Mill Valley (9.5 km) takes about 40 s, Sausalito (17 km) about a minute.
  - **The drop point** is 300 m above the landing spot and 80 m short of it. You reach it at 30 m/s, heading down at 40°. From there you're on your own.
- **Coming down, by hero:**
  - **Steelsuit** flies (**Space**), as after a jump. He can take over at any point in the arc, and at the drop point he's hovering, ready.
  - **The Brooding Benevolent Billionaire** glides (**Space**). He can also take over at any point in the arc, and at the drop point he's gliding.
  - **Mr. Hangreen** is too big for a parachute. He rides the arc to the end and comes down in his biggest stomp: a shockwave out to 10 m, sized as his diving ground pound. A launch landing never hurts him.
  - **Webshot, Wolfclaw and Eyeblast** are launched wearing a parachute.
    - **It doesn't open by itself.** **E** opens it any time after the launch. At the drop point the prompt flashes **E · Open the parachute** and Nova calls "Pull your chute!"
    - Once it's open, it flies itself toward the landing spot until you steer ([steerable canopy](54-steerable-canopy.md)).
    - Leave it closed and you land as anyone falling that far would: knocked out cold. You get up where you landed a few seconds later, and the rescue goes on with the clock running.
- **Other ways there:**
  - The **Apaches** on the helipad and the **F-16s** on the apron are yours to take, as they always are.
  - Steelsuit and the Billionaire can fly or glide straight off the observation deck.
  - The elevator goes down to the garage, for driving.
  - The objective points to the scene whichever way you go.
- **Trees Down on Bolinas Road** is the one exception: it's just down the road, so the button keeps its usual launch, and Nova sends you to the garage for a car.
- **A launch with no rescue under way** is unchanged: it heads for the landing meadow a mile out, and a human's parachute still opens by itself.

## Every rescue

- **Like a job** ([jobs](42-jobs.md)): one runs at a time; its objective takes the HUD, the beacon and the minimap star; **X** quits it.
- **The clock** starts when you say Go, and has two parts:
  - **Getting there:** the straight-line distance from the Mission Room ÷ 15 m/s, plus 60 s. You're there once within 400 m of the scene. The launcher and aircraft leave lots of it over; driving leaves enough. Not there in time, and someone else steps in, with no medal.
  - **The rescue itself:** a set time for each rescue (below), starting when you arrive. Medals go by this clock only, so the trip there never costs one.
- **Medals:**
  - Everyone saved, with half the time or more left: **gold**.
  - Everyone saved, with a quarter or more left: **silver**.
  - Everyone saved with less left, or at least half saved before the time is up: **bronze**.
  - Fewer than half saved: no medal. Nova says who stepped in and offers it again.
  - A few rescues lose a medal for a slip, such as a car thrown into someone you just freed. Each says so below.
- **Stay in the suit:** changing hero during a rescue ends it ("We need Webshot out there!").
- **Afterward:** Nova radios her thanks and the medal, and the scene clears once you're 200 m away. The next one is from Nova again.
- **The ambulance** waiting at a scene is a white van with a red stripe and light bar.
- **The people** are the town's usual low-poly people, dressed for the scene (hikers, sailors in life jackets, drivers). They wave and call for help until they're saved, then thank you and walk (or are driven) off.

## The rescues

Each rescue lists where it is, its rescue time and what's new in it. Places are on the real map; distances are from the tower.

### Steelsuit — flying and carrying

New for him: **carrying.** Hovering within 2.5 m of someone in a rescue, **E · Pick up** takes them in his arms. Carrying, he can't boost (he cruises at 14 m/s) and can't use his blasters or missiles. Landed, **E · Set down** puts them on their feet.

1. **Capsized in the Bay** (Richardson Bay, 300 m out from the Sausalito Yacht Club's dock, 17 km). A sloop has gone over on its side, and three sailors in life jackets wave from the water beside it. Carry each to the dock (set down within 8 m of it, or 25 m of the ambulance at its shore end), and they walk to the medics. Each sailor's cold meter runs out after 180 s in the water; then the harbor patrol picks them up (Nova says so), and they count as not saved. The landing spot is the dock's shore end. *Rescue time 180 s.*
2. **Stuck on the Canopy Line** (Muir Woods, [spec 55](55-muir-woods.md)). A zip line's brake has jammed, and four riders hang stuck along the line that runs highest over the ground (40 m and more where they hang). Hover beside each among the trunks, unclip them (**E · Pick up**, within 2.5 m) and fly them to a deck at either end of the line; standing on it, **E · Set down**. The line sags 2 m lower in its middle every 30 s, toward the creek, so the last riders are the hardest to reach. Dropping one, the rangers' ropes catch them, as not saved. *Rescue time 150 s.*
3. **Adrift off Duxbury Reef** (Duxbury Point, below the lighthouse). A tour yacht's engines have quit in the fog (the fog at 0.6 of Lost in the Fog's), and it's drifting at 0.8 m/s onto the reef, a line of rocks running 180–620 m out from the lighthouse, with its ten passengers waving on deck. It starts 80 m off the reef, on its open-sea side, so it touches in about 85 s.
   - **Pushing:** flying against its hull (within 1.5 m of its side, no higher than 3 m over its deck) and into it, Steelsuit pushes it the way he flies, at up to 3 m/s. It swings round to follow the push. Let go and it drifts back onto its course. He can't fly through it.
   - **Clear:** 200 m from the reef, all ten are safe. Medal by the time left. Touching the reef (within 12 m), the lifeboat takes them off, and no medal.
   - The landing spot is the shore nearest the yacht. *Rescue time 120 s.*

### Mr. Hangreen — lifting and smashing

1. **Earthquake at Tam High** (Tamalpais High School, 12 km). A small earthquake has shaken the open, level ground east of the school, where cars were parked. Four cars have slid onto people, each pinning someone who calls for help.
   - His **throw** (**3**) lifts a car, which frees the person under it (as does the car being moved 1.5 m). They walk to the school's front steps.
   - A click at the ground within 6 m sets the car down gently. A car thrown into someone freed knocks them over and costs a medal.
   - Every 40 s an aftershock shakes the ground (and the camera) for 2 s.
   - *Rescue time 120 s.*
2. **Bus on the Brink** (Panoramic Highway, on a bend 4 km from its Stinson end, where the ground drops 10 m or more beside the road). A school bus has skidded off the road and hangs nose-out 5 m over the edge, tipped down, its back wheels still on the road.
   - **E · Grab the bumper** takes hold, within 3 m of its back bumper. Walking backward drags it up at 0.5 m/s at most; holding on, he can't walk away from it any faster. **E · Let go** lets go.
   - Let go and it slides back out toward the edge. Its tip meter fills while it's over the edge and he isn't holding it (faster the further out), and empties while he is.
   - Once all its wheels are on the road (its nose 1 m inside the edge), the eight kids climb out and cheer.
   - If the tip meter fills, a tow truck's winch catches it instead, and no medal.
   - *Rescue time 90 s.*
3. **Trees Down on Bolinas Road** (Fairfax-Bolinas Road, 700 m down it from the tower toward Fairfax). After a storm, five big trees (16 m trunks) lie across the road 35 m apart, and an ambulance with a patient waits behind them.
   - **Smash** (**1**) breaks a tree in two; nothing else does. Each half can be picked up and **thrown** (**3**); it's off the road once it lands 6 m or more from the road's middle. A tree is cleared when both halves are.
   - The ambulance rolls up to 12 m short of the next tree still down, and once all five are clear, it drives on past them (the rescue's over 10 m past the first).
   - **It's just down the road, so there's no launch to it.** Nova says to take a car from the garage, and the launch button does its usual launch. Each tree cleared counts as one person.
   - *Rescue time 150 s.*

### Webshot — webbing and swinging

1. **Runaway Truck** (Summit Avenue, the steepest road down into Mill Valley, from 950 m above the junction at its foot). A delivery truck's brakes fail as you arrive; the drop point is 90 m above it. Horn blaring, it rolls down, speeding up to 25 m/s and weaving across the road.
   - **The truck** follows the road on its own (it isn't a physics car): the slope pulls it on, held to what each bend allows, never under 5 m/s.
   - **Stopping it:** each web that hits it catches and drags, taking off a quarter of its speed. Four webs at least 1 s apart stop it; a second web within 1 s of the last doesn't count.
   - **Keeping up:** swing, or drive the Webcar.
   - **Reaching the foot:** it swerves into the runaway lane's gravel, and the rescue isn't won.
   - **Medals:** by how far from the junction you stop it. The first third of the road earns gold, the second silver, the last bronze.
   - *Rescue time 150 s.*
2. **Crane Collapse** (an open lot on Magnolia Avenue by Larkspur's City Hall). A 36 m tower crane's cable has snapped, and its load of steel beams is slipping off one at a time over the sidewalk.
   - **Catching beams:** a web that hits a falling beam sticks it where it is, held up by the web to the jib.
   - **The beams:** eight fall, the first 3 s after you arrive and then 3–5 s apart, each from a different spot along the jib. Each takes 2.5 s to come down.
   - **A beam you miss** crashes onto the sidewalk. People dive clear, but it costs a medal.
   - **Medals:** gold catching all eight, silver missing one, bronze missing two or three.
   - *Rescue time 60 s, then the crane's crew makes it safe.*
3. **Loose Horses** (the stable at Horse Hill, [spec 44](44-horses.md)). The paddock fence has broken, and six horses wander from beyond the stable yard toward Lomita Drive, below it, each on a way clear of the barns. The first reaches the road 55 s after you arrive, the rest every 15 s after.
   - **Horses:** a web on a horse ties it in a soft cocoon, and it's saved. After 6 s the stable hand leads it home to the yard.
   - **Lost:** one that reaches the road is caught by a deputy's trailer, as not saved.
   - *Rescue time 150 s.*

### Wolfclaw — clawing and healing

His edge in all three: fire, cold and water hurt everyone, and he heals 25 a second through it.

1. **Pile-up in the Smoke** (Shoreline Highway near Tam Junction, 10 km). A brush fire beside the road has caused a pile-up. Three crumpled cars sit in the smoke, each with a driver trapped behind a jammed door.
   - **Fire:** low-poly flames in patches 3 m across. Standing in one hurts 8 a second.
   - **Doors:** two slashes on a car tear its jammed door off (slashes within 0.2 s count as one swing). The driver climbs out and runs to the ambulance up the road. His claws don't damage the scene's cars.
   - **Spreading:** the fire spreads to a new patch every 20 s, toward the cars. A car with fire within 5 m of it for 15 s gets too hot to reach, and the fire crew takes its driver out, as not saved.
   - *Rescue time 120 s.*
2. **Fire at Redwood High** (Redwood High School, Larkspur: the flat-roofed gym at the campus's south-east corner). The gym has caught fire after practice, and four students are shut in behind jammed red fire doors along its long east side.
   - **Doors:** two slashes tear a door open (slashes within 0.2 s count as one swing), and its student runs out to the playing field.
   - **The fire:** it moves along the gym's roof from one end, past a door every 25 s. A student still inside when the fire reaches their door is brought out by the firefighters, as not saved. Standing at a burning door hurts 8 a second.
   - *Rescue time 100 s.*
3. **Tangled at the Marina** (Schoonmaker Point Marina, Sausalito, 17 km). A torn fishing net has drifted in among the docks, and five sea lions are tangled in it: three along the dock, and two in the water off its end.
   - **Freeing them:** three slashes cut a sea lion free (slashes within 0.2 s count as one swing). It barks and slides off into the bay.
   - **In the water:** he swims to the two in the water and slashes there.
   - **The tide** comes in through the rescue, pulling the net tighter: one more slash each every 40 s. A sea lion still tangled when time runs out is freed by the marine rescue team, as not saved.
   - *Rescue time 120 s.*

### Eyeblast — beam work and careful aim

His beam knocks over anyone it touches, as always. In his rescues, each person it hits costs a medal.

1. **Rockslide on the Grade** (the Old Railroad Grade, Mt. Tam's south side). A rockslide has cut off four hikers. Boulders block the trail on both sides of them, and two more teeter on the slope above.
   - **Boulders:** each has 120 points, about 1.5 s of beam (the blaster and a smash work too), then it bursts into rubble.
   - **Hikers in the way:** a hiker the beam touches is knocked down for 3 s. The first time costs a medal; again doesn't cost more.
   - **Teetering boulders:** they roll down onto the trail at 45 s and 75 s if left standing, blocking it again. Bursting them first, up on the slope, keeps the trail clear.
   - **Leading them out:** once the way is clear, the hikers follow you down to the trailhead, 200 m below, in a line, while you're within 15 m of them. A boulder still on the trail below them stops them.
   - **Time up:** the rangers' truck comes for any left, as not saved.
   - *Rescue time 150 s.*
2. **Lost in the Fog** (the ridge 110 m west-southwest of Pantoll, in thick fog). Three hikers have lost the trail.
   - **The fog** comes in over a few seconds once the rescue starts (the island storm's mist, at full strength) and lifts after.
   - **Guiding:** each walks toward the beam's bright spot when it's on the ground within 20 m of them, at 1.8 m/s, so you guide them with it. The beam's dot is the one light they can see in the fog. A hiker the beam itself touches is knocked down for 3 s, and the first time costs a medal.
   - **Getting them back:** bring each within 8 m of the Pantoll trailhead.
   - **Edges:** a hiker stops at the edge of a drop (2.5 m within 2 m ahead) rather than walk off it.
   - *Rescue time 180 s.*
3. **Firebreak on Homestead Hill** (the open grassy hilltop above Homestead Valley, at about −539, 1751). A grass fire is creeping up the hill toward four hikers on top. (Until 13 December 2026 this was at Mountain Home Inn; it moved because [no home ever burns](42-jobs.md#no-home-ever-burns), and the inn has homes round it. The hill's nearest building is 480 m off.)
   - **The lanes:** eight, 15° apart, up the hill's steepest side. The fire starts 120 m down each, never within 300 m of any building.
   - **Cutting the break:** each lane has a pine marked with an orange band, about 50 m out. Holding the beam on its trunk for 1 s fells it, away from the top; letting go starts the count again.
   - **The fire:** felling a lane's tree before the fire reaches it stops that lane. The fire reaches the trees from 20 s after you arrive, one every 12 s, in a scattered order.
   - **Losing a lane:** a lane that gets within 22 m of the top brings the rangers' truck, and the hikers are driven off down the fire road, as not saved.
   - **Medals:** each lane counts as one person.
   - *Rescue time 120 s.*

### The Brooding Benevolent Billionaire — gliding, grappling and wingblades

1. **Fire on the Roof** (a flat-roofed building by Lytton Square, downtown, at night). A fire on the top floor has trapped four office workers on the roof. The night holds while it lasts, as in the [second act](49-the-tide-things.md#the-missions), and eases back to the clock's own hour after.
   - **Up:** the grappling gun (**2**) pulls him onto the roof.
   - **The rescue line:** from the roof, a grapple fired at the ground 10–40 m from the building's edge rigs a line from the nearest edge down to where it hooks, and he stays on the roof (the grapple doesn't pull him). The people walk to the line's top, then slide down it one at a time, 4 s apart, at 8 m/s. Firing again moves the line.
   - **The fire:** a new patch of roof burns every 25 s. Anyone still up there when it's all burning, after 125 s, comes down the fire department's ladder, as not saved.
   - *Rescue time 125 s.*
2. **Snagged above Stinson** (the slope above Stinson Beach, where paragliders fly). Three paragliders' wings have caught in the crowns of the tallest redwoods, and they hang by their lines just outside them, 60% of the way up.
   - **Cutting them free:** a wingblade thrown at a glider's lines (a target about 1 m across, 4 m above them) cuts them; nothing else will. Their reserve chute pops and they float down, sinking 3.5 m/s and drifting toward the beach, safe once down.
   - **Getting close:** a miss flies back to his hand as usual. He'll want the grapple and short glides to get in close.
   - *Rescue time 120 s.*
3. **Lights in the Dark** (Mt. Tam's north side, above Lake Lagunitas, at night). Three hikers are lost in clearings in the woods, each flashing a light for half a second every 3 s. The launcher lands you on the ridge above.
   - **The search:** spot the lights from the air, glide down and land within 10 m of each. The objective points to the search area, not the hikers.
   - **E · Give a flare** (on foot) lights theirs, and a ranger's truck comes for them.
   - **Climbing again:** the grapple and the ridge wind get him back up. The wind is from the north: where a slope climbs southward, it lifts the cape by up to 3 m/s (full on a 35% slope), within 80 m of the ground. That's enough to climb on the steepest slopes.
   - *Rescue time 240 s.*

## Rewards

Built in phase 4:

- **The trophy wall** in the Mission Room, a quarter turn round from the door across the table from Nova: a wood plaque with a medal for each rescue in its best color, on a blue ribbon, under its hero's name, and an empty socket for each not yet won. A gold star tops it once all eighteen are won.
- **Gold in all three of a hero's rescues** unlocks two more paints for his suit at the [Suit Station](56-suit-station.md): **Chrome** (a bright, mirror-like silver) and **Neon** (an electric green-cyan; it's a bright paint, not a light). They come after Black in each paint's row. Until he has them, the station says "Win gold in all three of *hero*'s rescues to earn Chrome and Neon."
- **All eighteen won** puts a **★ Vindicators badge** on the menu's You tab, and Nova says so: "…that's all eighteen. Every corner of this valley owes you one, hero. You've earned your Vindicators badge." 

## Activities, journal and saving

- **The Activities tab** gets a **Hero rescues** section, last, with a row for each hero: "Steelsuit · 2 of 3 won · 1 gold, 1 silver", "1 rescue · no medals yet", or "Coming soon" (no button) before any of his are built. **Go** fast-travels to the tower and puts you in the lounge outside the Mission Room's door ([rule 7](46-activities-tab.md#keeping-it-current)).
- **The journal** has a **Hero rescues** list: each rescue won, with its best medal and time ("Capsized in the Bay · Gold · 2:05").
- **Saving:** each rescue's best medal and best time, and each hero's last played (for Nova's turn), are saved under `anything-simulator.rescues.v1`. The rewards need nothing more saved: they follow from the medals. An unreadable entry starts again at none.

## Multiplayer

Each player's rescue is their own, as with jobs: the people, cars, boulders and fires in it are drawn and played on their device only. Others see you fly, swing, carry and launch as usual. Rescues played together are for a later pass.

## Not in this pass

- A finale ([decisions](#decisions-2026-12-09)).
- Calls that come in while you're out in town.
- The training room.

## Decisions (2026-12-09)

- **No finale.** Medals and the [rewards](#rewards) are the goal. ("The Big One", a valley-wide quake with a suit swap between emergencies, was offered and set aside.)
- **Missions are for heroes only**, and Nova hands you your own hero's.
- **Rescue launches never open the parachute by itself**; Mr. Hangreen lands in a stomp.
- **Two rescues in Larkspur** (asked during phase 1): Webshot's Crane Collapse moved from Lytton Square to downtown Larkspur, and Wolfclaw's Barn Fire at Horse Hill became Fire at Redwood High, so neither Horse Hill nor downtown Mill Valley hosts two.

## Acceptance checks

Unit tests: `tests/unit/rescues.test.ts` (rules, medals, Nova, saving, the journal), `rescue-arc.test.ts` (the arc), `mission-room.test.ts` (the room and its door), `rescue-launch.test.ts` (the launch, with the simulation on the real map), `rescue-scenes.test.ts` (each rescue, played in the simulation) and `activity-list.test.ts` (the Hero rescues section). Browser tests are in `tests/e2e/57-rescues.spec.ts`.

| Check | Pass condition |
| --- | --- |
| The Mission Room | The door opens for a hero, and stays shut and solid for a Human, showing the Heroes only prompt. From inside it opens for anyone. Nova stands at the table; E talks to her. Every point of the room is walkable and clear of the core and the elevator. |
| Nova's choice | She gives the hero his first unwon rescue, then his lowest medal, then in turn. A hero with none built hears "All quiet". The board lists all eighteen; only your hero's can be picked. |
| Out of the tower | Go has Nova radio "Take the elevator to 2 · Launch Platform" (to drive: down to 1 · Grand Lobby and the garage). Until you're off the tower, the objective points to the elevator's doors from each stop, then to the launcher on the platform; the floor panel marks the platform during a launch rescue (`tests/unit/rescue-tower.test.ts`, and the e2e's Capsized in the Bay). |
| The rescue launch | For every rescue's landing spot (all but Trees Down, which you drive to), a hands-off launch reaches the drop point within 60 m, at 30 ± 5 m/s, in 20 s + 2 s per km (± 3 s). The arc keeps 25 m from the tower and never touches the ground before the drop point. Webshot, Wolfclaw and Eyeblast wear a parachute that doesn't open by itself, and E opens it. Steelsuit and the Billionaire take over with Space. Mr. Hangreen lands in a stomp, unhurt. Every landing spot is dry, open and under a 25% slope, and 40 m from the rescue's people where there's room (closer at the cramped phase 4 sites: the marina's dock, the stable yard, the road below the fallen trees). A launch with no rescue still goes to the meadow. |
| Medals | All saved with half the time left is gold, a quarter silver, otherwise bronze. Half saved is bronze, fewer none. A slip costs a medal where the rescue says so. Each is saved and reloaded. Changing hero ends the rescue. |
| Each rescue | Its mechanics, as written above, each tested on its own (phase 2's in `rescue-scenes-2.test.ts`, phase 3's in `rescue-scenes-3.test.ts`, phase 4's in `rescue-scenes-4.test.ts`). Then it's played through hands-on in the simulation, winning a medal. |
| Activities | A Rescues section with a row for each hero, showing rescues won and best medals; Go takes you to the Mission Room. |
| Rewards (phase 4) | Gold in a hero's three unlocks Chrome and Neon for him, and only him, at the Suit Station; before that the station says how to earn them (`rescue-rewards.test.ts`, and in the browser). All eighteen won shows the badge on the You tab, and Nova says so once. The trophy wall is inside the room, clear of the door, the board and Nova. |
| In the browser | Phase 1: as a Human the door stays shut; as Steelsuit, talk to Nova, launch, win Capsized in the Bay, and see the medal in the Activities tab. Phase 2: as the Billionaire, Fire on the Roof brings the night down over noon, a grapple from the roof rigs the line, all four come down for gold, and the day comes back. Phase 3: as Mr. Hangreen, E grabs the bus's bumper and holding S drags it onto the road for a medal; Lost in the Fog brings the fog in to under 250 m, and it lifts after. |
