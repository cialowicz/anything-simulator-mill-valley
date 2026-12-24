# Your car, and vehicles that go home

**Status** — Approved and implemented

Leave a car on a hillside, and once you've moved on it's back at its own parking spot. The car that waits for you downtown at the start is **your car**. It's the green Maluch at first, but you can make any car or bike yours.

## Vehicles go home

Every vehicle has a home: its parking spot. A vehicle that's away from home goes back there once you can't see it. That includes cars, bikes and aircraft, and vehicles that are wrecked, tipped over, crashed or sunk.

| Rule | Detail |
| --- | --- |
| Away from home | More than 3 m from its spot, turned more than 30° from the spot's heading, tipped over, crashed or sunk, or below 100% condition. |
| Out of sight | At least 150 m from you and from where you're looking from (the camera), and either 400 m or more away, more than 70° off the direction you're looking, or hidden behind a hill or a building. |
| When it goes home | Both the vehicle and its home spot must be out of sight. The game checks once a second. |
| What it's like at home | Repaired to 100% with no dents, its ammunition full, parked with the brakes on. Its paint, weapon, ram plate and armor stay. |
| Spot taken | It parks at the nearest clear place within 16 m, the same as **Delete**. If there's no room, it waits and tries again later. |
| Never sent home | The vehicle you're in, and the race pickup while a timed run is under way. |

- A car you took from traffic has no home. Once it's out of sight, it's gone, back into traffic.
- **Delete** works as before: it takes the vehicle you're in home at once.

## Your car

- Your car waits at the start, on Lytton Square's curb. That's its home, so it goes back there like any other vehicle.
- The browser remembers your car: its model, paint, weapon, ram plate, armor, sign, tires and [looks](21-garage.md#wheels-stripes-plates-and-finishes). Reloading the game puts it at the start with full ammunition.

### Make this my car (garage)

- The garage panel has a **Make this my car** button for any car or bike, including one taken from traffic.
- Your car then becomes this car, with the paint and fittings it has. Its home becomes the start. You keep driving it.
- The car you had before is gone.
- If this car came from the town's parked fleet, the town gets a fresh one at that spot. It appears once the spot is out of sight.
- If it was the race pickup during a run, the run ends.
- When you're already in your car, the button reads **This is your car** and does nothing.
- Changing the paint or fittings of your car at a garage updates what the browser remembers.

### Pick from the list (pause menu)

- The menu has a **Your car** list with every car and bike, beside Play (and Resume) ([menus](41-menus.md#next-to-play)).
- The list is in sections, in this order: **Everyday** (Maluch 126p, Compact, Coupe, Hatchback, Minivan, Sedan, Wagon, SUV), **Performance** (Sports car, RS Wagon, GRP-B, WR-C, Formula 88), **Off Road and Trail** (Trail pickup, Off-roader, RS Tron), **Two Wheels** (BMX, Road bike, Mountain bike, Scooter, Dirt bike, Cruiser, Sport bike), **Specialty** (Police cruiser, Snowmobile, Snowplow, Tractor, City bus, School bus, Fire engine, Wildland engine, 18-wheeler), **Military** (Humvee, M1 Abrams tank) and **Superhero** (Webcar, Nightcar). Every car and bike is in exactly one section.
- Picking one puts a new one of that model, in its own colors and with nothing fitted, at the start in place of your old car.
- You can't change it while you're driving your car. The menu says to step out first and keeps your current car.
- Aircraft aren't on the list.

## Acceptance checks

These are unit tests in `tests/unit/your-car.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Goes home | A car driven 200 m away and left goes home once you walk off and look away, repaired, with its paint and fittings, its ammo full. |
| Stays while seen | The same car stays put while you're within 150 m, while you look at it from closer than 400 m, or while its home spot is in view. |
| Hills hide it | A car behind a hill goes home even when you're facing it. |
| Spot taken | With another car on its spot, it parks within 16 m. |
| Exceptions | The car you're in never moves. The race pickup stays during a run. |
| Taken cars | A car taken from traffic is removed once it's out of sight. |
| Make this my car | At a garage, a fleet car becomes your car: its home is the start, the old car is gone, and a fresh fleet car returns to its spot once that spot is out of sight. |
| Pick from the list | A different model appears at the start with stock paint and no fittings. This is refused while you're driving your car. |
| Sections | The list's sections and their cars come in the order above; every car and bike is in exactly one, and no aircraft. |
| Remembered | Your car's model, paint and fittings round-trip through storage. Bad saved data falls back to the Maluch. |
| In the browser | `tests/e2e/25-your-car.spec.ts`: pick a car from the pause menu and see it at the start, the list grouped into its sections; reload and it's still there. |
