# Menus

**Status** — In progress: the menu's words are done; tabs, the pause menu and the loading screen are next.

The start menu, the pause menu, and the screen you see while the game loads.

## The words

- **The intro** pitches the whole map: driving, flying, sailing and swimming the real Mill Valley and the Marin coast, from Mt. Tam to Bolinas and Sausalito, alone or with friends. Paused, it says so instead (see [the prototype](01-browser-prototype.md)).
- **Controls** is grouped by what you're doing: On foot, Superheroes, Driving, Flying, Helicopters, Boats, and Everywhere. Every key the game binds is listed: 1–5 (bat, pistol, shotgun, rifle, RPG), Q, R, B (binoculars, or the cargo ramp), C (dive, or center the yoke), E, F (a hero's car, a fighter's missile, the Apache's rockets), G (gear), H, J, L, M, P, T or Enter (chat), V, X, Z (emotes), Tab, Delete and Esc. The in-game key strip under the HUD stays as it is: it already follows what you're doing.

## Acceptance checks

| Check | Expectation |
| --- | --- |
| Menu text (`tests/unit/menu-text.test.ts`) | Controls has the seven groups and names each bound key next to what it does; the intro mentions Bolinas and no longer offers only the pickup race. |
