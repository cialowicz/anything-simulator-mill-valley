# The Suit Station

**Status** — Approved (2026-12-09) and built.

A fitting station in the [grand lobby](53-hero-headquarters.md#grand-lobby-0--10-m) of Vindicators Viewtower. You walk up to it, pick a hero and change the colors of his suit. It's the same hero choice as the menu's **Play as** row ([superheroes](37-superheroes.md#picking-a-hero)). Suit colors are new, and you can only change them here, which gives you a reason to come back to the tower.

## The station

- **Where:** in front of the hero cases on the lobby's north wall, centered at site (-36, -21) (the [tower's frame](53-hero-headquarters.md#coordinates)). It stands well clear of the walk from the front doors to the elevator, and clear of the Mt. Tam model.
- **Look:** a round fitting pad 3 m across with a lit ring, flush with the floor, and a slim console on its north side with a lit screen facing the pad. Low-poly, in the lobby's stone, bronze and warm light. It has collision: you walk onto the pad, and the console stops you.
- **Prompt:** standing on the pad, the prompt reads **E · Suit up**. On a touch screen, it's the usual action button.
- **E** pauses the game and opens the [character creator](16-character.md#the-creator) titled **Suit Station**, showing only its new **Suit** section, the way a clothes shop shows only clothes ([shops](16-character.md#shops-around-town)). **Done** goes straight back to playing, standing on the pad.
- **On the pad, E is the station's.** Nothing else offers E there: the elevator's doors and the lobby's cars are far off.

## The Suit section

| Row | Choices |
| --- | --- |
| **Hero** | Human, Webshot, Wolfclaw, Eyeblast, Steelsuit, Brooding Benevolent Billionaire, Mr. Hangreen |
| Three color rows, named for the hero's paints (below) | **Classic** (the hero's own color), then 14 shared colors: Red, Orange, Gold, Yellow, Lime, Green, Teal, Sky, Blue, Navy, Purple, Pink, White, Black |

- Each row uses the creator's usual **‹ ›** buttons and shows the choice's name with a swatch.
- A **Classic colors** button puts the hero's three paints back.
- **Picking a hero here** makes you that hero at once, exactly as the menu's **Play as** row does: the same rules on vehicles, swings and held things apply. Picking **Human** turns you back into your own character. With Human picked, the color rows are off and read **Pick a hero**.
- **The preview** shows you **in the suit**, turning, with every change showing right away. (The **Character** section keeps showing you out of costume.)
- **Every hero keeps his own colors.** Recolor Webshot, switch to Steelsuit and back, and Webshot's colors are still there.

### Each hero's paints

Each hero has three paints. Everything else on the suit (white eye lenses, Wolfclaw's black stripes, the Billionaire's bat, skin where the face shows) keeps its color. Shades of a paint (a glove's cuff, the cape's darker hem) follow it.

| Hero | Paint 1 | Paint 2 | Paint 3 |
| --- | --- | --- | --- |
| Webshot | **Suit** (red: body, mask, gloves, boots) | **Sides** (blue: sides, upper arms, legs) | **Webbing** (black: web lines, spider, lens rims) |
| Wolfclaw | **Suit** (yellow) | **Trim** (blue: cowl, mask, fins, shoulders, sides, trunks, gloves, boots) | **Belt** (red) |
| Eyeblast | **Suit** (dark blue, cowl too) | **Harness** (yellow: harness, belt, gloves, boots) | **Visor** (ruby red) |
| Steelsuit | **Armor** (red) | **Plating** (gold: faceplate, abs, arms, legs, core ring) | **Glow** (pale cyan: eyes, power core, palm blasters, thruster flames stay orange) |
| Brooding Benevolent Billionaire | **Suit** (gray) | **Cowl & cape** (black: cowl, ears, cape, gloves, boots, bat) | **Belt** (yellow, pouches a shade darker) |
| Mr. Hangreen | **Skin** (green) | **Shorts** (purple) | **Hair** (black) |

The gliding wings follow the Billionaire's **Cowl & cape**. Wolfclaw's claws stay silver.

## Saving and multiplayer

- Suit colors are saved with your character in the browser: for each hero, his three paints as palette names (`classic` is the default). An unknown name falls back to Classic, and a character saved before suit colors exist loads every hero in Classic.
- **Others see your colors.** Your look goes out with one extra entry for the hero you're playing: his three paints, as a short string such as `red,navy,classic`. The lobby's limit of 32 entries still holds. A player whose game doesn't know a color sees Classic.
- The Webcar and the Nightcar keep their colors.

## The Activities tab

The places section gets a row, **Suit up at Vindicators Viewtower**, whose button takes you to the tower's forecourt ([rule 7](46-activities-tab.md#keeping-it-current)).

## The menu's note

Under the heroes on the menu's **You** tab, while **Superhero** is picked, a line reads **Change your suit's colors at the Suit Station, in Vindicators Viewtower's lobby.** with a **Go** button that fast-travels you to the tower's forecourt.

## Not in this pass

- Changing suit colors from the menu: only the note above. The menu's **Play as** row still picks heroes anywhere.
- Patterns, decals, or colors for the cars, claws and flames.
- Paints for townspeople's superhero costumes ([Halloween](52-autumn.md#r4--halloween-night)), which keep their three colorways.

## Acceptance checks

These checks are unit tests in `tests/unit/suit-colors.test.ts`, `tests/unit/character.test.ts` and `tests/unit/hero-hq-site.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Classic is unchanged | Every hero in Classic colors builds exactly the same model, vertex for vertex, as before this spec. |
| Paints repaint | For every hero, paint and color, the suit is well-formed and deterministic. The paint's color appears on the model, and the classic color of that paint no longer does, apart from parts listed as keeping their color. The other two paints are unchanged. |
| Saving | Each hero's paints survive a save and load. Unknown names, missing heroes and an old save without paints load as Classic. |
| Sent look | The look carries the playing hero's paints in one entry of at most 32 characters, and stays within 32 entries. A received look with unknown paint names draws Classic. |
| The station | It stands on the lobby floor, clear of the walk from the doors to the elevator, the Mt. Tam model and the hero cases. Its console is solid. On the pad, E's action is the Suit Station; 3 m away, it isn't. |
| Activities | The **Suit up at Vindicators Viewtower** row takes you to the tower's forecourt. |
| Menu note (e2e, `56-suit-station.spec.ts`) | With **Superhero** picked, the You tab shows the Suit Station note; its **Go** puts you on the tower's forecourt. With **Human** picked, the note is hidden. |
| In the browser (e2e, `56-suit-station.spec.ts`) | Fast-travel to Vindicators Viewtower, climb into the lobby and walk onto the pad. **E** opens the Suit Station. Pick **Steelsuit** and set **Armor** to **Blue**, then **Done**: you're Steelsuit in blue armor. Reload: you're still Steelsuit in blue. Back at the station, **Classic colors** puts the red back, and picking **Human** brings back your own character. |
