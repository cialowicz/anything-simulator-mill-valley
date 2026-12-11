# Flight controls

**Status** — Building in steps (planned 2026-12-10). Steps 0 (the layers), 1 (click and Q), 2 (drag and flaps), 3 (flaps drawn, overspeed, sound, multiplayer) and 4 (Pro and Arcade, on touch too) are built (2026-12-10).

Every aircraft should be flown the same way, and changing how (a key, a touch button, how the mouse flies) should mean changing one place. This spec covers how input becomes an aircraft's controls: which keys and buttons do what, how each way of flying turns them into roll, pitch, yaw and power, and the steps that bring in flaps, Pro and Arcade flying and the helicopter's rework. The flight model itself is [flight](05-flight.md); the touch layout is [touch controls](30-touch-controls.md).

## The layers

Input reaches an aircraft through three layers, each knowing nothing of the ones above it:

1. **Bindings** (`src/controls/bindings.ts`). One table names every vehicle action and the keys and mouse buttons that do it. Code asks whether an action is held (`held(keys, 'secondary')`), never for a key. Touch buttons press the action's first key, and the HUD's key hints and the prompts name it (`keyLabel`), so moving an action to another key is a change to the table alone. A key can do more than one action when they never meet (Space brakes an airplane and hovers a helicopter; Q fires the second weapon, drops a crate, and on foot puts your weapon away); actions done by a press, as the gear's, run in the table's order until one takes the press (`pressHandlers`). Words that name keys (the HUD, the prompts, what Jo and Air Boss Vega say) name them from the table too (`keyLabel`, and `keyWord` for the mouse in a sentence: "hold click"), and so do the touch rewrites of those words.
2. **Control laws** (`src/gameplay/flight-laws.ts`). Small functions with no state of their own, each turning what the pilot is doing (`PilotInput`: the power keys, the pedals, the yoke and trim, the pitch keys, the aim) and the aircraft's state into the aircraft's command. There's one for each way of flying and each kind of aircraft: the **yoke** (Pro), **Arcade**, **mouse aim**, the touch **throttle lever**, the **hang glider** and the **helicopter**. Arcade alone remembers something between steps (the flight path and bank it holds, and the rudder's trim): the simulation keeps that too and hands it in. The simulation keeps what the laws need remembered (the yoke's position, the trim, the aim, how far the wheel brakes are on) and hands it to them.
3. **Aircraft** (`src/physics/plane.ts`, `helicopter.ts`). An airplane takes only roll, pitch, yaw, nose-wheel steering, throttle and brakes, each −1…1 or 0…1 (`PlaneControls`), whoever flies it: you, the traffic's pilots, the bail-out autopilot. The helicopter takes the collective, the pitch its cyclic holds, a sidestep and a heading (`HeliCommand`) until [step 5](#steps) moves its flight computer up into the laws.

## Bindings

As of step 1:

| Action | Keys | What it does |
| --- | --- | --- |
| `throttleUp` / `throttleDown` | W / S | Throttle or collective up and down; on the ground S past idle brakes |
| `pedalRight` / `pedalLeft` | D / A | Rudder and nose wheel; the helicopter's pedals and sidestep |
| `pull` / `push` | ↓ / ↑ | Full nose up or down, overriding the yoke or aim (swapped with **Pull back to climb** off) |
| `brake` | Space | Full wheel brakes |
| `hover` | Space | The helicopter's hover autopilot |
| `center` | C, middle click | Centers the yoke |
| `look` | Right button | Looks around without flying |
| `trimUp` / `trimDown` | ] / [ (and the wheel) | Pitch trim |
| `primary` | Click | The main weapon or action: the F-16's gun, the turret guns, the AC-130's howitzer, the Cal Fire tanker's retardant |
| `secondary` | Q | The second weapon: the F-16's Sidewinders, the Apache's rockets |
| `drop` | Q | A crate on a cargo drop, a pumpkin from the C-130, while one can go |
| `flaps` | F | Flaps down a notch, or from full all the way up ([flight](05-flight.md#flaps)). In an aircraft, it takes the press before the hero's car |
| `heroCar` | F | On foot, a hero calls his car |
| `gear` | G | Retractable gear (and on foot, taking off the jet pack, skis or skates) |
| `ramp` | B | The C-130's ramp (in a vehicle) |
| `binoculars` | B | Binoculars (on foot) |
| `gunner` | K | The AC-130's gunner's seat |

## Steps

Each step was to end with a check-in to fly it; from step 2 on, the user asked for them built and committed one after another (2026-12-10).

0. **The layers** (built): bindings, control laws and pilot input, with every aircraft flying, firing and taxiing exactly as before.
1. **Click and Q** (built). Click is the primary action everywhere and Q the secondary: the F-16's Sidewinders and the Apache's rockets move to Q, the tanker's retardant to click, and the crate and pumpkin drops to Q while one is live. F is left free in an aircraft for the flaps (step 2); G is the gear and B the ramp, as before. Touch shows the primary in Fire's place and the secondary in Aim's, named for what they do.
2. **Drag** (built). Flaps' lift and drag on F, gear-down drag raised to real levels with gear-up top speeds kept, and a propeller's drag growing as its engine spools down ([flight](05-flight.md#flaps), [idle](05-flight.md#propellers-at-idle); unit tests in `tests/unit/flaps.test.ts`).
3. **Flaps you can see** (built), the overspeed warning and jamming, the flap motor, and other players' flaps ([flight](05-flight.md#flaps)). Tested in `tests/unit/flaps.test.ts`, the models' and sound tests, and `tests/e2e/05-flight.spec.ts`.
4. **Pro and Arcade, on touch too** (built). See [Pro, Arcade and Mouse aim](#pro-arcade-and-mouse-aim).
5. **Helicopters** (built). See [Helicopters, Pro and Arcade](#helicopters-pro-and-arcade).
6. **Steelsuit's boost** (built). See [Steelsuit's boost](#steelsuits-boost).

## Pro, Arcade and Mouse aim

Settings' **Flying** picks how airplanes fly, on every device (`?flight=pro|arcade|aim` picks it for one visit):

- **Pro** is the yoke ([flight](05-flight.md#yoke-the-default-with-a-mouse)): it moves the elevator and ailerons directly, and the pedals are the rudder. A setting saved as the old **Yoke** is Pro. It's the default with a mouse.
- **Arcade** flies the same yoke through a fly-by-wire law (`arcadeLaw`), in the air only (on the ground it's Pro). Pulled or pushed, the flight path climbs or dives steadily, at 0.35 rad/s at full travel, up to 57°; let go, it holds that path, trimming for it by itself and pulling as much as the bank needs to keep it. Rolled, it banks; let go, it holds that bank, and never banks past 67°. The rudder follows the sideslip, with a trim that builds while the slip lasts, so every turn is coordinated; A/D still add to it. However hard it's pulled, the wing stays 2° short of the stall (flaps change where that is). A touch screen starts on Arcade, unless Pro or Mouse aim has been picked there since this choice came (a saved Yoke is from before, when touch always flew by mouse aim).
- **Mouse aim** points an autopilot where you look ([flight](05-flight.md#mouse-aim-assisted)). On touch the stick is the throttle and nose wheel, as it always was there ([taxiing by touch](05-flight.md#taxiing-by-touch)).

The hang glider is flown by mouse aim on touch whatever the setting (its run off the launch is the stick), and helicopters as before until step 5.

### On touch

Flown Pro or Arcade, the stick is the yoke and nothing else: sideways rolls, down (toward you) raises the nose (up with **Pull back to climb** off), and let go it centers. The HUD shows the yoke's square and the slip ball as it does with a mouse. A drag elsewhere looks around and lets the view spring back after, as the right button does; it doesn't move the yoke. There's no trim on touch yet: Arcade trims itself.

The **throttle lever** (`leverPush`, `leverLaw`) stands left of the buttons (above them, held upright). Full power is at the top and idle at a dashed mark a quarter up; within 3% of the mark it's idle, so the brakes never drag by accident. Below the mark are the wheel brakes, on the ground, as far as it's pulled (the lever turns red and reads BRK). It stays where it's left. Pushed sideways, past a 15% dead band, it's the rudder and nose wheel, and springs back when let go. W and S move it as they move the throttle, and each airplane starts it at its own throttle. The take-off prompt names the stick and lever (**Pull the stick back to take off · throttle lever up**).

## Helicopters, Pro and Arcade

Flown by mouse aim, the MD 500 and the Apache fly as they always have, by the look ([flight](05-flight.md#the-helicopter)). Flown Pro or Arcade, they fly by the yoke as the airplanes do (`heliYokeLaw`):

| Input | Pro | Arcade |
| --- | --- | --- |
| The mouse yoke (or the touch stick): the cyclic | Turns it: sideways rolls it and back pitches the nose up, at up to 1.6 and 1.2 rad/s at full travel. Centered, it holds the attitude it's in. No tilt limit: it will roll and loop, and near the ground nothing keeps the blades clear | Tilts it: sideways banks it and back pitches the nose up, as far as it's moved, up to 60° at full travel. Centered, it levels, and slower than 6 m/s it eases out its drift into a hover, as by mouse aim. Within 5 m of the ground the tilt is held to 4° plus 3° a meter, both ways |
| `A` / `D` (or the touch lever pushed sideways): the pedals | Turn the nose, up to 1.2 rad/s | Same; at speed it also turns as it banks, as an airplane does, and never slides |
| `W` / `S` (or the touch lever) | The collective, holding its setting, as by mouse aim; the lever sets it directly above idle | Same |
| `Space` (held) | The hover autopilot, as by mouse aim; the pedals still turn it | Same |
| `↓` / `↑` | Full nose up or down | Same |
| Right button (on touch, dragging to look) | Looks around; let go, the view springs back | Same |

- **The tail fin.** Faster than 8 m/s the nose swings toward where it's going, fully from 30 m/s, so a turn flown on the cyclic alone carries the nose round with it and a slide straightens out. In Arcade the bank's turn is added on top, coordinated.
- **The Apache's gun** follows the crosshair, as it always has: by the yoke the view looks along the nose, so the gun points ahead, and while you look around (the right button, or a drag on touch) it follows the view.
- The HUD shows the cyclic's position in the yoke's square and the slip ball, and on touch the lever (its BRK zone does nothing in a helicopter: below idle the collective is down).
- The hover autopilot, the rotor, the collective's lift, the flare and the landing rules are the same in every mode; bailing out, the empty helicopter's autopilot hovers it down as before.

## Steelsuit's boost

Boosting (Shift with W) with a mouse, flown Pro or Arcade, Steelsuit flies like an aircraft (`boostLaw` in the laws, `steerBoost` in `src/gameplay/armor.ts`): what he holds is the way he's flying and which way his back faces (his bank), and the mouse is a yoke.

| Input | Pro | Arcade |
| --- | --- | --- |
| The mouse yoke, sideways | Rolls him, up to 2.2 rad/s at full travel; centered, he holds the bank, however far over | Rolls him; let go, he holds the bank, never past 67° |
| The mouse yoke, back and forward | His pull: 1 g centered (so banked, he turns and sinks unless he pulls), up to 4 g full back, −1 g full forward | Climbs or dives his path, 0.6 rad/s at full travel, up to 80°; let go, he holds that path, pulling as hard as his bank needs |
| `A` / `D` | A light rudder: his path swings 0.35 rad/s | Same |
| Shift and W | Boost, as ever; let go of either and he slows to a hover, the mouse looking again | Same |
| C | Centers the yoke | Same |

- His path turns with the pull along his back, against gravity: banked 60° at 2 g he holds his height in a turn, as a plane would. He speeds up to 60 m/s along his path as before, and walls, hills and the ceiling stop him as before.
- He's drawn flat out along his path, belly away from his back, rolled to his bank (upside down, if Pro has him there), and other players see the same bank.
- The view follows behind him along his path. The mouse doesn't look around while he's boosting by the yoke.
- On a touch screen the stick held full forward is the boost itself, so it can't be the yoke too: there he keeps flying the way you look, as by mouse aim.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Bindings (`tests/unit/flight-controls.test.ts`) | Every action has a key. The table matches the one above. `held` is true while any of an action's keys is down, `keyLabel` names it as the HUD does (Click, Space, F), and `pressHandlers` tries a key's actions in the table's order until one takes the press. |
| The laws (`tests/unit/flight-controls.test.ts`) | The yoke law gives the yoke's roll, its pitch through the trim, the pedals as yaw, and steering only on the ground; ↓ or ↑ overrides the pitch, swapped with **Pull back to climb** off. Mouse aim gives the autopilot's controls; the pedals yaw it in the air and steer and yaw it on the ground, turning the aim with the nose. The helicopter law tilts by the look past its dead band, sidesteps in a hover and swings the heading by the pedals at speed, and asks the hover autopilot only in the air. |
| Wired through | Touch buttons, the HUD's key hints and the prompts take their keys from the table. An aircraft's primary action shows in Fire's place and its secondary in Aim's: Fire and Missile in the F-16, Fire and Rockets in the Apache, Retardant and Drop in the tanker, Fire and Drop in the AC-130 (no Drop at its gun). The Controls tab names every aircraft action's key. |
| In the browser (e2e, `59-flight-controls.spec.ts`) | In the F-16, F launches nothing and Q a Sidewinder, and the HUD reads **Click gun · Q missile**. In the tanker, held U drops no retardant and a held click does, and the HUD reads **Click drops retardant**. |
| Arcade (`tests/unit/flight-controls.test.ts`) | Hands off, the Cessna holds level within 10 m for 20 s. A pull's climb is held within 1° once let go. Rolled to a bank and let go, the Cessna, the Iskra, the F-16 and the C-130 hold it within 3–4° and their height within 15–25 m for 10 s, slipping under 1.5–2°. Held over, the bank stops short of 70°. A full pull at 30 m/s never stalls. On the ground it's the yoke law. |
| Settings (`tests/unit/settings.test.ts`) | Pro is the default; a saved Yoke loads as Pro; a touch screen starts on Arcade unless Pro or Mouse aim was saved; `?flight=` picks the mode for one visit. |
| Touch (`tests/unit/flight-controls.test.ts`, `touch-layout.test.ts`) | Flown Pro or Arcade, the stick sets the yoke (down raises the nose), centers when let go, and steers and powers nothing; the lever's power is the throttle above idle and the brakes below, on the ground only; its sideways push is the pedals; each airplane starts the lever at its own throttle; a drag to look doesn't move the yoke. `leverPush` reads full power at the top, idle at its mark (and near it), full brakes at the bottom, and `leverAt` puts the knob back; the lever shows by the yoke only, and not in the hang glider. Prompts name the stick and lever. |
| Touch in the browser (e2e, `59-flight-controls.spec.ts`) | On touch the Cessna flies Arcade: the lever three quarters up is about two thirds power and reads it; pushed sideways it steers, springing back; at the bottom it brakes and reads BRK; the stick rolls and pitches only. Picking Mouse aim in Settings hides the lever. By the mouse on Arcade, a nudge banks it and the bank, height and coordination hold. |
| Helicopters (`tests/unit/flight-controls.test.ts`) | `heliYokeLaw` gives the yoke as the cyclic (↓/↑ overriding its pitch), the pedals, the collective from W/S or the lever, and the hover autopilot only in the air. Arcade: pushed half forward it holds 30° nose down within 3° and speeds up; fully over it banks to 60° and no further; centered it levels within 3° in 3 s; slow and centered it settles to under 1 m/s of drift; rolled to 30° at 40 m/s and centered on the bank, it turns that way, slipping less than 5°, holding its height within 20 m with the collective trimmed. Pro: a full pull held loops it (the nose past straight up and over); centered after a tilt it holds the attitude within 2° for 2 s; at 1 m up it tilts past 10°. The pedals turn it at up to 1.2 rad/s either way. At 40 m/s, the fin turns the nose into a 15° slide, leaving under 5° within 3 s. |
| Helicopters in the game (`tests/unit/flight-controls.test.ts`) | Pro and Arcade: aboard the MD 500 it's flown by the yoke (the mouse moves the cyclic, the HUD's square shows); the right button looks around without moving the cyclic, the view springing back after; on touch the stick is the cyclic and the lever the collective; by mouse aim it's the look as before. |
| Helicopters in the browser (e2e, `59-flight-controls.spec.ts`) | Pro: the MD 500 lifts off on W, pushed forward on the mouse yoke it flies forward, and D turns it. In the Apache by the yoke, holding the right button and moving the mouse swings the gun without moving the cyclic. |
| Steelsuit's boost (`tests/unit/steelsuit.test.ts`) | `steerBoost`: level, at 1 g and the yoke centered, his path stays level and straight; rolled at 1 rad/s for half a second he's banked 0.5 rad; banked 60° at 2 g he turns at g·tan 60°/v, holding his height within 1 m a second; rolled at full rate for 2 s he's past upside down. `boostLaw`: Pro's pull is 1 g centered, 4 g full back, −1 g full forward; Arcade holds the bank it's let go at, never past 67°, and the path it's let go at, banked or not. In the game, Pro or Arcade with a mouse: boosting, the mouse moves the yoke and not the look, a nudge right banks him and turns him right, and his heading and the view follow his path; by mouse aim or on touch, the look steers him as before; letting go of Shift ends it, the yoke centered. |
| Unchanged | Every flight, helicopter, glider, touch, weapon and cargo test passes as before, unit and e2e; the touch taxiing tests and the helicopter's look tests run by mouse aim. |
