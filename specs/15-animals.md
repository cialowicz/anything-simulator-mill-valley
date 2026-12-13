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
- Animals live around the player. The game keeps up to 4 deer herds, 2 coyote packs (4 at night) and 1 mountain lion within about 450 m. Each group appears 120–400 m away in its habitat and disappears beyond 550 m. Groups are placed deterministically from a seed. New groups during play never turn up within 250 m in front of anyone.

## Reach

Animals reach only what's beside them: a player no more than a step above or below (a coyote 1.8 m, a mountain lion 3 m). Someone flying, hovering or high on a roof is never bitten or clawed, and more than 12 m above, they aren't noticed at all. Distance across the ground alone never counts. The same holds for [monsters](19-monsters.md) and [dinosaurs](45-mesozoic-mountain.md#reach).

## Models and motion

At rest a seated dog tilts its head with level holds between turns, keeping its paws planted. The tail changes amplitude as it wags. Galloping horses extend the neck in phase with the stride and follow with a smaller, delayed head motion. These poses use existing joints.

A continuous rib cage narrows at the flank. Rounded shoulders and wider haunches ride on the original leg pivots. The face tapers from cheek to muzzle, with a scaled nose on dogs and wild animals and two nostrils on horses. The fawn’s spots lie on the coat. Keep the twelve animated parts, grazing target and foot contacts, with fewer than 900 triangles per animal.

Paws and hooves have tapered ends and bevels around flat soles. They remain part of each lower leg with the same ankle height and foot target. The [model checks](../tests/unit/close-wildlife.test.ts) cover the golden retriever and chestnut horse.

Every animal is a code-built low-poly model with a body, a neck and head, a tail, and four legs in two parts: the front legs bend at the knee, the back legs at the hock. A buck has antlers, and a fawn has spots.

Motion is procedural (`src/gameplay/animal-motion.ts`; see [body animation](33-animation.md#animals-phase-3)):

- **Planted feet.** A gait planner keeps each foot planted on the ground while it bears weight, moving back under the body at exactly the animal's speed, then lifts it in an arc to its next step. Inverse kinematics bends the knee or hock to reach the foot, so feet never slide.
- **Gaits by speed, blended.** A four-beat walk (left hind, left fore, right hind, right fore), a trot on diagonal pairs, and a gallop with the hind and front pairs a beat apart. Deer fleeing bound, with the hind feet landing together and then the front. The timing, stride and share of each step on the ground change smoothly with speed, so there's no jump between gaits.
- **Body.** It bobs twice a stride walking and trotting, and rocks nose up and down through a gallop or a bound, rising in the air. The head nods in time with the front feet at a walk, and the head leads turns.
- **Deer** lower their necks to graze with the muzzle at the grass, look up every few seconds, and hold their heads high when the herd is alarmed. Running away, they raise their white tails.
- **Coyotes** carry their heads low and tails down while roaming, and stretch out to run.
- **The mountain lion** crouches low as it stalks, flicks its tail, and stretches out as it pounces, front paws reaching.
- **Dogs** wag, put their noses down to sniff when they stop, and sit when their owner has stood still for 2 s.
- **Knocked over,** an animal lies on its side with its legs loose and its head down. Getting up rolls it back onto its feet over half a second.
- **Leashes** run from the owner's right hand, whose arm reaches toward the dog, and sag between hand and collar when the dog is closer than the leash's 2.5 m. They never dip into the ground.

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
| Planted feet (`tests/unit/animal-motion.test.ts`) | At walking, trotting and galloping speeds, every foot reaches its target within 1 cm, and a foot on the ground stays within 3 cm of one spot while the body moves on. Front knees bend only backward and hocks only forward. |
| Gaits | Walking keeps at least two feet down at all times and lifts them one at a time; trotting moves diagonal pairs together; galloping and bounding pair the hind feet and then the front. Speeding up from a stand to a gallop never snaps a joint: its largest step in a frame stays under 40° at 60 frames a second, and at 120 frames a second it's under 65% of that, as smooth motion is. |
| Behaviors | A grazing deer's muzzle reaches within 10 cm of the ground. An alarmed deer holds its head higher than a walking one, and a fleeing deer raises its tail. A stalking lion's back is at least 15% lower than walking. A pouncing lion's front paws reach ahead of its nose. A dog wags, lowers its nose to sniff, and sits after its owner stops for 2 s. A knocked-over animal lies on its side and rolls back up over half a second. |
| Leashes | The owner's right hand is within 3 cm of where the leash starts. A slack leash sags, keeps its length, and stays above the ground; a taut one runs straight. |
| In the browser (e2e) | On the hills above town there are deer, and downtown some pedestrians walk dogs on leashes. A walking dog's feet touch the ground, and its leash starts at its owner's hand. |
| Reach (`reach.test.ts`) | A coyote pack, a mountain lion, every monster and every ground dinosaur leave alone a player or vehicle high above them, and stop hunting them; beside them, they still attack. |
