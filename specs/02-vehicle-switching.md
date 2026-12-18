# Walk up and take the wheel

**Status** — Approved and implemented. The switching rules still apply. Vehicles now park at real Mill Valley curbs, the trailhead, and the airfield apron ([spec 03](03-mill-valley-map.md)). The Sketchfab models listed below were later replaced by code-built models ([spec 07](07-low-poly-look.md)).

You can drive the green Maluch to the trailhead, leave it there, race the pickup, then take either aircraft for a flight. When you return to the trailhead, the Maluch is where you left it. Every car, truck, and aircraft placed on this map works this way.

## Vehicles on the map

| Where to find it | What you can take |
| --- | --- |
| Starting sidewalk | The cheerful apple-green Fiat 126p Maluch, within reach when you start. |
| Around the city block and its access road | Nine individually parked vehicles from the passenger pack. These are the compact, coupe, hatchback, minivan, off-roader, sedan, sports car, SUV, and wagon. |
| Trailhead | The pack's tenth vehicle, the pickup. This is the truck that starts and advances the muddy time trial. |
| Airstrip | A Cessna 172 and a TS-11 Iskra in separate parking spots with room to walk up, taxi onto the runway, take off, and land in either one. |

The four supplied GLBs identify their creators and CC BY 4.0 licenses. Use the tuned Fiat from the supplied export, paint the body apple green, and keep its trim and lights. Extract each passenger vehicle with its own wheels and materials. Bundle the playable models locally and credit each creator, source, license, and modification in the distributed asset credits.

- Fiat 126p by NETRUNNER_pl. [Model](https://sketchfab.com/3d-models/fiat-126p-maluch-free-907fe3ed09694c71b6b0e8b001d25d8d)
- Generic passenger car pack by Comrade1280. [Model](https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5)
- Cessna 172 by KOG_THORNS. [Model](https://sketchfab.com/3d-models/cessna172-d1b15841c29c43d0862667300bad55a4)
- Cessna A-37B by 42manako. [Model](https://sketchfab.com/3d-models/cessna-a-37b-79f2a4e1a1a1414db6a6cd32a836be01)

## Switching rules and acceptance checks

| Player action or starting condition | Observable result |
| --- | --- |
| Walk within 3 m of a door or cockpit entry point on a grounded vehicle moving at 0.5 m/s or less. | A prompt names the vehicle, for example **E · Enter TS-11 Iskra**. Distance is measured to the entry point so large wings never force the player to walk through the fuselage. Every spawn has a reachable entry point. |
| Stand within reach of two vehicles and press E. | The vehicle named by the prompt receives control. Of the vehicles in reach, prefer the one most directly ahead of the walker. Measure horizontal alignment to the vehicle body, since an entry point can be underfoot. If all are behind or equally aligned, prefer the closer eligible door, then stable spawn order. A single vehicle stays available from any direction. Apply this to parked vehicles, traffic and passenger rides. Keep the passenger preference over a parked copy. Holding E performs one interaction until released. |
| Enter a ground vehicle or either aircraft. | The HUD names the vehicle and shows driving or flight controls. WASD and Space drive and brake every ground vehicle. Both aircraft use the existing arcade throttle, taxi, pitch, bank, and landing rules. Mouse look and V work from the driver's or pilot's seat and in the chase view. The selected view survives each switch. |
| Stop, press E to get out, then walk over to another vehicle and press E again. | You appear on clear ground beside the first vehicle, then take control of the second. The first stays parked at its released position and heading, with zero speed and throttle. Its body occupies space there. It stays there while you can see it, then goes home to its own spot ([spec 25](25-your-car.md)). |
| Press E while moving above the limit on the ground, or with every exit blocked. | You stay in control. The HUD tells you to stop or find room to exit, as applicable. For a permitted [moving exit](72-flight-effects.md), double-tap E. This includes bailing out in the air or ejecting from either moving jet ([spec 05](05-flight.md)). If only one side is blocked, you step out on the clear side. |
| Press E in a vehicle that has tipped onto its side or roof and stopped. | You crawl out on the ground beside it: at a door if one is clear, measured level with the ground rather than turned with the body, or else at the nearest clear spot within 4 m. |
| Leave the race pickup during a timed run and cross a checkpoint in another vehicle. | The timer continues and the checkpoint stays pending. Returning to that same pickup allows the run to continue. |
| Leave one aircraft parked, then take off, land, or reset in the other. | The inactive aircraft keeps its position and heading. Its throttle, bank, and landing status are independent of the active aircraft. |
| Press Delete (Backspace) while controlling a vehicle. | Only that instance returns to its own parking spot and clears motion. If another vehicle occupies that spot, this one is set down at the nearest clear place beside it, within 16 m, and the other stays put. Only if there's no clear place nearby does the game leave both in place and explain that the spot is occupied. Resetting on foot leaves the fleet where it was parked. Reloading starts a fresh session. |

## Verification

The [entry playthrough](../tests/e2e/02-vehicle-switching.spec.ts) stands slightly closer to the Maluch in the lab, turns toward the Compact and checks that both the prompt and **E** switch to the Compact. Unit checks cover the same choice between two parked cars, two stopped traffic cars and a passenger seat beside a parked vehicle.

The unit tests in `tests/unit/vehicle-switching.test.ts` cover the approved criteria for selection at entry points, blocked exits, handoffs, independent state for two instances of the same model, and pickup-only race progress. The browser playthroughs in `tests/e2e/01-browser-prototype.spec.ts` and `tests/e2e/02-vehicle-switching.spec.ts` cover entry, movement and exit through player controls, returning to a relocated car, the pickup race, and a takeoff and landing in each aircraft. The static build test checks that every vehicle loads from its bundled GLB.

With the full fleet loaded, desktop Chrome 157.0.8103.79 on a 64 GB M1 Max MacBook Pro measured a median of 60 FPS at 1280 × 720 while walking, driving the Maluch, racing the pickup, and banking the airborne Cessna 172. Each sample measured animation-frame intervals over 2.2 seconds on November 23, 2026. The thirteen self-contained GLBs total 10.91 MiB.
