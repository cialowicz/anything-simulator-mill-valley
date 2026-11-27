# Jobs

**Status** — In progress: taxi, ambulance, seaplane tours and cargo drops are done; the sergeant's missions and fires are next.

Repeatable work around town, alongside Chef Gio's pizzas ([activities](24-activities.md)): each job has a person who gives it, a blue **?** over them while they have work, a shift of a few runs against the clock, stars for each, and totals in the journal. Like the other activities, only one runs at a time, its objective takes the HUD, the beacon and the minimap star, **X** quits it, and its progress is saved in the browser with the rest.

## Who gives them

| Job | Who | Where |
| --- | --- | --- |
| Taxi | Lou, the cab dispatcher | At the gas station nearest downtown |
| Ambulance | Dana, a paramedic | At the fire station nearest downtown |
| Seaplane tours | Captain Mara | On the seaplane base's dock |
| Cargo drops | Jo, the loadmaster | Beside the C-130 at Richardson Bay Airfield |

## Taxi

- Talking to Lou starts a shift of **5 fares**.
- **Pick-up.** A fare waits at a curb in front of a house 300–1200 m from you, waving. Stop beside them (within 10 m, under 2 m/s) in a car with a passenger seat: they get in, and say where they're going. On foot, on a bike, in a boat or an airplane, they wait: "You'll need a car with room for me!"
- **The ride.** The destination is a named place in town (a café, restaurant, school, library, park, post office, museum or town hall) 500–2500 m from the pick-up. The time limit is the driving route ÷ 10 m/s plus 30 s, rounded up to 5 s, and it starts at the pick-up. Stop within 12 m of the place, under 2 m/s, to drop them off.
- **Stars.** Half the time or more left earns 3 stars, a quarter or more 2, and less 1. The next fare is waiting right away.
- **Late.** When the time runs out, the fare gets out and walks: the shift is over.
- The fare is hidden while riding, and drawn standing at the drop-off for a moment after.

## Ambulance

- Talking to Dana starts a shift of **3 calls**.
- **The call.** A hiker is hurt at a park, playground or trail 300–2000 m from the fire station, lying on the ground. Get there in a car with a passenger seat and stop within 12 m, under 2 m/s: they're helped aboard. The time limit to reach them is the route ÷ 11 m/s plus 20 s.
- **To the paramedics.** Then drive them back to Dana at the fire station, stopping within 15 m. The second limit is the route back ÷ 11 m/s plus 20 s.
- **Stars** count the time left on the way back, as for the taxi. Running out of time on either leg ends the shift: "The hiker was picked up by a helicopter instead."

## Seaplane tours

- Talking to Captain Mara starts a shift of **3 tours**. Each starts when you're aboard a floatplane with a seat to spare for the tourists (the Beaver or the Super Cub): "Tourists aboard!"
- **The sights.** Three sights for each tour: named peaks, viewpoints and attractions 1–6 km from the base, taken in a loop around it. Fly past each one within 250 m (on the map) and no more than 450 m above the ground, so the tourists get a good look: "Ooh, Mt. Tamalpais!"
- **Back to the dock.** Then land on the water and come to a stop (under 3 m/s, afloat) within 250 m of the dock.
- **The clock** is the loop's length ÷ 45 m/s plus 120 s. Stars as for the taxi. Out of time, or out of the airplane, the shift is over.

## Cargo drops

- Talking to Jo starts a shift of **3 drops**, flown in the C-130. Each drop zone is a park, playground or meadow 2–8 km from the airfield, on dry land, shown as a 150 m circle.
- **Dropping.** With the cargo ramp open (**B**) and in the air, **F** pushes a crate out the back ("F · Drop the crate" in the prompt). On a touch screen a **Drop** button shows then ([touch controls](30-touch-controls.md)). It leaves with the airplane's speed, its parachute opens 2 s later, and under the canopy it slows to the wind's drift and comes down at 7 m/s.
- **Too low.** Dropped under 120 m above the ground, the parachute can't open in time: the crate smashes and earns nothing.
- **Stars** by where it lands: within 40 m of the zone's middle 3, within 80 m 2, within 150 m 1, and farther a miss. Each drop counts, hit or miss, and the next zone comes up right away. The clock for each is the flight there ÷ 80 m/s plus 120 s.

## Saving

The taxi's, ambulance's, tours' and drops' totals (runs, stars and best shift) are saved with the other activities, under `taxi`, `ambulance`, `tours` and `drops`; unreadable ones start again at zero.

## Acceptance checks

These are unit tests in `tests/unit/activities.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Givers | Lou stands near a gas station and Dana near a fire station, both on clear ground; each is talkable within 3 m and has a **?** until their job starts. |
| Taxi | A fare waits 300–1200 m away at a curb. On foot they don't get in, and you're told you need a car. In a car stopping beside them, they get in and the objective names the destination 500–2500 m away. Stopping there quickly gives 3 stars and the next fare; letting the time run out ends the shift; the totals are saved. |
| Ambulance | A call is 300–2000 m from the fire station. Stopping by the hiker in a car takes them aboard and sets the objective to Dana. Back at the fire station the call counts with its stars; three calls finish the shift. Out of time ends it. |
| Seaplane tours | Mara stands on the dock. Not in a floatplane, nothing starts; aboard one, three sights come up 1–6 km from the base. Passing one too high doesn't count; low and near, it does. After the third, a landing back by the dock counts the tour with its stars. |
| Cargo drops | Jo stands beside the C-130. A zone comes up 2–8 km away. F with the ramp shut does nothing; with it open, high over the zone's middle, the crate lands within 40 m for 3 stars. Dropped from 60 m it smashes; dropped 2 km off, it's a miss. Three drops finish the shift. |
| Touch (`touch-layout.test.ts`) | The C-130 shows a Drop button (F) only while a crate can go out. |
| Saving | Bad taxi or ambulance totals load as zero, and the other progress is kept. |
| In the browser (e2e, `42-jobs.spec.ts`) | Talk to Lou, drive to the fare and pick them up, then drop them off at the destination for stars. Talk to Jo, take the C-130 up over the zone with the ramp open, and F drops a crate that floats down under its parachute. |
