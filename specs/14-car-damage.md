# Car damage

**Status** — Approved and implemented

Crashes leave their mark. Cars dent where they're hit, start to steam and then smoke, lose power, and finally stop running. Press **Delete** (Backspace) to tow the car back to its spot, where it's good as new.

## Condition

- Each of your cars starts at 100% condition. The HUD shows it next to the surface, for example *Asphalt · 72% condition*.
- An impact faster than 4 m/s costs 3 damage points for every m/s over 4. Condition is the share of the vehicle's [toughness](36-explosions.md#toughness) left, so hitting a wall at 10 m/s costs a 100-point sedan 18% and the 60-point Maluch 30%. Bumps and kerbs below 4 m/s are free.
- Impacts are the same ones that hurt the driver: building walls, other vehicles, NPC cars and the hull scraping the ground.

| Condition | What you see | What you feel |
| --- | --- | --- |
| 100–60% | Dents only | Full power |
| Below 60% | White steam from the engine | Full power |
| Below 30% | Black smoke | 60% engine power |
| 0% | Flames and black smoke, and **On fire! Get out · E**. It [explodes](36-explosions.md) 5 s later. A bicycle just shows **Wrecked · Delete to tow**. | The engine stops. The car rolls and steers, but gas does nothing. |

- **Delete** puts the car back at its parking spot with 100% condition and no dents.
- The engine is at the front of most cars and at the back of the Maluch, so the smoke comes from there.

## Dents

- Every impact presses the body in around the point of contact. Body points within 1.2 m are pushed inward along the impact, by up to 4 cm per m/s of impact over 4 m/s. Points nearer the contact move more.
- Dents add up across crashes, to at most 25 cm deep anywhere.
- Each of your cars dents its own copy of its model, so dents on one car don't appear on another car of the same kind. NPC cars don't dent.

## Smoke

- Steam and smoke are puffs of low-poly smoke. They rise, drift with the car's motion, grow, and fade over 1.5 s. Steam is pale and sparse. Smoke is dark and thick.

## Playing together

Other players see your vehicle's damage as you do: its smoke, its flames and each dent ([multiplayer](31-multiplayer.md#how-others-are-drawn)).

## Acceptance checks

These checks are unit tests in `tests/unit/damage.test.ts` and `tests/unit/car-physics.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Condition | A 10 m/s impact costs 18 points. Impacts of 4 m/s or less cost nothing. Condition never drops below 0. |
| Stages | The car steams below 60%, smokes below 30%, and has 60% power below 30%. At 0% the throttle does nothing and the HUD shows **Engine wrecked · Delete to tow**. |
| Repair | **Delete** restores 100% condition and clears every dent. |
| Dents | Vertices within 1.2 m of the contact move inward along the impact normal, nearer ones more. Vertices farther away don't move. No vertex moves more than 25 cm from its original position, even after many crashes. |
| Engine position | The Maluch smokes from its rear. Other cars smoke from their front. |
| In the browser (e2e) | Drive the Maluch into a wall: the condition drops and steam or smoke appears. **Delete** tows it back at 100%. |
