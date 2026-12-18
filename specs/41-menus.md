# Menus

**Status** — Done: the words, the loading bar, the pause menu, the start row next to Play, and the pause menu as a card. In progress (2026-12-10): the tabs become Stories, Activities, Locations and You, Settings and Controls move behind a Settings button, and the how-to-play cards give way to the Stories tab.

The start menu, the pause menu, and the screen you see while the game loads.

## The words

- **The title** is **Anything Simulator**, with **Mill Valley, CA** under it, sized so that the intro, Play and the choices beside it all fit on a laptop's screen without scrolling. Where the menu does scroll (a long tab, a short screen), it scrolls by wheel, trackpad or touch without a scrollbar of its own, which would stand in the middle of the screen. Above it, the eyebrow says **Free roam**. The pause menu leaves the eyebrow, title and intro out ([the pause menu](#the-pause-menu)).
- **The intro** pitches the whole map: driving, flying, sailing and swimming the real Mill Valley and the Marin coast, from Mt. Tam to Bolinas and Sausalito, alone or with friends. When the mouse can't be captured it says so, and asks you to press Play or Resume again: then it shows in the pause menu too, under the strip (see [the prototype](01-browser-prototype.md)).
- **Controls** is grouped by what you're doing: On foot, Dinosaurs, Superheroes, Driving, Flying, Helicopters, Boats, and Everywhere. Every key the game binds is listed: 1–5 (bat, pistol, shotgun, rifle, RPG), Q, R, B (binoculars, or the cargo ramp), C (dive, or center the yoke), E, F (a hero's car, a fighter's missile, the Apache's rockets), G (gear), H, J, L, M, P, T or Enter (chat), V, X, Z (emotes), K (the AC-130's gunner), Tab, Delete and Esc. The in-game key strip under the HUD stays as it is: it already follows what you're doing.

## Next to Play

The choices you make before setting off sit beside the **Play** (or **Resume**) button, not in a tab:

- **Start at**: a button naming where you start (remembered). Pressing it opens the **Locations** tab, where [the place picker](13-navigation.md#the-place-picker) chooses it. Only before you've played: paused, Locations jumps you to a place instead.
- **Your car** ([your car](25-your-car.md)), before playing and paused alike.
- **Season**: a toggle for **☀ Summer**, **Autumn** and **❄ Winter** ([seasons](48-seasons.md)), always in view, before playing and paused. It's the Season setting, saved and applied like the rest, and the host's in a lobby ("Set by the host").
- **Time of day** and **Weather**: the Time of day and Weather settings ([settings](09-settings.md#other-settings)), as lists, under Season and always in view, before playing and paused. Like the season they're the host's in a lobby, and say "Set by the host".
- **Graphics**: a toggle of **Low | Medium | High | Ultra**, styled like Season's, always in view, before playing and paused. It's the Graphics setting ([settings](09-settings.md#graphics-levels)), and each player's own, lobby or not. On the first visit ever nothing is chosen, and Play, the stories' buttons and Join game wait for a pick ([picking a level first](09-settings.md#picking-a-level-first)).

**Join game**, when the game is served from the Mac, sits under Play.

The toggles always show every choice in full: the column of controls is never narrower than Season's or Graphics', and when there isn't that much room beside Play the choices drop under it instead. The lists take whatever width is left.

On a phone held upright the menu takes the screen's width, less a margin each side, over a darker backdrop. Each choice's name sits above it, so the toggles, the lists and the three how-to-play cards show in full. Nothing runs past the menu's edge, where it would be cut off.

## Tabs

- Under all that, the rest of the menu sits in four tabs, one shown at a time, the same before playing and paused:
  - **Stories**: [the stories](#stories), each on its own card.
  - **Activities**: [what else there is to do](46-activities-tab.md), each with a button that takes you there, laid out like the places.
  - **Locations**: [the place picker](13-navigation.md#the-place-picker), with **Directions** under it. Before playing it picks where you start; paused, it jumps you there.
  - **You**: **Character**, and playing as a Human, a Superhero or a [Dinosaur](76-play-as-a-dinosaur.md). Pick the hero or species here too.
- **Settings** is a button at the end of the tabs' line, looking like one of them. It opens Settings where the tab's page goes, and lights; pressing a tab, or the gear again, brings back the tabs. Settings is one page that scrolls, in three parts under their headings:
  - **Settings**: traffic, blood and gore, the mouse, flying, volume and full screen ([settings](09-settings.md)); the season, time of day, weather and graphics stay beside Play.
  - **Your save** ([below](#your-save)).
  - **Controls**: the keys, grouped as above, the touch controls on a touch screen, and the map data and credits link.
- On a first visit (the story not begun, and no story's button nor Play pressed before) the menu opens on **Stories**; after that, on **Locations**. Clicking a tab, or the arrow keys on a focused tab, switches; the tabs are a real tab list, so screen readers name them. The tab you had open is kept while you play, so pausing comes back to it.

## Stories

The **Stories** tab has a card for each story in every season. [Seasonal actions](69-outdoors-and-seasons.md) name the switch before launch. Cards appear in this order.

| Story | What it says | Its button |
| --- | --- | --- |
| **The Night Things** | Monsters creeping out of the hills, and Mayor Rosa waiting downtown. Nine missions. | **Start** before it's begun, then **Continue**, beside whoever's next; none once it's finished |
| **The Tide Things** | The second act, after The Night Things: something from the sea. | **Continue** in the second act |
| [**Fire Season**](63-fire-season.md#the-story) | One fire on Mt. Tam, and the crew that stops it. Eight missions, summer and autumn only. | **Start**, **Continue** or **Play again**, which cuts straight to the mission from wherever you are. In winter the action switches to summer |
| **Blackout** | Mesozoic Mountain's island story: a storm, the power out, and the T. rex loose. | **Go**, to the ranger post |
| **The Last Clutch** | One clutch of eggs got away up Redwood Creek in Muir Woods, after Tide Pools. Seen only at night. | None: finding it is the point |
| **Santa's rescue** (❄ Winter) | Santa's sleigh is down on Mt. Tam: find him and his reindeer, and help Hal fit new runners. | **Go** to Juniper at Pantoll, **Go in Winter** outside winter |

- Each card has the story's icon, its name, a sentence about it, how far you've got (the same as it said on the Activities tab), and its button. A button works as an Activities button does ([going there](46-activities-tab.md#going-there)): before playing it starts the game there, paused it takes you there, asking first if something's running.
- **New story**, under the cards, starts the main story (The Night Things and The Tide Things) over, asked first; in co-op only the host can, for everyone.
- **On a first visit** a line over the cards says **New here? Start The Night Things, or press Play to just explore.** Paused, or after the first visit, there's no line.
- These stories aren't on the Activities tab.

## The first visit

- The intro says what the game is about: monsters creeping out of the hills, and Mill Valley needing help; follow the story, take on jobs, or just explore the real Mill Valley and the Marin coast.
- The menu opens on [Stories](#stories), with **New here?** over the cards.

## Your save

Everything the game keeps is kept in the browser, under keys that all start `anything-simulator`, listed in one place (`src/gameplay/saves.ts`) with what each holds and what kind it is:

- **Progress**: the story, jobs, trials, challenges and medals, Mesozoic Mountain, tamed horses, the island's Apache, photos.
- **Yours**: your character, your car, where you start, settings, your name in a lobby.
- **This device's**: its seat in a lobby, and whether a graphics level was picked here.

A key from before the list (`tamed-horses`, which had no prefix on an origin other GitHub Pages sites share) is moved to its place the first time the game loads; a newer save already there wins.

Settings has **Your save**:

- **Back up** downloads a file of your progress and yours (not this device's keys), to keep safe or carry to another device. Safari can clear a site's data after a week without a visit, so this is how a save survives that.
- **Restore** reads such a file, asks first, puts it in place and starts the game again. Its progress replaces this browser's: what the file lacks is cleared. A file that isn't a save of this game (including one whose keys are a list rather than named, which would have read as no progress and cleared it all, or whose version is below 1), or from a newer version, is refused and nothing changes.
- **Start over** asks first, clears every bit of progress and starts the game again; your character, car and settings stay.
- The first time you touch the page, the game asks the browser to keep its data rather than clear it, where the browser decides without asking you (Safari, Chrome and the rest). Not in Firefox: it would ask you in a prompt just as Play captures the mouse, which the prompt then blocks, and Firefox clears a site's data only when the disk runs short, not after a week unvisited (`asksBeforeKeeping` in `src/gameplay/saves.ts`).

## The pause menu

- Pausing shows the same menu as a pause menu: **Play** becomes **Resume**, and things only for starting (the title and intro, and where you start) are gone. **Locations** jumps you to a place. While an activity, the island story or a winter run is going on, an **End …** button beside Resume ends it, asked first, and fast travel asks before ending it ([Ending early](24-activities.md#ending-early)).
- **A card.** The pause menu is a card down the left of the screen, the paused game showing beside it: 64% of the screen's width, at most 60rem, nearly its full height (on a tablet held upright, the screen's width less a margin). From the top:
  - **The choices that stay beside Resume**, at the top: two columns, each name before its control, the names lined up and the controls lined up. On the left the lists, **Your car**, **Time of day** and **Weather**, all as wide as each other; on the right the toggles, **Season** and **Graphics**, also as wide as each other.
  - **The tabs and Resume** sit under the choices. On a landscape tablet with Join game visible, the card expands to at least 46rem when space permits, reserving 5rem for margins. All four tabs and Settings stay visible without swiping sideways, even with **Join game** on an iPad. **End …**, **Resume** and **Join game** sit on the right when there's room and below the open tab when space is tight.
  - **The open tab**, filling the rest. Locations and Activities fill it with their pickers, whose lists scroll by themselves ([the place picker](13-navigation.md#the-place-picker), [the Activities tab](46-activities-tab.md#the-tab)); Stories, You and Settings scroll inside it when they're longer.
  - Nothing outside the card scrolls, so the tabs, Resume and the strip stay in view.
- **On a phone held upright** the card takes the whole screen. The choices are one column, a name and its control on each line, the controls lined up. The four tabs and Settings fit on one line. **Resume** (and **End …**) go to the bottom, under the open tab, where a thumb reaches them. The pickers leave out their titles.
- **On a phone held sideways** (500 px tall or less) the card is the screen's width less the margins, the choices are one row that scrolls sideways, and the pickers leave out their titles.
- On a touch screen the ❚❚ button pauses, as before.
- **Focus.** Pausing puts the keyboard focus on **Resume**, so Enter goes back in. The journal opens with its **Close** button focused, and the garage and the character creator with their **Done** buttons, so Enter or Space closes them. No focus ring is drawn around a button focused this way, even after the browser window loses the focus and gets it back (switching apps, taking a screenshot); moving the focus yourself (Tab) draws them as usual. A ring that is drawn shows whole, not cut off by the edge of the menu.
- Closing a conversation, the journal or the garage goes back to the game once the mouse is captured (or the touch controls are back). If the browser refuses the mouse, the game stays paused behind the menu, rather than running there unseen.

## Loading

- While the game loads, a card in the middle of the screen, over the menu, holds a bar that fills and the line under it saying what's happening. Being fixed to the screen, it shows however the menu is scrolled, even on a short screen. Play stays disabled until it's done; then the card goes, and the line at the top of the menu, above the title, says **Ready to play** (paused, nothing).
- **Every wait shows the same card.** While fast travel builds the town where you're going, the card is back in the middle of the screen, saying **Building the town…** with its bar filling as the town is built, and Resume waits ([jumping](13-navigation.md#jumping)).
- Play's waiting holds after a reload too (Start over, Restore, Try again): Firefox would otherwise put back a button's state from before the reload, and Play would look ready while the game was still loading.
- If the game can't start, the card stays in the middle of the screen: its bar goes, a **Try again** button reloads, and the line says why: the map couldn't be downloaded (check your connection), the game has just been updated (try again to load the new version), the browser is too old, 3D graphics (WebGL 2) wouldn't start, or else what went wrong.
- If something throws during play, a banner over the game says so, with **Reload** and **Dismiss**, instead of leaving a frozen picture.
- **Downloading** takes the bar's first three quarters, by bytes: "Downloading Mill Valley… 12 of 24 MB". The total is the two map files' sizes as the build saw them, not what the server says: GitHub Pages compresses both on the way, so the length it sends is not the length that arrives. The map is asked for by its version, a hash of both files the build saw (`mill-valley.json?v=…`), so no cache hands new code an old map. If a file still turns out another size, the page itself is from before a deploy: the game doesn't try to read a map it wasn't built for, and says it has just been updated, with **Try again**. (In development, where the map can be rebuilt under a running server, it loads anyway: the line counts megabytes and the bar holds.)
- Then a step for each stage: **Reading the map…** (78%), **Building the town…** (86%) and **Waking up the townspeople…** (95%). The page gets to draw between stages, so the bar moves while the town is built. The bar never goes backwards.
- Each file is read into one buffer of that size, and [the terrain file](03-mill-valley-map.md#the-terrain-file) is unzipped into one buffer of the map's size during **Reading the map…**, so the map isn't held twice while loading (the iPads are short of memory).

## Acceptance checks

| Check | Expectation |
| --- | --- |
| Mouse refused (e2e, `22-story.spec.ts`) | With pointer capture refused, closing the journal leaves the game paused. |
| Tabs (`menu-tabs.test.ts`) | The tabs are Stories, Activities, Locations and You, before playing and paused. Arrow keys step through them and wrap around. A first visit opens on Stories, any other on Locations. |
| Pause tabs with Join game (e2e, `41-menus.spec.ts`) | With Join game showing on a tablet in either orientation, Stories through You and Settings are fully visible together. At 1024 × 680, check a second time with 0.04em extra letter spacing. Selecting You opens the character controls without scrolling the tab list. |
| Tabs and pause (e2e, `41-menus.spec.ts`) | After a first visit the start menu shows the Locations tab; Start at, Your car, Season, Time of day, Weather and Graphics show beside Play, in that order, whichever tab is open. Settings opens Settings, with Your save and Controls, in place of the tab and lit; a tab brings the tabs back. Pausing shows Resume and the Locations tab with places to jump to and no Start at, while Your car, Season, Time of day, Weather and Graphics stay; Settings still opens there. |
| The pause card (e2e, `41-menus.spec.ts`) | Paused, on a laptop (1440 × 900), a tablet held either way (1180 × 820, 820 × 1180) and a phone held either way (390 × 844, 844 × 390): the card is on the screen and nothing in the menu runs past it; the tabs and Resume are in view, the tabs on one line under the choices; the Locations list is under the tabs and has at least three rows in view; and on a phone held upright Resume is under the list. On the laptop and tablets Resume is on the tabs' line, the three lists start at one edge and are one width, as are the two toggles, and the groups are a column beside the list; on the upright phone the five controls start at one edge, and the groups are a row of chips above the list. |
| Season toggle (e2e, `41-menus.spec.ts`) | Clicking Winter beside Play turns the season to winter and saves it; Summer turns it back. |
| Loading bar (`startup.test.ts`) | The download fills 0–75% by bytes and says how many of how many MB; without a size it says how many MB and holds. Each stage says its line and moves to its share, and nothing moves it back. Done, it's hidden and its card leaves the middle of the screen; failed, the card stays there. Shown again for a wait, it's back in the middle, empty, saying what the wait is for, and fills by the progress it's given, never back. |
| Failures (`startup.test.ts`, `map-pack.test.ts`) | A map of another version than the code is refused, and the line says the game has just been updated; the map is asked for with its version. A failed, short or damaged download blames the connection; a browser without gzip streams is called too old; a graphics failure names WebGL 2; anything else is quoted briefly. The browser's own noise during play isn't reported. |
| Failures (e2e, `41-menus.spec.ts`) | With the map's download cut off, the line says so and **Try again** shows. An error thrown during play raises the banner, and **Dismiss** removes it. |
| Loading (e2e, `41-menus.spec.ts`) | Loading the game, the bar's card sits in the middle of the screen, on screen, only moves forward, passes between 10% and 75% during the download, ends at 100%, and the line says how many of how many MB, then each stage, then **Ready to play**, with the bar gone. |
| First visit (`first-run.test.ts`) | Someone at the story's first mission who hasn't pressed Play or a story's button is new; once they have, or further on, they aren't. |
| Stories (`activity-list.test.ts`) | The stories are The Night Things, The Tide Things, Fire Season, Blackout, The Last Clutch and Santa's rescue, in that order, each with a sentence about it, and none of them is in an Activities section. The Night Things' button says Start, then Continue once begun. |
| Stories (e2e, `41-menus.spec.ts`) | On a fresh browser the menu opens on Stories, with New here? over the cards: The Night Things (with Mission 1 of 9), The Tide Things, Fire Season, Blackout and The Last Clutch (no button), and no Santa in summer; Activities lists none of them. Start on The Night Things puts you beside Mayor Rosa and the greeting goes. After a reload the menu opens on Locations, and Stories has no New here?. |
| Your save (`saves.test.ts`) | Every key is the game's own and listed once. The old horse key moves, without overwriting a newer save. A backup holds progress and yours, not the lobby seat, and restoring it elsewhere replaces that browser's progress and keeps its seat. A file that isn't a save changes nothing. Start over clears progress only. |
| Your save (e2e, `41-menus.spec.ts`) | With some story progress and an old horse save, the horses move on load; Back up downloads them; Start over clears the story and reloads, with Play disabled again until the game has loaded; Restore from the file brings it back. |
| Focus (e2e, `41-menus.spec.ts`) | Pausing with Esc leaves Resume focused, with no ring around it until Tab and Shift+Tab bring the focus back; the journal opens with Close focused, ringless. |
| Menu text (`tests/unit/menu-text.test.ts`) | Controls has the seven groups and names each bound key next to what it does; the intro mentions Bolinas and no longer offers only the pickup race. |
