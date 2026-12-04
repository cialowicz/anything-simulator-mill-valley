# Ragdolls and running people over

**Status** — Approved and implemented

Bodies fall like bodies now. Anyone knocked over (you, townspeople, police officers and zombies) goes limp as a jointed rag doll: arms and legs swing loose, knees and elbows bend, the body bounces, slides and settles over whatever it lands on, and they get up from where they ended up. Cars can hit people too. Townspeople still jump out of the way when they see a car coming, but not always in time: a car from behind, or one that follows them as they dodge, knocks them flying. It stays a cartoon: nobody bleeds, and everyone gets back up. Children are not exempt.

## The rag doll

- A body is 16 points: the pelvis, both hips, knees and feet, the middle of the spine, the neck, both shoulders, elbows and hands, and the head. Each point keeps its distance to its neighbors, so bones never stretch.
- **Two rigid blocks and a waist.** The pelvis block (pelvis, hips, spine) and the chest block (spine, neck, shoulders) each hold their shape. They meet at the spine, where the body can bend and twist only so far. The head nods and turns only so far.
- **Joint limits.** Elbows and knees don't fold flat. A hip doesn't swing a leg into the chest. Knees cross only a little, and they bend forward, the way knees do. Drawn elbows and knees only ever bend the right way.
- **Weight.** The torso is heavier than the limbs, so a body falls with its arms and legs trailing.
- **Contact.** Every point rests on the ground, with friction that grows with how hard it lands. A body slides to a stop on a road, faster on rough ground. It's pushed out of walls, trees and posts, and shoved along by a moving car or truck that drives into it.
- **Settling.** A body comes to rest when nothing has moved faster than 0.5 m/s for 0.6 s, or after 7 s at most. As it slows, it rolls onto its back or front, not propped on one side. A settled body is frozen until something hits it again.
- **Drawn on the same models.** The renderer turns the points back into joint angles for the same jointed people (and zombies) drawn everywhere else. Bigger and smaller people use the same doll scaled to their height.
- **Getting up** blends from the pose the body settled in to standing, over 0.8 s for townspeople and 1 s for you.
- **Kept cheap.** At most 8 townspeople, 3 officers and 6 monsters are rag dolls in motion at once. Knocking down another settles the oldest one in place. People more than 150 m from you settle at once.

## You

- Bailing out or falling off a bike or horse faster than 4 m/s, and being hit by a car, make you a rag doll. There's no tuck and roll for any of them now: on a hill the rolling ball didn't stop until the bottom.
- **Your tumble is short.** It ends within 4 s, even on a steep slope, and after its first second, once you've slowed under 2 m/s, a move key or Space gets you up at once ([getting up sooner](08-player-and-carjacking.md#getting-out-at-speed)). Townspeople keep the 7 s limit.
- **Any car or truck faster than 3 m/s that hits you on foot knocks you down as a rag doll**, not a tuck and roll, at any speed. Damage is unchanged (0.45 × speed²).
- Damage while tumbling is unchanged: landing faster than 9 m/s, or a wall faster than 6 m/s, costs 6 × (speed − limit). Only hits to the pelvis, chest and head count, not a flung hand.
- The camera follows the pelvis.
- In multiplayer, other players see your body as the same rag doll: its 16 points, relative to the pelvis, go along with your position while you're down.

## Townspeople

### Cars hitting people

- **Seeing it coming.** A townsperson notices a vehicle heading for them when it's in front of them (within 100° of where they face) and within the usual warning distance (1.5 s of travel plus 6 m). A vehicle from behind is noticed only by its sound, within 10 m. Children notice the same way.
- **Reaction time.** Each person takes 0.25–0.7 s to react, so a car that's too fast or too close still hits them. Once they react, they jump aside as before. A car that turns to follow them catches them anyway.
- **The hit.** A person is hit when any part of a moving vehicle (yours, an NPC car or a police cruiser) overlaps them going faster than 3 m/s toward them. The body is launched by the vehicle: legs swept at 1.25 × its speed, hips 1.15 ×, the chest 1.05 × and the head 1 ×, so the body flips over toward the windshield, with a lift of 1.5–2 m/s plus 0.12–0.15 × speed, and a 2 m/s push away from the vehicle's center line.
- **Slow bumps.** Slower than 3 m/s, a vehicle just shoves people aside.
- **The vehicle feels it.** Your car loses a little speed, the person's momentum (70 kg, 35 kg for a child), and you hear a thump.
- They cry out and stay down for 3 s from the hit (2 s after the bat), and at least half a second after the doll comes to rest. Then they get up where they lie, run away for 8 s as when shot, and drift back to their path. Their dog waits where it was.
- **Cyclists** fly off their bike, which falls on its side where they were hit and is picked back up when they get up.
- Hitting a person is an offense if a cop sees it (see [wanted](32-wanted.md)). NPC cars that hit people aren't.
- NPC drivers still stop for people, now including people lying in the road.

### Shot and hit

- A bullet, shotgun pellet, bat or rocket knocks a person over as a rag doll pushed the way the hit was going (2 m/s for a bullet, 3 m/s for the bat, up to 6 m/s close to a shotgun or rocket), plus a little lift. The part that was hit is pushed hardest, so a hit to the legs sweeps them and a hit to the head snaps it back.
- Hitting a body already down jolts it again.

## Police officers and monsters

- Officers on foot fall as rag dolls when shot, swung at or hit by a car, the same way as townspeople. Hitting an officer with a car is always an offense.
- Zombies and night runners knocked over by a hit or run over by a car fall as rag dolls and get up from where they land. Defeated zombies, runners and brutes fall as rag dolls and fade away. Brutes still can't be knocked over. Slimes stay blobs.

## Acceptance checks

These are unit tests in `tests/unit/ragdoll.test.ts`, `tests/unit/player.test.ts`, `tests/unit/traffic.test.ts`, `tests/unit/police.test.ts` and `tests/unit/monsters.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Falls and settles | A doll dropped standing on flat ground comes to rest within 7 s, lying (pelvis below 0.4 m), with no point below the ground. |
| Bones keep their length | After any tumble, every bone is within 3% of its length. |
| Lies flat | A doll thrown in several directions settles on its back or front: its head-to-hips line and its shoulder line within 20° of level. |
| Walls | A doll thrown at a wall at 15 m/s never has a point inside it. |
| Slides to a stop | A doll launched along flat ground at 20 m/s stops within 40 m. |
| Car hit flips the body | A doll launched by a car at 15 m/s turns over, its pelvis-to-head line more than 45° from upright within 0.45 s, and flies ahead of the car. |
| Cars shove it | A car circle moving through a settled doll pushes every point at or above the car's floor out of the circle. Limbs flat on the road pass under it. |
| Joint limits | A foot never comes closer to its hip than 40% of the leg's length, and drawn knees bend only forward and elbows only backward. |
| Pose round trip | Points made from a known pose and turned back into joint angles put the elbows, hands, knees, feet and head within 2 cm of where they started. |
| Your ragdoll | A car hit at 5 m/s knocks you down as a rag doll, not a tuck. A bail-out at 8 m/s or 20 m/s ragdolls and the doll settles; you get up after waking. On a slope you're up within 5 s. A doll thrown at a wall stays outside it. |
| People dodge what they see | A car at 10 m/s coming at a person from in front: they jump aside and aren't hit. |
| People get hit | A car at 20 m/s from behind a person who takes 0.5 s to react knocks them down as a rag doll. They cry out once, an offense is reported, you hear a thump, and the car loses a little speed. A car at 2 m/s shoves them aside without knocking them down. |
| NPC cars hit people | An NPC car moving at 8 m/s overlapping a person knocks them down. |
| Up where they land | A knocked-down person gets up near where the doll settled, then walks back to their path. |
| Cap | Knocking down 12 people leaves at most 8 dolls moving. |
| Officers and monsters | An officer on duty you drive into falls as a rag doll, an offense is reported, and they get up and walk back to their post. A zombie bowled over at 6 m/s falls as a rag doll and gets up where it landed; a defeated zombie falls as one while it fades. |
| Between players | A tumbling pose carries the doll's 48 numbers and blends them; a doll of the wrong size or with points over 4 m from the pelvis is left out without losing the pose. |
| Drawn as it is | The animator draws a doll's pose unchanged, with no weapon held, and getting up starts from it. |
| In the browser (e2e) | Drive a car into a townsperson at speed: they're knocked down and lie as a doll whose limbs aren't in their standing pose, then get up. |
