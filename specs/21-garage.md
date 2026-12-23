# Garages and car weapons

**Status** — Approved and implemented

Mill Valley's real repair shops, tire shops and car dealers are garages. Drive in, and they fix your car and let you bolt on twin machine guns or a rocket pod, a ram plate, armor plates, and a new coat of paint. The weapons fire straight ahead from the car. Targets get cartoon knockouts, the same as [weapons](18-weapons.md) on foot.

## Garages

- Every OpenStreetMap `shop=car_repair`, `shop=tyres` or `shop=car` point gets a garage. Its pad lies in the street's parking lane in front of the shop, with a wrench sign on the curb beside it. The big map and minimap show garages as wrench dots.
- Stop a car within 5 m of the pad, slower than 1.5 m/s, for 1 s, and the garage opens and the game pauses. It won't open again until you've driven 15 m away.
- Bikes can use a garage for repairs and paint, but can't mount weapons or armor. A scooter can take the [delivery box](#signs).
- Every visit repairs the car to 100% condition, smooths out its dents, and fills its ammunition. The garage says so at the top.
- [Car washes](77-car-washes.md) use the same repair at the end of the ride. Only garages refill ammo and offer parts.
- Everything is free.

## The garage panel

| Row | Choices |
| --- | --- |
| Weapon | None, Twin machine guns, Rocket pod |
| Front | Bumper, Ram plate |
| Armor | None, Armor plates |
| Sign | None, Taxi sign, Yellow checker cab, Pizza sign: each once it's [earned](#signs) |
| Paint | Eight colors |

- Changes show on the car right away. **Done** or **Escape** closes the panel and resumes.
- **Make this my car** makes this car the one that waits for you at the start ([spec 25](25-your-car.md)).
- What a car has fitted stays with it until you change it.

## Signs

- Stars from the [taxi and pizza jobs](42-jobs.md#what-stars-earn) earn signs for the roof. The row lists only the ones you've earned, and isn't there before the first.
- They fit cars, trucks and SUVs with a plain roof: not bikes, buses, fire engines, the police car, superhero cars, military vehicles, snow and farm vehicles or a Formula car.
- The **checker cab** is the taxi sign and a black and white checkered stripe along both sides. Picking it paints the car yellow; pick another color after if you like.
- A roof weapon takes the sign's place while it's fitted. The stripe stays.
- A scooter can carry Gio's **delivery box**, the pizza sign's equal on two wheels.
- Signs change nothing about how a car drives, and are remembered with [your car](25-your-car.md).

## Car weapons

| Weapon | Damage | Rate | Ammo | Range | Notes |
| --- | --- | --- | --- | --- | --- |
| Twin machine guns | 14 a bullet | 11 a second, from alternate barrels | 300 | 150 m | 1.2° of spread |
| Rocket pod | 90 at the center, falling off to nothing at 5 m | 1 every 0.6 s | 12 | 300 m | Flies at 70 m/s, bursts on anything it touches, and shoves things away. Vehicles take the full damage in points, so one can [blow up](36-explosions.md) a Maluch |

- Click (or hold) the left mouse button to fire while driving. The weapon fires along the car's heading. If a target is within 8° of that line and in range, shots turn toward it, so they're easier to aim.
- The HUD shows the weapon and its ammo. With no ammo left, the trigger clicks. Garages refill it.
- Shots hit townspeople, dogs, NPC cars, animals, monsters and your other vehicles. They follow the same cartoon knockout rules as on foot. Monster weaknesses count the machine guns like the pistol and rockets like the shotgun.
- Firing sets nearby townspeople running, as gunshots on foot do.

## Ram plate and armor

- A **ram plate** takes the hit when the front of the car strikes something. Front crashes cost a quarter of the usual condition. Running over zombies, runners and slimes does twice the damage. Ramming a brute faster than 6 m/s hurts it by 8 for every m/s over 6.
- **Armor plates** halve everything that wears the car down: crashes, claws, smashes and shots.

## How it looks

- Twin machine guns sit on a mount at the front of the roof, their barrels pointing forward. A rocket pod is a box of six tubes there instead.
- A ram plate is a dark steel wedge across the front bumper. Armor plates are riveted panels along the doors.
- Machine guns leave tracers and flashes. Rockets fly with a smoke trail and burst into a puff with a boom.

## Acceptance checks

These checks are unit tests in `tests/unit/garage.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Garages on the map | There's a garage for each repair shop, tire shop and car dealer. Its pad is on the nearest street, within 100 m of the shop (a dealer set back in a big lot is the farthest). |
| Opening | A car stopped on the pad for 1 s opens the garage once. It opens again only after the car has driven 15 m away and come back. A fast car passing over it doesn't open it. |
| Visit | The car is back to 100% with no dents, and its ammo is full. A bike can't mount a weapon. |
| Machine guns | Holding the trigger fires 11 shots a second until the 300 rounds run out. A zombie straight ahead goes down. A target 5° off the heading is still hit. |
| Rockets | A rocket flies at 70 m/s, bursts on the first thing it reaches, and damages everything within 5 m less with distance. |
| Ram plate | A front crash costs a quarter of the condition without it. A zombie hit at 10 m/s takes twice the damage. |
| Armor | A crash costs half the condition without it. |
| Signs | Only what's earned is listed. A sign fits a sedan and not a bus, a tank or a bike; the delivery box fits only a scooter. The checker cab turns the car yellow. A saved car keeps its sign. |
| In the browser (e2e) | Drive a car onto a garage pad and stop: the garage opens. Choose Twin machine guns and press Done: the guns show on the car and the HUD shows 300 rounds. Fire: the count goes down. |
