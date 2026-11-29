# Mesozoic Mountain

**Status** — Approved. Phases 1 and 2 are implemented. Phases 3–7 are outlines; each gets its full detail and checks before it's built.

Angel Island becomes a dinosaur park built around Mount Livermore. By day you can tour it. Start the island story and a storm rolls in over the whole map, the power fails, the fences drop, and you have to cross the island to turn everything back on. It plays alone or in co-op.

Our own park: our own name, badge, paint patterns, story and set pieces. Nothing is taken from an existing film or game.

## The island

The island is everything within 1.75 km of its middle. It's the park's alone:

- **No town on it.** No traffic, townspeople or parked cars, and the town's monsters never come onto it.
- **The location panel** says **Mesozoic Mountain** off the island's named roads.
- **One way in by fast travel:** **Mesozoic Mountain Landing** at Ayala Cove, listed under Around Marin. The Angel Island Barracks place, its two Apaches and its two Humvees are gone.

### The landing

- **Ayala Cove Marina:** a dock with a speedboat, a bowrider and a jet ski. It's not a fast-travel place of its own.
- **The park gate** stands across the road up from the cove: two stone pillars, **MESOZOIC MOUNTAIN** in block letters with the park's badge, and room for a Humvee to drive through.
- Two tour cars and a ranger truck wait by the arrival.

**The badge** is our own: an amber disc with a dark, white-capped mountain and a long-necked dinosaur's head over it.

### Garrisons

Fort McDowell (the East Garrison) and Camp Reynolds each have a helipad with a park helicopter (an MD 500, unarmed) on it, a watchtower, a ranger truck and a rescue truck.

### Vehicles

| Vehicle | Body | Paint |
| --- | --- | --- |
| Tour car | SUV | Yellow below, fading to green above, with a red roof |
| Ranger truck | Off-roader | Tan with a red hood |
| Rescue truck | Humvee | Tan with a red hood |

All three wear the park's markings, our own: three slanting red claw marks along each side, and the badge on each front door. Other players see the same paint. A garage's paint replaces it.

**One powerful vehicle:** a single Apache, at Point Blunt, unlocked by restoring the power. It's the only thing on the island that can bring down a big dinosaur. Before the story is finished there is no Apache on the island.

### Paddocks and fences

| Paddock | Where | For |
| --- | --- | --- |
| Brachiosaur Valley | The southeast bench | Brachiosaurus, parasaurolophus |
| Triceratops Flats | The west slope | Triceratops |
| Stegosaur Ridge | East of the summit | Stegosaurus |
| Rex Paddock | West of the summit | The T. rex |
| Raptor Pen | The south slope | Raptors |

- Each is ringed by a **4 m electric fence**: posts, five wires and yellow warning plates, following the ground. It's solid to vehicles and people on foot, with no gaps. No trees grow within 3 m of it.
- Paddocks keep clear of paved roads, buildings, the summit's jet pack rack, viewpoints and golden acorns.
- The hum of a live fence, and switching the power off, come with the storm (phase 5).

**Shelters** (ranger huts and watchtowers you can hide in) come with the predators (phase 4). Nothing can reach you inside a hut with its door shut.

## Animals

| Animal | How it behaves | How you stay safe |
| --- | --- | --- |
| T. rex (one) | Hunts what moves or makes noise. Its footsteps shake the camera. | Freeze; engine and lights off; a hut |
| Raptors (two packs) | One draws your eye while the others flank | Huts and watchtowers |
| Pteranodons | Dive, carry you off and drop you | Watch for the shadow and the screech |
| Triceratops | Charges, and can flip a car | Keep your distance |
| Stegosaurus | Swings its tail | Don't come up behind |
| Brachiosaurus (a herd) | Gentle; blocks roads | Wait, or feed them |
| Parasaurolophus (a herd) | Honks when a predator is near | Your early warning |
| Compys | Small thieves that grab fuel and keycards | Chase them down |
| Mosasaur | Patrols the bay off the island | Stay out of the water |

Every weapon and superpower except the Apache's only puts a dinosaur to sleep for a while, and a big one takes many hits.

**Superheroes** take more damage from the most powerful dinosaurs than from anything in the town, and a T. rex can't pick up Mr. Hangreen.

## Being attacked

- A T. rex can pick you up in its jaws and bite you in half. Raptors and other predators draw blood when they hurt you. It's cartoon blood on low-poly bodies.
- Then you're knocked out and wake at the last shelter or the landing.
- **Settings → Blood and gore** (on by default) turns all of it off: no blood and no bite in half, only a toss and the usual knockout. The setting is each device's own, so players in one game can choose differently.
- Children are never shown bloodied or bitten in half, whatever the setting.
- This is the one exception to [weapons](18-weapons.md)' no-gore rule, which still holds everywhere else.

## The storm

- Starting the island story brings the storm over **the whole map** within half a minute, whatever the Weather setting: high wind, rain, big waves, lightning and thunder. A flash can show a silhouette that wasn't there a moment ago.
- While it blows, nothing takes off anywhere (aircraft, jet pack, glider), and boats can't cross to or from the island. Anything already in the air is buffeted and told to land.
- It clears when the story is finished or quit, and the Weather setting applies again.

## The story: Blackout

1. **Opening day.** Land at Ayala Cove and tour the island in sunshine.
2. **The storm.** The power fails and the fences drop.
3. **The crossing.** Get to Fort McDowell. A fallen tree on Perimeter Road forces part of it on foot.
4. **Power on.** Fuel the generator, prime it and throw the breakers in order while raptors close in.
5. **Round-up.** Lure the strays back inside the live fences.
6. **Rescue.** Restore the radio on the summit, ride out the storm at Camp Reynolds, and take the Apache at Point Blunt as the sky clears.

**Afterward:** a dinosaur field guide, amber to collect, photo safaris and ranger jobs.

**Tools:** a motion tracker that shows only what's moving, a park map board whose zones light up as power returns, flares to lure, an air horn to scare, and tranquilizer darts.

## Playing together

Every phase works alone and on the home network. The dinosaurs, fences, gates, hut doors, power, storm and story progress are the server's, shared by everyone, as the town's NPCs are now ([kinds and shared state](31-multiplayer.md#kinds-of-things-in-the-shared-town)). The story is co-op only: it can't start during deathmatch or capture the flag. Anyone may start it; the chat says who; the host may end it.

## Limits

- Dinosaurs are simulated and drawn only near players, so the town costs no more than before. Measure the page's memory on a touch screen before and after each phase.
- Models are made in code ([low-poly look](07-low-poly-look.md)). Roars and thunder are synthesized, as the rain is, rather than adding audio files.

## Phases

A check-in after each.

1. Shared kinds and shared state in the networking, with nothing new to see.
2. The park: landing, marina, vehicles, fences, garrisons, fast travel.
3. Plant eaters.
4. Predators, shelters, being attacked, the gore setting.
5. The storm.
6. Blackout, and the Apache.
7. Extras.

## Checks

| Check | Pass condition |
| --- | --- |
| The island (`mesozoic.test.ts`) | On the real map: no town traffic or parked car on any island road, monsters' safe area covers it, and the shore of Tiburon is outside it. |
| Getting there | The landing is the island's only fast-travel place, on dry, level ground within 150 m of Ayala Cove's dock. The marina has a speedboat, bowrider and jet ski and is not a place. No Apache, and no Angel Island Barracks. |
| Gate and garrisons | The gate stands across the road up from the cove, its opening wider than a Humvee. Each helipad is on level ground with an MD 500 on it, and each garrison has a ranger truck, a rescue truck and a watchtower. |
| Vehicles | Two tour cars and a ranger truck wait within 60 m of the arrival, all in park paint. Each livery colors the body as the table says, wears the claw marks and badge, keeps the body's shape, and other paints are untouched. |
| Paddocks | All five are on the island and dry, apart from each other, clear of paved roads, buildings, the jet pack rack, viewpoints and acorns. Fence runs join into a closed ring, each 6 m or shorter, solid to a car and to someone on foot, and no tree stands within 3 m. |
| Signs and props | The gate reads MESOZOIC MOUNTAIN. Gate, watchtower and fence are well formed and in budget, and their colliders match what's drawn. |
| In the browser (e2e) | Fast travel to Mesozoic Mountain Landing shows Mesozoic Mountain (or Perimeter Road), a tour car you can get into, and no Angel Island Barracks in the menu. A car driven at a fence stops at it. |
