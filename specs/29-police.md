# Police

**Status** — Approved and implemented

Mill Valley has a police force: black-and-white cruisers patrolling with the traffic and parked outside the real Mill Valley Police Department, officers walking downtown, and two on duty at the station door. Take a cruiser and you can run its lights and siren.

## The cruiser

- A full-size sedan in black with a white roof and white front doors. It has a red-and-blue light bar on the roof and a push bar on the front.
- It drives like the sedan, with a little more power (150 kW) and a 60 m/s top speed.
- **L** switches its lights and siren on or off while you drive it. The light bar flashes red and blue, alternating twice a second, and the siren wails ([spec 10](10-sound.md)). The HUD says **Lights and siren on** or **off**.
- It's on the **Your car** list and can be made yours at a garage, like any car.

## Police in town

| Who | Where |
| --- | --- |
| Patrol cars | About one car in sixteen in town traffic is a cruiser. They drive like everyone else, lights off, until they pull you over or join a chase ([spec 32](32-wanted.md)). |
| Parked cruisers | Two outside the Mill Valley Police Department, parked like the fleet's cars, going home there when moved. A tank and a Humvee park out front too ([military vehicles](39-military-vehicles.md#at-the-police-station)). |
| Officers on foot | About one pedestrian in twenty is an officer in uniform: a navy shirt and trousers, a peaked cap and a gold badge. Officers walk alone: no dog, no bicycle, never a child. |
| Officers on duty | Two officers stand beside the station's door, facing the street. They turn to watch you when you come within 10 m. |

- Officers are townspeople too: hit one, or drive into one, and they fall as a [rag doll](34-ragdolls.md) and get up again, as anyone does. Driving into an officer is always an offense. Taking a cruiser from traffic works like taking any car.
- The station's officers stay at their posts. If knocked over, they get up after 3 s and walk back.
- The big map and minimap show the station as a blue star.

## Acceptance checks

These are unit tests in `tests/unit/police.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| The cruiser | It has a spec named Police cruiser, is on the car list, and its model has separate red and blue light-bar parts. |
| Lights and siren | In a cruiser, L turns them on and off, with the HUD message. In any other car, L does nothing. Flashing alternates red and blue twice a second. |
| Patrol cars | Of 600 cars spawned into traffic, between 3% and 10% are cruisers, all in police paint. |
| Officers on foot | Of 600 pedestrians spawned, between 2% and 9% are officers, none a child or with a dog or bicycle. |
| The station | On the real map, the station's two cruisers are parked within 60 m of the Mill Valley Police Department, and its two officers stand within 25 m of it, on dry, clear ground off the road. |
| Officers on duty | They stay at their posts. Hit, they fall for 3 s, then walk back. Driven into, they fall as a rag doll and an offense is reported. They face you within 10 m. |
| In the browser | `tests/e2e/29-police.spec.ts`: the station's officers and cruisers are there; get into a cruiser and switch on the lights and siren. |
