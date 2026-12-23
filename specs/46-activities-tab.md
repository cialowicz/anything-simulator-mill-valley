# The Activities tab

**Status** — Implemented

A menu tab that shows what there is to do, each with a button that takes you straight to it.

In **Racing & time trials**, the **Garage** button on [Formula racing](64-formula-racing.md#4-from-the-menu-to-the-flag) takes the player to the circuit and opens garage 01 for practice, an AI sprint or a LAN grid. List Formula racing, the sports car, the pit bike and the 18-wheeler in that order before the timed road courses. Follow the road courses with a single row for Grandma Dot. Searching for `speedboat` finds her under Racing & time trials. Keep the existing medals, destinations and actions.

## The tab

- **Activities** is the menu's second tab, after **Stories** and before **Locations** ([the tabs](41-menus.md#tabs)).
- **The stories aren't here.** The Night Things, The Tide Things, Fire Season, Blackout, The Last Clutch and Santa's rescue have their own tab, [Stories](41-menus.md#stories); their rows below (under Stories) say how their cards read there.
- It lists the sections below, each with its name, a sentence or two about it, and a row for each thing to do: an icon, a name, how far you've got where there's something to say, and a button.
- **The icon** is an emoji for the kind of thing it is: 🥾 hiking (the lost hiker), ⛷️ the ski runs, 🚵 downhill mountain biking, ⛸️ ice skating, 🚕 the taxi, 🍕 pizzas, 🚒 fires, 🚓 police missions, 🛩️ seaplane tours, 🏁 a time trial, 🐴 the horses, 🦖 the dinosaur park, and so on (`activityIcon` in `src/gameplay/icons.ts`; a row it doesn't name gets its section's). Screen readers skip it. A winter row's ❄ and an autumn row's leaf still come before the name.
- **Laid out like the places** ([the place picker](13-navigation.md#the-place-picker)): the title **Activities**, a search box (**Search activities**), the sections in a column on the left with how many rows each lists, and every row beside them in one list that scrolls by itself, each section's name staying at the top while its rows scroll under it. Pressing a section scrolls the list to it, and the section at the top of the list is lit. On a narrow tab the sections are a row of chips above the list.
  - Search narrows the rows to those where each word typed starts a word of the row's name, its status or its section's name (`taxi` finds the taxi job, `gold` the trials with a gold medal). A section with no row left goes; Enter presses the first row's button; with nothing left, a line says so. Typing a letter on the tab starts a search, as on Travel.
  - Before you've played the list is at most 26rem tall, in the scrolling start menu; paused, it fills the card.

| Section | Rows | Status | Button | Takes you to |
| --- | --- | --- | --- | --- |
| Stories (their own tab) | The Night Things | "Mission 1 of 9 · Strange Things", "Mission 3 of 9 · Report", or "Finished" | **Start** before it's begun, then **Continue** (none once finished) | Whoever the story wants you to talk to; on a field mission, the fast-travel place nearest its goal |
| | [The Tide Things](49-the-tide-things.md), the second act | "After The Night Things" until the first act is over, then "Mission 2 of 8 · Glow Watch", and "Finished" once it's over | **Continue** (none before the act, once it's finished, or with nowhere to go yet) | As for The Night Things; for the *Sea Pickle* (Dee's Boat and The Tide Mother, once briefed), the dock she's moored at |
| | [Fire Season](63-fire-season.md#the-story) | "Not started", "Mission 3 of 8 · Smokejumpers", "Finished · Crew helmet earned" | **Start**, **Continue** or **Play again**. In winter switch to summer | Nowhere first: it cuts straight to the mission |
| | [Blackout](45-mesozoic-mountain.md#the-story-blackout), the island story | Its current objective, "Not started", or "Finished · Apache earned" | **Go** | In front of the ranger post at the landing |
| | [The Last Clutch](55-muir-woods.md#the-last-clutch) | "After Tide Pools", "A glow up Redwood Creek, at night" or "Smashed" | — (finding it is the point) | — |
| | [Santa's rescue](48-seasons.md), ❄ Winter | Its step, or its best delivery | **Go** | Juniper at Pantoll |
| Mesozoic Mountain | Explore the dinosaur park | — | **Go** | Mesozoic Mountain Landing |
| | Field guide and ranger jobs | "3 of 9 dinosaurs · 1 of 4 jobs" | **Go** | Mesozoic Mountain Landing |
| Flight challenges | Hang glider (Wren), Gyrocopter (Kestrel), Jet pack (Swift) | "1 of 3 medals" | **Go** | The instructor, who offers [their challenges](43-flight-challenges.md) |
| Racing & time trials | 🏎️ Formula racing | Practice · AI race · LAN race | **Garage** | Garage 01 at Lagunitas Ridge |
| | ⏱️ [Lap times in any vehicle](83-ridge-lap-times.md) | Vehicles timed and your best lap | **Choose** | The pit lane's board, open |
| | 🛣️ Drive Lagunitas Ridge | Lagunitas Ridge Racetrack | **Go** | Beside the sports car |
| | 🏍️ Ride a pit bike | Ridge Paddock | **Go** | Beside a pit bike |
| | 💯 [Driving points](84-driving-points.md) | Best chain and total | **Go** | Beside the sports car at Lagunitas Ridge |
| | 🚛 Drive the 18-wheeler | Richardson Bay Airfield | **Go** | Beside the transporter |
| | Each [time trial](24-activities.md#time-trials) and [rally stage](85-rally-stages.md) | "Gold · 1:42.3", "No medal · 2:10.0" or "Not raced" | **Go** | Beside the car waiting by its start gate |
| | 🚤 Speedboat races and sugar run (Grandma Dot) | "1 of 3 medals" and any [dash record](71-grandma-dots-speedboat-trip.md) | **Go** | Grandma Dot on her dock in Tiburon, who offers [her challenges](47-speedboat-challenges.md) |
| [Outdoors](69-outdoors-and-seasons.md#outdoors) | Mountain biking and skiing on Mt. Tam | Autumn or Winter and golds won | **Go** | Birch at Gardner Lookout |
| | Ice skating and snowshoes | Winter | **Go** | The chosen rack |
| | Sailing | Boat in use if unavailable | **Go** when available | Beside the sloop at Sausalito Yacht Club |
| | Ride and tame horses | Wild horses tamed | **Go** | Horse Hill Stables |
| | The Dipsea | Summer and best place or race hours | **Go** | Marshal June at Lytton Square |
| Jobs | Pizza deliveries, Taxi, Ambulance, Fires, Wildfire, First Smoke, Backburn, Police missions, Seaplane tours, Cargo drops, Air attack, Danger Close, Burnover, Red Flag Day, Smokejumpers, You Have the Radio, each with who gives it | Runs done, once you've done one, with what the taxi's and pizzas' [stars earn next](42-jobs.md#what-stars-earn) (Wildfire, Air attack and the Fire Season missions: contained, lines laid, crews brought out, days held, jumps, ridges or nights held, smokes found, and best stars, and **Clear, dry days only** while they aren't offered) | **Go** | The person who gives it |
| Around town | Find Biscuit | Times found | **Go** | Maya |
| | [Adopt a pet](79-pets.md) | Visit the nearest pet store | **Go** | On foot facing the closest shop door, measured from your position when you choose Go |
| | [Pet stores](79-pets.md), one row for each of the four neighborhoods | Adopt a companion for free | **Go** | On foot within reach of the door |
| | [Shineology and Mill Valley Car Wash](77-car-washes.md), one row each | Stop on the belt before the brushes for a free repair | **Go** | On foot beside the entrance |
| | Photo spots | "3 of 45" | **Nearest new spot** (none once all are taken) | The nearest spot you haven't photographed, facing its subject |
| | Presents, snowplow routes, Halloween and Bolinas events | Required season and progress | **Go** when unlocked | The selected event |
| | Launch off Vindicators Viewtower | — | **Go** | The tower's forecourt ([the launch](53-hero-headquarters.md#launch-platform-3556-m)) |
| | Suit up at Vindicators Viewtower | — | **Go** | The tower's forecourt ([the Suit Station](56-suit-station.md)) |
| | Golden acorns | "3 of 20 found" | — (they're hidden: finding them is the point) | — |
| | Discover places | "4 of 40 · gold paint at 10", then "· gold paint earned" | — | — |
| | Hold off the military ★★★★★ | "12 police takedowns in one chase, then 4 minutes" | — (it comes to you: [five stars](32-wanted.md#five-stars-the-military)) | — |
| Hero rescues | One row for each hero ([rescues](57-rescues.md#activities-journal-and-saving)) | "2 of 3 won · 1 gold, 1 silver", "1 rescue · no medals yet", or "Coming soon" | **Go** (none while coming soon) | The lounge outside Vindicators Viewtower's Mission Room |

Statuses are up to date whenever the menu opens.

**Seasonal rows stay visible.** Search includes the season. A solo player choosing **Go in Winter** switches to winter before travelling. In multiplayer the host confirms a shared change and guests see which season to request. See [seasonal actions](69-outdoors-and-seasons.md#finding-and-choosing-an-activity).

**No button where there's nothing to do yet.** A row that's locked keeps its status, which says why, and has no button until it opens: the delivery round before Santa's rescue is done.

**Play as a dinosaur** in Mesozoic Mountain opens the [species picker](76-play-as-a-dinosaur.md#pick-a-dinosaur) on You. It leaves the player in place.

## Going there

- A button does what a [fast-travel button](13-navigation.md#places) does: you're put there on foot, the town fills in around you, and the game resumes. From the start menu it starts the game. It leaves **Start at** as it was.
- **It asks before ending what's running**, as all fast travel does ([Ending early](24-activities.md#ending-early)): *Fast travel ends the taxi shift. End it and go?* Cancel stays in the menu with it running; OK ends it and goes, so the one you're heading for can start.
- **A time trial's car** is brought back to its spot, repaired, if you'd left it somewhere else. Not in a multiplayer town, where vehicles stay where they're left.
- **Not allowed** where fast travel isn't (in a match, in jail, with the police after you, knocked out or held). You're told why, and the running activity carries on.

## Where you land

- **A person.** A few steps from them, usually about 4 m, facing them, with no car close enough for **E** to get into instead. Walking straight up, they're the first person **E** reaches, even where someone else stands beside them (Chief Ruiz and Dana).
  - The best spot is dry, level ground off the road, clear of buildings, trees and vehicles, with no wall, tree or car between you and the camera behind you. Where a fast-travel place is within 15 m of them (Wren, Sergeant Ogden), that's tried first.
  - Where there's no room for that, the nearest place that can see them, in front of them if possible.
- **A time trial.** A car waits off the road by each start gate (or, where a slope leaves no room, at the side of the street), at least 22 m from it and no more than 70 m, behind the gate where there's room, facing it, with nothing solid between them and no slope over 1 in 4. It is a parked vehicle like any other: it goes home once out of sight. You land beside it.
- **A photo spot.** Within 25 m of the spot, a few steps clear of its camera, facing its subject.

## Keeping it current

The tab must list everything there is to do. When you add an activity, add its row (and, for a new kind of thing, its section) in the same change. The build checks what it can:

- Every person who gives an activity must have a row, or the typecheck fails.
- Every kind of saved activity progress must name the rows that show it, or the typecheck fails.
- Every time trial and flight challenge on the map must be reachable from a row (`activity-list.test.ts`).

Things to do with no person or activity progress, like riding the horses, the story's acorns and discoveries, or Mesozoic Mountain's story and extras, can't be checked: add their rows by hand. `CLAUDE.md` says so too.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Rows (`activity-list.test.ts`) | On the real map the sections are in order, each with a sentence, and the stories are in none of them. Every giver, time trial and flight challenge has a row that leads to it, and every row with a fast-travel place names one the map has. |
| Statuses (`activity-list.test.ts`) | Fresh, the story says mission 1 and trials say Not raced. With saved records, the story's mission, the medals and times, the challenge medals and the photos taken show, and a finished story or a full album has no button. Horses tamed, acorns found and places discovered are counted, discoveries saying when gold paint is earned; acorns and discoveries never have a button. Locked rows have no button: the delivery round before the rescue. Seasonal rows stay visible and name their season. |
| Story (`activity-list.test.ts`) | At each mission Continue leads beside the person to talk to, or on a field mission to the fast-travel place nearest the goal. |
| Landing spots (`activity-list.test.ts`) | Every giver, story person and photo spot has somewhere to land as above, walking up to a giver reaches them first, and Nearest new spot skips the photographed ones. |
| Trial cars (`activity-list.test.ts`) | Each trial has a car 22–70 m from its gate, off the road, with no building between them. |
| Tabs (`menu-tabs.test.ts`) | The tabs are Stories, Activities, Locations and You ([tabs](41-menus.md#tabs)). |
| Travel (`activity-list.test.ts`) | Fast travel says whether it went, not in a match or knocked out. A parked car is fetched back to its spot, but not one you're in or one in a shared town. |
| Chef Gio (`activities.test.ts`) | He stands within 12 m of a street, with nothing between. |
| Icons (`icons.test.ts`, `activity-list.test.ts`) | Every row on the real map gets one emoji, each section has its own, and the named ones are right: the lost hiker 🥾, ski runs ⛷️, mountain biking 🚵, the taxi 🚕, a time trial 🏁. |
| Layout (e2e, `46-activities-tab.spec.ts`) | The column names the eight sections in order with their counts, with no story among them. Racing & time trials has fourteen rows. Typing *speedboat* leaves only Grandma Dot there. Typing *taxi* leaves the Taxi row alone, under Jobs, with 🚕 before its name, and Enter goes to Lou. Pressing Jobs in the column lights it. |
| In the browser (e2e, `46-activities-tab.spec.ts`) | Paused, the Activities tab lists the sections. Go beside Taxi resumes the game on foot near Lou, and E talks to him. During the taxi shift, the pause menu offers End the taxi shift, and cancelling a ski trip keeps the shift and season. Accepting travel to a road trial lands you beside its car. |
