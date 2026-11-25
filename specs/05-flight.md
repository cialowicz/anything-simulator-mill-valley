# Flight

**Status** — Approved and implemented. This spec replaces the arcade flight rules in the [browser prototype spec](01-browser-prototype.md).

Both aircraft fly with real aerodynamics: lift, drag, stalls, and thrust. You steer them by pointing with the mouse. Look where you want to go, and the airplane banks and pulls to fly there. Up and down work like a yoke: pull the mouse back (down) to climb, push it forward (up) to dive. The [settings](09-settings.md) can turn the yoke style off. `W` and `S` set the throttle. The Cessna 172 is gentle. The A-37B is a fast jet that needs a long take-off run.

## Controls

| Input | On the ground | In the air |
| --- | --- | --- |
| Mouse | Moves the aim circle, at 0.0016 radians per pixel. Left and right steer the nose wheel toward it. Pulling the mouse back raises the aim and lifts the nose for take-off. | Moves the aim circle: left and right turn, back climbs, forward dives. The autopilot banks toward the circle and pulls the nose onto it, then rolls the wings level when the nose arrives. |
| `W` / `S` | Raise or lower the throttle. It holds its setting when released. | Same |
| `A` / `D` | Steer the nose wheel directly. | Rudder: yaw the nose left or right into a skid. The aim circle follows where the airplane is actually going, so it keeps the new heading and settles calmly when you let go. |
| `↓` / `↑` | Raise or lower the nose, like pulling back or pushing forward on a yoke, overriding the mouse. | Same |
| `Space` | Wheel brakes | — |
| `V` | Chase view or cockpit view. Both look along the aim. | Same |

The HUD draws the aim circle and a small cross where the nose points. It shows airspeed in mph, altitude above sea level in feet, vertical speed in feet per minute, throttle, and a stall warning.

## Model

- **Rigid body.** This is the same 3D rigid body the cars use. Three landing-gear wheels use the car suspension and tire model. The nose wheel steers, and the main wheels brake.
- **Lift and drag.** Angle of attack is measured between the airflow and the wing. The lift coefficient rises linearly from the spec's zero-angle lift to its maximum, then falls past the stall. Lift acts at right angles to the airflow. Drag is parasitic drag plus induced drag. Sideslip produces a side force.
- **Thrust.** Propeller thrust fades with airspeed. Jet thrust stays nearly constant.
- **Control.** Pitch, roll, and yaw commands set target rotation rates, up to 0.75 rad/s in pitch, 1.2 rad/s (Cessna) or 2.0 rad/s (A-37B) in roll, and 0.35 rad/s in yaw for the autopilot's gentle corrections, rising to 0.7 rad/s at full rudder. The weathervane tendency always pushes back at full strength, so a held rudder settles into a steady skid of about 16° off the flight path, as on a real airplane. The autopilot judges which way to bank by the flight path, not the nose, so a skid alone never makes it roll. Control authority grows with dynamic pressure, so controls are soft at low speed and crisp at cruise. Aerodynamic damping and a weathervane tendency keep the nose pointed into the airflow.
- **Mouse aim.** The aim is a world direction. The autopilot converts it into the airplane's frame. It commands pitch toward the aim, rolls toward the aim when the aim is well off the nose, and levels the wings when the aim is close.

## Take-off, landing, and crashes

- Take off from anywhere you have room. When the wings lift the weight, the airplane leaves the ground. The Cessna lifts off at about 27 m/s and the A-37B at about 53 m/s.
- **Tail-strike protection.** On the ground and within 3 m of it, the mouse-aim autopilot holds the nose at or below 11°, however high you aim.
- A **landing** happens when the gear touches down with a descent of at most 4 m/s, a bank of at most 15°, and only the wheels touching. After a landing, stopping at 0.5 m/s or less on either runway (Richardson Bay's 12/30 or Stinson Beach's 14/32) shows **Landing complete**. In the air, the HUD points to the nearest runway.
- A **crash** happens on any of these: touching down too hard or banked; touching the ground with a wing, the nose, or the tail while airborne; scraping them into the ground faster than 1.5 m/s while taxiing; hitting a building or tree faster than 3 m/s; or hitting the water faster than 20 m/s. Slower than that, the airplane floats for a moment and then sinks ([water](20-water.md)). The aircraft freezes and you take 30 damage ([spec 08](08-player-and-carjacking.md)). Press **Delete** (Backspace) to reset it at its parking spot, or **E** to climb out of the wreck. To reset a wreck later, climb back in and press **Delete**.
- **Bailing out.** In the air, **E** jumps out beside the cockpit (out the back of the C-130 with its ramp down) into free fall, carried along at the airplane's speed, and the prompt reads **E · Bail out**. **E** again opens the parachute, as in [spec 27](27-cargo-plane.md). The empty airplane flies on, wings level, on its heading. A crashed airplane can't be bailed out of; E climbs out of the wreck.
- Flying more than 2 km beyond the map edge shows a turn-back warning. At 3 km beyond, it counts as a crash.

## Lights

Every aircraft carries position lights, as real ones do: **red** on the left wingtip, **green** on the right, and **white** on the tail. A **red anti-collision beacon** on top of the fin (the C-130 has a second under its belly) flashes once a second, and **white strobes** beside the tip lights double-flash every 1.2 s.

- The position lights and beacon are on whenever someone is at the controls or the engine is running (an empty airplane flying on after a bail-out keeps them). A parked, empty aircraft is dark. The strobes flash only in the air.
- The lenses glow in their own color by day and night. At night each lit light also gets a soft halo that keeps about the same size on screen far away (0.003 × the distance, between 0.12 m and 9 m), so airplanes show as moving lights from across town. A strobe's flash shows by day too.
- The pattern and sightseeing airplanes always show their lights and strobes. So do other players' aircraft in [multiplayer](31-multiplayer.md), strobing once they're off the ground.
- Each aircraft flashes out of step with the others.

## Acceptance checks

These checks are unit tests in `tests/unit/flight.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Tail-strike protection | With the aim 40° up, the A-37B takes off without its nose passing 12.5° while within 2 m of the ground. |
| Rests on its gear | Both aircraft settle on three wheels, level, with their weight on the mains. |
| Take-off roll | With full throttle and the aim raised 10°, the Cessna leaves the ground between 22 and 30 m/s within 600 m. The A-37B leaves between 42 and 56 m/s within 850 m. Below those speeds, nose-up input does not lift the airplane. |
| Yoke-style pitch and gentler aim | Moving the mouse down raises the aim. Each pixel moves the aim 0.0016 rad. `↓` pitches the nose up. |
| Mouse aim turns | In level cruise, aiming 90° to the right turns the heading at least 80° to the right within 25 s. The airplane banks right while turning and returns to wings level within 15° once the aim is reached. |
| Climb and descend | Aiming 10° above the horizon at full throttle climbs. Aiming 5° below descends. Altitude holds roughly level when the aim is on the horizon. |
| Stall | Holding the nose high with no throttle lets airspeed bleed off until lift drops and the nose falls. |
| Rudder | In the air, holding `D` (or `A`) for 3 s swings the heading more than 20° right (or left) with less than 30° of bank, the nose stays within 20° of the flight path, and the aim circle within 3° of the flight path. After letting go, the wings stay within 12° of level for 8 s, the bank changes sign at most once (no rocking), and the heading then holds within 3° for 2 s. The A-37B and the C-130 also stay within 15° of level after 2 s of full rudder. On the ground, `A` and `D` still steer the nose wheel. |
| Landing rules | A gentle touchdown on the runway lands and brakes to **Landing complete**. A 7 m/s touchdown, a 30° bank, a wingtip strike, or a touchdown on the bay at landing speed crashes. |
| Lights | Each aircraft has its red light at the left wingtip, green at the right and white on the tail, on the model. Unpowered, all are dark. Powered, the position lights stay on and the beacon flashes about once a second, lit 15% of the time; the strobes flash twice every 1.2 s, only in the air (`tests/unit/nav-lights.test.ts`). |
| Lights in the browser (e2e) | At night, the parked A-37B is dark; aboard, its position lights and halos are on, the beacon flashes within 1.3 s, and the strobes stay off on the ground. |
| In the browser (e2e) | Enter the A-37B on the apron, taxi to runway 30, take off with the mouse, circle, and land back on the runway. |
