# Jobs

**Status** — Done: taxi, ambulance, seaplane tours, cargo drops, the sergeant's missions and fires.

Repeatable work around town, alongside Chef Gio's pizzas ([activities](24-activities.md)): each job has a person who gives it, a blue **?** over them while they have work, a shift of a few runs against the clock, stars for each, and totals in the journal. Like the other activities, only one runs at a time, its objective takes the HUD, the beacon and the minimap star, **X** quits it, and its progress is saved in the browser with the rest.

## Who gives them

| Job | Who | Where |
| --- | --- | --- |
| Taxi | Lou, the cab dispatcher | At the gas station nearest downtown |
| Ambulance | Dana, a paramedic | At the fire station nearest downtown |
| Seaplane tours | Captain Vanessa | On the seaplane base's dock |
| Cargo drops | Jo, the loadmaster | Beside the C-130 (Spooky, the AC-130) at Richardson Bay Airfield |
| The sergeant's missions | Sergeant Ogden | At the police station's door |
| Fires | Chief Ruiz | Beside Dana at the fire station, where the fire engine is parked |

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

- Talking to Captain Vanessa starts a shift of **3 tours**. Each starts when you're aboard a floatplane with a seat to spare for the tourists (the Beaver or the Super Cub): "Tourists aboard!"
- **The sights.** Three sights for each tour: named peaks, viewpoints and attractions 1–6 km from the base, taken in a loop around it. Fly past each one within 250 m (on the map) and no more than 450 m above the ground, so the tourists get a good look: "Ooh, Mt. Tamalpais!"
- **Back to the dock.** Then land on the water and come to a stop (under 3 m/s, afloat) within 250 m of the dock.
- **The clock** is the loop's length ÷ 45 m/s plus 120 s. Stars as for the taxi. Out of time, or out of the airplane, the shift is over.

## Cargo drops

- Talking to Jo starts a shift of **3 drops**, flown in the C-130. Each drop zone is a park, playground or meadow 2–8 km from the airfield, on dry land, shown as a 150 m circle.
- **Dropping.** With the cargo ramp open (**B**) and in the air, **F** pushes a crate out the back ("F · Drop the crate" in the prompt). On a touch screen a **Drop** button shows then ([touch controls](30-touch-controls.md)). It leaves with the airplane's speed, its parachute opens 2 s later, and under the canopy it slows to the wind's drift and comes down at 7 m/s.
- **Too low.** Dropped under 120 m above the ground, the parachute can't open in time: the crate smashes and earns nothing.
- **Stars** by where it lands: within 40 m of the zone's middle 3, within 80 m 2, within 150 m 1, and farther a miss. Each drop counts, hit or miss, and the next zone comes up right away. The clock for each is the flight there ÷ 80 m/s plus 120 s.

## The sergeant's missions

- Sergeant Ogden gives one mission at a time, taking turns: **Getaway**, then **Escort**, then **Roadblock**, and around again. A mission lost is offered again; the next comes once it's won. Not while the police are after you ("Come back when you're not on our list"). Each mission won is counted; the journal shows how many of each.
- **Getaway.** A robber's black sports car speeds off along the roads from 300–600 m away toward a hideout 2–3 km beyond. Stop it: wreck it (down to 30% condition, by ramming, shooting or anything else, and it pulls over) or box it in (stuck under 1 m/s for 3 s with you within 15 m). It gets away if it reaches the hideout, if you're more than 1.2 km behind it for 10 s, or after 3 minutes.
- **Escort.** An armored van (gray, a minivan's shape) sets off from the road beside you for the bank, 1.5–3 km away by road, at up to 14 m/s. It waits whenever you're more than 80 m away ("The van is waiting for you"), and won't move while a monster is within 25 m of it. Two fifths of the way there, a pack of 4 zombies waits 60 m ahead. It's done when the van is within 25 m of the bank; it fails if the van is wrecked or after the route's length ÷ 8 m/s plus 2 minutes.
- **Roadblock.** A speeder is coming down a road toward a marked spot 150–300 m from you, from 900–1200 m beyond it, at 28 m/s. Get your vehicle stopped within 12 m of the spot before it arrives (the one you're in, or the one you last drove and left there; a parked car of the town's that happens to stand there doesn't count): the speeder brakes hard and stops at your block, and that's it. If nothing blocks it, it races 30 m past the spot and the mission fails.
- The missions' cars drive the roads as the police do in a chase ([wanted](32-wanted.md)): following the route, slowing for bends, and backing up when stuck. They go away when the mission ends.

## Fires

- **The fire engine.** A red pumper parked at the fire station nearest downtown: a cab-over truck 9.4 m long with a white stripe, chrome lockers down its sides, a ladder on the roof and a red and white light bar. It drives like a heavy truck (15 t, 300 kW, 30 m/s), and **L** runs its lights and siren as on a police cruiser. On its roof a brass **water cannon** turns like a turret to where you look ([military vehicles](39-military-vehicles.md#the-turret)); holding the click (or Fire on a touch screen) sprays it.
- **The water** goes out at 32 m/s in bursts 20 times a second and arcs down to the ground, so the cannon's pitch sets how far it reaches: about 11 m aimed right down, 30 m level, and over 90 m aimed high. Whatever stands in the way of the arc catches it: a wall, a vehicle, a person. It arcs over anything lower than its path.
- **Landing.** The water takes time to get there (as the arc would, sped up by about a third) and does its work when it lands, wetting 6 m around: fires there cool, and a burning vehicle there stops burning. It hurts nobody. It's drawn as a thick stream of droplets that spread as they fly, with a splash where they come down.
- **Fires.** Each fire is three patches of burning brush 6 m apart, each with a heat from 0 to 100. Water takes up to 60 heat a second off a patch (less toward the edge of the wet circle); a patch left dry creeps back up 3 a second; at 0 it's out. Flames lick up from a burning patch, flickering as it cools, under a column of smoke that turns to steam.
- **The job.** Talking to Chief Ruiz starts a shift of **3 fires**, each at a park, playground or trail spot near a street, 500–2500 m from the station. The clock is the route ÷ 12 m/s plus 90 s. Once no patch burns within 15 m, it's out: stars as for the taxi, and the next fire starts. Out of time, the fire is handed to the forest service and the shift is over; quitting puts it out too.

## Saving

The taxi's, ambulance's, tours', drops' and fires' totals (runs, stars and best shift) are saved with the other activities, under `taxi`, `ambulance`, `tours`, `drops` and `fires`, with the sergeant's missions (wins of each, and whose turn is next) under `missions`; unreadable ones start again at zero.

## Acceptance checks

These are unit tests in `tests/unit/activities.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Givers | Lou stands near a gas station and Dana near a fire station, both on clear ground; each is talkable within 3 m and has a **?** until their job starts. |
| Taxi | A fare waits 300–1200 m away at a curb. On foot they don't get in, and you're told you need a car. In a car stopping beside them, they get in and the objective names the destination 500–2500 m away. Stopping there quickly gives 3 stars and the next fare; letting the time run out ends the shift; the totals are saved. |
| Ambulance | A call is 300–2000 m from the fire station. Stopping by the hiker in a car takes them aboard and sets the objective to Dana. Back at the fire station the call counts with its stars; three calls finish the shift. Out of time ends it. |
| Seaplane tours | Vanessa stands on the dock. Not in a floatplane, nothing starts; aboard one, three sights come up 1–6 km from the base. Passing one too high doesn't count; low and near, it does. After the third, a landing back by the dock counts the tour with its stars. |
| Cargo drops | Jo stands beside the C-130. A zone comes up 2–8 km away. F with the ramp shut does nothing; with it open, high over the zone's middle, the crate lands within 40 m for 3 stars. Dropped from 60 m it smashes; dropped 2 km off, it's a miss. Three drops finish the shift. |
| The sergeant's missions (`missions.test.ts`) | On a straight test street: a getaway car drives off toward its hideout; at 20% condition it pulls over and the mission is won, and reaching its hideout loses it. The escort's van waits while you're far and drives while you're near; within 25 m of the bank it's won. Your car, driven there and left at the roadblock's spot, stops the speeder and wins; with none, or only a parked car of the town's there, it passes and loses. The sergeant takes turns and won't give one while you're wanted. |
| Fires (`fires.test.ts`) | A fire of 3 patches burns at 100; a second of water on one takes it down but not out; left dry it creeps back; enough water puts all three out. Water 40 m away does nothing. |
| The fire engine (`fires.test.ts`) | It has a water cannon on its roof, a light bar and red lenses. In it, holding the click with the cannon pitched a little down puts out a fire 20 m ahead within 6 s, and swung onto a burning sedan, puts that out too. L turns its lights and siren on. |
| The cannon's reach (`fires.test.ts`) | Aimed high, the stream puts out a fire 95 m away; aimed level, it comes down 25–40 m out; aimed right down, within 15 m. It arcs over a low wall in its way and is stopped by a tall one. A fire 95 m out doesn't cool until the water has had time to get there. |
| The fire job (`activities.test.ts`) | Chief Ruiz starts a fire 500–2500 m from the station with 3 patches; with every patch out it counts with 3 stars; left to burn, the shift ends and its flames go; the totals are saved. |
| Touch (`touch-layout.test.ts`) | The C-130 shows a Drop button (F) only while a crate can go out. |
| Saving | Bad taxi or ambulance totals load as zero, and the other progress is kept. |
| The sergeant in the activities (`activities.test.ts`) | Ogden stands by the station; wanted, he has nothing for you; then he gives Getaway, Escort and Roadblock in turn, a lost one again until it's won, and the wins and the turn are saved. |
| In the browser (e2e, `42-jobs.spec.ts`) | Talk to Lou, drive to the fare and pick them up, then drop them off at the destination for stars. Talk to Jo, take the C-130 up over the zone with the ramp open, and F drops a crate that floats down under its parachute. Take Sergeant Ogden's getaway: the robbers' car drives off, and once wrecked it pulls over and the mission counts. Take Chief Ruiz's fire: in the fire engine L turns on the lights and siren, and spraying from where the stream lands on the fire cools it. |
