# Menus

**Status** — In progress: the menu's words and the loading bar are done; tabs and the pause menu are next.

The start menu, the pause menu, and the screen you see while the game loads.

## The words

- **The intro** pitches the whole map: driving, flying, sailing and swimming the real Mill Valley and the Marin coast, from Mt. Tam to Bolinas and Sausalito, alone or with friends. Paused, it says so instead (see [the prototype](01-browser-prototype.md)).
- **Controls** is grouped by what you're doing: On foot, Superheroes, Driving, Flying, Helicopters, Boats, and Everywhere. Every key the game binds is listed: 1–5 (bat, pistol, shotgun, rifle, RPG), Q, R, B (binoculars, or the cargo ramp), C (dive, or center the yoke), E, F (a hero's car, a fighter's missile, the Apache's rockets), G (gear), H, J, L, M, P, T or Enter (chat), V, X, Z (emotes), Tab, Delete and Esc. The in-game key strip under the HUD stays as it is: it already follows what you're doing.

## Loading

- While the game loads, a bar under the menu fills, and the line under it says what's happening. Play stays disabled until it's done, then the bar goes and the line says **Ready to play**.
- **Downloading** takes the bar's first three quarters, by bytes: "Downloading Mill Valley… 45 of 92 MB". A file sent compressed comes without its size, so it counts by what's come so far; with no size known at all, the line counts megabytes and the bar holds.
- Then a step for each stage: **Reading the map…** (78%), **Building the town…** (86%) and **Waking up the townspeople…** (95%). The page gets to draw between stages, so the bar moves while the town is built. The bar never goes backwards.
- The map is read into one buffer of the size the server gives, so it isn't held twice while loading (the iPads are short of memory).

## Acceptance checks

| Check | Expectation |
| --- | --- |
| Loading bar (`startup.test.ts`) | The download fills 0–75% by bytes and says how many of how many MB; without a size it says how many MB and holds. Each stage says its line and moves to its share, and nothing moves it back. Done, it's hidden. |
| Loading (e2e, `41-menus.spec.ts`) | Loading the game, the bar only moves forward, passes between 10% and 75% during the download, ends at 100%, and the line says how many of how many MB, then each stage, then **Ready to play**, with the bar gone. |
| Menu text (`tests/unit/menu-text.test.ts`) | Controls has the seven groups and names each bound key next to what it does; the intro mentions Bolinas and no longer offers only the pickup race. |
