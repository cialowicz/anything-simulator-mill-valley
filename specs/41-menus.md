# Menus

**Status** — Done: the words, the loading bar, the tabs and the pause menu.

The start menu, the pause menu, and the screen you see while the game loads.

## The words

- **The intro** pitches the whole map: driving, flying, sailing and swimming the real Mill Valley and the Marin coast, from Mt. Tam to Bolinas and Sausalito, alone or with friends. Paused, it says so instead (see [the prototype](01-browser-prototype.md)).
- **Controls** is grouped by what you're doing: On foot, Superheroes, Driving, Flying, Helicopters, Boats, and Everywhere. Every key the game binds is listed: 1–5 (bat, pistol, shotgun, rifle, RPG), Q, R, B (binoculars, or the cargo ramp), C (dive, or center the yoke), E, F (a hero's car, a fighter's missile, the Apache's rockets), G (gear), H, J, L, M, P, T or Enter (chat), V, X, Z (emotes), K (the AC-130's gunner), Tab, Delete and Esc. The in-game key strip under the HUD stays as it is: it already follows what you're doing.

## Tabs

- Under the title, the intro and the **Play** (or **Resume**) button, the rest of the menu sits in five tabs, one shown at a time:
  - **Activities**: [what there is to do](46-activities-tab.md), each with a button that takes you there.
  - **Play**: where you start, directions, **New story**, and **Join game** when the game is served from the Mac. Paused, it's called **Travel**: the places to jump to, [in their groups](13-navigation.md#places), each under its name, replace where you start.
  - **You**: **Character**, playing as a Human or a Superhero (and which hero), and your car.
  - **Settings**: graphics, traffic, the mouse, flying, volume, weather and time of day, as before ([settings](09-settings.md)).
  - **Controls**: the keys, grouped as above, and the map data and credits link.
- The **Play** tab is open to start with. Clicking a tab, or the arrow keys on a focused tab, switches; the tabs are a real tab list, so screen readers name them. The tab you had open is kept while you play, so pausing comes back to it, except that pausing from the **Play** tab opens **Travel**.

## The pause menu

- Pausing shows the same menu as a pause menu: the eyebrow says **Paused**, the title is smaller, the intro says so, and **Play** becomes **Resume**. Things only for starting (where you start) are gone, and the places to jump to are in **Travel**.
- On a touch screen the ❚❚ button pauses, as before.
- **Focus.** Pausing puts the keyboard focus on **Resume**, so Enter goes back in. The journal opens with its **Close** button focused, and the garage and the character creator with their **Done** buttons, so Enter or Space closes them.
- Closing a conversation, the journal or the garage goes back to the game once the mouse is captured (or the touch controls are back). If the browser refuses the mouse, the game stays paused behind the menu, rather than running there unseen.

## Loading

- While the game loads, a bar under the menu fills, and the line under it says what's happening. Play stays disabled until it's done, then the bar goes and the line says **Ready to play**.
- If the game can't start, the bar goes, a **Try again** button reloads, and the line says why: the map couldn't be downloaded (check your connection), the browser is too old, 3D graphics (WebGL 2) wouldn't start, or else what went wrong.
- If something throws during play, a banner over the game says so, with **Reload** and **Dismiss**, instead of leaving a frozen picture.
- **Downloading** takes the bar's first three quarters, by bytes: "Downloading Mill Valley… 12 of 24 MB". The total is the two map files' sizes as the build saw them, not what the server says: GitHub Pages compresses both on the way, so the length it sends is not the length that arrives. If a file turns out another size (a cached copy from before a deploy), the line counts megabytes and the bar holds.
- Then a step for each stage: **Reading the map…** (78%), **Building the town…** (86%) and **Waking up the townspeople…** (95%). The page gets to draw between stages, so the bar moves while the town is built. The bar never goes backwards.
- Each file is read into one buffer of that size, and [the terrain file](03-mill-valley-map.md#the-terrain-file) is unzipped into one buffer of the map's size during **Reading the map…**, so the map isn't held twice while loading (the iPads are short of memory).

## Acceptance checks

| Check | Expectation |
| --- | --- |
| Mouse refused (e2e, `22-story.spec.ts`) | With pointer capture refused, closing the journal leaves the game paused. |
| Tabs (`menu-tabs.test.ts`) | Before playing the tabs are Activities, Play, You, Settings and Controls; paused, Activities, Travel, You, Settings and Controls. Arrow keys step through them and wrap around. |
| Tabs and pause (e2e, `41-menus.spec.ts`) | The start menu shows the Play tab with where you start; Settings and Controls each show their own panel and hide the rest. Pausing shows Paused, Resume and the Travel tab with places to jump to and no Start at; Settings still opens there. |
| Loading bar (`startup.test.ts`) | The download fills 0–75% by bytes and says how many of how many MB; without a size it says how many MB and holds. Each stage says its line and moves to its share, and nothing moves it back. Done, it's hidden. |
| Failures (`startup.test.ts`) | A failed, short or damaged download blames the connection; a browser without gzip streams is called too old; a graphics failure names WebGL 2; anything else is quoted briefly. The browser's own noise during play isn't reported. |
| Failures (e2e, `41-menus.spec.ts`) | With the map's download cut off, the line says so and **Try again** shows. An error thrown during play raises the banner, and **Dismiss** removes it. |
| Loading (e2e, `41-menus.spec.ts`) | Loading the game, the bar only moves forward, passes between 10% and 75% during the download, ends at 100%, and the line says how many of how many MB, then each stage, then **Ready to play**, with the bar gone. |
| Focus (e2e, `41-menus.spec.ts`) | Pausing with Esc leaves Resume focused; the journal opens with Close focused. |
| Menu text (`tests/unit/menu-text.test.ts`) | Controls has the seven groups and names each bound key next to what it does; the intro mentions Bolinas and no longer offers only the pickup race. |
