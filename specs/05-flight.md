# Flight

**Status** — Approved and implemented. This spec replaces the arcade flight rules in the [browser prototype spec](01-browser-prototype.md).

Every airplane flies with real aerodynamics: lift, drag, stalls, and thrust. You steer them by pointing with the mouse. Look where you want to go, and the airplane banks and pulls to fly there. Up and down work like a yoke: pull the mouse back (down) to climb, push it forward (up) to dive. The [settings](09-settings.md) can turn the yoke style off. `W` and `S` set the throttle. The Cessna 172 is gentle. The A-37B is a fast jet that needs a long take-off run.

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
- A **landing** happens when the gear touches down with a descent of at most 4 m/s, a bank of at most 15°, and only the wheels touching. After a landing, stopping at 0.5 m/s or less on either runway (Richardson Bay's 13/31 or Stinson Beach's 14/32) shows **Landing complete**. In the air, the HUD points to the nearest runway.
- A **crash** happens on any of these: touching down too hard or banked; touching the ground with a wing, the nose, or the tail while airborne; scraping them into the ground faster than 1.5 m/s while taxiing; hitting a building or tree faster than 3 m/s; or hitting the water faster than 20 m/s. Slower than that, the airplane floats for a moment and then sinks ([water](20-water.md)). The aircraft freezes and you take 30 damage ([spec 08](08-player-and-carjacking.md)). Press **Delete** (Backspace) to reset it at its parking spot, or **E** to climb out of the wreck. To reset a wreck later, climb back in and press **Delete**.
- **Bailing out.** In the air, **E** jumps out beside the cockpit (out the back of the C-130 with its ramp down) into free fall, carried along at the airplane's speed, and the prompt reads **E · Bail out**. **E** again opens the parachute, as in [spec 27](27-cargo-plane.md). The empty airplane flies on, wings level, on its heading. If it comes down without crashing, its engine stops and its brakes go on. A crashed airplane can't be bailed out of; E climbs out of the wreck.
- Flying more than 2 km beyond the map edge shows a turn-back warning. At 3 km beyond, it counts as a crash.

## Seaplanes

Two floatplanes wait at the **seaplane base**, a wooden dock out into Richardson Bay's channel near Seaplane Adventures on Redwood Highway (the real hangar's water is under the airfield's fill, so the dock goes where the channel comes closest, beside a road). The **Piper Super Cub** is a yellow two-seater, pilot and passenger one behind the other. The **de Havilland Beaver** is a white-and-red bush plane with a big radial engine, seating six. Both sit on two floats with water rudders, and land and take off only on the water.

- **The base.** The game finds it when the map loads: the nearest water to the hangar at least 1.5 m deep, with a shore 14–60 m away and a road within 80 m. The dock runs out from the shore, turned up to 45° toward the longest stretch of open water so the moored airplanes point down at least 300 m of water. It's 2.4 m wide, 45 cm above the water, on pilings, and you can walk and drive on it. The Beaver is moored near the end on one side and the Cub a little nearer the shore on the other, so their wings don't overlap, each with its door beside the deck. A car waits on the shore, and **Seaplane base** is a fast-travel place.
- **Getting in and out.** Walk along the dock to the door, or swim up to it. At the dock you climb out onto the deck; away from it you climb out into the water and swim.
- **Floats.** Each float is sampled at 8 points along its keel. Buoyancy grows with how deep each sits (60% of the float's box displaces water), with heave damping, so the airplanes float level with their floats about a third under (the Cub draws 24 cm, the Beaver 33 cm).
- **Water resistance.** It is a share of the weight the water carries: 3% when slow, rising to 18% at the hump (40% of the stall speed), then easing to 6% as the floats plane on their steps. On the step the water's support gathers under the center of gravity, so the elevator can raise the nose; if the nose drops 2° the bows dig in and the support spreads forward again, lifting it. A keel resists sliding sideways.
- **Water rudders.** `A` and `D` turn the airplane at taxi speeds, up to 0.6 rad/s, fading out between 8 and 16 m/s, where the air rudder takes over.
- **Take-off.** Full power with the aim raised: the Cub runs onto the step and lifts off at about 27 m/s within 450 m, the Beaver within 800 m.
- **Landing on water** follows the runway rules (at most 4 m/s down, 15° of bank, and nothing but the floats touching), plus two of its own: touching down faster than 1.9 times the stall speed, or more than 5° nose down, crashes. A wingtip, the nose or the tail in the water faster than 8 m/s cartwheels it. Floatplanes don't crash for touching the water fast the way wheeled airplanes do. Stopped on the water after a landing shows **Landing complete**. There are no brakes on the water: throttle back and the water slows you.
- **On land** the floats slide on their keels and hold still when stopped.
- In the air the HUD points to the seaplane base, and the objectives say "land on the water".
- **Sound.** The Cub plays the piston recording a little faster and lighter than the Cessna. The Beaver's nine-cylinder radial runs slower and deeper, with a three-bladed propeller.

## The helicopter

An **MD 500** helicopter, dark blue with gold stripes, waits on the apron of each airfield (Richardson Bay and Stinson Beach), its five-bladed rotor clear of the airplanes' wings. Another sits on the ball field at **Tam Valley Elementary**, the mapped pitch nearest the school: out in the outfield, facing the school, its whole rotor disc over the field, on level ground and clear of the backstop, the bleachers, trees and every parked vehicle. It seats five: two in front, three behind. You fly it as a helicopter: the collective lifts it and the cyclic tilts it to go. A flight computer keeps it upright and turns it to face the aim, and a hover autopilot can bring it to a stop.

| Input | What it does |
| --- | --- |
| Mouse left and right | Turn: the helicopter swings to face the aim, at up to 1.2 rad/s. |
| Mouse up and down (the look) | The cyclic. Look down toward the ground and the nose pitches down: the rotor's thrust tips forward and it flies forward. Look up and the nose pitches back: it slows, then flies backward. Within 2° of level the cyclic is centered; 25° past that is the full tilt, 20° nose down or 15° nose up. Mouse back looks up with the yoke style on, as a real cyclic pulls the nose up. |
| `W` / `S` | Raise or lower the collective, from 0 to 100% in 2.5 s. It holds its setting when released. |
| `A` / `D` | Sidestep left or right at 8 m/s. |
| `Space` (held) | Hover: the autopilot brings it to a stop, whatever the look, and holds its height, setting the collective to match, so it keeps hovering when you let go. |
| `↓` / `↑` | Full nose up or down, like the airplanes' yoke keys, overriding the look. |

- **The rotor** spools up over 6 s once you're aboard (the HUD says "Rotor spooling up…") and runs down over 12 s after you get out. Its thrust grows with the square of its speed.
- **The collective** sets the rotor's thrust, from none to 1.7 times the weight. It hovers at about 59%. Air flowing through the rotor resists climbing and sinking, so each setting settles at a rate of climb: level, full collective climbs at about 8 m/s and none sinks at about 11 m/s.
- **The cyclic** tilts the rotor with the nose, so the thrust splits between holding the helicopter up and pushing it along. Pitched down at a hover setting it gains speed and loses height; raise the collective to hold the height. Level flight at full tilt, about 68 m/s (150 mph), takes about 80%. Forward speed through a rotor pitched down costs some thrust, and through a rotor pitched back adds some: pitching back at speed slows it and makes it climb, as a real flare does. Drag on the airframe, and on the rotor disc when falling, limits its speed.
- **Holding still.** With the cyclic centered and slower than 6 m/s, it eases out its drift by itself, tilting up to 6°, so it settles into a hover. Faster than that a centered cyclic keeps the nose level and it coasts.
- **Turning.** The pedals swing it to face the aim. At speed it banks into turns as an airplane does, and it never slides sideways unless you sidestep.
- **Landing.** Lower the collective. Near the ground the descent eases off by itself to 0.4 m/s plus 0.45 m/s per meter of height, so it settles softly onto its skids, and within 5 m of the ground the cyclic tilts at most 4° plus 3° per meter of height, to keep the blades clear. The landing rules are the airplanes' (at most 4 m/s down, 15° of bank, only the skids touching), and it can land anywhere. Stopped after a landing shows **Landing complete**. A rotor blade, the nose or the tail touching the ground in the air is a **Rotor strike**.
- **Bailing out** works as from an airplane. The hover autopilot takes over the empty helicopter: it stops where it is, holds its heading and settles gently to the ground, and then the rotor runs down.
- On the ground with less collective than a hover takes, it rests on its skids, which slide and hold still like floats.
- The HUD shows the collective in place of the throttle.
- On touch screens, Space's button reads **Hover**.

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
| Seaplanes float (`tests/unit/seaplanes.test.ts`) | The Super Cub and the Beaver float level (within 2.5° of pitch, 1° of roll) with their hulls dry and their floats under 70% of their depth in the water; at a quarter throttle they taxi at 1.5–9 m/s and full right water rudder turns them 60–240° in 6 s. |
| Seaplanes take off and land (`seaplanes.test.ts`) | At full power with the aim 8° up, each lifts off from the water between 0.85 and 1.45 times its stall speed, the Cub within 450 m and the Beaver within 800 m, and climbs past 15 m. Gliding in at 1.25 times the stall speed, sinking 1.2 m/s, each lands, stays afloat and slows below 2 m/s. Touching down at 6 m/s, banked 30°, or at 2.2 times the stall speed crashes. On land they rest on their floats. A Cessna still crashes on the water. In the game, you board from the water, climb out into it away from a dock, and a landing completes once stopped on the water. |
| Seaplane base (`tests/unit/seaplane-base.test.ts`) | On a test shoreline, the dock runs from dry land out into water at least 1.5 m deep, within 80 m, pointing over 300 m of open water. The Beaver and Cub sit either side of it with at least 0.85 m of water under each float, facing out, with a door beside the deck. The deck is walkable at 45 cm above the water. On the real map, the base is within 800 m of the hangar, both airplanes float there, a car waits, and **Seaplane base** is a fast-travel place. |
| Seaplane in the browser (e2e) | Fast travel to the seaplane base, walk down the dock to the Super Cub, climb in, and take off from the water with the mouse. |
| Helicopter (`tests/unit/helicopter.test.ts`) | The MD 500 rests level on its skids with the rotor still. With someone aboard, it can't lift off until the rotor spools up. With the cyclic centered, the hover collective holds its height within 0.5 m/s, full collective climbs at 6.5–9.5 m/s and none sinks. Nose down 20° at the hover collective it speeds past 20 m/s and loses height; at full collective it flies at 55–80 m/s, nose down, without losing height. Pitched back at 50 m/s with the hover collective it slows below 40 m/s and climbs. A centered cyclic below 6 m/s settles into a hover within 2 m/s. The hover autopilot stops it from 40 m/s, holds its height within 5 m and leaves the collective at a hover. Turning 90° at speed it ends within 10° of the new heading, banked over 10° into the turn. It sidesteps at 80% of 8 m/s. With the collective down from 40 m it touches down below 1.5 m/s and lands. With no power from 25 m, or a blade tip on the ground, it crashes. Empty, it settles to the ground. In the game: W raises the collective and lifts off, looking down flies forward, looking up slows it, Space hovers, S lands it, Space on the ground does nothing, and after a bail-out it lands by itself and its rotor runs down. On the real map, each airfield's apron has one, at least 1 m beyond the reach of every other vehicle there. Tam Valley Elementary's ball field has one too: its rotor disc inside the field, the ground under the disc level within 0.4 m, at least 1 m clear of the backstop and bleachers and every other vehicle's reach, out of the trees, facing the school; it rests there level without crashing. |
| Helicopter in the browser (e2e) | At Richardson Bay Airfield, climb into the MD 500, wait for the rotor, lift off with W, look down to fly forward, hold Space to hover, lower the collective with S and land: **Landing complete**. Fast-travel to Tam Valley Elementary: the MD 500 on the ball field is in reach of a short walk, and climbing in starts the rotor spooling up. |
| Lights | Each aircraft has its red light at the left wingtip, green at the right and white on the tail, on the model. Unpowered, all are dark. Powered, the position lights stay on and the beacon flashes about once a second, lit 15% of the time; the strobes flash twice every 1.2 s, only in the air (`tests/unit/nav-lights.test.ts`). |
| Lights in the browser (e2e) | At night, the parked A-37B is dark; aboard, its position lights and halos are on, the beacon flashes within 1.3 s, and the strobes stay off on the ground. |
| In the browser (e2e) | Enter the A-37B on the apron, taxi to runway 31, take off with the mouse, circle, and land back on the runway. |

## Proposed handling revision

**Status — awaiting review.** Make a small course correction easy on final approach, keep the horizon readable in a large turn, and let a helicopter pilot release Hover with confidence.

### Fixed-wing turns

Moving the aim circle sideways along the horizon should ask for a bank into the turn. The bank should build progressively and ease out as the airplane reaches the requested heading. The Cessna and both floatplanes should make gentle corrections, the Hercules should feel deliberate, and the A-37B should have room for a steeper, faster roll.

The table gives measured peaks from the current physics and proposed upper bounds for a 90° turn. For each run, start level at 500 m over flat terrain, flying straight at the listed speed, with engine and throttle at 75%. Move the aim from straight ahead to the new heading at zero elevation and hold it there for 25 s, stepping at 120 Hz. Measure absolute bank with `atan2(right.y, up.y)` so the reading distinguishes upright from inverted flight.

| Aircraft | Initial speed | Measured peak bank for 10° / 90° right | Proposed maximum bank for 90° |
| --- | ---: | ---: | ---: |
| Cessna 172 | 50 m/s | 28° / 118° | 45° |
| Piper Super Cub | 45 m/s | 27° / 118° | 45° |
| de Havilland Beaver | 48 m/s | 30° / 110° | 45° |
| C-130 Hercules | 85 m/s | 26° / 109° | 40° |
| A-37B | 110 m/s | 44° / 110° | 60° |

- **Small correction.** For a 10° step to either side, peak bank is at most 20°. By 12 s the heading is within 2° of the target and bank is within 5° of level. Both bounds hold for the next 3 s.
- **Quarter turn.** For a 90° step to either side, bank stays within the aircraft's bound throughout. At 25 s, heading is within 10° of target and bank is within 10° of level. The same mouse and touch aim feed the controller.
- **Balance checks.** Run the existing takeoff, rudder, stall, landing and floatplane checks with the new controller. These cover the speed needed to lift off, the opportunity to recover from a skid, and the consequences of a hard touchdown.

### Takeoff and hovering

- **Keyboard rotation.** Apply tail clearance protection after choosing the pilot's pitch input. On a flat runway, hold full throttle and the nose-up arrow from rest in the A-37B. It must lift off within 850 m, stay at or below 12.5° nose-up whenever clearance is below 2 m, and climb through 20 m without a strike. Check both yoke settings using the corresponding arrow. On-screen runway and water takeoff hints must name the actual gesture for the current yoke setting and input device.
- **MD 500 hover release.** In powered flight at least 100 m above flat ground, hold a forward cyclic command until flying at 30 m/s or more. Hold Space (Hover on touch) until horizontal speed is below 1 m/s and vertical speed below 0.5 m/s. Release it with no further input. For the next 5 s horizontal speed must stay below 2 m/s and height within 3 m of release height. The prior forward tilt clears when leaving hover. A fresh pitch input after release must tilt the helicopter in the requested direction within 1 s.

After approval, write the failing unit cases in the flight and helicopter suites first. After implementation, exercise a fixed-wing correction and the hover-release sequence through the browser controls, and check the takeoff hint in both yoke modes on desktop and touch.
