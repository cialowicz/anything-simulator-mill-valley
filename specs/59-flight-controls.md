# Flight controls

**Status** — Building in steps (planned 2026-12-10). Step 0, the layers below, is built (2026-12-10).

Every aircraft should be flown the same way, and changing how (a key, a touch button, how the mouse flies) should mean changing one place. This spec covers how input becomes an aircraft's controls: which keys and buttons do what, how each way of flying turns them into roll, pitch, yaw and power, and the steps that bring in flaps, Pro and Arcade flying and the helicopter's rework. The flight model itself is [flight](05-flight.md); the touch layout is [touch controls](30-touch-controls.md).

## The layers

Input reaches an aircraft through three layers, each knowing nothing of the ones above it:

1. **Bindings** (`src/controls/bindings.ts`). One table names every vehicle action and the keys and mouse buttons that do it. Code asks whether an action is held (`held(keys, 'secondary')`), never for a key. Touch buttons press the action's first key, and the HUD's key hints and the prompts name it (`keyLabel`), so moving an action to another key is a change to the table alone. A key can do more than one action when they never meet (Space brakes an airplane and hovers a helicopter); actions done by a press, as the gear's, run in the table's order until one takes the press (`pressHandlers`), so F drops a crate on a cargo drop and calls a hero's car on foot.
2. **Control laws** (`src/gameplay/flight-laws.ts`). Small functions with no state of their own, each turning what the pilot is doing (`PilotInput`: the power keys, the pedals, the yoke and trim, the pitch keys, the aim) and the aircraft's state into the aircraft's command. There's one for each way of flying and each kind of aircraft: the **yoke**, **mouse aim**, the **hang glider** and the **helicopter**. The simulation keeps what the laws need remembered (the yoke's position, the trim, the aim, how far the wheel brakes are on) and hands it to them.
3. **Aircraft** (`src/physics/plane.ts`, `helicopter.ts`). An airplane takes only roll, pitch, yaw, nose-wheel steering, throttle and brakes, each −1…1 or 0…1 (`PlaneControls`), whoever flies it: you, the traffic's pilots, the bail-out autopilot. The helicopter takes the collective, the pitch its cyclic holds, a sidestep and a heading (`HeliCommand`) until [step 5](#steps) moves its flight computer up into the laws.

## Bindings

As of step 0 the keys are unchanged:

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
| `primary` | Click | The main weapon: the F-16's gun, the turret guns, the AC-130's howitzer |
| `secondary` | F | The second weapon: the F-16's Sidewinders, the Apache's rockets |
| `retardant` | U | The Cal Fire tanker's retardant |
| `drop` | F | A crate on a cargo drop, a pumpkin from the C-130 |
| `heroCar` | F | On foot, a hero calls his car |
| `gear` | G | Retractable gear (and on foot, taking off the jet pack, skis or skates) |
| `ramp` | B | The C-130's ramp (in a vehicle) |
| `binoculars` | B | Binoculars (on foot) |
| `gunner` | K | The AC-130's gunner's seat |

## Steps

Each step ends with a check-in to fly it.

0. **The layers** (this): bindings, control laws and pilot input, with every aircraft flying, firing and taxiing exactly as before.
1. **Click and Q.** Click is the primary action everywhere and Q the secondary: the F-16's Sidewinders and the Apache's rockets move to Q, the tanker's retardant to click, and the crate and pumpkin drops to Q while one is live. F is flaps, G gear, B the ramp. Touch shows the primary in Fire's place and the secondary in Aim's, named for what they do.
2. **Drag.** Flaps' lift and drag, gear-down drag raised to real levels with gear-up top speeds kept, and a propeller's drag growing as its throttle closes.
3. **Flaps you can see**, the overspeed warning and damage, the flap motor, and other players' flaps.
4. **Pro and Arcade on touch.** **Flying** becomes Pro, Arcade or Mouse aim on every device. Pro: the stick rolls and pitches and springs back, a throttle slider holds its setting and brakes below zero, and dragging its knob sideways is the rudder; no trim yet. Arcade: the stick's roll yaws with it to keep the turn coordinated, and it trims itself. The yoke's square and the slip ball show on touch.
5. **Helicopters.** The mouse and the stick are the cyclic, A/D and the slider the pedals. Pro has no tilt limit; Arcade caps it high. The Apache's gun aims where you look only while the right button is held, or on touch while dragging to look.
6. **Steelsuit's boost** flies by the same laws.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Bindings (`tests/unit/flight-controls.test.ts`) | Every action has a key. The table matches the one above. `held` is true while any of an action's keys is down, `keyLabel` names it as the HUD does (Click, Space, F), and `pressHandlers` tries a key's actions in the table's order until one takes the press. |
| The laws (`tests/unit/flight-controls.test.ts`) | The yoke law gives the yoke's roll, its pitch through the trim, the pedals as yaw, and steering only on the ground; ↓ or ↑ overrides the pitch, swapped with **Pull back to climb** off. Mouse aim gives the autopilot's controls; the pedals yaw it in the air and steer and yaw it on the ground, turning the aim with the nose. The helicopter law tilts by the look past its dead band, sidesteps in a hover and swings the heading by the pedals at speed, and asks the hover autopilot only in the air. |
| Wired through | Touch buttons, the HUD's key hints and the prompts take their keys from the table. The Controls tab names every aircraft action's key. |
| Unchanged | Every flight, helicopter, glider, touch, weapon and cargo test passes as before, unit and e2e. |
