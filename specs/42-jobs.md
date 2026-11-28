# Jobs

**Status** — In progress: taxi and ambulance first, then seaplane tours and cargo drops, the sergeant's missions, and fires.

Repeatable work around town, alongside Chef Gio's pizzas ([activities](24-activities.md)): each job has a person who gives it, a blue **?** over them while they have work, a shift of a few runs against the clock, stars for each, and totals in the journal. Like the other activities, only one runs at a time, its objective takes the HUD, the beacon and the minimap star, **X** quits it, and its progress is saved in the browser with the rest.

## Who gives them

| Job | Who | Where |
| --- | --- | --- |
| Taxi | Lou, the cab dispatcher | At the gas station nearest downtown |
| Ambulance | Dana, a paramedic | At the fire station nearest downtown |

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

## Saving

The taxi's and ambulance's totals (runs, stars and best shift) are saved with the other activities, under `taxi` and `ambulance`; unreadable ones start again at zero.

## Acceptance checks

These are unit tests in `tests/unit/activities.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Givers | Lou stands near a gas station and Dana near a fire station, both on clear ground; each is talkable within 3 m and has a **?** until their job starts. |
| Taxi | A fare waits 300–1200 m away at a curb. On foot they don't get in, and you're told you need a car. In a car stopping beside them, they get in and the objective names the destination 500–2500 m away. Stopping there quickly gives 3 stars and the next fare; letting the time run out ends the shift; the totals are saved. |
| Ambulance | A call is 300–2000 m from the fire station. Stopping by the hiker in a car takes them aboard and sets the objective to Dana. Back at the fire station the call counts with its stars; three calls finish the shift. Out of time ends it. |
| Saving | Bad taxi or ambulance totals load as zero, and the other progress is kept. |
| In the browser (e2e, `42-jobs.spec.ts`) | Talk to Lou, drive to the fare and pick them up, then drop them off at the destination for stars. |
