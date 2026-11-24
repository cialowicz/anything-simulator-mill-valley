# Animals

**Status** — Approved and implemented

Mill Valley has company. Townspeople walk their dogs, deer graze the hillsides with their fawns, coyote packs roam the open slopes, and the odd mountain lion hunts in the redwoods on Mt. Tamalpais. Coyotes and mountain lions are dangerous to someone on foot.

## Traffic stays off the airfield

NPC cars and pedestrians never use the runway, the taxiways, or Airfield Road out to the apron. Those edges stay in the map, so you can still drive and taxi there yourself. Before this change, the taxiways counted as highway links and NPC traffic drove onto them.

## Dogs

- About one adult pedestrian in four walks a dog. There are four looks: golden retriever, black lab, small white terrier, and a brown-and-white spotted dog.
- A dog trots beside and a little behind its owner. It wanders and sniffs, but never goes farther than its 2.5 m leash, which is drawn from the owner's hand to the collar.
- Dogs are friendly and never hurt you.

## Wild animals

| Animal | Where | Group | Behavior |
| --- | --- | --- | --- |
| Deer | Woods, parks, and open hillsides | Herds of 3–6 does, sometimes with a buck, plus 1–2 fawns | Graze slowly near their home spot. When you come within 25 m on foot, or within 40 m in a vehicle going faster than 5 m/s, the herd bounds away at 11 m/s (fawns at 9 m/s) for 6 s, then settles. Fawns stay within 12 m of an adult. |
| Coyote | Open hillsides and scrub | Packs of 2–4. Twice as many packs from dusk to dawn | They close in on a player on foot within 30 m at 9 m/s and bite: 8 damage, each coyote at most once every 1.5 s. A player in a vehicle is safe, and the pack circles at about 15 m. If one of them is knocked over, the whole pack runs off for 10 s. |
| Mountain lion | Woods above 120 m | Alone. At most one nearby | It stalks a player on foot within 60 m at 2 m/s. From 12 m it pounces at 14 m/s: 25 damage. Then it retreats and leaves you alone for 20 s. |

- Animals walk on the ground, slide around buildings, and turn back from water. They never stand in water.
- A vehicle that hits an animal faster than 4 m/s knocks it over. It lies on its side for 2 s, then gets up and runs away. The vehicle isn't hurt.
- Animals live around the player. The game keeps up to 4 deer herds, 2 coyote packs (4 at night) and 1 mountain lion within about 450 m. Each group appears 120–400 m away in its habitat and disappears beyond 550 m. Groups are placed deterministically from a seed.

## Models and motion

Every animal is a code-built low-poly model with four jointed legs, a head and a tail. A buck has antlers, and a fawn has spots. Animals walk with a four-beat gait, trot with diagonal leg pairs, and gallop with front and back pairs together when running fast. A knocked-over animal lies on its side.

## Acceptance checks

These checks are unit tests in `tests/unit/animals.test.ts`, `tests/unit/traffic.test.ts`, and `tests/unit/models.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Airfield | On a network with airfield edges, no NPC car or pedestrian ever stands on one, even after a minute of driving. |
| Dogs | About 25% of adults have a dog. Every dog stays within 2.5 m of its owner while walking. |
| Deer | Fawns stay within 12 m of an adult. A herd moves slowly while grazing. With the player on foot 20 m away, it ends up more than 40 m away within 6 s. |
| Coyotes | With the player on foot 25 m from a pack, the player is bitten within 10 s, losing 8 health per bite. In a car, the player isn't bitten in 20 s. Knocking one over sends the pack away. |
| Mountain lion | It pounces from 12 m for 25 damage, then retreats. |
| Knockdown | An animal in the path of a car going 10 m/s is knocked over, then gets up and runs off. |
| Habitat | Spawned animals are in their own habitat, never in water. After a minute of moving around, none is in water or inside a building. |
| Models | Each animal model is well formed, within budget, and stands with its feet at y = 0. |
| In the browser (e2e) | On the hills above town there are deer, and downtown some pedestrians walk dogs on leashes. |
