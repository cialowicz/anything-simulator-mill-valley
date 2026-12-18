# The steerable canopy

**Status** — Implemented.

The parachute you open in free fall ([spec 27](27-cargo-plane.md#jumping)) is a ram-air canopy: a rectangular wing you fly. It has a flight model of its own instead of gliding at a set speed. You turn by banking, push forward to dive and speed up, and pull back to slow down and flare for a soft landing. Cargo crates keep their round chutes ([spec 42](42-jobs.md#cargo-drops)).

After a [jet ejection](72-flight-effects.md#ejection-sequence), the canopy starts opening automatically at seat separation. At low speed this takes 0.6 s. At high speed a drogue first slows the occupied seat, with earlier separation near the ground. Other bailouts still require a fresh **E** or **Space** in free fall. The steering and landing rules are the same in both cases.

The flight model lives in `src/gameplay/canopy.ts`; the simulation moves you with it.

## Controls

| Input | Keys | Touch stick | Does |
| --- | --- | --- | --- |
| Turn | **A** / **D** | sideways | Pulls that side's toggle: the wing banks up to 45° and turns that way, sinking faster the steeper the bank. |
| Dive | **W** | forward | Pulls the front risers: the wing noses down, speeds up and sinks faster. |
| Brake / flare | **S** | back | Pulls both toggles: the wing slows and sinks less. Pulled quickly at speed, it flares. |

The stick works as far as it's pushed: halfway forward is a half dive, halfway back half brakes. The toggles and risers take 0.4 s to go from none to all the way (the keys pull them at that rate too), and the bank follows over about half a second. **W** with **A** or **D** is a diving turn; **S** with **A** or **D** a flatter, slower turn.

The HUD reads **A/D turn · W dive · S flare**; on a touch screen **Stick: turn, dive, flare**. Falling or under the canopy, it shows your speed over the ground, and your height over where you'd land (ground, roof or water) with your rate of sink, to time a flare by.

## How it flies

The canopy is a point mass with lift and drag, with no set speed. Lift is square to the air flowing past it and drag along it, each growing with the square of the airspeed. Their strengths come from where the controls are, set so that in still air it settles to these glides:

| Controls | Forward, m/s | Down, m/s | Glide |
| --- | --- | --- | --- |
| Front risers (W) | 15 | 8 | 1.9 : 1 |
| Hands up (nothing) | 10 | 4.5 | 2.2 : 1 |
| Full brakes (S) | 4.5 | 3 | 1.5 : 1 |

In between, the strengths blend.

- **Flaring.** Because lift grows with speed, braking quickly while fast turns the speed into lift for a moment: from a hands-up glide, pulling S cuts the sink to under 1 m/s for about half a second, and from a dive the canopy climbs briefly. Then it settles into the braked glide. Holding S never stalls the canopy.
- **Turning.** Banking tilts the lift to the side, so the canopy turns as a wing does: a full toggle turns about 0.8 rad/s (a full circle in 8 s) and sinks about 6 m/s. A diving turn builds speed: after 4 s it sinks over 9 m/s. Both toggles pulled with S bank half as far.
- **Facing.** The canopy always faces into the air it flies through, so you face your path through the air. In wind, that isn't your path over the ground.
- **Opening.** E (or a fresh press of Space) opens it, as before. It fills over 1.5 s, slowing you mostly by drag before it starts flying, so the shock never exceeds 4 g. From 120 mph you sink less than 6 m/s within 3 s, and it settles into the hands-up glide, perhaps swinging a little, within about 6 s.

## Wind

The canopy flies in the air, and the air moves with the weather's wind (the same wind a crate's chute drifts in: 2 m/s on a clear day, 6 breezy, 11 windy, 16 stormy). In a flight challenge it flies in that challenge's moving air instead ([spec 43](43-flight-challenges.md#air-that-moves)), with its thermals and ridge lift. Facing downwind you go faster over the ground; into a wind stronger than your glide, you go backward. Land into the wind.

## Landing

You land on your feet, or swim in water, as before (roofs too, [spec 27](27-cargo-plane.md#jumping)). With the canopy fully open:

- Landing at 6 m/s down or less and at 11 m/s or less over the ground is unhurt, so a hands-up landing in still air is fine.
- Faster down, you tumble and take 5 × (sink − 6)²; faster over the ground, you tumble and take 0.45 × (speed − 11)², both added. A straight dive into the ground costs about 25; a diving turn into it, over 60. Landing downwind in a strong wind hurts too.
- Over 12 m/s down knocks you out, canopy or not.
- Touching down at under 2.5 m/s of sink, unhurt, flashes **Nice flare!** A flare flies nearly level for about a second, so its timing matters: from a hands-up glide, pull S about 1.5 m up. Any flare lands softer and slower than none.

With the canopy still filling, landing is judged as in free fall ([spec 27](27-cargo-plane.md#jumping)).

## How it looks

A rectangular ram-air wing, 8.5 m across and 3 m deep, arched over you on its lines, divided into nine cells in red, white and yellow stripes, with the cells' open mouths along its leading edge. It's drawn from both sides. The wing and you under it lean into a bank together, swing forward as the wing slows (the flare) and back as it speeds up, and the trailing edge dips on each side as that toggle is pulled. You hang under it, a hand up on each toggle that comes down to your hip as you pull it. In third person the view backs off and up as the canopy fills, to take in the wing over you.

In multiplayer the others see your canopy bank, swing and brake as you do (presence field `cw`: bank, swing, left and right brake).

## Acceptance checks

Unit tests in `tests/unit/canopy.test.ts` for the flight model, and `tests/unit/cargo-plane.test.ts` for jumping and landing.

| Check | Pass condition |
| --- | --- |
| Glides (`canopy.test.ts`) | Held for 12 s from a hands-up glide, each control settles to its row of the table within 0.3 m/s forward and down. |
| Analog (`canopy.test.ts`) | Half forward on the stick settles between hands up and full risers, both forward and down. |
| Flare (`canopy.test.ts`) | From a settled hands-up glide, S held: the sink drops under 1 m/s within 0.8 s, then settles to the braked glide's 3 m/s within 4 s. From a 4 s dive, S makes it climb. |
| Turn (`canopy.test.ts`) | Holding D from a hands-up glide turns right, over 2.5 rad in 5 s, banked 40–45° and sinking 5–7 m/s. A diving turn (W+D) sinks over 9 m/s after 4 s. |
| Opening (`canopy.test.ts`) | Opened at 53.6 m/s straight down: no step pulls over 4 g, the sink is under 6 m/s within 3 s, and within 1 m/s of the hands-up glide by 8 s. |
| Facing and wind (`canopy.test.ts`) | In a 5 m/s wind from the east, gliding hands-up north, it still faces north through the air and drifts west at 5 m/s over the ground. |
| Opens and settles (`cargo-plane.test.ts`) | Out of the Hercules at 600 m, E opens it; within 3 s you sink under 6 m/s; then W, S and D change the glide as above. |
| Lands unhurt hands up (`cargo-plane.test.ts`) | A hands-up landing under a full canopy leaves you at full health, standing. |
| A dive into the ground hurts (`cargo-plane.test.ts`) | Touching down at 15 m/s forward and 8 m/s down: you tumble and lose 15–40. |
| Nice flare (`cargo-plane.test.ts`) | From a hands-up glide, S pulled 1.5 m over the ground: you land unhurt, standing, and the HUD says **Nice flare!** |
| Seen by others (`presence.test.ts`) | The canopy's bank, swing and brakes go out with the presence and come back; a bad `cw` is left out, not the whole pose. |
| In the browser | `tests/e2e/54-steerable-canopy.spec.ts`: out of the Hercules, open the canopy, turn with D (the heading changes), dive with W (faster), flare with S near the ground, and land standing. The canopy is drawn, banked while turning. |
