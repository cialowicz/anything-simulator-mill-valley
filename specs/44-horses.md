# Horses

**Status** — Approved and implemented

Horse Hill has horses again. A small stable stands at the foot of the hill, and horses wander the slopes above it in small groups, grazing as they go. You can ride them. Most are gentle and let you climb straight on. The three fastest are wild: you have to creep up on them and then stay on while they calm down.

## The stable

- **Where.** At 37.90857, −122.51496, on the flat at the foot of Horse Hill, beside the path along US 101. The buildings and their places are measured from the USGS LiDAR scan; OpenStreetMap doesn't have them.
- **Buildings.** Four run-in barns in an arc round the north and west of the yard, each about 9.5 × 5.5 m and open on the south side, and a long barn about 11 × 7 m to the southeast, with stall half-doors facing the yard. Gabled roofs, weathered wood.
- **Yard.** Two galvanized troughs with water 8 cm below the rim, stacks of hay bales tied with dark twine, a hitching rail, and a post-and-rail fence along the yard's east side, toward the freeway.
- **Solid.** Walls, posts, troughs, bales and the fence stop you, your horse and your car. You can walk and ride in and out of the open run-ins.
- **No trees on top.** The scan took the barns for trees, so the scan's trees and the game's own are left out of the yard (within 30 m of its middle).
- **Fast travel.** **Horse Hill Stables** is in the fast-travel and Directions lists and the start menu's **Start at**. You arrive in the yard, and an off-road vehicle is parked beside it.

## The horses

The withers and rump share a continuous body mesh. The haunch is deeper than the shoulder. Keep the saddle, muzzle and leg joints in the same places when changing coats or poses.

The [animal model](15-animals.md#models-and-motion) has tapered ears, nostrils and beveled hooves. The chestnut has 634 triangles. Its joint count, saddle position and gait are unchanged.

Ten horses, each with its own name and coat. Taller than the deer, with manes and long tails that swish. The [mane](../docs/model-review-2026-12-13/index.html#craft-mane) widens in the middle of the neck and falls to one side. A tapered forelock crosses the forehead between the ears. Preserve the coat, facial markings, bridle and riding position.

| Name | Coat | Temper | Top speed | Group |
| --- | --- | --- | --- | --- |
| Clover | Chestnut | Gentle | 22 mph | The stable yard |
| Maple | Palomino | Gentle | 22 mph | The stable yard |
| Oatmeal | Buckskin | Gentle | 21 mph | The stable yard |
| Juniper | Bay | Gentle | 25 mph | The lower slope |
| Pepper | Gray | Gentle | 23 mph | The lower slope |
| Domino | Black-and-white pinto | Gentle | 23 mph | The lower slope |
| Sage | Dark bay | Gentle | 24 mph | The north slope |
| **Comet** | Black with a white blaze | **Wild** | **35 mph** | The north slope |
| **Ember** | Copper with a flaxen mane | **Wild** | **33 mph** | The west slope |
| **Storm** | Blue roan | **Wild** | **31 mph** | The west slope |

## How they wander

- Each group keeps together. Every 20–50 s it picks a new patch of grass in its own part of the hill and walks over, then grazes with heads down, drifting a few steps and looking up now and then.
- Horses in the stable yard, tamed ones and any you're riding wear a saddle.
- Horses stay inside the Horse Hill Open Space Preserve: off roads, out of water and buildings, and at least 150 m from the jet pack rack on the summit.
- Only horses within 600 m of a player move.
- You can't walk through a horse.

## Creeping up

- Holding **C** on dry ground **creeps**: a crouched walk at 1.5 m/s. Touch screens show a **Sneak** button near wild horses.
- A **wild** horse gets nervous when you move faster than a creep within 14 m of it, run within 28 m, or drive within 35 m. Creeping and standing still never bother it, however close. A shot or a blast within 30 m sends any horse off at once.
- **A warning first.** A nervous horse lifts its head and turns to look at you, and the prompt says so. Keep it up for 0.8 s and it bolts, galloping away for 4 s before it settles. Stop, or creep, and it relaxes.
- Gentle and tamed horses aren't bothered by people or cars. Shots, blasts and hits still send them off.

## Riding

- Walk up to a horse and press **E** to climb on. A wild one is [taming](#taming) first. Once you're riding (not while taming) you can [shoot the pistol one-handed](18-weapons.md#while-riding); other weapons go away and stay away, and heroes' powers wait too.
- **W** trots on at about 11 mph, **Shift + W** gallops at the horse's top speed, **S** slows, stops and backs up. **A/D** or the mouse steer (only **A/D** while the [pistol](18-weapons.md#while-riding) is out, when the mouse aims); it turns more widely the faster it goes. **Space** jumps, high enough to clear a fence. Without W it slows to a stop. The arrow keys do as WASD does.
- The horse goes anywhere you can walk: up the hill, along the trails and roads. It wades streams and shallows but won't go in water deeper than 0.9 m. Walls, trees and parked cars stop it.
- **E** gets off when you're slower than 13 mph. Faster, the prompt asks you to slow down first.
- A car that hits you fast knocks you off and the horse runs. A long drop hurts, as on foot.
- **The view.** The camera rides higher than on foot. **V** looks from the saddle.
- The HUD shows your speed, the horse's name, and the riding keys. Hoofbeats follow its gait: single clean recorded beats at a walk or trot, quicker as it goes, and at a gallop a recorded stride's three beats once every 6.5 m. Now and then, at random every 12–35 s, the horse snorts or (less often) whinnies ([sound](10-sound.md#recorded-sounds)).
- Fast travel takes you off and leaves the horse where it was; if the game refuses (in a match, in jail, with the police after you), you stay in the saddle.
- A horse you leave stays where you left it, grazing (even if something startles it). Once you're far from it and from its home, it's back home.

## Taming

For the three wild horses.

1. Creep up and press **E** within 2.2 m to swing on. It bucks, rears and spins.
2. Press **Space** again and again to calm it. Each press fills the **Calm** bar (the bar slowly drains if you stop); **Hold on** empties over 7 s. Holding Space down counts once.
3. **Fill Calm and it's yours.** "Comet trusts you now!" It stops bucking and you ride off.
4. **Run out of Hold on** and you're thrown into a soft tumble, with no damage. The horse trots off a little way. It remembers half your calming, so the next try is easier.

- Comet takes 12 presses, Ember 10, Storm 9.
- **E** while it bucks jumps off.
- A tamed horse is never wary of you again. It lives at the stable from then on, waiting in a stall, and the browser remembers it.

## Knockouts

As with everything else, horses can be hit: weapons, blasts and a vehicle faster than 9 mph knock one over. It lies for 2 s, gets up and runs off, unhurt.

## On the home network

In the shared town the server runs the herd: everyone sees the same horses in the same places, grazing, wary, bolting or knocked down, stepping in time. Taming is still each player's own: which horses you've tamed stays yours, but in the shared town a tamed horse is where the server has it rather than in your stall. Hits on a horse and shots that startle it go to the server.

A horse you ride is yours: the server leaves it to your updates, and others see you on it riding, galloping and bucking, its legs in step with yours. They hear its hoofbeats (from its gait, as you do) and its snorts and whinnies (the same calls at the same moments) where it is. Once you get off, it stays where you left it. A horse someone else is riding can't be mounted. Playing alone, your screen runs its own herd as before.

## Code

- `src/world/stable.ts` – the stable's buildings, yard pieces, their solids, and the hill's grazing ground.
- `src/world/models/stable.ts` – the barns, troughs, bales, rail and fence.
- `src/gameplay/horses.ts` – the herd, wariness, taming, riding and saving.
- `src/world/models/animals.ts`, `src/gameplay/animal-motion.ts` – horse models, gaits and bucking.

## Acceptance checks

Unit tests in `tests/unit/horses.test.ts`, `tests/unit/stable.test.ts` and `tests/unit/animal-motion.test.ts`; the browser test is `tests/e2e/44-horses.spec.ts`.

| Check | Pass condition |
| --- | --- |
| Stable on the map | On the real map, every barn stands on dry ground within 60 m of the coordinates, clear of roads and buildings, level within 0.7 m across. No tree or bush stands within 30 m of the yard's middle. The open run-ins can be walked into from the south and their back walls stop you. |
| Grazing ground | Each group's home and every patch it picks are dry, off roads and buildings, within the preserve, at least 150 m from the summit's jet pack rack, and at least 40 m from US 101. |
| Groups | Over 3 minutes each group stays together (no horse more than 25 m from its group's middle) and moves to new patches, and no horse leaves the grazing ground or enters water. A grazing horse walks slower than 2 m/s. |
| Wary | Walking up to a wild horse makes it lift its head, then bolt more than 20 m away. Creeping right up to it doesn't. Stopping during the warning calms it. Walking up to a gentle horse doesn't bother it. |
| Riding | E mounts a gentle horse. Shift + W reaches its top speed within 1 m/s; Comet's is at least 3 m/s faster than any gentle horse's. W alone trots at 5 m/s. S stops it. Space jumps over 1 m. E gets off when slow and not when galloping. It refuses deep water and stops at a wall. A teleport or a tumble puts you off, leaving the horse where it was. |
| Fast travel (`horses.test.ts`) | Traveling takes you off with the horse left where it stood; a refused trip (the police after you) leaves you riding. |
| Taming | Mounting a wild horse starts the struggle. Pressing Space at 2.5 presses a second tames each wild horse; doing nothing throws you within 8 s with no health lost, and half the calming is kept. Holding Space counts once. A tamed horse isn't wary, stays tamed after a reload, and starts at the stable. |
| Knockouts | A car or a shot knocks a horse over; it gets up and runs. A car hitting you on horseback knocks you off. |
| Going home | A horse left far away is back home once no player is near it or its home. |
| Presence | A foot pose with a horse and its speed survives the network check; a bad horse id is dropped. |
| Models | Each horse model is well formed, within budget and stands with its feet at y = 0. A grazing horse's muzzle reaches within 10 cm of the ground. Bucking pitches the body both ways and never snaps a joint. |
| In the browser | Fast travel to Horse Hill Stables: horses are drawn. Ride Clover with E and W and see the speed on the HUD. Creep to Comet, mount, soothe it with Space until it's tamed. |
