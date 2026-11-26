# Superheroes

**Status** — Phase 1 implemented; phases 2–5 approved, not started

Play as a superhero instead of a regular person. You're a regular person unless you choose otherwise. The menu asks whether you play as a **Human** or a **Superhero**, and a superhero is one of six: Webshot, Wolfclaw, Eyeblast, Steelsuit, Brooding Benevolent Billionaire and Mr. Hangreen. Each has his own suit, built in code like everyone else (see [the low-poly look](07-low-poly-look.md)), and his own powers. Heroes work in multiplayer: other players see your suit, and your powers hit their townspeople and them in a match.

Hits stay cartoon knockouts, as with [weapons](18-weapons.md): people fall over and get up, monsters and dangerous animals fade away, and cars stall, burn and blow up.

## Picking a hero

- The menu has a **Play as** row with **Human** and **Superhero**. Human is the default. Picking **Superhero** shows the six heroes, each with his name and one line on his powers, and picking one makes you that hero at once.
- The choice works from the start menu and from the pause menu, which is the same menu. **Human** turns you back into your own character.
- The choice is saved in the browser with your character and loads at startup. An unknown hero falls back to Human.
- The **Character** creator still edits your own human look. While it's open you see yourself out of costume.

## Every hero

- **Powers only.** Heroes don't carry the bat, pistol, shotgun or rifle. **1**, **2**… pick the hero's powers in order, **0** or **Q** puts them away, and the mouse wheel cycles through them. With nothing picked, the trigger throws a hero's punch.
- Each hero has his own height, toughness, healing, speed, jump and punch. The health bar still runs from 0 to 100; a tough hero loses less of it from each hit.
- A hero lands safely from his own jumps. Each hero has a landing speed he can take without getting hurt.
- Heroes still drive, fly, swim, dive and skydive like anyone else.

| Hero | Height | Damage taken | Heals | Walk · run | Jump | Lands safely up to | Punch |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Human | yours | all of it | 1.5 a second, 5 s after a hit | 4.2 · 7.5 m/s | 4.6 m/s | 9 m/s | 12, light shove |
| Webshot | 1.78 m | 60% | 4 a second, after 3 s | 4.8 · 11 m/s | 9 m/s | 25 m/s | 25, shove 3 m/s |
| Wolfclaw | 1.60 m | 70% | 25 a second, after 1 s | 4.6 · 9.5 m/s | 6.5 m/s | 16 m/s | 30, shove 4 m/s |
| Eyeblast | 1.88 m | 80% | 3 a second, after 4 s | 4.4 · 8.5 m/s | 5.5 m/s | 12 m/s | 18, shove 2 m/s |
| Steelsuit | 1.90 m | 35% | 3 a second, after 4 s | 4.2 · 8.5 m/s | 5 m/s | 30 m/s | 35, shove 5 m/s |
| Brooding Benevolent Billionaire | 1.88 m | 75% | 2 a second, after 5 s | 4.4 · 9 m/s | 6.5 m/s | 14 m/s | 28, shove 3 m/s |
| Mr. Hangreen | 2.60 m | 25% | 6 a second, after 3 s | 5 · 13.5 m/s | 12 m/s | 40 m/s | 80, shove 10 m/s |

## The suits

Every suit has the same jointed body as everyone else, so it walks, runs, swims, tumbles and ragdolls the same way. Faces that show keep your skin tone.

- **Webshot** — red with blue sides, arms and legs, thin black web lines, a black spider on the chest, and a full red mask with big white eye lenses rimmed in black.
- **Wolfclaw** — yellow with blue shoulders, sides and gloves, black tiger stripes down the sides, a red belt, and a blue cowl with tall pointed fins, his face showing below it. Three silver claws come out of each fist when he draws them.
- **Eyeblast** — dark blue with a yellow harness and belt, a cowl showing his face and hair, and a red ruby visor across his eyes.
- **Steelsuit** — red armor with gold arms and legs, a gold faceplate with glowing slit eyes, and a glowing power core in the chest.
- **Brooding Benevolent Billionaire** — gray with a black bat on the chest, a yellow utility belt, black gloves and boots, a black cowl with pointed ears that shows his jaw, and a black cape down his back.
- **Mr. Hangreen** — green skin, huge shoulders and arms, dark messy hair, and torn purple shorts. He's 2.6 m tall.

## Wolfclaw (phase 1)

- **1** draws the claws, and **Q** sheathes them. Click to slash, alternating hands. A slash reaches 1.8 m in a 120° arc in front, does 60 damage and shoves 5 m/s, every 0.3 s. Two slashes wreck a sedan.
- **Fast healing.** He heals 25 points a second, starting 1 s after a hit.
- **Super strength.** His punches hit and shove harder than a human's (see the table).

## In multiplayer

- Your hero goes out with your look, so other players see your suit, and Wolfclaw's drawn claws.
- In a shared town, your powers' hits on townspeople, animals, monsters and NPC cars go to the server, as weapon hits do.
- **Matches are evened out.** In deathmatch and capture the flag, a hero takes at least 75% of each hit, heals at most 6 points a second, starting at least 2 s after a hit, and each power's hits on other players do its match damage: claws 30, any hero's punch 15. The server checks each power's reach like a weapon's.

## Later phases

- **Phase 2: Webshot.** Webs shot at a target tie it up: people and animals are stuck in a web cocoon, monsters are held, and cars stop dead. Hold the button while looking up into the sky to shoot a line to an anchor high above and ahead, off the top of the screen, and swing on it; let go to fly off.
- **Phase 3: Steelsuit and Eyeblast.** Steelsuit flies, hovering and boosting, and fires blaster shots. Eyeblast fires a red beam from his visor that knocks things back.
- **Phase 4: Brooding Benevolent Billionaire.** He throws wingblades, jumps and glides on his cape, and has his own car that he can call to him.
- **Phase 5: Mr. Hangreen.** He leaps huge distances, ground-pounds, throws cars, and smashes through trees, poles, fences and parked cars. Buildings stay standing.

## Acceptance checks

These checks are unit tests in `tests/unit/heroes.test.ts`, `tests/unit/character.test.ts` and `tests/unit/models.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Saving the choice | A saved hero reloads, and an unknown one loads as Human. An old save with no hero loads as Human. |
| Every suit builds | Every suit makes a well-formed, deterministic model with the same parts as a person. Its soles are at the ground and its head's top is within 8 cm of the hero's height, allowing for Wolfclaw's fins and Brooding Benevolent Billionaire's ears. A suit ignores your clothes but keeps your skin where the face shows. |
| Powers only | As a hero, **2** to **4** don't pick a gun. As Wolfclaw, **1** draws the claws and **Q** sheathes them. |
| Claws | A slash hits someone 1.5 m in front and shoves them, and misses someone 1.5 m behind. Holding the trigger slashes every 0.3 s, alternating hands. Two slashes wreck an NPC sedan. |
| Hero stats | A hero walks, runs and jumps at his speeds, and lands safely from his own jump. He loses his share of each hit. Wolfclaw heals 25 a second, starting 1 s after a hit. |
| Matches | In a match, a hero takes at least 75% of each hit and heals no faster than 6 a second. Claws on another player do 30. The server accepts a claw hit from 1.8 m and refuses one from 30 m. |
| In multiplayer | A look with a hero goes out and comes back with it. A foot pose with drawn claws parses, and one with an unknown weapon doesn't. |
| In the browser (e2e) | Pick **Superhero**, then **Wolfclaw**: the suit shows and the choice survives a reload. Press **1** and slash a person beside you: they fall over. Pick **Human**: your own character is back. |
