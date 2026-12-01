# Street furniture and bushes

**Status** — Approved and implemented

Streetlights, signs and signal poles are solid. Bump one slowly and you stop against it. Hit it fast enough and it topples over. Bushes don't stop you, but you hear them rustle as you push through.

## What stands on the street

| Thing | Where | Solid shape | Knocked over at | Speed kept | Damage to the car |
| --- | --- | --- | --- | --- | --- |
| Streetlight | Along downtown's main streets, every 32 m, alternating sides | 0.2 m round, 6 m tall | 7 m/s (25 km/h) | 88% | 3% |
| Stop sign | On the right of every stop approach | 0.08 m round; the sign's bottom edge is 2.1 m up, over people's heads | 3 m/s | 97% | 0.5% |
| Garage sign | Beside each garage pad | 0.1 m round; its board starts 2.1 m up | 5 m/s | 93% | 1.5% |
| Barber pole | Outside each barber | 0.17 m round | 3 m/s | 97% | 0.5% |
| Clothes rack | Outside each clothes shop | A 1.32 × 0.55 m box | 2.5 m/s | 96% | 0.5% |
| Traffic signal pole | On the right of every signal approach | 0.15 m round; the head hangs 2.75 m up | Never | — | — |

- **Solid.** Standing poles are obstacles to every car, bike, airplane and the player on foot, from the ground they stand on up to their height. Each pole's solid shape is its model's (`propColliders`), so you stop where you see it.
- **A bump.** Below the speed that knocks it over, a pole stops you like a wall would, and a hard enough hit dents the car as any crash does.
- **Knocked over.** At or above that speed, the pole gives way just before you reach it:
  - The pole topples in the direction you were going, swinging from upright to flat on the ground over about 0.8 s, and it stops being an obstacle.
  - The vehicle keeps the listed share of its speed and loses the listed condition.
  - **By mass.** The table is for a 1-tonne car. A heavier vehicle carries more energy into a pole: the break speed, the speed lost and the condition lost all scale by √(1000 kg ÷ its mass). A 12-tonne bus knocks a streetlight down at 2 m/s and keeps 96% of its speed; a 1.5-tonne sedan needs 5.7 m/s; the 620 kg Maluch needs 8.9 m/s and keeps 85%; a bicycle would need 24 m/s, so to a bike a streetlight is a wall.
  - A metal clang plays where it happened.
  - Signal poles never fall: steel posts at junctions just stop you.
- **Back up.** A knocked-over pole stands back up once it has been down for 20 s and it's out of sight, by the same rule that sends vehicles home ([spec 25](25-your-car.md)).
- Fallen streetlights don't light up at night.

## Bushes

- Bushes are never solid, but driving, riding or walking through one rustles: a crackling hiss of leaves.
- How loud depends on how deep into the bush you are, and on your speed. It's silent below 0.5 m/s and loudest by 10 m/s. On foot it's at most a third as loud as in a car.
- Flying, or sitting still in a bush, makes no rustle.

## Acceptance checks

These are unit tests in `tests/unit/furniture.test.ts` and `tests/unit/sound.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| A bump | A car rolling into a streetlight at 3 m/s stops against it. The light stays up. |
| Knocked over | The Maluch at 12 m/s knocks a streetlight down in its direction of travel. The light is flat within 1 s and no longer an obstacle. The car keeps 80–95% of its speed and loses 3 × √(1000 ÷ 620) points of condition, and a knock is reported. |
| By mass (`furniture.test.ts`) | A bus at 4 m/s knocks a streetlight down and keeps over 95% of its speed; a bicycle at 12 m/s stops against it. |
| Each its own strength | At 4 m/s a stop sign falls but a streetlight doesn't. A signal pole survives 25 m/s. |
| Back up | A fallen pole stays down while you can see it, and stands back up once it has been down 20 s and it's out of sight. |
| Streetlights | On the real map there are more than 100 streetlights, none in a building or on a road. |
| On a hill (`colliders.test.ts`) | Every kind of pole standing on ground 120 m up stops a body that reaches into its shape, and not one just beyond it. |
| Shapes fit (`colliders.test.ts`) | Up to head height, no part of a pole's model is more than 0.1 m outside its solid shape, and the shape reaches no more than 0.3 m past the model. |
| Rustle | No rustle outside a bush, when still, or in the air. More rustle at speed and deeper in. On foot it's at most a third of a car's. |
| In the browser | `tests/e2e/26-street-furniture.spec.ts`: drive the Maluch into a streetlight downtown and knock it over, then drive through a bush and hear it rustle. |
