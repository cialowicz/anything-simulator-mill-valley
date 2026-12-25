# Driving Model

**Status** — Approved and implemented

How the vehicles you drive handle, picked in **Settings → Driving Model**. The first choice is made for fun: you flick a car into a corner, hold the slide with the throttle and catch it on the steering. The other two are the [physical handling](67-dynamics-lab.md#phase-2-physical-handling) the game had before, with and without its aids.

## The setting

| Choice | What drives |
| --- | --- |
| **Default** | The [flick handling](#flick-handling) on every four-wheeler, with the aids on underneath. Vehicles it leaves out drive as in Realistic. |
| **Realistic** | Physical handling with the [aids](67-dynamics-lab.md#aids) on: what **Driving Aids · Enabled** was. |
| **Realistic (No Aids)** | Physical handling with all five aids off: what **Driving Aids · Disabled** was. ABS stays. |

- Default is what a new player gets. It takes effect at once, in the car you're driving, without changing its speed or place.
- **Saved choices carry over.** The old **Driving Aids** setting saved as Disabled becomes Realistic (No Aids). Saved as Enabled it becomes Default: Enabled was simply what everyone started with.
- **Left out:** bikes, tracked vehicles, the snowmobile, the Formula 88 and anything towing a trailer (the 18-wheeler). Each has handling of its own.
- **Only the car a player drives.** Traffic, police and the other AI drivers keep physical handling. In a LAN town each player's own setting drives their own car.
- **A bare simulation**, as in the unit tests and the [dynamics lab](67-dynamics-lab.md), drives Realistic. The game sets the model from Settings, as it does [flying](59-flight-controls.md#steps).
- `?driving=default`, `realistic` or `unassisted` picks one for the visit.
- In [`?lab`](67-dynamics-lab.md#the-switch-and-the-readout), **O** steps through the three for the visit.

## Flick handling

The springs, engine, brakes, bumps, jumps and crashes are the physical car's. What changes is cornering. The tires stop feeling sideways travel, and two simple rules steer the car instead (`src/physics/arcade.ts`):

1. **The path bends** by up to the car's grip, from how far you steer and from the angle the car is already at.
2. **The nose swings about the path like a weight on a spring.** Steering pushes it in. The rear tires pull it back.

Everything that makes a slide fun weakens that pull:

| You do | What happens |
| --- | --- |
| Lift off the gas in a turn | The tail comes round a little |
| Full throttle, rear or all-wheel drive | The tail steps out and stays out while you hold it. More with more power for the weight |
| Full throttle, front-wheel drive | The nose pulls straight |
| Brake in a turn | The tail goes light |
| **The flick:** lift, steer away for about a third of a second, steer in | The weight swings across and throws the tail out, in any car |
| Tap Space | The rear steps out about 20° |
| Hold Space | The car comes round |
| Dirt, grass, sand, snow or a wet road | Less grip, and a much looser tail |

- **Nothing holds the slide for you.** Steer into it or ease off to catch it. A flick needs a lift: with the gas down, a quick left-right is just a correction.
- **Grip.** 10% over the car's own rating, and up to 40% more again by 80 mph, so the fast corners on real roads can be taken at speed. Come in at 110 and you still run wide.
- **Heavy vehicles** swing slower and less. Tall ones lean but don't trip over: the body never leans past 45% of what would tip it.
- **Slides cost speed**, less with the throttle down.
- Off the gas, the engine holds the car back a little (0.08 g). Traction control lets the wheels spin half as much again.
- **Slow, the rear follows the front** ([below](#at-low-speed)).
- Below about 6 mph, in reverse, and with fewer than two wheels on the ground, the car is all physical.

### At low speed

**Requested 2026-12-24.** Weaving the WR-C at 15 mph used to swing its rear wheels 50° sideways, because the nose was pushed as hard at 15 mph as at 50. A real car that slow can't turn hard enough to use up its tires.

- **Planted.** While full lock can't ask for more than the tires' grip, the rear wheels simply roll after the front ones, whatever you do with the steering and gas. The car still turns as tightly as in Realistic.
- **Then looser with speed.** The tail starts to come free as full lock asks for more than the grip, and is all free at 6.5 times it. For the WR-C on pavement that is planted to about 28 mph, loosening through the low 30s and fully free from about 38, where nothing has changed.
- **Loose ground frees it sooner**, by a few mph. A long or slow-steering vehicle needs more speed.
- **Space always works.** The handbrake slides the rear at any speed above a crawl.

### Seeing and hearing it

With flick handling, in the view from behind:

- **The camera follows where the car is going**, not where it points, so a slide shows as the car turning in the view.
- **It looks into the bend** by up to 10°, and the road ahead opens up.
- **Speed shows.** The view widens by up to 15° toward 110 mph, sinks a little and closes in. The car pulls away from it under power and comes back under braking.
- **The tires sing** as they near their grip, then [squeal](10-sound.md#tires) once they slide.

Realistic keeps the camera it had, and its tires squeal only once they slide.

## The circuit's edges

At [Lagunitas Ridge](64-formula-racing.md) running wide should cost time, not end the lap. These are the track's own, for every vehicle and model:

- **The verge** beside the asphalt is hard-packed and swept: 90% of the asphalt's grip, dry in any weather. It still looks and sounds like dirt.
- **The gravel beds** hold you: half the grip, and stones that drag at the wheels. From 70 mph a car stops within 60 m.

## Verification

- `tests/unit/driving-model.test.ts` drives the keys as a player would and checks each row above, that every four-wheeler can be thrown side to side without spinning or tipping, and the saved setting.
- `tests/unit/lagunitas.test.ts` checks the verge and the gravel beds.
- It also weaves ten vehicles, from the WR-C to the bus, at 8 to 15 mph and checks that the rear axle stays in line, that the tail frees up with speed, and that the handbrake still turns the car at 20 mph.
- `tests/e2e/82-driving-model.spec.ts` picks each model in Settings, reloads, flicks a car, and weaves one at 15 mph.
- By hand: how it feels.
