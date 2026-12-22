# Explosions

**Status** — Approved and implemented

Push a vehicle far enough and it blows up. A wrecked car catches fire, burns for a few seconds and goes up in a big fireball that knocks over everyone nearby, shoves cars away and can set them off too. Tough vehicles take a lot more punishment than small ones.

## Toughness

Every vehicle has a number of damage points it can take. Its condition is the share of those points it has left, so the same crash costs a Maluch more than a pickup.

| Vehicle | Points |
| --- | --- |
| BMX, road bike, mountain bike | 40 (they never catch fire) |
| Scooter | 40 |
| Dirt bike, sport bike | 50 |
| Cruiser | 60 |
| Maluch | 60 |
| Compact | 80 |
| Hatchback | 85 |
| Coupe, sports car | 90 |
| Sedan, wagon | 100 |
| GRP-B ([rally cars](86-rally-cars.md)) | 110 |
| Minivan, RS Wagon, WR-C | 120 |
| Nightcar ([superheroes](37-superheroes.md#the-nightcar)) | 250 |
| SUV | 130 |
| Off-roader, trail pickup | 140 |
| RS Tron ([spec 51](51-rs-tron.md)) | 150 |
| Police cruiser | 160 |
| Humvee ([military vehicles](39-military-vehicles.md)) | 700 |
| Fire engine ([jobs](42-jobs.md#fires)) | 260 |
| City bus ([living town](06-living-town.md#buses)) | 240 |
| School bus | 220 |
| M1 Abrams tank | 6000 |
| AH-64 Apache | 400 |
| F-16 Fighting Falcon | 200 |
| Piper Super Cub | 50 |
| Cessna 172, MD 500 helicopter | 70 |
| de Havilland Beaver | 90 |
| TS-11 Iskra | 120 |
| C-130 Hercules | 300 |

- Damage is counted in points. Condition lost is `points ÷ toughness × 100%`, after armor and the ram plate take their share ([garage](21-garage.md)).
- A crash costs 3 points for every m/s over 4 ([car damage](14-car-damage.md#condition)). A 10 m/s crash costs a 100-point sedan 18% and a 60-point Maluch 30%.
- A bullet costs your vehicle 0.3 points per damage point, as before. A blast costs its full damage in points.
- NPC cars have the same toughness, counted straight from weapon damage: five pistol hits stop a sedan, and eight stop a police cruiser.
- Airplanes and the helicopter now take damage from shots and blasts too, but not from landing hard (that stays a crash, [flight](05-flight.md)).

## Catching fire

- At 0% a vehicle's engine dies and it **catches fire**. Flames lick out of the engine under thick black smoke, and it explodes **5 s** later. Nothing puts it out.
- In the vehicle you see **On fire! Get out · E**. Getting out works as usual (you can always scramble out of a burning vehicle).
- A hit that would take a vehicle a third of its toughness or more below 0 blows it up 0.2 s later, fire or not. A rocket square on a Maluch does that. A sedan survives one rocket and blows up on the second. Once a vehicle is burning, each hit counts from 0 again, so only a big one sets it off early.
- A burning NPC car's driver jumps out and runs, as when it stalls.
- Bicycles have nothing to burn. At 0% they are wrecked, as before, and blasts only shove them.

## The explosion

- **Fireball.** A bright orange ball about 4 m across swells to about 10 m and fades over 0.7 s, with flame blobs inside it. A flash lights up the street around it for a moment. A column of black smoke rolls up for 3 s, and chunks of debris fly out and fall back.
- **Sound.** A deep boom, louder and longer than a rocket burst, heard across town.
- **Hop.** The vehicle jumps about 5 m/s up and turns over a little.
- **Wreck.** What's left is a charred, near-black shell that smokes thinly, with dead lamps. It can't be driven or flown. An aircraft that explodes on the ground is a crashed wreck; one that explodes in the air loses its engine and falls until it hits something. Get back in and press **Delete** to tow your wreck to its spot good as new; left behind out of sight, it's towed home like any vehicle ([your car](25-your-car.md)). A burnt NPC car stays where it is until traffic takes it away.

## Blast damage

An explosion hurts everything within its radius. Damage and shove fall off in a straight line from full at the center to nothing at the edge, measured to the nearest point of each target. Each thing is hit once, by its nearest part, however many parts it has: a car, or another player's car, whether the blast is a rocket's or a hero's.

| Blast | Radius | Damage at the center | Shove at the center |
| --- | --- | --- | --- |
| Vehicle explosion | 10 m | 100 | 12 m/s |
| Rocket | 5 m | 90 | 6 m/s |

| What's in it | What happens |
| --- | --- |
| You, on foot | You lose that much health, and anything over 10 damage throws you in a tumble away from the blast. |
| You, in a vehicle | Your vehicle takes the damage in points and you lose a quarter of it in health. |
| You, in the vehicle that explodes | You're thrown out beside it in a tumble and lose 50 health. |
| Townspeople, officers, dogs and animals | Knocked over and shoved away, as by a [shot](18-weapons.md#what-happens-when-you-hit-something). |
| Monsters | Damaged as by a shotgun blast. |
| Other vehicles (yours and NPC cars) | They take the damage in points and are shoved away and up, less the heavier they are (full shove up to 1,500 kg). The upward push comes under the near side (30% of the way out from the middle), so a light vehicle close to a big blast rolls over away from it as it flies; a tank barely tilts. One that is pushed to 0 catches fire; one pushed a third of its toughness below 0 explodes 0.2 s later, so explosions can chain down a row of cars. |

- An explosion makes everyone within 60 m run away from it, like a gunshot.
- An explosion is the police's business only if your shot or crash started it, as for any shot ([wanted](32-wanted.md)).

## Multiplayer

- In a shared town ([multiplayer](31-multiplayer.md#one-town-for-everyone)) the server burns and blows up NPC cars and applies their blasts to its NPCs. Every device near one sees the same fire and fireball, and each device applies the blast to its own player and vehicles.
- Your own vehicle's explosion hurts NPCs near it through the server, as your shots do. Other players don't yet see your vehicle burn or explode.

## Acceptance checks

These checks are unit tests in `tests/unit/explosions.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Toughness | Every vehicle model has the listed points. A 10 m/s crash costs the Maluch 30% and a sedan 18%. |
| Blast falloff | Damage and shove are full at the center, half at half the radius, and nothing at the edge or beyond, measured from the nearest point of the target. |
| Once per thing (`explosions.test.ts`) | A blast beside another player's car, three parts sharing one hit, hits it once, as a Human and as a hero. |
| Fire and fuse | Wearing your parked sedan to 0% sets it on fire. It explodes 5 s later, not before, and is left burnt. Later hits on the wreck do nothing. |
| Overkill | A rocket square on the Maluch blows it up. A sedan survives one rocket and blows up on the second. |
| Bicycles | A BMX at 0% never catches fire or explodes. |
| Blast on you | A car exploding 5 m from you on foot costs you health and throws you in a tumble. One 17 m away doesn't. |
| In the car that explodes | Driving a burning car when it explodes throws you out on foot, hurt. |
| Chain reaction | A car exploding beside another badly damaged car sets that one off a moment later. A car 30 m away is untouched. |
| Shove | An explosion beside one of your parked cars pushes it away and up. |
| Rolled over (`explosions.test.ts`) | A sedan 3.5 m from a 12 m/s blast rolls past 60° within 1.5 s, its top tipping away from the blast; a tank in the same place tilts less than 18°. |
| NPC cars | Five pistol hits stop an NPC sedan, which catches fire, explodes 5 s later and knocks over a person standing beside it. A police cruiser needs eight. |
| Aircraft | A rifle hit costs a parked Cessna condition. At 0% it burns, explodes and is left crashed. |
| Tow | **Delete** brings an exploded car back to its spot at 100%, not burning and not burnt. |
| Shared town | The server burns and blows up a shot NPC car, its snapshot marks it burning and then burnt, and the device mirroring it reports one explosion. |
| Shake (e2e) | A big blast 8 m away shakes the view (trauma over 0.5), settled 2.5 s later; one 200 m away doesn't shake it ([camera shake](35-graphics.md#camera-shake)). |
| In the browser (e2e) | One pistol shot stalls a nearly dead NPC car, which burns and explodes in a fireball 5 s later. Your car at 0% shows **On fire! Get out · E**, throws you out when it explodes, shows **Burnt out** when you get back in, and **Delete** tows it back at 100%. |
