# Weapons

**Status** — Approved and implemented

On foot you can carry a baseball bat, a pistol, a shotgun, a rifle and an RPG to defend yourself from coyotes, mountain lions and, later, monsters. Anything can be hit. Hits are cartoon knockouts with no blood or gore: people and animals tip over and get back up, dangerous animals that take enough hits fade away, and cars stall and smoke.

## Carrying and switching

- **1** bat, **2** pistol, **3** shotgun, **4** rifle, **5** RPG, **0** or **Q** puts it away. The mouse wheel cycles through them. Switching works the same standing, walking or running (with Shift held).
- **Fists.** With no weapon in hand, **left mouse** throws a punch, alternating left and right: a 1.2 m reach in a 70° arc in front, 12 damage and a light shove, every 0.4 s. A punch knocks a person, a dog or a deer over like the bat does, and takes a few punches to defeat a coyote. A car takes many punches to stall.
- **Binoculars.** **B** on foot raises the binoculars, and **B** again (or running, swimming, getting into a vehicle, picking a weapon, or pausing) lowers them. Through them you look from your eyes at 6× zoom inside a double-circle frame; the mouse wheel zooms between 3× and 12×, and the mouse looks around more slowly the closer you zoom. You can't fire while looking, and you keep the weapon you had. You can walk while looking.
- Weapons work on foot only. Getting into a vehicle puts yours away. Car guns come with the [car shop](../ROADMAP.md).
- **Left mouse** swings or fires, and holding it repeats at the weapon's rate. **Right mouse** aims: the camera moves in over your right shoulder, and the rifle zooms three times.
- Ammunition never runs out, but magazines do. A weapon reloads by itself when empty, and **R** reloads early. Switching weapons cancels a reload.

| Weapon | Hit | Damage | Rate | Magazine | Reload | Range | Spread |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Fists | Punch, 1.2 m reach in a 70° arc in front | 12, plus a light shove | 0.4 s | — | — | 1.2 m | — |
| Bat | Swing, 1.8 m reach in a 100° arc in front | 34, plus a shove | 0.55 s | — | — | 1.8 m | — |
| Pistol | One bullet | 20 | 0.22 s | 12 | 1.2 s | 120 m | 0.8° |
| Shotgun | Eight pellets | 9 each | 0.8 s | 6 | 2.4 s | 35 m | 5° |
| Rifle | One bullet | 70 | 1.1 s | 5 | 2.2 s | 400 m | 0.1° (0° aimed) |
| RPG | One rocket that explodes | 450 at the center of a 6 m blast | — | 1 | 2.5 s | 300 m | 0.5° |

- **The RPG** fires one rocket, then reloads for 2.5 s. The rocket leaves the launcher's muzzle at 70 m/s toward the point under the crosshair and flies straight, like the [car's rocket pod](21-garage.md). It bursts on the first thing it reaches, or at the end of its 300 m, in a big [blast](36-explosions.md#blast-damage): 6 m across, 450 damage and a 10 m/s shove at the center, five times the car's rocket pod. One rocket blows up any car, bus or fire engine it hits at once (and sets most on fire with a near miss), badly hurts a Humvee, and barely scratches a tank, and the blast hurts you too if you fire it at something close. Monsters take it like a shotgun blast. In a deathmatch, a rocket's blast counts against other players up to 300 m from you.
- Bullets travel instantly along the line through the crosshair. They stop at the first thing they meet: a building, the ground, a vehicle, a person or an animal. Spread is a random cone around that line, the same for each shot in a test run.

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

## On screen and in your ears

- A crosshair marks the center of the screen while you hold a gun. The weapon panel shows its name and ammunition, for example **Pistol · 9 / 12**, or **Reloading…**.
- Your character holds the weapon in both hands, posed by [arm IK](33-animation.md#holding-weapons-phase-1): the bat over the right shoulder until it swings, the pistol out in front, the long guns with the butt in the shoulder, and the RPG resting on the right shoulder with both hands on its grips. The gun points along your aim, and legs keep walking and running.
- Each shot has a muzzle flash, a brief bright tracer line and a puff of dust or sparks where it lands. A hit person or animal shows a white "pow" puff.
- Each gun has its own [recorded shot](10-sound.md#recorded-sounds): a pistol crack, a shotgun boom, a rifle crack with a long tail. The bat whooshes and thwacks, and reloading clicks.

## Acceptance checks

These checks are unit tests in `tests/unit/weapons.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Fire rate and magazines | Holding the trigger fires each gun at its rate until the magazine is empty, then reloads for the listed time and fires again. **R** reloads early. Switching cancels a reload. Shotguns fire eight pellets inside a 5° cone. |
| Fists | With nothing in hand, the trigger throws punches every 0.4 s, alternating hands. A punch hits someone 1 m in front and shoves them; it misses someone 1 m behind or 2 m away. Picking a weapon stops punching. |
| Binoculars | **B** on foot raises them (zoom 6×) and again lowers them; the wheel zooms between 3× and 12× instead of switching weapons; the trigger does nothing while they're up; running, a weapon key, getting into a vehicle or pausing lowers them; in a vehicle **B** doesn't raise them. |
| Switching while running | Holding Shift and W to run, pressing **2** then **4** picks the pistol and then the rifle, and the drawn weapon follows. |
| Only on foot | In a vehicle, firing does nothing and the weapon is put away. |
| First thing hit | A shot stops at a wall in front of a person behind it. It hits the nearest of two people in line, and the ground ends a downward shot. |
| Bat | A swing hits someone 1.5 m in front and shoves them away. It misses someone 1.5 m behind. |
| Townspeople | A shot person falls, gets up after 3 s and runs away. People within 40 m of a gunshot run away, and those farther off don't. |
| NPC cars | Five pistol hits stall an NPC sedan for good, and its driver runs away. |
| Animals | Enough hits defeat a coyote, which fades out and is removed after 2 s. A deer is knocked over and runs away, and is never removed. |
| Your vehicles | Shooting your parked Maluch costs condition and adds a dent. |
| Fists and binoculars (e2e) | With no weapon, clicking beside a person knocks them over. **B** shows the binocular frame and narrows the view; **B** again hides it. Pausing with them up lowers them: the view is back to normal behind the menu and after Resume. |
| RPG (`tests/unit/weapons.test.ts`) | **5** picks the RPG, which holds one rocket and reloads for 2.5 s: holding the trigger for 6 s fires three rockets. Each leaves from the muzzle toward the crosshair at 70 m/s. A rocket at your parked Maluch 30 m away blows it up; one at a person knocks them over and the people within 40 m run. A rocket's blast reaches a rival in a deathmatch 200 m away, as the RPG. Monsters weak to the shotgun are as weak to it. The model is well formed and points forward. |
| RPG power (`tests/unit/weapons.test.ts`) | One rocket at a parked city bus, school bus, fire engine or SUV 30 m away blows it up at once (no fuse). One at a Humvee leaves it under 60% and not on fire; one at a tank leaves it over 90%. |
| RPG in the browser (e2e) | Press **5**: the panel shows **RPG · 1 / 1**. Click: a rocket flies, the panel shows **Reloading…**, and it bursts. |
| In the browser (e2e) | Press **2** for the pistol: the panel shows **Pistol · 12 / 12** and a crosshair appears. Click to fire: the count drops and an NPC car in your sights takes damage. Press **1** and swing the bat at a person beside you: they fall over. |
