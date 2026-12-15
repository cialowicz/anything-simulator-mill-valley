# Muir Woods

**Status** — Approved (2026-12-09). Building in four phases, with a check-in after each. All four phases are built (2026-12-09).

The redwood canyon under Mt. Tamalpais's south side, about 2.3 km west-south-west of downtown. The map already has the grove: the LiDAR scan finds about 3,500 redwoods in the canyon, the tallest 78 m (the real tallest is about 79 m). This spec makes it a place you go to:

- an entrance plaza with a ranger;
- the **Canopy Line**, a zip-line course hung between the real giants from the ridge down to the creek, ridden freely or timed for medals;
- two **ranger jobs**: counting coho salmon in Redwood Creek in winter, and finding a lost hiker at dusk.

There are no zip lines in the real Muir Woods. The course, the ranger and the jobs are the game's own.

## Phases

| Phase | What | Check-in shows |
| --- | --- | --- |
| 1 | [The place](#the-place): entrance arch, boardwalk, timber footbridges, tree slice, hollow redwood, ferns and fallen logs, Ranger Ash, fast travel, the location name, the safe area, the Activities tab section | Arriving at Muir Woods and talking to Ash |
| 2 | [The Canopy Line](#the-canopy-line): platforms, cables, riding, the free ride and the timed run | Riding the course top to bottom |
| 3 | [Ranger jobs](#ranger-jobs): the salmon count and the lost hiker | Both jobs, start to finish |
| 4 | [The Last Clutch](#the-last-clutch): an optional glow up Redwood Creek after Tide Pools | Finding and smashing it at night |

## The place

The map has two points there: **Founders Grove** (−2294, 1418) and the **Redwood Tree Slice** (−2238, 1456). Muir Woods Road comes down to the entrance. Redwood Creek runs south-east past it on its way to Muir Beach, with footbridges at the entrance (OSM *Bridge 1*), at (−2400, 1185), at (−2400, 975) and upstream at (−2944, 590). The four small buildings by the entrance from OpenStreetMap stay as they are.

Reference photos are in `docs/muir-woods-references/`. They're third-party photos, kept out of git because the repo is public.

- **The entrance plaza.** A level, flagstone-paved plaza between the end of Muir Woods Road's parking and *Bridge 1*.
- **The entrance arch** (`entrance-arch.png`, `entrance-arch-close.png`) stands where the plaza meets the boardwalk:
  - two weathered log posts, 0.5 m thick and about 4.5 m tall, each on a 1 m stone-clad plinth with a flat stone cap;
  - a log beam across the top with its ends sticking out past the posts, and a diagonal log brace from each post up to the beam;
  - a weathered plank sign hanging on two chains under the beam, its carved white capitals reading **MUIR WOODS / NATIONAL MONUMENT**. There's no agency line and no emblem: the real sign's *National Park Service* line and the arrowhead on the stone sign are left off.

  The posts and plinths are solid, and the way between them is open, 4 m wide.
- **The boardwalk** (`grove-boardwalk.png`, `boardwalk-rain.png`): from the arch, the main trail through the grove (OSM's Redwood Creek and Bohemian Grove trails) is a timber boardwalk as far as *Bridge 2*, about 400 m.
  - It's 3 m wide, its planks laid across it in two tones, its surface 20 cm over the ground under each edge (so the footway beneath never shows through where the ground slopes across), with a low edge board along each side.
  - It follows the ground, on curves as the trail does, and you walk on it at that height.
  - A two-rail timber railing runs along it where it's within 6 m of the creek bank. The railing is drawn only; it doesn't stop you.
- **The footbridges** (`creek-footbridge.png`): the four over Redwood Creek keep the map's own footbridge decks and rustic railings ([bridge decks](03-mill-valley-map.md#bridge-decks)), which already read as timber. A deeper beam and square posts can come later if they look thin.
- **The tree slice** (`tree-slice.png`) stands beside the boardwalk just past the arch:
  - a cross-section of an old redwood, 2.4 m across, standing on edge in a frame of peeled logs: two posts, a sill, a top beam and small braces;
  - its red-brown face shows the rings, with white lines tracing four of them, and six dark tags with white capitals stacked on its left side: *909 A.D. TREE IS BORN*, *1492 COLUMBUS SAILS*, *1776 INDEPENDENCE*, *1849 GOLD RUSH*, *1908 MUIR WOODS* and *1930 TREE FALLS*. The tags can be read from 4 m away.

  All lettering in the world uses one blocky pixel font (`src/world/pixel-font.ts`).
- **The hollow redwood** (`hollow-tree-path.png`, `hollow-tree-walk-in.png`). One of the giants beside the boardwalk, within 150 m of Founders Grove, is hollowed out by an old fire:
  - an opening in its base, 1.1 m wide and 2.6 m tall, with a dark, charred room inside, 2.2 m across, on a plank floor;
  - the trunk going on up from the hollow to a redwood's crown, sized as the scan measured the tree;
  - you can walk in and stand inside. The walls are solid.
- **The giants.** The scan's redwoods are real but read small in the game, so the canyon is made grander than life, for the feel of the place rather than its numbers:
  - **Taller.** Every redwood on the canyon floor is stretched up to 1.5 times its scanned height, capped at 115 m. The stretch is full within 800 m of the canyon's middle (−2420, 1080) and below 120 m elevation, and fades out over the next 450 m outward and toward 230 m up the slopes, so the ridges and the rest of the map are untouched. Their crowns stay as wide as scanned: the trees grow taller, not fatter, into the narrow columns redwoods are.
  - **Denser.** Where the stretch is at least a third, more redwoods are planted in the gaps, on a 7 m grid, kept where a hash falls under 60% of the stretch: 38–70 m before the stretch, crowns 14% of that. Each new trunk stays clear of every other tree's trunk by 2.5 m, of roads and trails by 1.5 m, of the boardwalk by 1.5 m, of the creek by 2 m, of the logs and the plaza's things, of buildings and of bridge decks. In a tight spot beside a trail a planted tree is made slimmer to fit, down to a 1.6 m trunk, and so shorter (the model's trunk is never narrower than about 7% of its height's radius), so the giants crowd the boardwalk as they do in the real grove. The canyon floor ends up with at least 30 redwoods a hectare, from about 20.
  - **No eucalyptus.** The scan calls some of the canyon's trees eucalyptus, which doesn't grow there: anywhere the outward fade is over a quarter, up the slopes too, they're redwoods.
  - The same map always gives the same trees: everything comes from hashes of positions.
- **The forest floor.**
  - Each sword fern has seven two-sided leaves with varied widths, a dark stem and a lighter tip. Both faces share the arch across the shoulders. Keep the 28 triangles per plant and the placement seed. Redwood buttresses shade into the forest floor with the existing trunk vertices.
  - Sword ferns carpet the ground within 400 m of Founders Grove, except on the boardwalk, trails, creek, roads and plaza. They're drawn as one instanced draw of clumps near the camera: within 45 m on Low, 75 m on Medium, 110 m on High and 120 m on Ultra, at most 6,000 at once. Where they grow is worked out once per 25 m square as you come near, at most 25 squares a frame, so moving through never hitches.
  - About 20 fallen logs lie off the trail along the slope, 6–20 m long and apart from each other, with moss along their tops. You can climb onto them.
- **The kiosk.** The ranger's kiosk is a small timber booth on the plaza with a shingle roof and a window. It's solid.
- **Ranger Ash** stands beside the kiosk, facing the plaza. Ash wears a ranger's gray-green shirt, olive trousers and a wide-brimmed tan hat, with no real agency's badge or emblem. A blue **?** shows over Ash while there's something to offer, as for the other givers.
- **Fast travel.** **Muir Woods** joins *Around Marin* in the fast-travel and Directions lists and the start menu's **Start at**. You arrive in the plaza facing the arch and the grove beyond it. A car is parked in the lot.
- **The location panel.** Off the road, within 700 m of Founders Grove, it says **Muir Woods**. This is checked before the Mt. Tamalpais and town checks.
- **A safe area.** Monsters don't come within 600 m of (−2250, 950), the middle of the Canopy Line. That covers the entrance, the grove and every deck ([monsters](19-monsters.md)). The lost hiker can be farther out, beyond it.

## The Canopy Line

### The course

Twelve lines run from a **launch deck** high in a redwood on the ridge above the grove's east side, at about 190 m, back and forth across the slope and over the grove, down to a **landing deck** on the ground by the entrance plaza, at about 50 m. That's about 1.4 km of cable. The launch is about 410 m from the arch. On the way down the course crosses over the boardwalk and Redwood Creek among giants of 100 m and more, its last decks low in the trees, and the last line comes in over Bridge 1 to the ground.

(Until 2026-12-09 the course ran eight lines from a ground deck 1.1 km up the Canopy View Trail. Playtesting found the start too far from the entrance and the last decks too high, so it moved to the ridge right over the grove.)

- **Stations.** Thirteen stations, twelve lines between them. They were picked by a search over the map's tall redwoods (decks ringing them at heights that bring every line in as [Lines](#lines) asks, no line crossing another in plan or passing within 15 m of an earlier deck, the launch deck 35 m or less up its tree and no more than 45% of it, every deck under at least three of its crown's tiers, the last two decks between 22 m or less up, the last line at least 60 m), and are kept as points in `canopyRules.stations`:

  launch (−2091, 1112) → (−1995, 1146) → (−2137, 1128) → (−2153, 1044) → (−2207, 1158) → (−2275, 1276) → (−2159, 1340) → (−2075, 1352) → (−2161, 1398) → (−2279, 1328) → (−2423, 1362) → (−2331, 1444) → landing (−2240, 1500)

- **The launch** is a deck ringing a redwood of at least 50 m, like the decks between, as high up it as still lets the course down but no more than 35 m (a long climb otherwise), with a rope ladder down to the ridge. A **CANOPY LINE** sign stands at the ladder's foot. The decks between take the tallest redwood of at least 40 m within 30 m of their stations, with no path within 6 m of its trunk, as an **anchor**; so does the launch.
- **The landing deck** stands on the ground at its point: a square timber deck on stilts, faced downhill (as the launch was, when it stood on the ground). The line never leaves over a deck's back (at most 110° from downhill). The floor is 0.25 m over the highest ground under it, and its back edge stays within 0.7 m of the ground so you can step on from up the slope; the way on is a gap in the back rail. No ground deck stands more than 10 m over the ground at its front.
- **Platforms.** A deck rings each anchor's trunk, reaching 2.5 m out from the bark, with a rope rail all round. There's a gap in the rail for each line's post, and one for the ladder, round the trunk as far from the lines as it can be, off paths and the creek where it can. The deck sits between 12 m above the ground and 65% of the tree's height. The course draws its anchors itself rather than the forest, the same model, turn and size, but with every crown tier that reaches below 5 m over the deck trimmed away (and higher where a line passes under the crown, 2.5 m over the cable): you stand on a deck round a bare red column with the crown above, never inside the foliage. At least three of the seven tiers stay. Its height is the one, in steps of 1 m, that gives every line the riding in [Lines](#lines). Decks are floors you walk on, and their rails are solid.
- **Rope ladders.** A rope ladder hangs from each platform to the ground, the launch's too. **E** at its top climbs down, at 3 m/s. **E** at its foot climbs up, at 1.5 m/s. You can explore the decks without riding, and get down from any of them.
- **Lines.** A steel cable runs from a post on one deck to a post on the next, 2.6 m above each deck. It sags in a curve 4% of its span below the straight line at its middle, so it's steepest leaving and flattens toward the end. A red flag on the cable marks the last 15 m: the braking zone. At the far end, a spring brake block on the cable stops you.
- **Clearance.** You hang 2.2 m below the cable, to your feet. Along every line's curve, your feet clear the ground by at least 1 m and every trunk by at least 1.5 m, and no crown hangs round you or the camera 2 m over the cable. Trees the line would pass through are cleared, at most 12 per line (0–5 on the map today); anchor trees are never cleared, and the course has no layout if one stands in a line's way. New trees planted round the grove keep their trunks off the lines, decks and ladders, and their crowns off the lines.
- **Placed when the map loads.** The course is worked out from the map's trees at load time, like Hero HQ's floors, so the same map always gives the same course. Nothing is baked into the map file.
- **The Canopy Line Trail.** A dirt footpath, 1.6 m wide and drawn like the map's other trails, climbs from the map's trail nearest the landing deck (by Bridge 1, a few steps from it) to the launch tree's ladder, so you can hike back up after a ride. It's routed over the ground when the map loads, the gentlest way that's no steeper than 20% anywhere: it switchbacks up the slope rather than climbing straight. It keeps 3 m off the creek except on a footbridge (where it's on another trail, drawn as it was), 3 m off the other decks' ladders, 6 m off the anchors between, and 1.2 m off every trunk, so the forest's trees don't stand on it; nor are new ones planted on it. It runs on the map's trails for a short way, and a **CANOPY LINE TRAIL** signpost stands where it leaves them.
- **Bikes at the landing.** Two mountain bikes are parked at the trail's foot by the landing deck, pointing up it, taken with **E** like any parked bike, to ride the trail back up. **Delete** returns them there.
- **The cables and decks** can be seen from the road and from the air. Cables aren't solid to anything; decks, rails and posts are.

### Riding

- **Clipping on.** On a deck, within 2 m of a line's post, the prompt reads **E · Clip on**. You hang under a red trolley on the cable, in a harness, hands on the strap, facing down the line. The ride starts by itself.
- **The ride.** Gravity along the cable pulls you, against the trolley's rolling resistance and air drag. Targets, on a straight cable sloping 10° (the sagging lines get there by tuning, not by setting a speed):

  | Riding | Keys | Touch stick | Settles to |
  | --- | --- | --- | --- |
  | Upright | nothing | — | 16 m/s |
  | Tucked | **W** | forward | 21 m/s |
  | Braking | **S** | back | slows you at up to 4 m/s² |

  The stick works as far as it's pushed. **A** and **D** twist you on the strap, up to 60° either way, and you swing a little front to back as the slope changes. Look around freely with the mouse: the view turns all the way round, up and down, while you keep hanging along the cable, and it faces down the line again when you unclip. Tucking draws your knees up to your chest, easing in over about a tenth of a second; you don't tuck while pulling yourself in. While you're clipped on, a hero's aimed powers (Webshot's webs and the like) are put away with your weapons, so the view is the ordinary chase view.
- **Lines.** Every line is laid out so that riding it upright, with no braking, reaches the far post at 5–11 m/s. The decks' heights are searched for together, from the launch down, so every line lands in that range; on the map today that's 6.6–10.3 m/s. To come in smoothly you have to brake; tucking gets you there sooner but hotter.
- **Arriving.** The spring block stops you, and you unclip onto the deck, facing the next line's post:

  | Arrival speed | Result |
  | --- | --- |
  | 4 m/s or less | **Smooth!** |
  | 4–8 m/s | **Bumpy** |
  | Over 8 m/s | **Slam!** You bounce off the block and stagger for 2 s, unhurt. |
  | Over 14 m/s | You're knocked flat on the deck, a tumble with 20 damage. |
- **Stalling.** Brake too hard and you stop short. You roll back toward the lowest point of the sag and settle near it (the sag is shallow, so this is slow). Hold **W** to pull yourself hand over hand toward the far post at 1.2 m/s. The prompt reads **W · Pull yourself in**.
- **Letting go.** **Space** lets go anywhere on a line: you drop from there as from any height. There's no other way off mid-line.
- **The HUD** shows **Zip line**, your speed, and **W tuck · S brake · Space let go** (on a touch screen, **Stick: tuck, brake**).
- **Sound.** A trolley whir on the cable that rises in pitch and loudness with your speed (the rolling-tire loop, sped up), wind that grows with speed, and a thunk at the spring block, louder the harder you came in.
- **Others.** A line carries any number of riders, and riders pass through each other. In multiplayer, others see you hanging under your trolley, twisting and swinging as you do (presence field `zl`: line, distance along it, twist).

### Free ride and the timed run

Talk to Ranger Ash (**E**):

- **Ride the Canopy Line.** Ash sends you up: you're put on the launch deck beside the first post, facing it. Nothing is scored. You can also hike up the Canopy Line Trail and climb the ladder, or ride a bike up.
- **Timed run.** You're put on the launch deck. The clock starts when you clip onto the first line and stops when you unclip at the landing deck. It's an [activity](24-activities.md): only one runs at a time, its objective takes the HUD, the beacon and the minimap star, and **X** quits it. **Delete** starts it again from the launch deck, during a run and for 30 s after one ends, as every challenge does ([racing again](24-activities.md#time-trials)); touch screens show **Retry**. Climbing down a ladder or letting go ends the run.

**Scoring.** Up to 100 points, as in the [flight challenges](43-flight-challenges.md#scoring):

- **Arrivals, 60 points.** Shared evenly over the lines (5 a line for the 12): a smooth arrival gets the line's full share, a bumpy one 8/15 of it, a slam none.
- **Time, 40 points.** The full 40 at or under par, falling evenly to none at twice par. Par is each line's time ridden tucked until the latest point that still allows braking to a 4 m/s arrival, plus 6 s per deck for the walk to the next post.

**Medals:** bronze from 50, silver from 70, gold from 90. A results card shows the arrivals (how many smooth, bumpy and slammed) out of 60, the time against par out of 40, the total, the medal, and how the run compares with your best, with **Delete to ride again**. Your best score, medal and time are saved, and the journal's Muir Woods section shows them.

## Ranger jobs

Ash's jobs follow the [jobs](42-jobs.md) model: a short run against the clock, with stars, totals saved and in the journal. Ash's dialogue lists what's on offer.

### Salmon count (winter only)

In winter (the [season](48-seasons.md#the-season) set to Winter), coho salmon come up Redwood Creek to spawn, as they really do from December to early February. In the other seasons, Ash says the coho come in winter, and the job isn't offered. The creek doesn't freeze through the canyon, as it doesn't really: in a circle round all the redd spots, 40 m past the farthest, it runs all winter ([where it freezes](48-seasons.md#where-it-freezes)).

- **The fish.** Coho in spawning colors: dark red flanks, a greenish back and head, about 65 cm long. The males have a hooked jaw. They hold in the creek's flow over their **redds**, the nests in the gravel: a female over the nest and one or two males a little behind beside her, all nose into the current, their backs breaking the surface, with no snow on them.
- **A count** is five redds on Redwood Creek from Bridge 1 at the entrance up to Bridge 4, picked from points every 10 m along the creek that lie within 30 m of a trail, the boardwalk or a footbridge, at least 80 m apart. They're counted in order upstream, and the picks differ from count to count.
- **Finding them.** The beacon and minimap show a 40 m circle around a point within 20 m of the next uncounted redd, not on it. Each redd splashes every 6 s, heard within 80 m. The fish are drawn within 70 m.
- **Counting.** Within 20 m of a redd, out of the water (more than 2.5 m from the creek's middle), press **P** facing within 25° of it, with no ground between the camera and the redd: "Redd 2 of 5: a female and two males." Otherwise a hint says why not (too far, in the water, turn toward it, the bank's in the way). The count's photos don't go in the album, which stays the photo spots'.
- **Stay out of the creek.** Wading within 10 m of an uncounted redd scares its fish off: "You scared them off! Count from the bank next time." That redd can't be counted.
- **The clock.** The time limit is the walk from Ash through the five redds (straight lines × 1.4 for the winding trails) ÷ 2.5 m/s, plus 60 s, rounded up to 5 s. With all five counted, half the time or more left earns 3 stars, a quarter or more 2, and less 1. Missing redds (scared or not reached before time runs out) leave the count unfinished, with no stars.
- **Saved:** counts finished, fish counted, and your best stars.

### Lost hiker

"A hiker set out up the canyon this afternoon and hasn't come back." Any season.

- **Dusk.** Taking the job in daylight moves a cycling clock on to 15 minutes before sunset. After dark, with the time pinned in the settings, or in the shared town, the clock stays where it is.
- **Where they are.** The hiker, in a yellow rain jacket, waits with a twisted ankle 2.5 m off a trail's edge, 300–1500 m from Ash, on dry, level ground. The trails are Redwood Creek, Fern Creek, Hillside, Ben Johnson, Bootjack, Canopy View or the Dipsea. The spot is picked deterministically from how many hikers you've found.
- **Searching.** As in the [search for Biscuit](24-activities.md#lost-dog), an 80 m search circle shows around a point within 40 m of the hiker. Every 8 s they call out "Hello? Over here!", heard from where they are within 300 m, with the message saying how far off ("close by" within 120 m, "right here" within 15 m) and which way. While lost they hold up their phone, its light blinking about once a second, and wave it once you're within 40 m.
- **Finding them.** On foot, within 3 m, **E**: "Oh, thank goodness! Can you help me back?" They hobble after you at up to 2 m/s, stopping 2 m behind. They'll get into any vehicle with a passenger seat, as a taxi fare does.
- **Bringing them back.** Within 8 m of Ash. The time limit runs from taking the job: the walk there and back (straight × 1.4) ÷ 2 m/s, plus 60 s, rounded up to 5 s. Stars are as for the salmon count. When time runs out, Ash's radio says a rescue team found them: the job ends with no stars.
- **The woods at night.** Deer, coyotes and the odd mountain lion live there as everywhere ([animals](15-animals.md)), so it's best not to dawdle.
- **Saved:** hikers found, and your best stars.

## The Last Clutch

An optional side encounter tied to [The Tide Things](49-the-tide-things.md). It's never needed to finish the story, and it doesn't add to the act's mission count.

- **When.** Once [Tide Pools](49-the-tide-things.md#tide-pools) is done (the eggs smashed at Muir Beach), and from then on, through the rest of the act and after it.
- **The glow.** One egg cluster, carried up from the sea, sits half sunk in the gravel of Redwood Creek, 25 m upstream (along the creek) of where it passes *Bridge 2*. It's out while anyone is within 400 m, and goes with nobody within 600 m. It's the same heap of glowing green eggs as on Muir Beach, with the same faint pulsing column of green light the glows had in [Glow Watch](49-the-tide-things.md#glow-watch).
  - The column shows only from dusk to dawn, while the sky's lights are on. It's drawn within 600 m, seen wherever the trunks and crowns leave a gap. It's narrower than the beaches' columns, rising between the trunks.
  - It isn't a threat: there's no "Monsters nearby!" warning and no red dot on the minimap for it.
  - By day the eggs still glow faintly, but there's no column.
- **The hint.** Once it's out, Ash mentions it when you talk: "There's been a green light up the creek at night, past the second bridge. The salmon won't swim past it." In winter, the salmon count's redds are never upstream of the clutch until it's gone. Five 80 m apart only just fit below it, so when a shuffled pick can't fit five, they're spaced evenly up from Bridge 1.
- **Smashing it.** It takes 150 damage, as the beach clusters do (three swings of the bat), from any weapon or hero's power. Nothing attacks you here: it's in the safe area, and no scuttlers come. Smashed: `The glow is out. Ranger Ash will want to hear about this.`
- **Telling Ash.** The next time you talk to Ash (once a session), Ash starts with thanks: "The creek's clear. The coho will thank you too!" The journal lists it with the finished missions: *The Last Clutch: one cluster had drifted up Redwood Creek. Smashed.*
- **Where it's kept.** In the story save (`clutch: true`), at any step after Tide Pools; a save claiming it earlier is read without it. A reload keeps it smashed. **New story** brings it back once Tide Pools is done again.
- **Co-op.** As for Tide Pools: the cluster is the server's, smashed for the party. The party's progress keeps `clutch` from either device at any step after Tide Pools.

## The Activities tab and the journal

A new section, **Muir Woods**: *The redwood canyon under Mt. Tam: ride the Canopy Line through the giants, and help Ranger Ash.*

| Row | Status | Button | Takes you to |
| --- | --- | --- | --- |
| Canopy Line (timed) · Ranger Ash | "Gold · 2:41.3", or "Not ridden" | **Go** | Ash |
| Ride the Canopy Line | — | **Go** | The launch deck, facing the first post |
| ❄ Salmon count · Ranger Ash (winter only) | "2 counts · 31 fish" | **Go** | Ash |
| Lost hiker · Ranger Ash | Hikers found | **Go** | Ash |

**The Last Clutch** isn't a row here: it's a card on the menu's [Stories tab](41-menus.md#stories), saying "After Tide Pools", then "A glow up Redwood Creek, at night", then "Smashed", with no button (finding it is the point).

The journal gets a **Muir Woods** section with the same totals.

## Saving

Saved with the other activities, under `anything-simulator.activities.v1`. The Canopy Line keeps its best score, medal and time; the salmon count its counts, fish and best stars; the lost hiker its finds and best stars. As elsewhere, anything unreadable is dropped without losing the rest: a score that isn't a whole number from 0 to 100, a medal that doesn't match its score, a time that isn't positive, or a count that isn't a whole number.

## Decisions

The user chose these on 2026-12-09:

- The Canopy Line is the headline, with the ranger jobs as add-ons.
- No gravity car run: a rail vehicle costs too much for what it adds.
- Muir Woods is a monster safe area.
- No Owl Watch for now. It's on the roadmap's ideas list.
- The Act 2 tie-in is the optional [Last Clutch](#the-last-clutch), not a mission.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| The giants (`muir-woods.test.ts`) | Within 300 m of Founders Grove, the redwoods' median height is at least 55 m, the tallest at least 100 m and none over 115 m, and there are at least 30 a hectare. No eucalyptus grows within 600 m. Every planted tree stands clear of the boardwalk, trails, creek, logs and other trunks by the margins above. The stretch is full at the grove and nothing downtown or on the ridge above 230 m. |
| The place (`muir-woods.test.ts`) | On the real map, **Muir Woods** is in *Around Marin*. You arrive on the plaza within 25 m of the arch, on dry, level ground, facing it, and a car is parked within 80 m. Ash stands within 6 m of the kiosk, and walking straight up, **E** reaches Ash first. The arch's posts, the kiosk and the slice's frame are solid, and the way through the arch is open. The boardwalk runs from the arch to *Bridge 2*, never more than 25 cm over the ground beneath it. The hollow redwood's room can be walked into, and you can't walk through its walls. No fern grows on a trail, the boardwalk or the creek. Within 700 m of Founders Grove, off the road, the location panel says Muir Woods. No monster group appears within 600 m of the course's middle. |
| The course (`canopy-line.test.ts`, real map) | There are 12 lines. The launch deck is in a redwood of at least 50 m, 35 m or less up, within 450 m of the arch, and at least 130 m above the landing deck, which is on the ground. Every anchor is a redwood of at least 40 m with no path within 6 m. Every deck is between 12 m and 65% of its tree's height, and the last two in the trees are 22 m or less up. No two lines cross in plan. Every deck in the trees has a ladder, the launch's too. Along each line, a rider's feet clear the ground by at least 1 m and every remaining trunk by 1.5 m. No line clears more than 12 trees, and no anchor is cleared. The same map gives the same course. |
| The trail and bikes (`canopy-line.test.ts`, `fleet.test.ts`) | The Canopy Line Trail runs from a point on the map's trails within 60 m of the landing deck to within 3 m of the launch ladder's foot, no steeper than 20% between any two of its points 5 m apart, 3 m or more off the creek, and no tree from the forest stands on it. Two mountain bikes are parked within 10 m of the trail's foot, off the landing deck. |
| Hands-off arrival (`canopy-line.test.ts`) | Ridden upright with no braking, every line reaches its far post at 5–11 m/s. |
| Looking and tucking (`canopy-line.test.ts`, `animation.test.ts`) | Moving the mouse on a line turns the view but not the body, which stays along the cable; unclipping faces the view ahead again. W eases the tuck to over 0.9 within 0.6 s and letting go eases it under 0.1; the tucked pose lifts both knees at least 25 cm, hands still up on the strap. |
| The ride (`zipline.test.ts`) | On a straight 10° cable, upright settles at 16 ± 1 m/s and tucked at 21 ± 1 m/s. S slows you at 3–4 m/s². On a sagging cable, a rider stopped short rolls back and comes to rest within 3 m of the lowest point within 60 s, and W then pulls them to the far post at 1.2 m/s. |
| Arrivals (`zipline.test.ts`) | Arriving at 3 m/s is smooth, at 6 m/s bumpy, and at 10 m/s a slam with no damage. At 15 m/s you're knocked flat with 20 damage. Each time you end up standing on the deck, facing the next post. |
| Letting go (`zipline.test.ts`) | Space mid-line drops you with the trolley's velocity, and you land as from any fall. |
| Decks and ladders | You can walk all the way round each deck without falling off, and the rails stop you at the edge. E at a ladder's top brings you to its foot, and E at its foot brings you back up. |
| Scoring (`canopy-line.test.ts`) | All smooth arrivals at par score 100, for 8 lines or 12. Eight bumpy arrivals at twice par score 32. The medal is bronze from 50, silver from 70 and gold from 90. A slower run keeps the saved best. |
| Redd and hiker spots (`muir-woods.test.ts`) | Redds lie in the creek, in order upstream from by Bridge 1 to by Bridge 4, each within 30 m of a trail or the boardwalk. Hiker spots lie beside the named trails 300–1500 m from Ash, on level, dry ground off the roads. |
| Salmon count (`activities.test.ts`) | In summer the job isn't offered and Ash says the coho come in winter. In winter, the 5 redds are at least 80 m apart, in order upstream, differing count to count, each circle near but not on its redd. Splashes are heard within 80 m. P from the bank facing a redd counts it; facing away or from too far doesn't. Wading within 10 m spooks it, and the count ends unfinished. Running out of time ends it too. |
| Lost hiker (`activities.test.ts`) | The hiker is 300–1500 m from Ash, inside the circle but not at its center, and the job asks for dusk once. Calls come every 8 s. E works within 3 m, not 5. Found, they follow at up to 2 m/s, 2 m behind, and get into a car with a seat but not one without. Within 8 m of Ash the job ends with stars for the time left; when time runs out a rescue team finds them. Bad records are dropped. |
| Activities tab (`activity-list.test.ts`) | The salmon count's row shows only in winter, the lost hiker's always; their statuses, and both go to Ash. |
| Saving (`activities.test.ts`) | Saved progress loads back. A bad score, a mismatched medal, a non-positive time or a fractional count is dropped without losing the rest. |
| Activities tab (`activity-list.test.ts`) | The Muir Woods section lists its rows. The salmon count is only listed in winter. Ash's rows take you to Ash, and the free ride to the launch deck. |
| Seen by others (`presence.test.ts`) | `zl` goes out with the presence and comes back. A bad `zl` is left out, not the whole pose. |
| The Last Clutch (`story-world.test.ts`, `story.test.ts`, `party.test.ts`, `lobby.test.ts`, `muir-woods.test.ts`, `activities.test.ts`, `activity-list.test.ts`) | On the real map the cluster is in the creek within 40 m upstream of *Bridge 2*, inside the safe area. Before Tide Pools is done there's no cluster; after it, it's out for anyone within 400 m at any step, goes with nobody within 600 m, and brings no scuttlers. Smashed, it says so once; the smash is saved at any later step, shown in the journal, merged and kept by the party, and a new story brings it back. Ash's talk mentions it while it stands and thanks you once it's gone; the count's redds stay below it. The Activities row's status follows it. |
| Lettering (`pixel-font.test.ts`) | Words read left to right from the side they face, centered where asked. |
| In the browser | `tests/e2e/55-muir-woods.spec.ts`. Phase 1: fast travel to Muir Woods, see its name, walk through the arch onto the boardwalk, step into the hollow redwood, talk to Ash, and find the Muir Woods section on the Activities tab. Later phases add: talk to Ash, start the free ride, clip on and ride the first line braking into a **Smooth!** arrival, then restart a timed run with **Delete**. Phase 3 adds: take the lost hiker job from Ash, see the clock move to dusk, walk to the hiker, press E, and bring them back for stars; and in winter, start a salmon count. Phase 4: after Tide Pools, at night, Ash mentions the glow, the cluster and its column are there up the creek, smashing it puts out the column and saves it, and Ash thanks you. |
