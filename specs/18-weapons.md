# Weapons

**Status** — Approved and implemented

On foot you can carry a baseball bat, a pistol, a shotgun, a rifle and an RPG (and the pistol [while riding](#while-riding)) to defend yourself from coyotes, mountain lions and, later, monsters. Anything can be hit. Hits are cartoon knockouts with no blood or gore: people and animals tip over and get back up, dangerous animals that take enough hits fade away, and cars stall and smoke.

## Carrying and switching

- **1** bat, **2** pistol, **3** shotgun, **4** rifle, **5** RPG, **0** or **Q** puts it away. The mouse wheel cycles through them. Switching works the same standing, walking or running (with Shift held).
- **Fists.** With no weapon in hand, **left mouse** throws a punch, alternating left and right: a 1.2 m reach in a 70° arc in front, 12 damage and a light shove, every 0.4 s. A punch knocks a person, a dog or a deer over like the bat does, and takes a few punches to defeat a coyote. A car takes many punches to stall.
- **Binoculars.** **B** on foot raises the binoculars, and **B** again (or running, swimming, getting into a vehicle, picking a weapon, or pausing) lowers them. Through them you look from your eyes at 6× zoom inside a double-circle frame; the mouse wheel zooms between 3× and 12×, and the mouse looks around more slowly the closer you zoom. On a touch screen the **Weapon** button zooms in a step at a time, and from 12× goes round to 3×, since it only steps one way. You can't fire while looking, and you keep the weapon you had. You can walk while looking.
- Weapons work on foot, and the one-handed pistol also [while riding](#while-riding) a bicycle, a motorcycle or a horse. Getting into anything else puts yours away. Car guns come with the [car shop](../ROADMAP.md).
- **Left mouse** swings or fires, and holding it repeats at the weapon's rate. **Right mouse** aims: the camera moves in over your right shoulder, and the rifle zooms three times.
- Ammunition never runs out, but magazines do. A weapon reloads by itself when empty, and **R** reloads early. Switching weapons cancels a reload. Each weapon keeps its own pause between shots, so switching away and straight back doesn't fire it sooner (a hero's powers likewise).

| Weapon | Hit | Damage | Rate | Magazine | Reload | Range | Spread |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Fists | Punch, 1.2 m reach in a 70° arc in front | 12, plus a light shove | 0.4 s | — | — | 1.2 m | — |
| Bat | Swing, 1.8 m reach in a 100° arc in front | 34, plus a shove | 0.55 s | — | — | 1.8 m | — |
| Pistol | One bullet | 20 | 0.22 s | 12 | 1.2 s | 120 m | 0.8° |
| Shotgun | Eight pellets | 9 each | 0.8 s | 6 | 2.4 s | 35 m | 5° |
| Rifle | One bullet | 70 | 1.1 s | 5 | 2.2 s | 400 m | 0.1° (0° aimed) |
| RPG | One rocket that explodes | 450 at the center of a 6 m blast | — | 1 | 2.5 s | 300 m | 0.5° |

- **The RPG** fires one rocket, then reloads for 2.5 s. The rocket leaves the launcher's muzzle at 70 m/s toward the point under the crosshair and flies straight, like the [car's rocket pod](21-garage.md). It bursts on the first thing it reaches, or at the end of its 300 m, in a big [blast](36-explosions.md#blast-damage): 6 m across, 450 damage and a 10 m/s shove at the center, five times the car's rocket pod. One rocket blows up any car, bus or fire engine it hits at once (and sets most on fire with a near miss), badly hurts a Humvee, and barely scratches a tank, and the blast hurts you too if you fire it at something close. Monsters take it like a shotgun blast. In a deathmatch, a rocket's blast counts against other players up to 300 m from you.
- Bullets travel instantly along the line through the crosshair. They stop at the first thing they meet: a building, the ground, a tree trunk, a pole or sign, a vehicle, a person or an animal, at any range. (The line is searched with overlapping 2 m probes, looked at closely only where one touches something, so a 6 cm post 350 m away still stops a bullet.) Spread is a random cone around that line, the same for each shot in a test run.

## While riding

On a bicycle, a motorcycle (the scooter too) or a horse you can shoot with one hand.

- **Only the pistol** is one-handed. **2** draws it, **0** or **Q** puts it away, and the mouse wheel switches between the two. Picking the bat, shotgun, rifle or RPG says only the pistol works one-handed. A pistol already in hand stays there as you get on; anything else is put away.
- **Riding is unchanged**, one hand on the bars or reins. The one difference is on horseback: with the pistol out the mouse aims instead of steering, so **A** and **D** steer. Put it away and the mouse steers again.
- **Aiming.** The view moves over your shoulder with a crosshair and looks wherever you aim, starting straight ahead when you draw: up to 150° to either side of the way you're heading, and about 34° up or down. It turns with the bike or horse. Holding the right button moves in closer. Shots go where the crosshair points, and never into your own bike or horse. In first person you aim from the rider's eyes.
- **Shooting** is as on foot: the same rate, magazine and reload (**R**; a time trial races again on Delete, so R never does both). Hits count the same, the police's included.
- **You see it.** Your rider holds the pistol out toward the aim, turning their shoulders into it, the other hand still on the bars or reins. Friends see the same.
- **Put away** when you're knocked off, bail out or get into anything else, and while a wild horse is being [tamed](44-horses.md#taming), which takes both hands.
- **Not for** heroes, who have their [powers](37-superheroes.md) instead of guns, or passengers.
- **Touch screens** add a **Weapon** button on bikes and horses. With the pistol out there are Fire, Aim and Reload buttons (the horn or bell moves to the ⋯ menu).

## What happens when you hit something

| Target | Result |
| --- | --- |
| Townspeople | Knocked over as a [rag doll](34-ragdolls.md#shot-and-hit) for 3 s (2 s by the bat, and always until the doll has rested half a second), then they get up where they lie and run away from you for 8 s. Nobody is ever hurt for good. |
| Anyone nearby | A gunshot within 40 m makes pedestrians run away from you for 8 s. |
| NPC cars | Each car has its [toughness](36-explosions.md#toughness) in points: 100 for a sedan, 160 for a police cruiser. At 0 it stalls for good: it stops, catches fire, the driver jumps out and runs, and it explodes 5 s later. |
| Your own vehicles | Shots cost a vehicle 0.3 points of its toughness per damage point, and leave a small dent where they hit a car. |
| Deer, fawns and dogs | Knocked over, then they run away. They're never defeated. |
| Coyotes (40 points) and mountain lions (120) | Knocked back with each hit. At 0 points they tip over and fade away over 2 s. A hit coyote's pack runs off. |

- The bat shoves people and animals 3 m/s away from you.
- **Headshots.** A pistol, shotgun or rifle round that lands on the top fifth of a standing [zombie, runner or brute](19-monsters.md) does double damage (`headRules` in `src/gameplay/weapons.ts`). Down, it has no head to aim for. It's a cartoon bonk like any other hit.

## On screen and in your ears

- A crosshair marks the center of the screen while you hold a gun. The weapon panel shows its name and ammunition, for example **Pistol · 9 / 12**, or **Reloading…**.
- Your character holds the weapon in both hands, posed by [arm IK](33-animation.md#holding-weapons-phase-1): the bat over the right shoulder until it swings, the pistol out in front, the long guns with the butt in the shoulder, and the RPG resting on the right shoulder with both hands on its grips. The gun points along your aim, and legs keep walking and running.
- **Hit markers.** When a round from your gun lands on somebody or something (not the ground or a wall), four short white ticks, edged in black, flash around the crosshair for 0.2 s. A headshot's are gold and bigger, with a bright ping; the hit that defeats a monster's are red, with a low knock. A bat, fists, rockets and powers have their own puffs and blasts instead.
- **How hurt a monster is.** Any monster hurt in the last 4 s has a small bar over its head, up to 80 m away, with the health it has left. The nest and the Tide Mother show theirs with the mission.
- **The models.** The pistol has a chamfered slide, sights, a raked grip and a trigger guard; the shotgun a ribbed pump, a magazine tube and a rubber butt pad; the rifle a carved stock, a bolt handle and a scope with a glass lens; the RPG a wooden heat guard, sights and a stepped warhead; the bat a taped handle and a smooth barrel. Up to 600 triangles each.
- Each shot has a muzzle flash, a brief bright tracer line and a puff of dust or sparks where it lands. A hit person or animal shows a white "pow" puff.
- Each gun has its own [recorded shot](10-sound.md#recorded-sounds): a 9 mm pistol's crack, a pump shotgun's boom and then its pump worked, an M1 Garand's crack with a long tail. The bat whooshes and thwacks. A reload changes the magazine (a shotgun works its pump instead), and clicks as it ends.

## Acceptance checks

These checks are unit tests in `tests/unit/weapons.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Fire rate and magazines | Holding the trigger fires each gun at its rate until the magazine is empty, then reloads for the listed time and fires again. **R** reloads early. Switching cancels a reload. Shotguns fire eight pellets inside a 5° cone. |
| Quick swaps (`weapons.test.ts`, `heroes.test.ts`) | Fire the rifle, swap to the pistol and back: it fires again only after its 1.1 s. Back to it 2 s later, it fires at once. Mr. Hangreen's pound keeps its pause the same way. |
| Fists | With nothing in hand, the trigger throws punches every 0.4 s, alternating hands. A punch hits someone 1 m in front and shoves them; it misses someone 1 m behind or 2 m away. Picking a weapon stops punching. |
| Binoculars | **B** on foot raises them (zoom 6×) and again lowers them; the wheel zooms between 3× and 12× instead of switching weapons; the trigger does nothing while they're up; running, a weapon key, getting into a vehicle or pausing lowers them; in a vehicle **B** doesn't raise them. |
| Switching while running | Holding Shift and W to run, pressing **2** then **4** picks the pistol and then the rifle, and the drawn weapon follows. |
| Only on foot | In a car, firing does nothing and the weapon is put away. |
| Riding a bike | On a bike, **2** draws the pistol and the wheel switches between it and nothing; picking the rifle leaves the pistol and says why. Firing spends rounds and damages a car ahead, never your own bike. Looking a quarter turn right shoots to the right, and the look stops at 150°. A pistol stays in hand getting on; a rifle is put away. Bailing out puts it away. Heroes can't draw it. |
| Riding a horse (`horses.test.ts`) | Riding, the pistol draws and fires; the mouse turns the aim, not the horse, while A still steers. Put away, the mouse steers again. Taming a wild horse, it can't be drawn. |
| The rider's arm (`animation.test.ts`) | In each riding posture the pistol points along the aim (ahead, to either side and up), and the left hand stays where it was on the bars. |
| Friends see it (`presence.test.ts`) | A riding pose or a pose on horseback carries the aim, and a bad one is dropped. |
| Riding in the browser (e2e) | Get on the BMX, press **2**: the panel shows **Pistol · 12 / 12** and a crosshair. Click while pedaling: the count drops and your rider holds the pistol. |
| First thing hit | A shot stops at a wall in front of a person behind it. It hits the nearest of two people in line, and the ground ends a downward shot. |
| Thin things at range (`weapons.test.ts`) | A shot stops within 5 cm of the near side of a 10 cm pole at 12 or 60 m (even 8 cm off center), a 6 cm post at 347.5 m and a trunk at 800 m; it flies over a post it passes above and lands where it meets the ground. |
| Bat | A swing hits someone 1.5 m in front and shoves them away. It misses someone 1.5 m behind. |
| Townspeople | A shot person falls, gets up after 3 s and runs away. People within 40 m of a gunshot run away, and those farther off don't. |
| Headshots (`weapons.test.ts`) | A pistol round at a zombie's head does 40, at its chest 20; a rifle round at a brute's head 280. Knocked down, or with the bat, there's no bonus. A person's and a car's hits are as before. |
| Hit markers (`weapons.test.ts`) | A round into a zombie's chest marks a hit, into its head a headshot, and the one that defeats it a defeat, whichever it hit. A round into a wall or a swing of the bat marks nothing. |
| NPC cars | Five pistol hits stall an NPC sedan for good, and its driver runs away. |
| Animals | Enough hits defeat a coyote, which fades out and is removed after 2 s. A deer is knocked over and runs away, and is never removed. |
| Your vehicles | Shooting your parked Maluch costs condition and adds a dent. |
| Fists and binoculars (e2e) | With no weapon, clicking beside a person knocks them over. **B** shows the binocular frame and narrows the view; **B** again hides it. Pausing with them up lowers them: the view is back to normal behind the menu and after Resume. |
| RPG (`tests/unit/weapons.test.ts`) | **5** picks the RPG, which holds one rocket and reloads for 2.5 s: holding the trigger for 6 s fires three rockets. Each leaves from the muzzle toward the crosshair at 70 m/s. A rocket at your parked Maluch 30 m away blows it up; one at a person knocks them over and the people within 40 m run. A rocket's blast reaches a rival in a deathmatch 200 m away, as the RPG. Monsters weak to the shotgun are as weak to it. The model is well formed and points forward. |
| RPG power (`tests/unit/weapons.test.ts`) | One rocket at a parked city bus, school bus, fire engine or SUV 30 m away blows it up at once (no fuse). One at a Humvee leaves it under 60% and not on fire; one at a tank leaves it over 90%. |
| RPG in the browser (e2e) | Press **5**: the panel shows **RPG · 1 / 1**. Click: a rocket flies, the panel shows **Reloading…**, and it bursts. |
| In the browser (e2e) | Press **2** for the pistol: the panel shows **Pistol · 12 / 12** and a crosshair appears. Click to fire: the count drops and an NPC car in your sights takes damage. Press **1** and swing the bat at a person beside you: they fall over. |
