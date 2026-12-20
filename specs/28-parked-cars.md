# Parked cars

**Status** — Approved and implemented

Cars are parked all over town: along the curbs of the smaller streets, and now and then in a driveway. They come in every model and many colors. Walk up to one and you can take it, like any other car.

## Where they are

- **At the curb.** Along residential streets, a car is parked about every 70 m on average. They're on alternating sides, pulled half onto the shoulder (their middle 0.55 m outside the street's edge, clear of traffic's lane), facing the way traffic drives on that side. None is parked within 15 m of a junction, on a bridge, on a sharp bend (turning over 20° in 6 m), on a steep street (over 8%), in a building, or within 6 m of another parked vehicle. Where Airfield Road borders Richardson Bay's apron, leave the apron clear for its assigned vehicles.
- **In driveways.** About one house in eight that faces a residential street has a car in its driveway. It sits between the street and the house's front, 2 m clear of both, nose toward the house, on level ground clear of buildings, bushes and trunks.
- **Not in the way.** None is parked within 30 m of a fast-travel spot, a garage pad, a race gate or a time-trial start, or near a vehicle from the fleet.
- None is parked on [Mesozoic Mountain](45-mesozoic-mountain.md#the-island).
- The same streets always get the same cars: placement and choices come from the map, not from chance each time.

## What they are

- Every car model, but no bikes, picked so that the mix is varied.
- **Colors.** Each car has one of twelve paints. No two cars of the same model within 80 m share a color.

## The dealer's lot

Porsche Marin, the car dealer off Redwood Highway Frontage Road in Strawberry, has its stock out on the lawn west of the showroom's north wing: **nine sports cars and three RS Trons** ([spec 51](51-rs-tron.md#where-it-is)).

- They stand in two rows back to back, between the frontage road and the service drive beside the wing: the west row nosed west toward the frontage road, the east row nosed east toward the drive, so each can drive straight off.
- The lawn's trees stay. A car goes in the row with fewer cars (the west row on a tie; the other if it's full), at the first place down it, north to south, where it fits: its footprint and 0.4 m round it off every road and building, no trunk or bush within half its length and 0.2 m, its ground within 0.35 m of level, the 5 m past its nose clear of buildings, trunks and bushes, 0.9 m from its neighbor's side, 6 m from the dealer's garage pad and 4.5 m from any other vehicle.
- Every sports car has its own paint (red, silver, black, gold, blue, teal, orange, gray and green); the RS Trons are gray, sand and olive.
- They're the fleet's, not scenery: real vehicles that wait where they're parked, go back there once out of sight when moved ([spec 25](25-your-car.md)), and are shared when playing together like the town's other vehicles ([spec 31](31-multiplayer.md#vehicles-everyone-shares)). Curb and driveway cars keep clear of them, as of every fleet vehicle.

## Drawing them, and taking one

- Far away, parked cars are part of the scenery: drawn with each neighborhood's detail, in full within 400 m and as simple shapes beyond.
- Within 60 m of you, a parked car becomes a real vehicle. It's solid, it can be dented, bumped and shot, and you can get in and drive it away, just like the cars parked at the start.
- **Shot from far off.** A round, rocket or shell that reaches a parked car beyond 60 m, or a blast that catches one, makes it a real vehicle on the spot and does its damage, so the long-range guns (the rifle, the turrets, the Apache's chain gun, the F-16's Vulcan, rockets and shells) wreck parked cars at any range they can hit them. Shots and blasts that miss leave it scenery.
- A parked car that has been moved goes back to its spot once it's out of sight, by the same rule as every vehicle ([spec 25](25-your-car.md)).
- An untouched parked car becomes scenery again once you're 120 m away.
- **Playing together**, parked cars are shared like the town's own vehicles ([spec 31](31-multiplayer.md#vehicles-everyone-shares)), by their spot, the same on every device. While another player drives one, its spot is empty on your screen; left elsewhere, it stands where they left it; damaged where it stands, it's as damaged for everyone. One the server keeps that way stays a real vehicle, not scenery.

## Acceptance checks

These are unit tests in `tests/unit/parked-cars.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| On the real map | There are more than 1,000 parked cars: some at curbs and some in driveways. Every curb car sits half on the shoulder of a residential street, facing along it, away from junctions and bridges. Every driveway car is off the road, outside buildings, between its house and its street. None overlaps another, a building, a bush or a trunk, and none is near a fast-travel spot or a garage pad. |
| Same every time | Two runs place the same cars with the same models and paints. |
| Varied | At least eight models appear. No two cars of the same model within 80 m share a paint. |
| Real when close | Walking up to one makes it a vehicle you can enter and drive. Walking 120 m away from an untouched one turns it back into scenery. A moved one goes home once out of sight, then turns back into scenery. |
| Shot from far off | The Apache's chain gun sets a parked car 300 m away alight: it becomes a real vehicle and, damaged, stays one. A blast beside a parked car 400 m from you makes it real and wears it down. A shot or blast that misses leaves it scenery. |
| The dealer's lot | `tests/unit/dealer-lot.test.ts`: on the real map, nine sports cars and three RS Trons, each paint used once, all within 50 m of Porsche Marin in the two rows, facing out; none on a road, in a building, on a trunk or bush, or on a slope; none touching another, 6 m or more from the garage pad, and every nose with a clear 5 m run. Two runs give the same lot. |
| In the browser | `tests/e2e/28-parked-cars.spec.ts`: the street near the start has parked cars drawn; walk to one, get in, and drive it. At Porsche Marin's lot, get in a sports car and drive it off the lot. |
