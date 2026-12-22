# 51 · The RS Tron

**Requested 2026-12-04.** A rally-raid racer after the Audi RS Q e-tron (Dakar T1U), drawn from its five-view sheet ([exterior](../docs/vehicle-references/audi-rs-q-e-tron-exterior.png), [cockpit](../docs/vehicle-references/audi-rs-q-e-tron-cockpit.png)). It is the most capable car in town on and off the road: very fast, with long-travel suspension, big tires, sharp steering and the most grip on dirt. Like the other branded cars it carries no maker's name or badge.

## Where it is

- One waits at the Old Railroad Grade trailhead, beside the trail pickup, the dirt fire road up Mt. Tam right in front of it. It faces as near the trailhead as it can with a clear run of at least 12 m ahead, no tree, building or bridge railing in the way (straight at the trailhead, the fire road's little bridge is mostly in the way), and never stands on a bridge deck ([spec 03](03-mill-valley-map.md#bridge-decks)).
- It's in the Your car list under **Off Road and Trail** ([spec 25](25-your-car.md#pick-from-the-list-pause-menu)), so it can be your car, in any paint.
- A second waits at Duxbury Point Light, off the lighthouse's pad, clear of the tower and the keeper's cottage, within 60 m of the pad's middle.
- Three more stand on Porsche Marin's lot in Strawberry, among the sports cars, in gray, sand and olive ([spec 28](28-parked-cars.md#the-dealers-lot)).
- It isn't in traffic or parked anywhere else: there are only those five.

## How it drives

The real car runs about 300 kW of electric motors on every wheel; the game gives it the motors' full output and the V8's sound ([spec 10](10-sound.md)).

| | RS Tron | Why |
|---|---|---|
| Length, width, height | 4.50 × 2.30 × 1.95 m | The real car's; the height is to the top of its roof scoop. |
| Wheelbase, track | 3.10 m, 1.94 m | Read off the sheet: a long wheelbase and a stance nearly as wide as the Humvee's. |
| Tires | 39 in (0.50 m radius), 0.36 m wide | As big as the sheet draws them (the real car runs 37 in): the biggest of the town's cars. |
| Clearance, travel | 0.33 m, 0.40 m | The longest travel in town: 40 cm, as the rules allow a T1 car. |
| Springs, shocks | 0.8 Hz, 0.55 of critical | The softest springs in town, to keep its wheels down at speed over whoops; shocks firm enough that it doesn't wallow. Stiffer springs or firmer shocks both left it in the air more. |
| Center of gravity | 0.62 m up | Low for its height, the battery in its floor: on 0.72 m it rocked back more than 3° coming out of a full-lock turn. |
| Mass, power | 2,100 kg, 552 kW | The Physical launch limit is 0.87 g. It reaches 60 mph in 3.2–3.6 s, second only to the GRP-B [rally car](86-rally-cars.md). |
| Drive | All four wheels | The knobby tread provides 40% more grip on loose ground. AWD distributes torque between the axles. |
| Grip, cornering | 1.55, 1.05 g | Corners like the sports cars on pavement. On dirt only the GRP-B holds as much. |
| Top speed | 62 m/s (139 mph) | |
| Steering | 0.6 rad at full lock | Quick, with the off-roaders' wide lock. |
| Seats | 2 | Driver and co-driver. |
| Explosion points | 150 | A chromoly roll cage ([spec 36](36-explosions.md)). |

In [Physical handling](68-vehicle-calibration.md#fleet-calibration) both aid settings start at the static weight split and send four extra percentage points of drive to the front at full throttle. The tire coefficient settles toward 1.22 under sustained hard cornering on pavement. The off-road tire multiplier remains 1.4. AWD shares available grip between axles without an extra surface multiplier.

## What it looks like

All its own builder ([rstron.ts](../src/world/models/rstron.ts)), within the strict 1,800-triangle body cap ([spec 50](50-vehicle-silhouettes.md#triangle-and-rendering-limits)).

- **Body.** A low, wide wedge: a short sloping nose with a black splitter and a red-framed black grille between two square fog lamps, a slim LED strip under each headlight's brow, a steep windshield and a cabin pinched in from the sides, and a long rear deck that sweeps up into a roof **scoop** behind the cabin (the air intake, the car's highest point), with a red fin down its spine.
- **Open arches.** The wheels stand out in the open: the bodywork stops short of the tires, a fender floats over each like a blade, and from the side you see through the arch to the suspension. The doors bulge out between the wheels, with the spare wheel tucked in a round well behind each door.
- **Suspension.** Black wishbones run from the body out to each hub, with a red coil-over shock standing in each corner. The drawn front wheels rise 21 cm and the rear 28 cm before they meet a fender, which is as far as the sheet's fenders leave room for; the suspension travels its full 40 cm underneath.
- **Wheels.** Chunky tires with big tread blocks on their shoulders, on red ten-spoke rims.
- **Livery.** The paint (dark grey by default) in angular camouflage blocks of black and lighter grey, red stripes along the sills, a red bar on the roof's light pod, red tail-light strip across the back. A different paint keeps the blocks.
- **Glass.** The windshield and the two side windows are panes that break like every car's ([spec 14](14-car-damage.md#broken-glass)).
- **Lights.** A red light pod on the roof's leading edge, headlight strips that glow at night, and a full-width red tail-light bar with the brake lamps in it.
- **Cockpit.** As the reference, simplified: a roll cage (A-pillar and roof tubes, a diagonal brace), a small black wheel with colored buttons, a screen behind it, the big center screen in a black console with its keypad, the twin rally-navigation screens on the dash, the tall lever between the seats, two black bucket seats with red harnesses, and the co-driver's two black instrument plates on the right. The dash and its screens sit low, so the road shows over them from the driver's eye.
- **Not copied.** No maker's rings, names or seat brand: the livery's blocks and stripes are its own.

## Acceptance checks

| Check | Pass |
|---|---|
| Launch | Driven as the game drives it, 60 mph in 3.2–3.6 s, quicker than the sports car and the RS Wagon. |
| Top speed | Reaches at least 58 m/s on flat pavement. |
| Cornering | Holds its 1.05 g rating at any speed without skidding, and turns at full lock and full throttle without the tail stepping out (the every-car checks in car-physics.test.ts). |
| Off road | On dirt it holds a steady full-lock turn at least 0.1 g harder than the off-roader. Over the rutted fire road at 14 m/s it's airborne less than the off-roader. Over desert whoops at 22 m/s its wheels are down at least 75% of the time (at least five percentage points more than the off-roader) and it's never fully airborne more than 2% of the time. |
| Suspension | The longest travel in town (0.40 m) and the biggest tires of the town's cars (the Humvee, buses, fire engine and plow aside); each drawn wheel can rise more than 0.18 m before it meets the body. |
| Open arches | Side on, nothing of the body outboard of a wheel's middle covers its tire below the top of the rim. |
| Scoop | The body's highest point is the scoop: near the middle, behind the driver's eye, at the spec's height. |
| Cockpit | In front of the driver's eye: a steering wheel within arm's reach, and at least three screens on the dash. |
| Shared checks | Every car's model, physics, seat and sound checks pass, as do spec 50's silhouette and triangle budgets with its traced outline (side 0.95, ends 0.90, worst corner 3.4%; body 1,508 triangles). |
| In town | It's parked within 60 m of the trailhead on level ground, and another within 60 m of Duxbury Point Light's pad, at least 3.5 m clear of the tower and the cottage; it can be picked as your car. |
