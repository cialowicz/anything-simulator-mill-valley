# Menus

**Status** — Done: the words, the loading bar, the tabs, the pause menu, and the start row next to Play.

The start menu, the pause menu, and the screen you see while the game loads.

## The words

- **The title** is **Anything Simulator**, with **Mill Valley, CA** under it, sized so that the intro, Play and how to play all fit on a laptop's screen without scrolling. Where the menu does scroll (a long tab, a short screen), it scrolls by wheel, trackpad or touch without a scrollbar of its own, which would stand in the middle of the screen. Above it, the eyebrow says **Free roam**, or **Paused**.
- **The intro** pitches the whole map: driving, flying, sailing and swimming the real Mill Valley and the Marin coast, from Mt. Tam to Bolinas and Sausalito, alone or with friends. Paused, it says so instead (see [the prototype](01-browser-prototype.md)).
- **Controls** is grouped by what you're doing: On foot, Superheroes, Driving, Flying, Helicopters, Boats, and Everywhere. Every key the game binds is listed: 1–5 (bat, pistol, shotgun, rifle, RPG), Q, R, B (binoculars, or the cargo ramp), C (dive, or center the yoke), E, F (a hero's car, a fighter's missile, the Apache's rockets), G (gear), H, J, L, M, P, T or Enter (chat), V, X, Z (emotes), K (the AC-130's gunner), Tab, Delete and Esc. The in-game key strip under the HUD stays as it is: it already follows what you're doing.

## Next to Play

The choices you make before setting off sit beside the **Play** (or **Resume**) button, not in a tab:

- **Start at**: where you start ([in its groups](13-navigation.md#places), remembered). Only before you've played: paused, the places to jump to are in **Travel**.
- **Your car** ([your car](25-your-car.md)), before playing and paused alike.
- **Season**: a toggle between **☀ Summer** and **❄ Winter** ([seasons](48-seasons.md)), always in view, before playing and paused. It's the Season setting, saved and applied like the rest, and the host's in a lobby ("Set by the host").
- **Time of day** and **Weather**: the Time of day and Weather settings ([settings](09-settings.md#other-settings)), as lists, under Season and always in view, before playing and paused. Like the season they're the host's in a lobby, and say "Set by the host".
- **Graphics**: a toggle of **Low | Medium | High | Ultra**, styled like Season's, always in view, before playing and paused. It's the Graphics setting ([settings](09-settings.md#graphics-levels)), and each player's own, lobby or not. On the first visit ever nothing is chosen, and Play, the how-to-play cards and Join game wait for a pick ([picking a level first](09-settings.md#picking-a-level-first)).

**Join game**, when the game is served from the Mac, sits under Play.

The toggles always show every choice in full: the column of controls is never narrower than Season's or Graphics', and when there isn't that much room beside Play the choices drop under it instead. The lists take whatever width is left.

On a phone held upright the menu takes the screen's width, less a margin each side, over a darker backdrop. Each choice's name sits above it, so the toggles, the lists and the three how-to-play cards show in full. Nothing runs past the menu's edge, where it would be cut off.

## How to play

Under Play, every time the start menu shows (not the pause menu), three cards in a row offer how to play:

- **The story** (plays, with directions to Mayor Rosa), or **Continue the story** (plays, with directions to the current goal) once it's begun.
- **Jobs** (opens the Activities tab, at the jobs).
- **Just explore** (plays, with no directions).

On a first visit (the story not begun, and none of them nor Play pressed before), the line above them says **New here? How would you like to start?**; after that, **How would you like to play?**

## Tabs

- Under all that, the rest of the menu sits in five tabs, one shown at a time:
  - **Activities**: [what there is to do](46-activities-tab.md), each with a button that takes you there.
  - **Play**: directions and **New story**. Paused, it's called **Travel**: the places to jump to, [in their groups](13-navigation.md#places), each under its name.
  - **You**: **Character**, and playing as a Human or a Superhero (and which hero).
  - **Settings**: traffic, blood and gore, the mouse, flying and volume (the season, time of day, weather and graphics are next to Play), as before ([settings](09-settings.md)), and [your save](#your-save).
  - **Controls**: the keys, grouped as above, and the map data and credits link.
- The **Play** tab is open to start with. Clicking a tab, or the arrow keys on a focused tab, switches; the tabs are a real tab list, so screen readers name them. The tab you had open is kept while you play, so pausing comes back to it, except that pausing from the **Play** tab opens **Travel**.

## The first visit

- The intro says what the game is about: monsters creeping out of the hills, and Mill Valley needing help; follow the story, take on jobs, or just explore the real Mill Valley and the Marin coast.
- [How to play](#how-to-play) greets a first visit with **New here?**

## Your save

Everything the game keeps is kept in the browser, under keys that all start `anything-simulator`, listed in one place (`src/gameplay/saves.ts`) with what each holds and what kind it is:

- **Progress**: the story, jobs, trials, challenges and medals, Mesozoic Mountain, tamed horses, the island's Apache, photos.
- **Yours**: your character, your car, where you start, settings, your name in a lobby.
- **This device's**: its seat in a lobby, and whether a graphics level was picked here.

A key from before the list (`tamed-horses`, which had no prefix on an origin other GitHub Pages sites share) is moved to its place the first time the game loads; a newer save already there wins.

The Settings tab ends with **Your save**:

- **Back up** downloads a file of your progress and yours (not this device's keys), to keep safe or carry to another device. Safari can clear a site's data after a week without a visit, so this is how a save survives that.
- **Restore** reads such a file, asks first, puts it in place and starts the game again. Its progress replaces this browser's: what the file lacks is cleared. A file that isn't a save of this game, or from a newer version, is refused and nothing changes.
- **Start over** asks first, clears every bit of progress and starts the game again; your character, car and settings stay.
- The first time you touch the page, the game asks the browser to keep its data rather than clear it, where the browser decides without asking you (Safari, Chrome and the rest). Not in Firefox: it would ask you in a prompt just as Play captures the mouse, which the prompt then blocks, and Firefox clears a site's data only when the disk runs short, not after a week unvisited (`asksBeforeKeeping` in `src/gameplay/saves.ts`).

## The pause menu

- Pausing shows the same menu as a pause menu: the eyebrow says **Paused**, the title is smaller, the intro says so, and **Play** becomes **Resume**. Things only for starting (where you start, and how to play) are gone, and the places to jump to are in **Travel**. Your car, the season, time of day, weather and graphics stay beside Resume. While an activity, the island story or a winter run is going on, an **End …** button under Resume ends it, asked first, and fast travel asks before ending it ([Ending early](24-activities.md#ending-early)).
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
| Tabs (`menu-tabs.test.ts`) | Before playing the tabs are Activities, Play, You, Settings and Controls; paused, Activities, Travel, You, Settings and Controls. Arrow keys step through them and wrap around. |
| Tabs and pause (e2e, `41-menus.spec.ts`) | The start menu shows the Play tab; Start at, Your car, Season, Time of day, Weather and Graphics show beside Play, in that order, whichever tab is open. Settings and Controls each show their own panel and hide the rest. Pausing shows Paused, Resume and the Travel tab with places to jump to and no Start at, while Your car, Season, Time of day, Weather and Graphics stay; Settings still opens there. |
| Season toggle (e2e, `41-menus.spec.ts`) | Clicking Winter beside Play turns the season to winter and saves it; Summer turns it back. |
| Loading bar (`startup.test.ts`) | The download fills 0–75% by bytes and says how many of how many MB; without a size it says how many MB and holds. Each stage says its line and moves to its share, and nothing moves it back. Done, it's hidden and its card leaves the middle of the screen; failed, the card stays there. Shown again for a wait, it's back in the middle, empty, saying what the wait is for, and fills by the progress it's given, never back. |
| Failures (`startup.test.ts`, `map-pack.test.ts`) | A map of another version than the code is refused, and the line says the game has just been updated; the map is asked for with its version. A failed, short or damaged download blames the connection; a browser without gzip streams is called too old; a graphics failure names WebGL 2; anything else is quoted briefly. The browser's own noise during play isn't reported. |
| Failures (e2e, `41-menus.spec.ts`) | With the map's download cut off, the line says so and **Try again** shows. An error thrown during play raises the banner, and **Dismiss** removes it. |
| Loading (e2e, `41-menus.spec.ts`) | Loading the game, the bar's card sits in the middle of the screen, on screen, only moves forward, passes between 10% and 75% during the download, ends at 100%, and the line says how many of how many MB, then each stage, then **Ready to play**, with the bar gone. |
| How to play (`first-run.test.ts`) | Someone at the story's first mission who hasn't chosen is greeted as new; once chosen, or further on, they're asked how they'd like to play. The story's card reads The story until it's begun, then Continue the story. |
| How to play (e2e, `41-menus.spec.ts`) | On a fresh browser the cards show with New here?; Just explore plays with directions off; after a reload they show again, without New here?. Paused, they're gone. |
| Your save (`saves.test.ts`) | Every key is the game's own and listed once. The old horse key moves, without overwriting a newer save. A backup holds progress and yours, not the lobby seat, and restoring it elsewhere replaces that browser's progress and keeps its seat. A file that isn't a save changes nothing. Start over clears progress only. |
| Your save (e2e, `41-menus.spec.ts`) | With some story progress and an old horse save, the horses move on load; Back up downloads them; Start over clears the story and reloads, with Play disabled again until the game has loaded; Restore from the file brings it back. |
| Focus (e2e, `41-menus.spec.ts`) | Pausing with Esc leaves Resume focused, with no ring around it until Tab and Shift+Tab bring the focus back; the journal opens with Close focused, ringless. |
| Menu text (`tests/unit/menu-text.test.ts`) | Controls has the seven groups and names each bound key next to what it does; the intro mentions Bolinas and no longer offers only the pickup race. |
