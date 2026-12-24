# Activities

**Status** — Approved and implemented

Things to do around Mill Valley besides the story, any time and as often as you like. Time trials on real roads earn medals, Maya's dog Biscuit keeps running off, Chef Gio at a real pizza place needs pizzas delivered, and the town's peaks and viewpoints make great photos. Records, rescues, deliveries and photos are saved in the browser.

## Starting and stopping

- Only one activity runs at a time, and its objective replaces the story's in the HUD, the gold beacon and the minimap star. The story keeps going underneath, and its objective comes back when the activity ends.
- **X** twice ends the running activity (see [Ending early](#ending-early)). **Delete** races the last time trial again (see Racing again).
- The minimap shows a checkered flag at each time trial's start, a camera at each photo spot (gray once photographed), and a blue dot for Maya and Chef Gio.
- Maya and Chef Gio stand at their places with a blue **?** over them while they have something for you. They talk with **E** like the story's people.
- The journal (**J**) lists your medals and best times, Biscuit rescues, deliveries, and a photo album.

## Ending early

Anything running can be ended on purpose, and is never ended by surprise. That covers an activity or job (a time trial, a flight or speedboat challenge, a shift for Gio, Lou, Dana, Chief Ruiz, Captain Vanessa or Jo, a police mission, the search for Biscuit), [Blackout, the island story](45-mesozoic-mountain.md#the-story-blackout), and winter's plow runs, ski runs and rounds of presents. The main story's missions aren't ended this way: they're where the story stands.

- **X** asks first: *Press X again to end the pizza shift* (on a touch screen, *Tap End again*, from the **End activity** button). A second press within 4 s ends it, and the HUD says *Ended the pizza shift*.
- **The pause menu** shows an **End the pizza shift** button under Resume while something runs. It asks in a dialog (*End the pizza shift?*) before ending it.
- **Fast travel** (the Locations tab, or a button on the [Activities tab](46-activities-tab.md#going-there)) while something runs asks first: *Fast travel ends the island story. End it and go?* Cancel keeps it running and stays in the menu; OK ends it and goes. Where fast travel isn't allowed, nothing is asked or ended, and you're told why.
- Ending the island story this way puts the park back and leaves its people behind on the island.

## Time trials

Four routes follow real roads, and three longer [rally stages](85-rally-stages.md) run the same way near Lagunitas Ridge. Each is built from the edges with its road's name, walked from its start end, choosing the straightest continuation at every junction, up to a set length.

| Trial | Road | Start | Length |
| --- | --- | --- | --- |
| Miller Avenue Sprint | Miller Avenue | The end nearest downtown | up to 2.4 km |
| Panoramic Climb | Panoramic Highway | Its lowest end | up to 3.2 km |
| Camino Alto Hill | Camino Alto | Its lowest end | up to 2.2 km |
| Blithedale Ridge Run | Blithedale Ridge Fire Road (dirt) | Its lowest end | up to 2.6 km |

- **Starting.** Drive under the start gate in any car, truck or bike, within 8 m, and the prompt reads "E · Race Miller Avenue Sprint" (**Use** on a touch screen). At any speed, one press does it. The screen goes dark for a moment with the trial's name on it, and you're behind the start line, your nose a meter short of it, facing down the route. A big 3-2-1 counts down with the brakes held on, gas or no gas, and then the clock runs. Under a gate **E** races rather than getting you out: roll out of the gate to do that. A burning or wrecked vehicle is still for getting out of, and the team truck can't race. A car waits by each start gate ([Activities tab](46-activities-tab.md#where-you-land)).
- <a id="a-clear-road"></a>**A clear road.** From E until the race ends, the road is yours, on time trials and rally stages alike (`src/gameplay/race-course.ts`):
  - Its traffic is gone as the screen goes dark, and so are the cars a block up every street that joins it, so none cross it. New ones stay off those streets.
  - Anyone out in the road is gone too. People on its sidewalks stay on them, and nobody steps out to cross, at a crosswalk either.
  - Animals within 40 m of it go, and no new ones turn up there. Coyotes and lions leave you alone, and monsters keep 120 m away.
  - Your own vehicles left on the road are put aside, and come back where they were afterwards.
  - In a LAN town the server closes the road for everybody, for as long as anyone's racing on it. Other players can still drive there.
- **No police.** They [leave you alone](32-wanted.md#racing) from the countdown to the finish, whatever you do. You can't start, or race again, with them already chasing you.
- **Checkpoints.** Gates stand every 250 m along the route and at the finish. You must pass each one in order, within the road's half-width plus 6 m. Only the next gate and the start gates are drawn, and only drawn gates are solid: their legs, the ballast blocks at their feet, and the banner hanging 3.7 m up. The air race's gates on the Old Railroad Grade are always solid.
- **Quitting.** Getting out, flying, or going 60 s without reaching the next gate abandons the run; so does [ending it](#ending-early) with **X** twice.
- **Medals.** A reference time comes from driving the route at its limits. Speed is capped by the bends, at most √(9 m/s² × radius), and by the road: 40 m/s paved, 28 m/s dirt. A forward pass accelerates at 4.5 m/s², and a backward pass brakes at 7 m/s². Gold is within 120% of the reference, silver within 140%, bronze within 175%: the [rally stages'](85-rally-stages.md) rules. Driven briskly, the car waiting at a trial's start takes gold; a careful run in a Maluch takes bronze or better. A medal won when the times were easier (before 2026-12-23) is kept.
- **Records.** Your best time and best medal per trial are saved, along with the checkpoint times (splits) of your best run. A finish shows your time, the medal, and how it compares with your record: "New record, 1.2 s faster!" or "0.8 s off your best".
- **Splits.** Once a trial has a saved best run, each checkpoint shows how you compare with that run (or [the ghost's](#ghosts)) at the same gate: "Checkpoint 3 / 10 · 0:42.1 · 1.2 s ahead of your best", "0.4 s behind your best", or "level with your best" within 0.05 s. The latest split stays on the objective line until the next checkpoint. A record saved before splits existed shows none until you set a new best.
- <a id="ghosts"></a>**Ghosts.** Once you've finished a route, your best run on it drives with you, on time trials and rally stages alike (`src/gameplay/trial-ghosts.ts`): see-through blue, like [Lagunitas Ridge's](83-ridge-lap-times.md#the-ghost).
  - **Which run:** your best in the vehicle you're in. With none in it yet, the quickest you have there in any vehicle, drawn as that one. As at Lagunitas, a vehicle's best in Realistic is kept apart from its best in Default.
  - Before Go the objective line names it: "Rock Spring Drop · get ready · chasing 4:12.3 in the GRP-B". It sets off as the clock does, from the start line, and is gone once it has finished.
  - It fades as you close on it, and nothing collides with it. In a LAN town only you see yours.
  - **Splits compare with the ghost** you're chasing. If that isn't your best run of all, they say whose: "1.2 s ahead of your best in the GRP-B". A finish that's your best in the vehicle but no record says so too: "Your best in the GRP-B!"
  - **What isn't kept:** a run you don't finish, or one where you changed the driving model or were put somewhere else on the way. A record from before ghosts has none until you finish there again.
  - **Saved small,** as at Lagunitas: a four-minute run is about 20 KB. Each route keeps the four vehicles raced there last, and always the quickest. A damaged save, or one for a road the map has moved since, is ignored on its own.
- **Racing again.** **Delete** (Backspace) while driving puts you back behind the start line, stopped and facing down the route, and starts the countdown. It works during a run (a quick restart), and for 30 s after a run ends, finished or abandoned, while you're in a car, truck or bike and no other activity has started. Meanwhile the prompt reads "Delete · Race again", and the finish message ends "Delete to race again". Delete is the game's reset key everywhere, so every challenge starts again on it: time trials, [flight](43-flight-challenges.md#starting) and [speedboat](47-speedboat-challenges.md) challenges and the [Canopy Line](55-muir-woods.md#free-ride-and-the-timed-run). **R** is left to reloading a gun (riding a bike with the pistol out, say) and turning a capsized car or boat upright. On a touch screen a **Retry** button (pressing Delete, as ⋯'s Reset does) stands beside Use. A retry isn't a repair: the vehicle keeps its damage, and in a wrecked or flooded one Delete tows it home instead, as anywhere; once it's towed, Delete races again.

## Lost dog

- Maya stands in the park nearest downtown with a playground. If Biscuit is lost, she asks you to find him.
- **Hiding spots.** These are park centers, playgrounds and trail points 250–1500 m from Maya, on dry, open, level ground. The spot is picked deterministically from how many times you've found him.
- **Searching.** The minimap and the beacon show a 90 m search circle around a point within 45 m of Biscuit, not on him. Every 8 seconds you hear him bark, from where he is (up to 300 m off), with how far and which way on screen: "far off to the north-east", "close by to the west", or "right here!" Biscuit sits wagging his tail.
- **Finding.** Come within 3 m on foot to pick up his trail: "You found Biscuit!" He then follows you, trotting up to 8 m/s and stopping 2 m behind. In a vehicle he rides along. Bring him within 6 m of Maya to finish.
- Rescues are counted and saved.

## Pizza deliveries

- Chef Gio works at the real pizza place nearest downtown (`cuisine=pizza` in OpenStreetMap), standing out front, within 12 m of a street and in sight of it. Talking to him starts a shift of 5 deliveries.
- **Orders.** Each order goes to a real house 400–1800 m from where you are, delivered at the curb in front of it. The time limit is the driving route's length ÷ 9 m/s, plus 25 s, rounded up to 5 s.
- **Delivering.** Stop within 10 m of the curb, under 2 m/s, in any vehicle or on foot. Delivering with half the time or more left earns 3 stars, a quarter or more earns 2, and less earns 1. The next order starts right away from there.
- **Regulars.** The second, third and fifth orders of a shift are for [regulars](42-jobs.md#regulars), who have a request and a story, and tip. Pizza stars [earn a roof sign and a scooter](42-jobs.md#what-stars-earn).
- **Ending.** The shift ends after 5 deliveries, when an order's time runs out ("the pizza got cold"), or with **X**. Your total deliveries, total stars and best shift are saved.

## Photo spots

- Every named peak and every viewpoint in OpenStreetMap is a photo spot. Unnamed viewpoints are named after their nearest street within 400 m ("Lookout on Ridgewood Avenue"), or else "Hilltop Lookout".
- **Subjects.** Each spot gets a subject to photograph: Mt. Tamalpais (its East Peak), Richardson Bay (the open water nearest the middle of the bay), or downtown Mill Valley. It takes the farthest one, at least 600 m away, with a clear line of sight over the terrain from 2 m above the spot. Spots with none are skipped.
- **Taking a photo.** Within 25 m of the spot, press **P** with the camera facing within 30° of the subject. Facing the wrong way gives a hint ("Turn toward Richardson Bay"). Elsewhere, **P** says where the nearest untaken spot is.
- A photo saves a small picture of the view in your album, which is kept in the browser.

## Saving

Progress is saved under `anything-simulator.activities.v1` and photos under `anything-simulator.photos.v1`. Anything unreadable or out of range is dropped: unknown trials, times that aren't positive, counts that aren't whole numbers, and unknown photo spots. Storage that is blocked or full keeps the game running unsaved.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Trial routes | `tests/unit/activities.test.ts`, on the real map: all four trials are found, 1.2 km or longer, continuous (no gap over 1 m), and start on their road. Climbs start at their lowest end. Checkpoints are 200–250 m apart. |
| Medal times | A straight 1 km road's reference time is 1000/28 s plus the time lost accelerating. A tight bend lowers the speed through it. Gold < silver < bronze, and each trial's bronze needs an average under 26 m/s. On the real roads, a stand-in player driving briskly (8 m/s² in the bends) takes gold in the car waiting at each trial, and a careful one in a Maluch takes silver or bronze. A gold saved before the times got harder loads as gold. |
| Time trial run | In a scripted run, E in the start gate starts the countdown and stopping there doesn't, the car waits a meter behind the line, 3, 2, 1 follow the dark, gates passed out of order don't count, and finishing within the gold time saves gold and the time. Leaving the vehicle abandons the run. |
| A clear road (`race-course.test.ts`, `town-host.test.ts`) | On the real map each course covers its whole road and the streets that join it. A held one loses its cars at once and gets none for a minute, nobody crosses it, and its animals go; afterwards the cars come back. Two racers hold it until both are done. On the server only somebody by the start gate can close it, and leaving opens it. |
| Splits | A second run compares each checkpoint with the best run's: ahead, behind, or level. A slower finish keeps the old best and its splits; a faster one replaces both. Saved splits that don't match the trial's gates, or aren't increasing, are dropped and the best time kept. |
| Ghosts (`trial-ghosts.test.ts`) | On the real map a run driven in the simulation plays back within 20 cm of where the car was. The vehicle's own best is chased, or the quickest of all; a slower run doesn't replace it; Realistic is kept apart. A run with a jump in it or a change of driving model isn't kept. A route keeps four vehicles and never drops the quickest. Saves load back, and damaged or misplaced ones are dropped alone. Splits and messages name the ghost's vehicle when it isn't the record. |
| Ghosts (e2e) | A finished trial raced again has the ghost of the first run ahead of a car that waits, and none once it's ended. |
| Racing again | Delete during a run, or within 30 s of its end, puts the vehicle stopped behind the start line facing the route and starts the countdown. It does nothing on foot, after 30 s, or once another activity starts. In a wrecked or flooded vehicle it isn't offered, so Delete tows it home; once towed it is again. |
| R and Delete apart (e2e) | On a BMX with the pistol out during a run, R reloads the pistol and the run goes on at its checkpoint; Delete puts the bike back in the start gate counting down. |
| Lost dog | Talking to Maya starts the search. The search circle holds Biscuit but isn't centered on him. Bark hints name the right direction, and each bark is heard from where he is. Walking up finds him, he follows, and reaching Maya counts a rescue. |
| Deliveries | Talking to Chef Gio starts a shift. Order targets are houses 400–1800 m away, at the curb. Delivering early gives 3 stars, and time running out ends the shift. |
| Photos | Every spot has a subject in line of sight. P near a spot facing the subject takes the photo, and facing away gives a hint. |
| Saving | Saved progress loads back. Bad data (unknown trial, a negative time, a fractional count, an unknown photo) is dropped without losing the rest. |
| Ending early (`mission-end.test.ts`, `activities.test.ts`) | X asks, and a second X within 4 s ends it; later, or about something else, it asks again. The first thing running is the one ended. A time trial is named by its name, Gio's shift as the pizza shift, and nothing running has no name. |
| In the browser | The e2e test presses E in a start gate, sees the screen go dark and 3-2-1 hold the car behind the line, drives the time trial to its first checkpoint, presses Delete to race again from the start gate, sees a split against a saved best, presses X once to be asked and again to end it, finds Biscuit and brings him home, delivers a pizza, ends the shift from the pause menu's End button (answering its dialog), and takes a photo, checking the HUD and journal along the way. |
