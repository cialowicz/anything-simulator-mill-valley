# Car damage

**Status** — Approved and implemented

Crashes leave their mark. Cars dent where they're hit, start to steam and then smoke, lose power, and finally stop running. Press **Delete** (Backspace) to tow the car back to its spot, where it's good as new.

## Condition

- Each of your cars starts at 100% condition. The HUD shows it in the top-left panel, under the vehicle's name, as a bar labeled **Vehicle** with the percentage beside it (*Vehicle ▇▇▇▇▇░░ 72%*), right above your own **Health** bar. It turns amber below 60% and red below 30%, as the steam and smoke start. Every vehicle you drive shows it, aircraft and boats too; riding along in another player's, it's hidden. The telemetry (bottom right) shows only speed and the surface.
- An impact faster than 4 m/s costs 3 damage points for every m/s over 4. Condition is the share of the vehicle's [toughness](36-explosions.md#toughness) left, so hitting a wall at 10 m/s costs a 100-point sedan 18% and the 60-point Maluch 30%. Bumps and kerbs below 4 m/s are free.
- Impacts are the same ones that hurt the driver: building walls, other vehicles, NPC cars and the hull scraping the ground. Aircraft and boats take them too: a car driving into a parked Cessna wears it, a boat driven into a dock wall is worn, and an aircraft hit harder than 3 m/s in the air (a mid-air collision) crashes as well. Only cars show dents.
- **By mass.** An impact's speed is the speed change it forces on the vehicle. Against a wall, the ground, a pole that stands or a car in traffic that doesn't give, that's the whole closing speed. Between two vehicles each takes a share by the other's mass where they touch: a 15-tonne fire engine hitting a 1.5-tonne sedan at 15 m/s feels about 1.4 m/s and takes nothing, while the sedan takes about 13.6. Two equal cars meeting head on each take half the closing speed, as if each had hit a wall at its own speed. The driver is hurt and the view shakes by the same share, and the push between them follows the same masses, so the light one is thrown and the heavy one barely slows. The crash sounds as loud as its closing speed to both.
- Each crash is charged once. A body landing on its roof squashes into the ground over several steps, so for a quarter of a second after a hit only what a harder impact adds is charged to the car. You're charged once through your own [grace period](08-player-and-carjacking.md). A 12 m/s roof landing used to cost the Maluch 52% at 60 frames a second and 85% at 144, where one hit costs about 46%.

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
- A dent lies on the body where it was struck: a building's corner hit at an angle is measured at the corner, beside the car, so the point is pulled onto the body (across its width, ground to roof, bumper to bumper; `onBody` in `src/gameplay/damage.ts`). Without that, a hard corner hit dented nothing and broke no glass.
- Dents add up across crashes, to at most 25 cm deep anywhere.
- Each of your cars dents its own copy of its model, so dents on one car don't appear on another car of the same kind. NPC cars don't dent.

## Broken glass

- Every car knows its panes of glass: the windshield, the rear window and each side window.
- A dent breaks the panes it reaches. A crash at about 7 m/s or more (a dent 12 cm deep) reaches 0.9 m from where it hit, and a harder one farther, up to 1.6 m. A bullet (a dent of 5 cm or more) breaks only a pane within 45 cm of where it hit. A pane counts as reached if its middle or any corner is in reach.
- A broken side or rear window falls out, leaving the opening. A broken windshield stays in, crazed a pale white.
- Repairs and towing put the glass back with the dents. Other players see the same broken glass, since it follows from the dents they're sent.
- Completing a [car wash](77-car-washes.md) restores full condition and engine power, clears dents and restores the glass at the exit.

## Smoke

- Steam and smoke are puffs of low-poly smoke. They rise, drift with the car's motion, grow, and fade over 1.5 s. Steam is pale and sparse. Smoke is dark and thick.

## Playing together

Other players see your vehicle's damage as you do: its smoke, its flames and each dent ([multiplayer](31-multiplayer.md#how-others-are-drawn)).

## Acceptance checks

These checks are unit tests in `tests/unit/damage.test.ts` and `tests/unit/car-physics.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Broken glass (`damage.test.ts`) | Every car has at least three panes, one of them the windshield, which is frontmost. A 10 m/s crash 50 cm from a side window breaks it; a 2 cm dent there, or a hard one 30 m away, doesn't; a pistol's 6 cm dent on the glass does; a pane already broken isn't broken again. A broken side window's triangles collapse to nothing; a broken windshield stays where it was, at least 60 levels paler. |
| Broken glass (e2e) | Crashing the Maluch into a wall until it smokes breaks glass, and Delete puts it back. |
| By mass (`car-physics.test.ts`) | A fire engine at 15 m/s into a standing sedan keeps over 12.5 m/s and feels under 2.5 m/s; the sedan feels over 12 and is thrown on faster than the engine. Two compacts meeting head on at 10 m/s each feel 8.5–11.5 m/s. |
| Every vehicle (`damage.test.ts`) | A car at 14 m/s into a parked Cessna wears it; two Cessnas meeting head on in the air both crash and lose over 20%; a speedboat at 14 m/s into a dock wall is worn. |
| Condition | A 10 m/s impact costs 18 points. Impacts of 4 m/s or less cost nothing. Condition never drops below 0. |
| Charged once (`damage.test.ts`) | The Maluch dropped on its roof at 12 or 20 m/s loses what one hit at its landing speed costs, within 3% of the same at 30, 60 and 144 frames a second, and hurts you as one hit does. A second crash after the first has settled is charged again. |
| Stages | The car steams below 60%, smokes below 30%, and has 60% power below 30%. At 0% the throttle does nothing and the HUD shows **Engine wrecked · Delete to tow**. |
| Repair | **Delete** restores 100% condition and clears every dent. |
| Dents | Vertices within 1.2 m of the contact move inward along the impact normal, nearer ones more. Vertices farther away don't move. No vertex moves more than 25 cm from its original position, even after many crashes. |
| Engine position | The Maluch smokes from its rear. Other cars smoke from their front. |
| In the browser (e2e) | Drive the Maluch into a wall: the condition drops and steam or smoke appears. **Delete** tows it back at 100%. |
