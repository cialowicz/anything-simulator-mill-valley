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
| Patrol cars | About one car in 64 in town traffic is a cruiser. They drive like everyone else, lights off, until they pull you over or join a chase ([spec 32](32-wanted.md)). |
| Parked cruisers | Two outside the Mill Valley Police Department, parked like the fleet's cars, going home there when moved. A tank and a Humvee park out front too ([military vehicles](39-military-vehicles.md#at-the-police-station)). |
| Officers on foot | About one pedestrian in 64 is an officer in uniform: a navy shirt and trousers, a peaked cap and a gold badge. Officers walk alone: no dog, no bicycle, never a child. |
| Officers on duty | Two officers stand beside the station's door, facing the street. They turn to watch you when you come within 10 m. |

- Officers are townspeople too: hit one, or drive into one, and they fall as a [rag doll](34-ragdolls.md) and get up again, as anyone does. Driving into an officer is always an offense, unless you're [in a police cruiser or a fire engine](32-wanted.md#police-fire-and-military-vehicles). Taking a cruiser from traffic works like taking any car, except that [nobody chases you in one](32-wanted.md#police-fire-and-military-vehicles).
- The station's officers stay at their posts. If knocked over, they get up after 3 s and walk back.
- The big map and minimap show the station as a blue star.

## Recruits

- Walk up to an officer on duty at the station (within 1.8 m) and press **E**: "E · Ask Officer Reyes to come along". Up to two come with you; a third asks gets "Two officers is all the station can spare". While the police are after you, they won't: "Not while the police are after you". The officers on duty are Officer Reyes and Officer Chen.
- **Following.** On foot they walk or run (up to 6 m/s) to a spot 2.6 m behind you, one on your left and one on your right, and turn the way you face when they get there. Left more than 80 m behind for 3 s (a jump across town), they catch up to that spot. They carry a pistol in hand. Walls, buildings and trees don't let them through: met head-on, they walk along the face and round its corners (keeping to the side they took for a few metres past a corner, so they don't turn back), and so get round a building to you or back to the post; an officer stuck for 4 s on the way back to the post is simply there.
- **Riding along.** Get into a vehicle and each one within 30 m gets in too, as long as there's a seat for them (the seats beside the driver's), out of sight inside. Get out and they're out beside you. Without a seat they wait where they are until you're back on foot.
- **Fighting.** A recruit shoots any monster within 30 m with their pistol: a shot every 0.8 s, hitting 85% of the time for 20 damage. Others see and hear the shot (its flash, tracer and gunshot), and the pistol kicks. They never shoot people, animals or vehicles.
- **Knocked down,** a recruit gets up again as anyone does and carries on following.
- **Going back.** **E** beside a recruit ("E · Send Officer Reyes back to the station") sends them back, and they walk to their post. Getting busted sends them all back at once.
- Recruits are for playing alone: in a shared town the station's officers stay at their posts.

## Acceptance checks

These are unit tests in `tests/unit/police.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| The cruiser | It has a spec named Police cruiser, is on the car list, and its model has separate red and blue light-bar parts. |
| Lights and siren | In a cruiser, L turns them on and off, with the HUD message. In any other car, L does nothing. Flashing alternates red and blue twice a second. |
| Patrol cars | Of 3000 cars spawned into traffic, between 0.8% and 2.5% are cruisers, all in police paint. |
| Officers on foot | Of 3000 pedestrians spawned, between 0.8% and 2.5% are officers, none a child or with a dog or bicycle. |
| The station | On the real map, the station's two cruisers are parked within 60 m of the Mill Valley Police Department, and its two officers stand within 25 m of it, on dry, clear ground off the road. |
| Officers on duty | They stay at their posts. Hit, they fall for 3 s, then walk back. Driven into, they fall as a rag doll and an offense is reported. They face you within 10 m. |
| Recruits | E beside an officer on duty asks them along, each with a name, two at most. They follow on foot to within 4 m and catch up from far away. In a sedan with free seats both ride along, and getting out 200 m away they're within 5 m. A zombie 22 m away is shot down within 8 s. E beside one sends them back to their post; dismissing all leaves none. Wanted, none will come. |
| Walls (`police.test.ts`) | Following you past a wall, a recruit never walks into or through it, but goes round it and ends up beside you; sent back from the far side, they walk round it too, and end at their post. |
| Recruits in the browser | `29-police.spec.ts`: ask an officer along: the prompt and message name him; he follows within 5 m with a pistol in hand, rides in a cruiser and gets out beside you, and E sends him back. |
| In the browser | `tests/e2e/29-police.spec.ts`: the station's officers and cruisers are there; get into a cruiser and switch on the lights and siren. |
