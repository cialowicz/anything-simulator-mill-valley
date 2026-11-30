# Parked cars

**Status** — Approved and implemented

Cars are parked all over town: along the curbs of the smaller streets, and now and then in a driveway. They come in every model and many colors. Walk up to one and you can take it, like any other car.

## Where they are

- **At the curb.** Along residential streets, a car is parked about every 70 m on average. They're on alternating sides, pulled half onto the shoulder (their middle 0.55 m outside the street's edge, clear of traffic's lane), facing the way traffic drives on that side. None is parked within 15 m of a junction, on a bridge, on a sharp bend (turning over 20° in 6 m), on a steep street (over 8%), in a building, or within 6 m of another parked vehicle.
- **In driveways.** About one house in eight that faces a residential street has a car in its driveway. It sits between the street and the house's front, 2 m clear of both, nose toward the house, on level ground clear of buildings, bushes and trunks.
- **Not in the way.** None is parked within 30 m of a fast-travel spot, a garage pad, a race gate or a time-trial start, or near a vehicle from the fleet.
- None is parked on [Mesozoic Mountain](45-mesozoic-mountain.md#the-island).
- The same streets always get the same cars: placement and choices come from the map, not from chance each time.

## What they are

- Every car model, but no bikes, picked so that the mix is varied.
- **Colors.** Each car has one of twelve paints. No two cars of the same model within 80 m share a color.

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
| In the browser | `tests/e2e/28-parked-cars.spec.ts`: the street near the start has parked cars drawn; walk to one, get in, and drive it. |
