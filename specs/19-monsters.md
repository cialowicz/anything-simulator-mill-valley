# Monsters

**Status** — Approved and implemented

Out past the edges of town, the hills aren't safe. Zombies shamble in slow packs, runners sprint out of the dark, brutes smash anything in their way, and slimes ooze along the creeks. Each monster has its own strengths and weaknesses. Downtown, the airfield and Tam Valley Elementary are safe: monsters never come in.

## Where they roam

- **Safe areas:** within 700 m of Lytton Square downtown, 600 m of the airfield apron, 300 m of Tam Valley Elementary, and the towns: 450 m of Stinson Beach, 250 m of Muir Beach and 600 m of Sausalito, and all of [Mesozoic Mountain](45-mesozoic-mountain.md#the-island). Monsters never spawn inside one and stop at the edge rather than follow you in.
- Everywhere else, groups appear 90–350 m from you, out of sight, and leave when you're more than 700 m away. Up to 3 groups are about by day and 6 at night. Groups are placed deterministically from a seed. New groups during play never turn up within 250 m in front of anyone (where they face, give or take 70°).
- Townspeople within 20 m of a monster run away from it.

## The monsters

| Monster | Group | Health | Speed | Attack | Strong against | Weak against |
| --- | --- | --- | --- | --- | --- | --- |
| Zombie | Packs of 4–8 | 60 | Shambles at 1.1 m/s, lurches at 2 m/s within 8 m | Bite, 6 damage every 1.2 s | Strength in numbers | Shotgun (×1.5) |
| Runner | 1–2, only at night | 40 | Sprints at 6.5 m/s | Claw, 10 damage every 0.8 s | Hard to hit, fast | Anything: every hit knocks it over |
| Brute | Alone | 400 | Stomps at 2 m/s | Smash, 30 damage, and you go flying | Can't be shoved or knocked over by the bat or a car; cars bounce off it | Rifle (×2): a big target |
| Slime | 2–4 near creeks and wetlands | 50 | Oozes at 1.5 m/s | Splat, 5 damage every 1 s | Bullets pass through it (×0.6) | The bat (×2). When defeated, a big slime splits into two small ones (25 health each) that don't split again. |

The story brings its own: the nest and its pods ([The Nest](22-story.md#the-nest-fight)), in the second act scuttlers, crabs of goo that are the only monsters to walk in water, and the egg clusters they come out of the surf to guard ([Tide Pools](49-the-tide-things.md#tide-pools)); and swimmers, sleek seals of goo that live only in water, at the surface, and leap at boats ([Run the Bay](49-the-tide-things.md#run-the-bay)).

- Monsters notice you on foot within 40 m (60 m at night) and come at you. A monster that loses you for 20 s wanders again.
- Monsters never attack a [dinosaur player](76-play-as-a-dinosaur.md#fear-and-damage). Mobile monsters break off the chase and flee on sight of a dinosaur, including the wild herds. Stomps and bites can damage or defeat them.
- **Flinches.** A hit of 8 damage or more that doesn't knock a zombie down makes it stagger: it jerks back 0.25 m and stops for 0.35 s. Slimes and swimmers squash or roll with the blow, and keep coming.
- **The brute's smash is slow, and you can see it coming.** It stops, roars and raises both fists for 0.8 s, facing where you were, then slams them down with a thump and a ring of dust. It hits only what's still in front of it, within 0.4 m past its reach: step back or round it and it misses.
- **Staggering a brute.** Hurt it 60 or more within about a second (a rifle round, most of a shotgun's pellets, or two quick pistol headshots) and it staggers for 0.9 s, which stops a smash it was winding up. Then it can't be staggered again for 3 s.
- They never step into water (scuttlers excepted; swimmers, the other way round, never leave it) or a safe area. Blocked by one, a monster skirts its edge, turning up to 100° off its way; after 4 s of being held up like that while chasing you, it gives up, backs off 25 m, and won't come at you again for 10 s. So you can't line them up along a creek or a safe area's edge and pick them off.
- If you're in a vehicle, zombies, runners and slimes claw at it, costing 3% condition per hit. A brute's smash costs 20% and shoves the vehicle.
- A car or bike that hits a zombie, runner or slime faster than 4 m/s knocks it over and deals 6 damage per m/s of speed. Zombies and runners fall as [rag dolls](34-ragdolls.md#police-officers-and-monsters) and get up where they land; defeated zombies, runners and brutes fall as rag dolls while they fade.
- A defeated monster tips over and fades away over 2 s. Nothing gory.

Like [animals](15-animals.md#reach), monsters reach only what's beside them (a little above their own height), and don't notice anyone more than 12 m above.

## Looks and sounds

- Zombies are green-skinned townspeople in torn, faded clothes, walking with their arms out. Runners are gaunt and hunched. Brutes are huge, about 3 m tall, with tiny heads. Slimes are wobbling green blobs with eyes. At night their eyes glow.
- **None of them has a friendly face** (`src/world/models/monster-face.ts`). All three kinds with heads have slanted eyes sunk in dark sockets, under a solid scowling brow. Zombies' mouths hang open, lopsided, on yellow stumps of teeth; runners' stretch from cheek to cheek, full of needles, under small red eyes; brutes clench their teeth in a scowl, with two tusks over the lip. No mouth turns up at its corners. Slimes glare through slit pupils over a gaping mouth hung with goo, and scuttlers and swimmers have fangs. At night the glowing eyes slant too. No blood.
- Zombies groan, brutes roar as they raise their fists to smash, and slimes squelch, from recordings (see [sound](10-sound.md#recorded-sounds)). Runners groan 20% higher and small slimes squelch 40% higher. Until the recordings load, synthesized stand-ins play.
- The minimap shows monsters as red dots, and the top of the screen warns **Monsters nearby!** when one is within 60 m, counting height: flying over them, or standing up a tower above them, sets it off only if they're within 60 m in a straight line.

## Acceptance checks

These checks are unit tests in `tests/unit/monsters.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Out of sight (`monsters.test.ts`) | Over 40 s of a night with 8 groups wanted, none of the new ones turns up within 250 m in front of you. |
| Safe areas | No monster spawns inside a safe area. A zombie chasing you toward one stops within 2 m of its edge. |
| Across a creek (`monsters.test.ts`) | A zombie chasing you across a creek it can't cross never steps in, and spends under 3 s in all standing still within 3 m of the water over 30 s. |
| Populations | Spawned groups have the listed sizes. There are more groups at night than by day, and runners only at night. |
| Zombies | A zombie shambles at no more than 1.1 m/s while far, lurches at no more than 2 m/s within 8 m, and bites a player on foot for 6. |
| Runner | A runner covers 30 m in under 6 s. Any hit knocks it over. |
| Brute | The bat doesn't knock it back. A rifle hit does 140. Its smash costs the player 30 and starts a tumble. A car driving into it stops, and the car loses condition. |
| Flinches (`monsters.test.ts`) | A pistol hit stops a zombie for 0.35 s and moves it back; then it comes on. A slime keeps coming. |
| The brute's wind-up (`monsters.test.ts`) | In reach, it stands with its fists up for 0.8 s before anyone's hurt. Step 3 m back, or behind it, meanwhile and it misses. A rifle hit meanwhile stops the smash; a bat hit doesn't. Staggered once, it isn't again for 3 s. |
| Seen by friends (`object-events.test.ts`) | A brute's raised fists, a stagger and the slam reach the other devices. |
| Faces (`models.test.ts`) | Every zombie, runner and brute has teeth, its own eyes and none of a person's, and a mouth whose top edge is lower at the corners than in the middle. |
| Raised fists (`animation.test.ts`) | Winding up, a brute's arms are over its head; flinching, a zombie's shoulders go back. |
| Slime | A pistol hit does 12 and a bat hit 68. A defeated big slime leaves two small slimes, which don't split again. |
| Shotgun | A pellet does 13.5 to a zombie. |
| Defeat | A defeated monster is removed 2 s later. |
| Vehicles | A car driving into a zombie at 10 m/s knocks it over and defeats it. Zombies beside a player in a car wear the car down. |
| Townspeople | A pedestrian within 20 m of a monster runs away. |
| In the browser (e2e) | At night on the Old Railroad Grade, monsters roam nearby and the warning shows. A pistol shot at a zombie's head marks a headshot and a bar over it shows what's left; a rifle shot defeats it, and it disappears. |
