# Flight

**Status** — Altitude effects are implemented for [powered airplanes](#altitude-and-iskra-performance), [rotorcraft and the hang glider](#altitude-for-rotorcraft-and-the-hang-glider). This spec replaces the arcade flight rules in the [browser prototype spec](01-browser-prototype.md).

Every airplane flies with real aerodynamics: lift, drag, stalls, and thrust. You fly it like a real airplane, with the mouse as the yoke: move it left or right to roll into a bank, and back to raise the nose. A neutral yoke holds the bank you set, and in a turn you pull back a little to hold your height. The [settings](09-settings.md) can switch to **mouse aim** instead, where you point where you want to go and an autopilot banks and pulls to fly there; touch screens always use mouse aim. Up and down work like a yoke in both: pull the mouse back (down) to climb, push it forward (up) to dive, unless the settings turn that off. `W` and `S` set the throttle. The Cessna 172 is gentle. The Iskra is a fast jet that needs a long take-off run.

## Controls

Settings' **Airplanes** picks Arcade (the default: the yoke below, with the path and bank held and the turns coordinated for you), Pro (the yoke below) or Mouse aim, on every device; **Helicopters** picks apart for those. Arcade and flying by touch are in [flight controls](59-flight-controls.md#pro-arcade-and-mouse-aim).

### Yoke (the default with a mouse)

| Input | On the ground | In the air |
| --- | --- | --- |
| Mouse | Moves the yoke. Back raises the nose for take-off. | Moves the yoke: left and right roll, back pulls the nose up, forward pushes it down. 350 pixels (at a mouse sensitivity of 1) move it from the center to full deflection. It stays where you leave it; nothing centers it. |
| Mouse wheel, `[` / `]` | Pitch trim: wheel toward you, or `]`, trims nose up; away, or `[`, nose down. Each step is 0.02 of full elevator, up to ±0.66 (it was ±0.6, a little short of what the F-16 needs to fly level at its top speed near the sea: −0.61; the Iskra needs −0.53). The trim sets where the yoke's center sits, and the yoke's travel spans from there to the stops, so full back is full back however it's trimmed (half back from a trim of −0.4 is 0.3). Before, the trim added to the yoke: trimmed for speed, a full pull reached only about 60% of full back. | Same |
| Middle click, `C` | Centers the yoke (not the trim). | Same |
| Right mouse (hold) | Looks around: the mouse turns the view instead of moving the yoke. Letting go looks ahead again. | Same |
| `W` / `S` | Raise or lower the throttle. It holds its setting when released. On the ground, holding `S` cuts the throttle to idle at once and puts the wheel brakes on, from nothing to full over 0.4 s, and letting go of it coasts. With `A` or `D` held too, only that side's main wheel brakes and the nose wheel lets go, so it pivots round the braked wheel: below a walk the engine keeps just the power to swing it round, as a pilot would, easing toward 0.6 rad/s of turn (a quarter turn in about 3.5 s on pavement, longer on grass; the heavy C-130 takes longer, and on grass hardly turns) and braking the other main wheel too if it turns faster or rolls faster than 2 m/s (a jet's engine is slow to spool down). | Raise or lower the throttle. It holds its setting when released. |
| `A` / `D` | Steer the nose wheel, and the rudder. | Rudder: yaw the nose left or right. |
| `↓` / `↑` | Full nose up or down, overriding the yoke's pitch. | Same |
| `Space` | Full wheel brakes at once (the touch **Brake** button). Before, this was the only way to brake: `S` stopped at idle. | — |
| `V` | Chase view or cockpit view. Both look along the nose. | Same |

The HUD shows the yoke's position as a dot in a small square, the trim as a mark beside it, a slip ball (centered when the turn is coordinated; step on the rudder on the side the ball has rolled to), a cross where the nose points, and a ring where the airplane is actually going.

<a id="the-chase-camera"></a>**The chase camera** (`chaseUp` and `easeChase` in `src/engine/chase.ts`). Flown by the yoke (Pro or Arcade), it keeps the horizon level while the airplane is banked up to 45°, and takes the airplane's own up once it's banked past 135° or pointing within about 12° of straight up or down. Between those it turns from one to the other evenly by angle, at most about 2.3 times as fast as the airplane rolls. So through a loop the view goes over the top with the airplane, the sky below and the airplane's back toward the top of the screen. Before, it kept to the world's up, and flipped 180° in a single frame as the nose passed the vertical. Aimed by the mouse it still keeps the world's up, since the aim never goes past the vertical. The camera eases to its place relative to the airplane (12 per second), not in the world. Before, it trailed a twelfth of a second's travel behind, about 33 m at the F-16's top speed.


### Mouse aim (assisted)

| Input | On the ground | In the air |
| --- | --- | --- |
| Mouse | Moves the aim circle, at 0.0016 radians per pixel. Left and right steer the nose wheel toward it, easing off ahead of time as the nose swings onto it so it doesn't swing past. While `A`/`D` or the touch stick steer, the aim follows the nose, so it neither fights the turn nor swings back to the old heading when you let go. Pulling the mouse back raises the aim and lifts the nose for take-off. | Moves the aim circle: left and right turn, back climbs, forward dives. The autopilot banks toward the circle and pulls to hold the circle's height, then rolls the wings level as the airplane comes onto its heading. |
| `W` / `S` | Raise or lower the throttle. It holds its setting when released. On the ground, holding `S` cuts the throttle to idle at once and puts the wheel brakes on, from nothing to full over 0.4 s, and letting go of it coasts. With `A` or `D` held too, only that side's main wheel brakes and the nose wheel lets go, so it pivots round the braked wheel: below a walk the engine keeps just the power to swing it round, as a pilot would, easing toward 0.6 rad/s of turn (a quarter turn in about 3.5 s on pavement, longer on grass; the heavy C-130 takes longer, and on grass hardly turns) and braking the other main wheel too if it turns faster or rolls faster than 2 m/s (a jet's engine is slow to spool down). | Raise or lower the throttle. It holds its setting when released. |
| `A` / `D` | Steer the nose wheel and work the rudder together, as with the pedals. The nose wheel does the steering at taxi speeds; as the speed builds on the take-off roll the rudder bites and takes over. | Rudder: yaw the nose left or right into a skid. The aim circle follows where the airplane is actually going, so it keeps the new heading and settles calmly when you let go. |
| `↓` / `↑` | Raise or lower the nose, like pulling back or pushing forward on a yoke, overriding the mouse. | Same |
| `Space` | Full wheel brakes at once (the touch **Brake** button). Before, this was the only way to brake: `S` stopped at idle. | — |
| `V` | Chase view or cockpit view. Both look along the aim. | Same |

### Taxiing by touch

This is by mouse aim. Flown Pro or Arcade on touch, the throttle lever holds the power and brakes below idle instead ([flight controls](59-flight-controls.md#on-touch)).

On a touch screen the stick can't hold a throttle setting the way a key held for a moment does, so on the ground it asks for a speed instead. This holds for every airplane with an engine on its wheels or floats (not the hang glider or the helicopters), while it's slower than 16 m/s:

| Stick | What happens |
| --- | --- |
| Pushed forward | Taxis at up to 8 m/s, as far as it's pushed. The game sets the throttle from the airplane's thrust and weight to get there and stay there, and brakes if it's going too fast, as down a slope. |
| Pushed to the side | Steers as far as it's pushed, and the speed it asks for eases toward a walking pace, 3 m/s, as far as it's pushed aside: all the way to the side alone, it creeps off from a stop and turns right around; forward and to the side, it slows for the turn. |
| Let go, or pulled back (more back than to the side) | Throttle to idle and brakes on, down to a stop, and it holds there. |
| Held all the way forward for 1 s | **Take-off power**: the throttle goes to full and stays full, whether you keep holding the stick or not, until you're in the air or pull the stick back. |

Faster than 16 m/s, on a landing roll say, the throttle works as it does in the air: the stick raises or lowers it and it holds where it's left. Pulled back past idle it brakes, as `S` does, and back and to the side brakes that side's main wheel alone. **Brake** stops you at once. Below 16 m/s the hold takes over again and brings you to a stop.

Before this, the stick raised the throttle by half its range a second and left it there, and the F-16's engine takes a couple of seconds to follow, so a light push overshot taxi speed and a car-like tap did nothing.

The HUD draws the aim circle and a small cross where the nose points. In both modes it shows airspeed in knots (**85 kt**, as a pilot reads it and as the flap and never-exceed limits below are given), altitude above sea level in feet, vertical speed in feet per minute, throttle, and a stall warning.

<a id="stall-warning"></a>The stall warning (the **⚠ Stall!** prompt, and the nose cross turning from green to red) comes on with the stall and stays on for at least half a second after the wing last stalled (`stallRules.hold`), so the HUD doesn't strobe. Held fully back at the stall edge, the nose bobs in and out of the stall about 13 times a second by design (full back trims 2° past the stall, the break drops it 3°), and the prompt and the colour used to flash with it.

## Model

- **Rigid body.** This is the same 3D rigid body the cars use. Three landing-gear wheels use the car suspension and tire model. The nose wheel steers. At full pedal the main wheels brake with 0.6 of the weight between them and the nose wheel with 0.4, each only with the grip its steering leaves, so the nose wheel's braking never costs steering: braking hard pitches the weight onto the nose wheel, so its share is what stops it. From 25 m/s that stops the Cessna in about 42 m, the Iskra in about 37 m, the F-16 and C-130 in about 38 m and the gyrocopter in about 33 m. Before 2026-12-11 the nose wheel braked with 0.15 (55, 47 and 48 m), and before that only the main wheels braked, with 0.45 of the weight, and each took about 68 m. **Differential braking:** braking with the steering held to one side brakes that side's main wheel more and the other side's less, in proportion: full to one side brakes that wheel alone, and the nose wheel lets go. Rolling at 4 m/s with full left steering, the Cessna turns about 120° in 2 s on the left brake, against 83° on the nose wheel alone.
- **Steering on the ground never tips it over, and turns it round at a walking pace.** Each wheeled aircraft's gear sets how hard it can corner before it rolls over: the distance from its center of gravity out to the line between the nose wheel and a main wheel, over the center of gravity's height. That's about 0.45 g for the F-16, whose main wheels sit close together under a tall fuselage, 0.65 g for the Cessna, 0.75 g for the C-130 and 1.15 g for the Iskra. The nose wheel castors up to 1.1 rad (63°) at a walking pace (to 2 m/s), easing to 0.6 rad (34°) by 5 m/s and less as the speed grows (half as far at 14 m/s). It castors past 34° only on firm ground, by the grip under it: all the way on dry pavement, not at all on grass or snow, where a sharply turned nose wheel plows instead of rolling (from a stop on grass, the extra castor had slowed a quarter turn from 4.1 s to 4.7 s in the Iskra and from 5.6 s to 8.3 s in the Cessna, and the Iskra taxiing off the grass at Richardson Bay swung so wide it clipped a parked F-16's wing). It never turns so far that the turn would need more than 77% of the tip limit, or swing the nose round faster than 1.1 rad/s: a small airplane's main wheels sit right under its center of gravity, so only the nose wheel can stop a spin, and faster pivots kept swinging for a second or more after the stick was reversed. As the rudder bites (its authority, growing with dynamic pressure to full at 1.2 times the stall speed), the nose wheel hands it that share of the tip limit, so on the take-off roll you steer with the rudder, as in a real airplane. Together they never ask for a faster turn than the tip limit, and on the ground the yaw settles toward their combined turn rather than damping out the nose wheel's. Past the limit, whatever swung it there, the tires scrub the extra turn off within about a twentieth of a second. Before, the nose wheel took the whole limit at any speed and the rudder got nothing, so on the take-off roll A and D barely turned it (9° in 3 s in the Cessna at 17 m/s, 2° in the F-16). So each turns around about a point near its gear at a walking pace, and at taxi and take-off speeds full steering makes a wide turn instead of rolling it over. Before the tip limit, full steering rolled the F-16 over from 7 m/s, the sleigh from 5 m/s, and with full rudder too, the gyrocopter from 12 m/s and the Cessna at 30 m/s. With half the tip limit, as it was at first, at 8 m/s the Cessna turned no tighter than 24 m and the F-16 32 m, and turning around took a wide loop.
- **Lift and drag.** Angle of attack is measured between the airflow and the wing. The lift coefficient rises linearly from the spec's zero-angle lift to its maximum, then falls past the stall. Lift acts at right angles to the airflow. Drag is parasitic drag plus induced drag. Sideslip produces a side force.
- **Thrust.** Thrust fades with forward airspeed, more slowly on jets. [Altitude](#altitude-and-iskra-performance) reduces available engine output and air density for powered airplanes.
- **Authority.** Every control and stability moment grows with dynamic pressure, up to 1.3 times its strength at 1.2 times the stall speed, so the controls are soft when slow and crisp at cruise.
- **Pitch.** The elevator and trim together (a pitch input from −1 to 1) set the angle of attack the tail trims the wing to. Neutral trims the wing to 45% of its maximum lift. Full back trims it 2° past the stall angle, so a held pull stalls the wing, unless that's more than the airframe is built to carry (*the g limit*, below). Full forward trims it 6° below the zero-lift angle. Pitch stability pulls the wing toward that angle at 14 rad/s² per radian, with damping on how fast the angle of attack changes (5, taken the short way round, so sliding tail-first across ±180° gives no kick) and on the pitch rate (1). So a neutral yoke holds an angle of attack, not an attitude. Bank, and the lift tilts with the wings, the airplane sinks, and the nose drops with it unless you pull. Slow down, and it sinks until it gathers speed again. Past the stall the nose drops, as if trimmed 3° lower plus half the angle past the stall.
- <a id="g-limit"></a>**The g limit.** In the air the elevator never trims the wing to more lift than the airframe is built to carry: 9 g for the F-16, 6.5 g for the Iskra, 3.8 g for the Cessna, the Super Cub and the Beaver, 3 g for the C-130 (Spooky and the Cal Fire tanker), 4 g for the hang glider and the sleigh, 3.5 g for the gyrocopter (`loadLimits` in `src/physics/plane.ts`). So a full pull at speed pulls the limit and no more; slower, the wing stalls first. Pushed, it never trims to more than 40% of that the other way (`negativeLoadShare`): about -3.6 g for the F-16, -2.6 g for the Iskra and -1.5 g for the Cessna. Before, nothing limited a push: full forward at speed pulled -2.7 g in the Cessna at 75 m/s, -4.6 g in the F-16 at 260 m/s and -5.3 g in the Iskra at 150 m/s. Pushing over from level flight the wing settles a little short of the limit (about -1.1 g in the Cessna, -2.1 g in the Iskra, -3.2 g in the F-16), held off by the pitch-rate damping. Rolled to 90° and pulled fully back, the nose sweeps round at about g × limit ÷ speed: the F-16 at about 22°/s at 150 m/s and 27°/s at 200 m/s, the Iskra at about 25°/s at 150 m/s, the C-130 at 12°/s at 130 m/s, the Cessna at 38°/s at 55 m/s. Before, nothing limited it: a C-130 pulled about 7 g at speed and out-turned the F-16, which managed 17–20°/s. The F-16's strakes and leading-edge flaps keep its wing lifting to a maximum lift coefficient of 1.9, at about 22° (it was 1.6, at 18°).
- **Pull response.** Above 70% of the commanded load limit, the Iskra and F-16 progressively increase elevator stiffness and reduce pitch-rate damping so the nose can follow a tight turn. At the limit, the Iskra adds 40% stiffness and removes pitch-rate damping. The F-16 adds 34% stiffness and retains 15% of pitch-rate damping. The 172, Super Cub and Beaver start at 85% of their limit, add up to 20% stiffness and retain at least half the pitch-rate damping. All keep angle-of-attack damping. See [Arcade control](59-flight-controls.md#pro-arcade-and-mouse-aim) for how the stick commands a pull.
- **Roll.** The ailerons set a roll rate the airframe settles toward: 1.2 rad/s at full deflection (2.0 for the Iskra, 0.7 for the C-130), 40% of that in a stall. Three more effects add to it, each set per airplane:
  - *Dihedral* rolls the wings away from a sideslip, so the rudder alone also banks the airplane.
  - *Spiral stability*: a banked wing slips toward its low side and the dihedral rolls it back. It is scaled by the turn rate and wing loading of a level turn at the current speed.
  - *Overbanking*: in a turn the outer wing flies faster than the inner one, and its extra lift rolls the bank steeper. It grows with the turn rate and with how hard the wing is lifting.
  
  Shallow banks therefore ease back toward level, and steep ones keep steepening. The bank where the two balance is a little shallower when slow (about 25° in the Cessna near 1.4 times its stall speed) and steeper when fast (about 45° at 50 m/s).
- **Yaw.** The rudder and the weathervane tendency work as before: full rudder asks for 0.7 rad/s, and the weathervane always pushes back, so a held rudder settles into a steady skid of about 16°. *Adverse yaw*: the down aileron's extra drag yaws the nose away from the roll, more the harder the wing is lifting. It is strongest slow. Roll into a turn without rudder and the nose first swings the wrong way and the slip ball rolls toward the turn.
- **Handling per airplane.** Adverse yaw, dihedral, overbanking and spiral stability (rad/s per unit, as in `PlaneSpec.handling`):

  | Aircraft | Adverse yaw | Dihedral | Overbank | Spiral |
  | --- | ---: | ---: | ---: | ---: |
  | Cessna 172 | 0.6 | 0.5 | 1.2 | 0.8 |
  | Piper Super Cub | 0.9 | 0.6 | 1.2 | 0.8 |
  | de Havilland Beaver | 0.6 | 0.5 | 1.2 | 0.8 |
  | C-130 Hercules | 0.3 | 0.6 | 1.0 | 0.8 |
  | Iskra | 0.15 | 0.3 | 0.8 | 0.6 |

- <a id="lift-off"></a>**Lift-off.** In Arcade a pull means "climb", and in mouse aim so does an aim above the horizon, on the wheels (or floats) as in the air (`Plane.liftOffPitch`). Once the airplane is fast enough that the wing can carry it without raising the nose past the 10° tail-strike limit (easing in over the last 1.5°, `liftOffRules`), the elevator asks for the angle that flies that climb, up to the limit, so a slight pull at flying speed takes it off the pavement in a few seconds. Slower, with the yoke centered (or the aim within 1° of level), or with the engine near idle (5% and below, easing in to 20%: a landing roll), the pull only sets the wing's angle, as Pro's always does. Before, the same slight pull that climbs in the air left the wing short of its weight on the ground, so at 1.25–1.35 times the stall speed the airplane stuck to the runway and then leapt off its end at 2–5 m/s, as soon as the ground fell away and the flight law took over. The F-16 needs about 1.4 times its stall speed for any of this: at 10° nose up its wing can't carry it slower.
- **Mouse-aim autopilot.** The aim is a world direction. The autopilot works out the climb or dive the aim asks for and the lift that flies it (pulling harder in a bank, by one over the cosine of the bank, up to 2), and sets the elevator for that angle of attack, never past 90% of the stall angle. It banks by how far the aim is to the side of the flight path, 2° of bank per degree, up to 45° (40° in the C-130, 60° in the Iskra), and rolls toward that bank the short way round: banked 170° to the right with the aim asking for 45° to the left, it rolls on 145° through the inverted rather than 215° back over the top, as it used to. It works the rudder to keep the slip ball centered, so adverse yaw never makes it wander. Empty airplanes after a bail-out fly on with the same autopilot.

See [Flying at the limit](72-flight-effects.md) for the normal g reading, vignette, buffet and wing vapor.

## Take-off, landing, and crashes

- Take off from anywhere you have room. When the wings lift the weight, the airplane leaves the ground. The Cessna lifts off at about 27 m/s and the Iskra at about 55 m/s.
- **Tail-strike protection.** On the ground and within 3 m of it, the elevator never trims the wing to an angle of attack that would raise the nose more than 10° above the horizon, so the nose stays at or below about 11° however hard you pull, in both modes and with the arrow keys.
- A **landing** happens when the gear touches down with a descent of at most 4 m/s, a bank of at most 15°, and only the wheels touching. After a landing, stopping at 0.5 m/s or less on either runway (Richardson Bay's 13/31 or Stinson Beach's 14/32) shows **Landing complete**. In the air, the HUD points to the nearest runway.
- A **crash** happens on any of these: touching down too hard or banked; touching the ground with a wing, the nose, or the tail while airborne; scraping them into the ground faster than 1.5 m/s while taxiing; hitting a building or tree faster than 3 m/s; or hitting the water faster than 20 m/s. Slower than that, the airplane floats for a moment and then sinks ([water](20-water.md)). The engine dies and you take 30 damage ([spec 08](08-player-and-carjacking.md)). The crash takes most of its speed and spin, and from then on it's a wreck: no thrust or lift, but still a body, so one that hit a tower high up falls to the ground at its foot, tumbles and scrapes to a stop, and a blast or a car can push it. Press **Delete** (Backspace) to reset it at its parking spot, or **E** to climb out of the wreck. To reset a wreck later, climb back in and press **Delete**.
- **Bailing out.** In the moving F-16 and Iskra, **E** twice [ejects with an automatic parachute](72-flight-effects.md#ejection-sequence). In other aircraft in the air, **E** twice jumps out beside the cockpit (out the back of the C-130 with its ramp down) into free fall, carried along at the airplane's speed, and the prompt reads **E twice · Bail out**. You fall free, up to 120 mph, however low you jump; **E** again opens the parachute, as in [spec 27](27-cargo-plane.md). The empty airplane flies on, wings level, on its heading. If it comes down without crashing, its engine stops and its brakes go on. A crashed airplane can't be bailed out of; E climbs out of the wreck.
- Flying more than 2 km beyond the map edge shows a turn-back warning. At 3 km beyond, it counts as a crash.

### The HUD in the air

On the ground, the objective panel shows the take-off hints for the aircraft (`Drag up to take off · W throttle`, `Raise the collective to lift off · W`, `Run off the launch · hold W`) and points to the runway. Once you're in the air, the objective you'd have on the ground (the story's, Mesozoic Mountain's, a rescue's or an activity's) takes the panel back, with its directions, beacon and minimap star, so flying to the next place in the story works like driving there. With nothing to point to (exploring after the story), the panel keeps the flying hints (`Fly anywhere · land on a runway`) and the runway. A flying job, a flight challenge or Glow Watch shows its objective from the runway on. On a touch screen, the hints name the stick and buttons in place of keys: `Drag up to take off · stick forward for power`, `Brake to a stop · hold Brake`, `Landed! · stick back to stop · Use to unclip`, and a crash's `Press Delete` reads `Reset in ⋯` ([touch prompts](30-touch-controls.md#prompts)).

**The throttle gauge.** Flying with the keys (no touch lever on screen), the flight panel shows the power beside the speed: a bar that fills as it rises, over a large reading, the throttle's percentage, **IDLE** at none, and **BRK** in red while the wheel brakes are on, on the ground. In a helicopter it's the collective, labeled so. On touch the lever shows it instead (specs/59-flight-controls.md#steps), and flying by mouse aim on touch, where there's no lever, the gauge shows. It isn't shown for a hang glider or a canopy, which have no engine, and it goes as soon as you're out of the aircraft: never on foot, as a superhero, or in anything that doesn't fly. (Before 2026-12-12 it stayed on at its last reading.) The details line under the speed doesn't repeat the power while the gauge or the lever shows it (a passenger, who has neither, still reads it there). On a phone held upright the line stays on one line and clear of the status panel.

### The compass

In any aircraft a strip under the directions' sign shows your heading: the way the nose points, in three figures (**060**) in the middle, with 100° round it sliding past as you turn. It's marked every 10° and named every 30° as on a real one (**12** is 120°), with **N**, **E**, **S** and **W**. North is the map's.

- A **yellow diamond** is the way to where you're going.
- **Green brackets** are headings you've been asked to fly, as by Danger Close's crew (specs/63-fire-season.md#danger-close): turn until one's in the middle, and roll out. Within 3° the heading's box turns green.
- Anything out of view is an arrow at the edge on the shorter way round.

On an iPad held upright, the directions and compass sit below the mission panel, even when the objective wraps to three lines. With no directions, the compass sits directly below the panel.

A job with a line to fly along also draws it on both maps in green, dashed on for 2 km past each end. The minimap turns with your nose, so you're lined up when the dashes run straight up through your arrow.

## Retractable gear

The Iskra, the F-16 and the C-130 raise and lower their landing gear with **G**, as the real ones do. The Cessna 172, the Super Cub's and Beaver's floats and the helicopter's skids are fixed.

| Aircraft | Gear | Seconds up or down |
| --- | --- | --- |
| TS-11 Iskra | Retracts | 5 |
| F-16 Fighting Falcon | Retracts | 4 |
| C-130 Hercules | Retracts | 8 |
| Cessna 172, Piper Super Cub, de Havilland Beaver, MD 500 | Fixed | — |

- **G** starts the gear moving up or down, and pressing it again while the gear is moving turns it around. The gear takes its full time from one end to the other. You see the legs fold into the airplane, and hear the motor whine and the gear thunk into place at the end. Turned around mid-swing, the first whine fades out at once and a new one starts for the way back.
- **On the ground the gear stays down.** A switch on the gear legs senses the airplane's weight, so **G** shows **Gear stays down on the ground**. In a fixed-gear aircraft **G** shows **Fixed gear**.
- **Drag.** Hanging out in the airflow, the gear adds 70% to an airplane's parasitic drag with its gear up (`gearRules.down`): real legs, wheels and open doors add about half to four-fifths. Part-way, it adds in proportion. With it up, each flies exactly as before (its `dragZero` is tuned gear down, and raised gear cuts 20% of that), so top speeds are unchanged. Gear down used to add only 25% to the gear-up drag; leaving it out now costs clearly more on the climb-out. ([flight controls](59-flight-controls.md#steps), step 2)
- **Wheels only carry the airplane down and locked.** While the gear is up or moving, the wheels don't touch anything. Touching the ground then is a **belly landing**, a crash with the reason **Belly-landed with the gear up**.
- **Gear warning.** In the air with the gear not down, either below 60 m above the ground and sinking faster than 1 m/s, or with the flaps at their landing notch (the last), the HUD flashes **Gear up! · G**, a buzzer sounds and a voice says "gear up" twice ([cockpit warnings](#cockpit-warnings)).
- The HUD's flight panel reads **Gear down**, **Gear up**, or **Gear moving** in airplanes with retractable gear.
- The gear is down whenever an airplane is parked, reset with **Delete**, or towed back. A bail-out leaves the gear as it was.
- **Touch screens:** The **Gear** button stays beside ⋯ in airplanes with retractable gear.
- **Multiplayer:** other players see your gear up, down or moving.

## Flaps

The airplanes with flaps lower them a notch at a time with **F** ([flight controls](59-flight-controls.md#bindings)). Each press lowers them one notch; at the last, the next press brings them all the way up. They move at their own pace, so going from up to full takes the whole travel time, and turning them around mid-way just sets them off toward the new notch.

| Aircraft | Notches | Full travel | Stall speed, flaps up → full | Flap limit speed (VFE) |
| --- | --- | --- | --- | --- |
| Cessna 172 | up, 10°, 20°, 30° | 7 s, electric | 48 → 40 kt | 110 kt at 10°, 85 kt at 20° and 30° |
| Piper Super Cub | up, half, full | 3 s, by hand | 40 → 36 kt | 65 kt |
| de Havilland Beaver | cruise, climb, take-off, landing | 6 s, hand pump | 55 → 46 kt | 95, 87 and 78 kt |
| C-130 (Spooky and the tanker) | up, 50%, 100% | 12 s, hydraulic | 91 → 76 kt | 170 kt at 50%, 150 kt at 100% |
| TS-11 Iskra | up, take-off, landing | 5 s | 88 → 75 kt | 160 kt at take-off, 130 kt at landing |
| F-16 Fighting Falcon | up, 10°, 20° (flaperons) | 2 s | 117 → 109 kt | 300 kt at 10°, 240 kt at 20° |

The notches and limit speeds are approximations, from the real airplanes where we know them. The hang glider, gyrocopter, sleigh and helicopters have no flaps: **F** there shows **No flaps**.

- **Lift early, drag late.** A flap deflected a share *f* of the way adds `lift × (1 − (1 − f)²)` to the wing's most lift and `drag × f²` to its parasitic drag (`flapGain`). So the first notch is mostly lift and the last mostly drag, as on a real wing: the Cessna's stall speed falls to 43 kt at 10° (its book says 43 KCAS) and 40 kt at 30°, while 30° adds nine times the drag of 10°. Measured: at idle and 58 kt the Cessna glides 9.0:1 clean, 8.8:1 at 10° and 6.8:1 at 30°, and with 10° and the yoke at 0.6 it lifts off after about 185 m instead of 235 m.
- **The wing stalls a little sooner.** Flaps add a little more lift at every angle than they add at the stall (`flapRules.zeroShare`, 1.15 times as much), so a flapped wing stalls 1–2° lower, and the nose sits lower on the approach.
- **Ballooning and trim.** The yoke trims the wing to an angle of attack across the flapped wing's range, so full back still stalls it. Lowering flaps at a held yoke adds lift at once: it balloons and slows, and you trim it down.
- **What reads the stall speed.** The HUD and the tests read the stall speed for the flaps as they are (`flapStallSpeed`). The controls' authority, the floats' and the reindeer's numbers keep the clean wing's stall speed, so flaps don't change how the controls feel.
- **The HUD** reads **Flaps up**, **Flaps 20°**, **Flaps take-off** and so on, and **Flaps → 20°** while they move. **F** shows **Flaps 20°** as they set off. The key hints add **F flaps**.
- **Touch screens:** The **Flaps** button stays beside ⋯ in airplanes with flaps.
- **Parked, reset or towed**, the flaps are up and mended. A bail-out leaves them as they were.
- **You see them move.** Each flapped airplane has a panel under each wing's trailing edge, inboard of the ailerons, that turns down about its hinge as the flaps lower: 30° on the Cessna, 40° on the Cub and Beaver, 35° on the C-130, 45° on the Iskra, 20° on the F-16's flaperons. The Cessna's and C-130's are Fowler flaps, which also run back on their tracks (0.3 m and 0.9 m at full). Stowed, a panel tucks just under the wing, 1.5 cm clear of it, so it never flickers against it. The high wings' flaps show from the cockpit too. The model gallery takes `&flaps=0–1`.
- **Too fast with them down.** Each notch has its limit speed (the table's VFE). Once the flaps have left a notch, the next one's limit holds. Faster than the limit, the HUD shows **⚠ Too fast for flaps · 85 kt** (the limit) and a soft caution beeps every second. More than **20 kt** past it for **8 s**, the time to raise them, the flaps **jam** where they are (while they're on their way up the 8 s stop counting, and dropping back within 20 kt starts them over): the HUD's flight panel reads **Flaps jammed**, **F** shows **Flaps jammed**, and you land with what you have (they still give their lift and drag). Reset, park or tow the airplane to mend them.
- **Sound.** Electric flaps (the Cessna, the Iskra and the F-16) whine as they travel, quieter than the gear, and the C-130's hydraulics hum lower. The Cub's lever and the Beaver's hand pump make no motor sound. Sent somewhere else mid-travel, the first whine fades out at once.
- **Multiplayer:** other players see your flaps move (`fl` in the ride pose, sent while they're down at all, 0–1).

## Cockpit warnings

What each aircraft says or sounds when something's wrong, in the cockpit only (other players don't hear it). The light airplanes, with no warning voice, sound as real ones do: the **Cessna 172, Super Cub, Beaver and gyrocopter**. Every other airplane (the **Iskra, F-16, C-130, AC-130 and Cal Fire tanker**) speaks its warnings. Helicopters, the hang glider and the sleigh have none.

| Warning | When | Light airplanes | The others |
| --- | --- | --- | --- |
| **Stall** | The HUD's stall warning is on ([stall warning](#stall-warning)). The gyrocopter's rotor never stalls: its warning sounds flying past the rotor's best angle, where it only sinks and drags more (**⚠ Too slow!**). | The **stall horn**: a reedy wail, on for as long as the warning is | **"Stall, stall"**, again for as long as it lasts |
| **Overspeed** | Faster than the airplane's never-exceed speed (its VNE, below), and the HUD shows **⚠ Overspeed · 163 kt** (the limit) | A rapid clacker | **"Overspeed"**, again for as long as it lasts |
| **Gear up** | [Gear warning](#retractable-gear): retractable gear not down, low and sinking or with landing flaps. Only the Iskra, F-16 and C-130s have retractable gear | (none has retractable gear) | A buzzer, then **"Gear up, gear up"**, again every few seconds |
| **Flaps** | Too fast for the flaps ([flaps](#flaps)) | **"Flap overspeed"**, the recorded call, every few seconds (in place of the old beep) | the same |
| **Pull up** | In the air, the flight path drawn straight ahead at the airplane's velocity meets the terrain or the water (within 3 m) within its look-ahead: 4 s at 100 m/s and slower, rising to 8 s at 200 m/s. Not with the gear down and flaps out and descending at 8° or less, as on an approach; not below 10 m/s | — | **"Terrain, terrain, pull up, pull up"**, and the HUD's **⚠ Pull up!** |

- **One voice at a time.** A call plays through before the next starts. When several are on, the most urgent goes first: pull up, stall, gear up, overspeed, then flaps. The stall horn and clacker are tones, and sound alongside a voice.
- **Never-exceed speeds**, knots indicated: Cessna 172 163, Super Cub 133, Beaver 157, gyrocopter 100, Iskra 405, F-16 800. The C-130 variants use an in-game warning threshold of **550 KTAS**. The call stays silent in low-level cruise at 270 kt and sounds above 550 kt true even when indicated airspeed is lower.
- **The recordings** are the user's (`callout-*` in `public/audio/`, [credits](../public/ASSET_CREDITS.md)): the stall call one cycle of the two in its recording, the gear-up call trimmed to the words.

## Propellers at idle

A propeller turning at idle drags: windmilling in the airflow, it takes energy out instead of putting it in. A propeller airplane's parasitic drag grows by `idleDrag × (1 − engine)` as its engine spools down (the engine, not the throttle: it follows the throttle with a lag). At full power there's none, so climbs and top speeds are unchanged.

| Aircraft | Idle drag | Best glide at idle, flaps and gear up |
| --- | --- | --- |
| Cessna 172 | 0.030 | about 9:1 (12.5:1 before) |
| Piper Super Cub, de Havilland Beaver | 0.025, 0.030 | about 8:1 each on their floats |
| C-130 | 0.085 | about 7:1: four big turboprops at flight idle, which is why it comes down so steeply |

A jet at settled idle has zero net thrust in the game and no propeller drag. It still produces thrust while spooling down. The gyrocopter's small pusher is left out (its rotor's drag dwarfs it), as are the hang glider and the sleigh.

## Seaplanes

Two floatplanes wait at the **seaplane base**, a wooden dock out into Richardson Bay's channel near Seaplane Adventures on Redwood Highway (the real hangar's water is under the airfield's fill, so the dock goes where the channel comes closest, beside a road). The **Piper Super Cub** is a yellow two-seater, pilot and passenger one behind the other. The **de Havilland Beaver** is a white-and-red bush plane with a big radial engine, seating six. Both sit on two floats with water rudders, and land and take off only on the water.

- **The base.** The game finds it when the map loads: the nearest water to the hangar at least 1.5 m deep, with a shore 14–60 m away and a road within 80 m. The dock runs out from the shore, turned up to 45° toward the longest stretch of open water so the moored airplanes point down at least 300 m of water. It's 2.4 m wide, 45 cm above the water, on pilings, and you can walk and drive on it. At its end it forks into two 12 m fingers, each turned 30° off the dock's line. The Beaver is moored on the outside of one finger and the Cub on the outside of the other, each with its door beside the deck, its nose along its finger, and 40 m of open water ahead. Their wings reach in over the fingers without overlapping, and since the fingers spread apart, each airplane can taxi straight out without its wings touching the other's. A car waits on the shore, and **Manzanita Seaplane Base** is a fast-travel place.
- **Getting in and out.** Walk along the dock to the door, or swim up to it. At the dock you climb out onto the deck; away from it you climb out into the water and swim.
- **Floats.** Each float is sampled at 8 points along its keel. Buoyancy grows with how deep each sits (60% of the float's box displaces water), with heave damping, so the airplanes float level with their floats about a third under (the Cub draws 24 cm, the Beaver 33 cm). The keels resist sliding sideways, but never by more than would stop the slide in one step, so a hard knock sideways dies away rather than flinging the airplane off.
- **Water resistance.** It is a share of the weight the water carries: 3% when slow, rising to 18% at the hump (40% of the stall speed), then easing to 6% as the floats plane on their steps. On the step the water's support gathers under the center of gravity, so the elevator can raise the nose; if the nose drops 2° the bows dig in and the support spreads forward again, lifting it. A keel resists sliding sideways.
- **Water rudders.** `A` and `D` turn the airplane at taxi speeds, up to 0.6 rad/s, fading out between 8 and 16 m/s, where the air rudder takes over.
- **Take-off.** Full power with the aim raised: the Cub runs onto the step and lifts off at about 27 m/s within 450 m, the Beaver within 800 m.
- **Landing on water** follows the runway rules (at most 4 m/s down, 15° of bank, and nothing but the floats touching), plus two of its own: touching down faster than 1.9 times the stall speed, or more than 5° nose down, crashes. A wingtip, the nose or the tail in the water faster than 8 m/s cartwheels it. Floatplanes don't crash for touching the water fast the way wheeled airplanes do. Stopped on the water after a landing shows **Landing complete**. There are no brakes on the water: throttle back and the water slows you.
- **On land** the floats slide on their keels and hold still when stopped.
- **A second base** at [Phoenix Landing](40-watercraft.md#phoenix-landing) on Phoenix Inlet, beside Phoenix Landing Marina's dock, laid out the same way, with a Beaver and a Super Cub of its own and a road down to it. **Phoenix Landing Seaplane Base** is a fast-travel place of its own, under Airfields, arriving on its dock.
- In the air the HUD points to the nearer seaplane base, and the objectives say "land on the water".
- **Sound.** The Cub plays the Cessna's piston recordings a little faster and lighter. The Beaver's nine-cylinder radial runs slower and deeper, with a three-bladed propeller, and taxis on a recorded radial of its own. Both start up and shut down like the Cessna, the Beaver deeper ([sound](10-sound.md#your-vehicle)).

## The helicopter

An **MD 500** helicopter, dark blue with gold stripes, waits on the apron of each airfield (Richardson Bay and Stinson Beach), its five-bladed rotor clear of the airplanes' wings. Another sits on the ball field at **Tam Valley Elementary**, the mapped pitch nearest the school: out in the outfield, facing the school, its whole rotor disc over the field, on level ground and clear of the backstop, the bleachers, trees and every parked vehicle. It seats five: two in front, three behind.

**Aircraft around town.** More stand ready away from the airfields, each on open, level ground near its place: off the roads, out of the trees, clear of buildings, park equipment, the flight challenges' landing targets, and every other parked vehicle's reach by 2 m. Each faces its place, except as noted.

| Place | Near | Aircraft |
| --- | --- | --- |
| Mayor's Lookout | 37.91369, −122.54304 | A hang glider at the top of its own cleared launch ([flight challenges](43-flight-challenges.md#more-launches)), nose down the slope |
| Boyle Park | 37.90520, −122.53819 | An MD 500 |
| The community center by Bayfront Park | 37.89878, −122.52788 | An MD 500, a gyrocopter and an Apache |
| Fort Baker | 37.83706, −122.47966 | An MD 500, a gyrocopter and an Apache |
| Old Mill Elementary's schoolyard | 37.90614, −122.55253 | An MD 500, tucked in |
| Hawk Hill | 37.88359, −122.53015 | An MD 500, the hill's ride instead of a car, on the nearest level ground below the rounded summit |
| Redwood High School | 37.93810, −122.52420 | An MD 500, on the open ground south of the school's grove, as near 37.93731, −122.52420 as there's room, facing the school |
| Corte Madera Town Park | 37.92698, −122.52454 | A gyrocopter at the north end of the east field, as near 37.92783, −122.52295 as there's room, facing along the longest takeoff lane open from there (about 180 m, a little east of south) |
| Duxbury Point Light | Its pad (-16625, -2440) | A gyrocopter and an Apache, within 250 m, on the bluff, clear of the tower and the keeper's cottage by 2 m beyond their reach, the Apache out on the grass beyond the pad, halfway between Lighthouse Road and the cliff's edge (as near as there's room to 14 m seaward of the pad's middle and 40 m across, on the road's side), facing the tower |

Each gyrocopter faces along a lane at least 120 m long, as wide as its rotor, that is level, open and clear for its takeoff run: the first such heading round from north, or for Corte Madera's, the longest out to 300 m.

You fly the MD 500 as a helicopter: the collective lifts it and the cyclic tilts it to go. Flown Pro or Arcade (Settings, **Helicopters**), the mouse yoke or the touch stick is the cyclic and A/D the pedals ([flight controls](59-flight-controls.md#helicopters-pro-and-arcade)). Flown by mouse aim, as below, a flight computer keeps it upright and turns it to face the aim, and a hover autopilot can bring it to a stop.

| Input | What it does |
| --- | --- |
| Mouse left and right | Turn: the helicopter swings to face the aim, at up to 1.2 rad/s. |
| Mouse up and down (the look) | The cyclic. Look down toward the ground and the nose pitches down: the rotor's thrust tips forward and it flies forward. Look up and the nose pitches back: it slows, then flies backward. Within 2° of level the cyclic is centered; 25° past that is the full tilt, 20° nose down or 15° nose up. Pulled back while flying forward faster than 5 m/s, the full tilt grows to 35° nose up at 20 m/s and beyond, to flare to a stop; pushed forward while flying tail-first as fast, it grows to 35° nose down. Mouse back looks up with the yoke style on, as a real cyclic pulls the nose up. |
| `W` / `S` | Raise or lower the collective, from 0 to 100% in 2.5 s. It holds its setting when released. |
| `A` / `D` | In a hover, sidestep left or right at 8 m/s. Flying forward they're the pedals: from 10 m/s they blend over, and from 20 m/s they swing the nose left or right as the mouse does, at up to 0.8 rad/s and no faster than its path can follow at a 40° bank (about 12° a second at 40 m/s), so it banks into the turn and doesn't slide. |
| `Space` (held) | Hover: the autopilot brings it to a stop, whatever the look, and holds its height, setting the collective to match, so it keeps hovering when you let go. |
| `↓` / `↑` | Full nose up or down, like the airplanes' yoke keys, overriding the look. |

- **The rotor** spools up over 6 s once you're aboard (the HUD says "Rotor spooling up…") and runs down over 12 s after you get out. Its thrust grows with the square of its speed.
- **The collective** sets the rotor's thrust. At sea level and full rotor speed, maximum thrust is 1.7 times the weight and hover takes about 59% collective. Air flowing through the rotor resists climbing and sinking. With the helicopter level, full collective gives about 8 m/s of climb and zero gives about 11 m/s of sink. [Higher up](#altitude-for-rotorcraft-and-the-hang-glider), hover needs more collective.
- **The cyclic** tilts the rotor with the nose, so the thrust splits between holding the helicopter up and pushing it along. Pitched down at a hover setting it gains speed and loses height; raise the collective to hold the height. Level flight at full tilt, about 68 m/s (150 mph), takes about 80%. Forward speed through a rotor pitched down costs some thrust (0.12 m/s² per m/s of air through it). Air rushing up through a rotor pitched back adds far more (0.6 m/s² per m/s): that's the flare. Drag on the airframe, and on the rotor disc when falling, limits its speed. Its drag area is 1.4 m² head-on, 10 m² tail-first and 12 m² broadside, so it sheds a slide or a backward drift quickly, and flies backward at no more than about 22 m/s.
- **Holding still.** With the cyclic centered and slower than 6 m/s, it eases out its drift by itself, tilting up to 6°, so it settles into a hover. Faster than that a centered cyclic keeps the nose level and it coasts.
- **Stopping at speed.** At 150 mph, drop the collective and look all the way up: the nose comes up 35° and the flare holds its height while it slows hard, below 38 m/s within 4 s. With the collective up it slows as fast and climbs, more than 35 m in those 4 s.
- **Turning.** The pedals swing it to face the aim. At speed it banks into turns as an airplane does, and it never slides sideways unless you sidestep: against a slide the cyclic banks up to 40°, braking it at up to 8 m/s² on top of the broadside drag. Turned around at 150 mph, the old speed mostly goes as the nose swings round (below 35 m/s within 4 s), and nose down it's flying off the new way within about 9 s.
- **Landing.** Lower the collective. Near the ground the descent eases off by itself to 0.4 m/s plus 0.45 m/s per meter of height, so it settles softly onto its skids, and within 5 m of the ground the cyclic tilts at most 4° plus 3° per meter of height, to keep the blades clear. The landing rules are the airplanes' (at most 4 m/s down, 15° of bank, only the skids touching), and it can land anywhere. Stopped after a landing shows **Landing complete**. A rotor blade, the nose or the tail touching the ground in the air is a **Rotor strike**.
- **Bailing out** works as from an airplane. The hover autopilot takes over the empty helicopter: it stops where it is, holds its heading and settles gently to the ground, and then the rotor runs down.
- On the ground with less collective than a hover takes, it rests on its skids, which slide and hold still like floats.
- The HUD shows the collective in place of the throttle.
- On touch screens, Space's button reads **Hover**.

## Lights

Every aircraft carries position lights, as real ones do: **red** on the left wingtip, **green** on the right, and **white** on the tail. A **red anti-collision beacon** on top of the fin (the C-130 has a second under its belly) flashes once a second, and **white strobes** beside the tip lights double-flash every 1.2 s.

- The runways' own lights, the PAPIs and the fields' beacons are [airfield lights](61-airfield-lights.md).
- The position lights and beacon are on whenever someone is at the controls or the engine is running (an empty airplane flying on after a bail-out keeps them). A parked, empty aircraft is dark. The strobes flash only in the air.
- The lenses glow in their own color by day and night. At night each lit light also gets a soft halo that keeps about the same size on screen far away (0.003 × the distance, between 0.12 m and 9 m), so airplanes show as moving lights from across town. A strobe's flash shows by day too.
- The pattern and sightseeing airplanes always show their lights and strobes. So do other players' aircraft in [multiplayer](31-multiplayer.md), strobing once they're off the ground.
- Each aircraft flashes out of step with the others.

## Acceptance checks

These checks are unit tests in `tests/unit/flight.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Tail-strike protection | With the aim 40° up, or with full throttle and the yoke held fully back, the Iskra takes off within 850 m without its nose passing 12.5° while within 2 m of the ground, and climbs past 20 m without a strike. |
| Rests on its gear | Both aircraft settle on three wheels, level, with their weight on the mains. |
| Steering never tips it over | Each wheeled aircraft (the Cessna, the C-130, the Iskra, the F-16, the gyrocopter and the sleigh), held at speeds from 3 m/s up to 45 m/s or 70% of its stall speed, whichever is lower, with full nose wheel steering, full rudder and the nose held down for 6 s, never crashes or banks more than 5°, and each main wheel keeps at least 15% of its share of the weight. At 3 m/s, full steering still turns each tightly, at least this far in 6 s: 290° the Cessna, 140° the F-16 and 50° the C-130, as before; 215° the Iskra (the A-37B turned 250°: the Iskra's nose wheel stands 4.2 m ahead of its mains, the A-37B's 2.4 m); the gyrocopter 280° and the sleigh 230°, a little wider than before (330° and 280°, when the sleigh's inside wheel kept only a third of its weight). |
| Turning on grass (`flight.test.ts`) | From a stop on grass with A or D held and a little power (Cessna 0.3, Iskra 0.35, F-16 0.15), each turns a quarter round within 6 s, 5.4 s and 5.5 s (the A-37B, on its shorter wheelbase, within 4.4 s), its nose wheel never past 0.6 rad. |
| Take-off roll | With full throttle and the aim raised 10°, the Cessna leaves the ground between 22 and 30 m/s within 600 m. The Iskra leaves between 42 and 56 m/s within 850 m. Below those speeds, nose-up input does not lift the airplane. |
| Lift-off (`flight-controls.test.ts`) | Held at 1.35 times the stall speed on the pavement, the Cessna, the Iskra and the C-130 (the F-16 at 1.45) lift off within 3.5 s of a 10% pull in Arcade, or of the aim raised 3° in mouse aim, without sinking back, climbing faster than 5 m/s in the first second or passing 12.5° nose up. With the yoke centered, the engine idle or at 80% of the stall speed, the same pull is the yoke law's. In the browser (e2e, `59-flight-controls.spec.ts`), rolling at 1.3 times its stall speed, the Cessna is over a meter up and still over Richardson Bay's runway 4.5 s after the mouse comes a seventh of the way back. |
| Yoke-style pitch and gentler aim | In mouse aim, moving the mouse down raises the aim. Each pixel moves the aim 0.0016 rad. `↓` pitches the nose up. |
| Elevator trims the angle of attack | Trimmed for level flight at 50 m/s, the Cessna holds its height within 40 m for 30 s with no input. Each airplane's pitch input for an angle of attack (`pitchFor`) undoes `pitchTarget`. Full back from cruise stalls the Cessna within 8 s. |
| Stall warning holds (`flight.test.ts`, e2e) | Trimmed at 50 m/s and held fully back for 15 s, the Cessna toggles in and out of the stall more than 20 times, the warning less than a quarter as often, each time on for at least 0.5 s, on whenever stalled, never more than 0.5 s after the last stalled step, and off once flown out of it. In the browser, the F-16 slowed to 80 m/s at idle and held fully back shows **⚠ Stall!** without a break for 3 s while the wing leaves the stall now and then. |
| Negative g limit (`flight.test.ts`) | Trimmed level and pushed fully forward for 2.5 s, the Cessna at 75 m/s, the F-16 at 260 m/s and the Iskra at 150 m/s never pull past 1.08 times their negative limit, and reach at least 65% of it. |
| Mouse aim rolls the short way (`flight.test.ts`) | Banked 170° either way with the aim 30° to the other side, the autopilot rolls on through the inverted; banked 20°, it rolls toward the aim's side as before. |
| Back-pressure in a bank | The Cessna, trimmed level at 50 m/s and banked 30° with the yoke neutral, loses more than 25 m in 12 s. Pulling just enough to hold height, it stays within 10 m. |
| F-16 full pull (`flight-controls.test.ts`) | In the same level start at 800 m as the Iskra, at 225 and 260 m/s (about 420 and 486 kt indicated), reach 9.0 ± 0.1 g within two seconds in both modes on dry power. Keep the stall margin in Arcade when slow, and cap the vignette at 60%. |
| Light airplane full pull (`flight-controls.test.ts`) | At 800 m, 172 at 56 m/s, Cub at 45.5 m/s and Beaver at 64 m/s, full power, wings level, aim for 2.1–2.8 g peak in Arcade and 3.3–3.7 g in Pro in the first two seconds. Preserve gentle controls, the 3.8 g limit and power-on stalls in Pro. Both Hercules variants keep their current response. |
| Iskra pull at speed (`flight-controls.test.ts`) | From level flight at 150 or 190 m/s at 800 m, gear up, full power and full back, the measured load should reach 6.5 g within 2 s in Pro and Arcade (±0.1 g). At 90 m/s lift still limits the pull and Arcade still avoids a stall. |
| A full pull in a 90° bank (`flight.test.ts`) | Trimmed level and rolled to 90°, the yoke pulled fully back from the trim: the Cessna at 55 m/s, Iskra at 150, F-16 at 200, C-130 at 130 and Beaver at 60 pull 85–108% of their g limit and turn at 75% or more of g × limit ÷ speed. The F-16 at 200 m/s turns faster than 23°/s, at least 1.8 times the C-130's rate; half the yoke turns it faster than 14°/s; at 150 m/s a full pull turns it faster than 19°/s. Full back is full back at any trim. |
| Bank stability | The Cessna at 50 m/s, held level by pitch alone with the ailerons neutral: released at 20° the bank eases to 10–20° after 12 s; released at 60° it steepens past 65°. |
| Adverse yaw | From level flight at 35 m/s, a second of full right aileron with no rudder slips the Cessna more than 6° with the nose left of the flight path; the Iskra at 110 m/s slips less than 3°. Holding full rudder into the roll (D with right aileron), the Cessna slips less than half as much. |
| Yoke in the game | Moving the mouse right rolls right and stays deflected; back raises the nose (forward with the yoke style off). 350 px is full deflection. The wheel and `[`/`]` trim by 0.02 per step up to ±0.66, and boarding resets yoke and trim. Middle click or `C` centers the yoke. Holding the right button turns the view without moving the yoke. A full-throttle take-off with the yoke pulled halfway back lifts the Cessna off between 22 and 30 m/s within 600 m. Flown flat out near the sea for 60 s, the F-16 and the Iskra each need a trim at least 0.03 inside the range to hold level (`flight.test.ts`). |
| The chase camera (`chase-camera.test.ts`) | Through a loop at 40°/s the camera's up and its place round the airplane never turn more than 1° in 1/120 s, and at the top its up is within 5° of the airplane's. Banked 30° or 45° with the nose level, its up is straight up; at 60°, within 6°; at 150°, the airplane's. Rolled at 180°/s, level or with the nose 30° up, its up never turns more than 3.6° a step. Straight and level, it sits and looks where it did. Eased with no change, it doesn't move however fast the airplane goes, and swung to the side it catches up within half a second. |
| Braking with S (`flight.test.ts`) | On the ground, by the yoke or mouse aim, S cuts the throttle from 0.4 to idle at once and brings the brakes on, about halfway after 0.2 s and full after 0.4 s; letting go releases them at once and leaves the throttle at idle. In the air S only lowers the throttle. Space still brakes fully at once. S with A brakes the left main wheel alone, and with D the right. Held on S from 15 m/s, the Cessna, gyrocopter, Iskra, F-16 and C-130 each stop within 18 m. Stopped, S with A pivots each a quarter turn left within 4 s (the C-130 7 s) on pavement, and all but the C-130 within 7 s on grass, never faster than 3 m/s or 1 rad/s, without tipping, and on S alone it stops there. On full brakes from 25 m/s the Cessna, Iskra, F-16 and C-130 each stop within 56 m, nose down less than 6°. Rolling at 4 m/s on full steering, the Cessna, Iskra and F-16 each turn at least 1.3 times as far in 2 s on the inside brake as on the nose wheel alone, without tipping. |
| Throttle gauge (`hud-layout.test.ts`, `05-flight.spec.ts`) | The gauge reads the throttle's percentage, IDLE at none and BRK with the brakes on on the ground (not in the air); a helicopter's reads its collective, labeled Collective; there's none for a hang glider. In the Cessna with the keys, W shows it rising on the panel, S on the ground turns it BRK, and the details line doesn't say "% throttle". Getting out hides it. |
| Flying on touch | On a touch screen the airplanes fly as **Airplanes** says, Arcade at first ([flight controls](59-flight-controls.md#on-touch)). |
| Aim steering on the ground | Taxiing at 3 or 8 m/s, with the aim swung 20° or 90° to one side, the Cessna, the Iskra, the F-16 and the C-130 come onto the new heading without the nose swinging more than 4° past it (before, up to 11° in the Cessna), and settle within 2° of it within 8 s (14 s for the C-130, which turns slowly at any speed). |
| Steering on the take-off roll | At 70% of the stall speed, full steering and rudder for 3 s turn the Cessna at least 18°, the Iskra 15°, the C-130 10° and the sleigh 28°, without tipping (the Cessna and the Iskra turned 9° and 6° before). In mouse aim, `A`/`D` on the ground work the rudder as well as the nose wheel. |
| Turning around on the ground | At 1.5 m/s with full steering, each turns 180° within: the Cessna 6 s and 2.5 m of its turn's center, the Iskra 6 s and 3 m, the F-16 7 s and 3.5 m, the C-130 18 s and 8 m, the gyrocopter 5 s and 2 m, the sleigh 6 s and 2.5 m. At 8 m/s, full steering and rudder turn the Cessna no wider than 17 m, the F-16 25 m, the C-130 26 m and the sleigh 23 m. |
| Turning around by touch | By touch on the ground, with the stick pushed all the way to the side alone, the Cessna, the F-16 and the C-130 turn 180° within 7, 9 and 18 s, never faster than 3.6 m/s, staying within 8, 12 and 25 m of where they started; pushed the other way they turn back within 3.5, 4 and 8 s, and let go they stop. Taxiing at 8 m/s, the F-16 with the stick pushed forward and to the side slows below 5.5 m/s and turns 180° within 14 s. Pulled back and a little to the side, it stops. After a turn, let go, the nose holds its new heading within 10° (e2e: the Iskra at the airfield turns around by a sideways push alone). |
| Taxiing by touch | By touch on the ground, the Cessna, the F-16 and the C-130, with the stick pushed all the way forward (short of take-off power), settle at 7–9 m/s within 15 s and stay there; pushed halfway, at 3–5 m/s. Let go, each stops within 10 s and stays put. Held at the rim for 1 s, take-off power runs the throttle to full and keeps it there with the stick let go; half a second does nothing. Pulling back cancels it and stops. Faster than 16 m/s on the ground, letting go leaves the throttle where it was. With a mouse or keys, `W` raises the throttle as before. |
| Mouse aim turns | In level cruise, aiming 90° to the right turns the heading at least 80° to the right within 25 s, never banked more than the autopilot's limit plus 5°. The airplane banks right while turning and returns to wings level within 15° once the aim is reached. Dragging the aim steadily at 15°/s, the Cessna's bank stays within 15° of its mean once the turn is under way. |
| Climb and descend | Aiming 10° above the horizon at full throttle climbs. Aiming 5° below descends. Altitude holds roughly level when the aim is on the horizon. |
| Stall | Holding the nose high with no throttle lets airspeed bleed off until lift drops and the nose falls. |
| Rudder | In the air, holding `D` (or `A`) for 3 s swings the heading more than 20° right (or left) with less than 30° of bank, the nose stays within 20° of the flight path, and the aim circle within 3° of the flight path. After letting go, the wings stay within 12° of level for 8 s, the bank changes sign at most once (no rocking), and the heading then holds within 3° for 2 s. The Iskra and the C-130 also stay within 15° of level after 2 s of full rudder. On the ground, `A` and `D` still steer the nose wheel. |
| Landing rules | A gentle touchdown on the runway lands and brakes to **Landing complete**. A 7 m/s touchdown, a 30° bank, a wingtip strike, or a touchdown on the bay at landing speed crashes. |
| Wrecks (`flight.test.ts`) | The Cessna flown into a tower 50 m up crashes there, falls to the ground at its foot (not through it), comes to rest, and stays put at full throttle. |
| Seaplanes float (`tests/unit/seaplanes.test.ts`) | The Super Cub and the Beaver float level (within 2.5° of pitch, 1° of roll) with their hulls dry and their floats under 70% of their depth in the water; at a quarter throttle they taxi at 1.5–9 m/s and full right water rudder turns them 60–240° in 6 s. |
| Seaplanes take off and land (`seaplanes.test.ts`) | At full power with the aim 8° up, each lifts off from the water between 0.85 and 1.45 times its stall speed, the Cub within 450 m and the Beaver within 800 m, and climbs past 15 m. Gliding in at 1.25 times the stall speed, sinking 1.2 m/s, each lands, stays afloat and slows below 2 m/s. Touching down at 6 m/s, banked 30°, or at 2.2 times the stall speed crashes. On land they rest on their floats. A Cessna still crashes on the water. In the game, you board from the water, climb out into it away from a dock, and a landing completes once stopped on the water. |
| Seaplane base (`tests/unit/seaplane-base.test.ts`) | On a test shoreline, the dock runs from dry land out into water at least 1.5 m deep, within 80 m, pointing over 300 m of open water. It forks at its end, and the Beaver and Cub sit on the outsides of the two fingers with at least 0.85 m of water under each float, facing out, with a door beside the deck. Each can taxi 60 m straight ahead without its footprint touching the other airplane's. The deck is walkable at 45 cm above the water. On the real map, the base is within 800 m of the hangar, both airplanes float there, a car waits, and **Manzanita Seaplane Base** is a fast-travel place. The second base's Beaver and Cub float at Phoenix Landing, within 150 m of the landing's car park, with a clear way out, and **Phoenix Landing Seaplane Base** is a fast-travel place, arriving on its dock; the HUD knows both bases. |
| Seaplane in the browser (e2e) | Fast travel to the seaplane base, walk down the dock to the fork and out along the Super Cub's finger, climb in, and take off from the water with the mouse. |
| Helicopter (`tests/unit/helicopter.test.ts`) | The MD 500 rests level on its skids with the rotor still. With someone aboard, it can't lift off until the rotor spools up. With the cyclic centered, the hover collective holds its height within 0.5 m/s, full collective climbs at 6.5–9.5 m/s and none sinks. Nose down 20° at the hover collective it speeds past 20 m/s and loses height; at full collective it flies at 55–80 m/s, nose down, without losing height. Pitched back at 50 m/s with the hover collective it slows below 40 m/s and climbs. From over 65 m/s, pulled all the way back with the collective down, it's below 38 m/s within 4 s, neither falling 10 m nor climbing 25 m, its nose more than 20° up; with full collective it's below 40 m/s and has climbed more than 35 m. Turned around from over 65 m/s, nose down at full collective, it faces the new way within 5° and is below 35 m/s after 4 s, slides sideways under 3 m/s a second later, and flies forward the new way after 9 s. A centered cyclic below 6 m/s settles into a hover within 2 m/s. The hover autopilot stops it from 40 m/s, holds its height within 5 m and leaves the collective at a hover. Turning 90° at speed it ends within 10° of the new heading, banked over 10° into the turn. It sidesteps at 80% of 8 m/s. With the collective down from 40 m it touches down below 1.5 m/s and lands. With no power from 25 m, or a blade tip on the ground, it crashes. Empty, it settles to the ground. In the game: W raises the collective and lifts off, looking down flies forward, looking up slows it, Space hovers, S lands it, Space on the ground does nothing, and after a bail-out it lands by itself and its rotor runs down. On the real map, each civilian airfield's apron has one (not Bolinas Ridge Air Base), at least 1 m beyond the reach of every other vehicle there. Tam Valley Elementary's ball field has one too: its rotor disc inside the field, the ground under the disc level within 0.4 m, at least 1 m clear of the backstop and bleachers and every other vehicle's reach, out of the trees, facing the school; it rests there level without crashing. Flying forward at over 25 m/s in the game, D swings the nose more than 18° right in 2 s, sliding sideways at under 4 m/s, and it flies on the new heading when let go; hovering, A sidesteps it left at over 70% of 8 m/s without turning it. |
| Aircraft around town (`tests/unit/fleet-aircraft.test.ts`) | Each listed aircraft is parked within 400 m of its place (Old Mill's within 60 m, Hawk Hill's within 80 m, Boyle Park's within 150 m, Corte Madera Town Park's within 200 m, Redwood High's and Duxbury Point Light's within 250 m). Duxbury Point Light's stand at least their reach and 2 m from the tower and the keeper's cottage (the Apache within 8 m of its aim, facing the tower, as far from the cliff's edge toward the sea as from Lighthouse Road landward, within a third, both over 5 m past its reach), and the gyrocopter's lane passes neither. Its reach over the ground is level within 0.4 m, above the water, off the roads, out of the trees (Forest clutter), clear of buildings, park equipment and the challenges' targets, and at least 2 m beyond every other parked vehicle's reach. Each gyrocopter's 120 m lane ahead stays within 1.5 m of its height and clear of buildings and trees. Redwood High's MD 500 is within 10 m of its stand with no tree within 15 m; Corte Madera's gyrocopter is within 10 m of its stand, faces within about 25° of south, and its lane stays level and clear for 175 m. The helicopters and gyrocopters rest there level without crashing. |
| Helicopter in the browser (e2e) | At Richardson Bay Airfield, climb into the MD 500, wait for the rotor, lift off with W, look down to fly forward, hold Space to hover, lower the collective with S and land: **Landing complete**. Set flying at 66 m/s with the collective down, look all the way up: within 4 s it's below 38 m/s and hasn't fallen 10 m. Set flying at 66 m/s again with the collective up, look down and swing the mouse half a turn: after 4 s it's below 35 m/s, and 5 s later it flies forward the new way, sliding under 3 m/s. Fast-travel to Tam Valley Elementary: the MD 500 on the ball field is in reach of a short walk, and climbing in starts the rotor spooling up. |
| Tail-first (`flight.test.ts`) | An F-16 sliding backward at 40 m/s, its angle of attack crossing from just under 180° to just over −180°, changes its pitch rate by under 0.5 rad/s in that step (it was 16). |
| Knocked sideways (`seaplanes.test.ts`) | The Cub and the Beaver, knocked sideways at 15 and 25 m/s on the water, never exceed the knock by 3 m/s, and slide under 3 m/s after 2 s (the Cub was flung off at 500 m/s). |
| Retractable gear (`tests/unit/retractable-gear.test.ts`) | The Iskra (5 s), the F-16 (4 s) and the C-130 (8 s) retract; the Cessna, Cub, Beaver and MD 500 don't. On the ground G leaves the gear down with **Gear stays down on the ground**; in the Cessna it shows **Fixed gear**. In the air G raises the gear in its time and G again lowers it; pressing G mid-way turns it around. Gliding from 100 m/s with the engine idle, the Iskra with its gear up is faster after 5 s than with it down. A gentle touchdown with the gear up crashes **Belly-landed with the gear up**; the same touchdown with the gear down lands. Sinking below 60 m with the gear up sets the gear warning; with it down, or climbing, there's none. Delete brings the gear back down. The models fold each leg up into the airplane, its wheel rising by at least 1.5 wheel radii, and other players' copies carry the gear's position. |
| Gear in the browser (e2e) | Take off in the Iskra, press G: the HUD reads **Gear moving**, then **Gear up**. G again: **Gear down**. |
| Lights | Each aircraft has its red light at the left wingtip, green at the right and white on the tail, on the model. Unpowered, all are dark. Powered, the position lights stay on and the beacon flashes about once a second, lit 15% of the time; the strobes flash twice every 1.2 s, only in the air (`tests/unit/nav-lights.test.ts`). |
| Lights in the browser (e2e) | At night, the parked Iskra is dark; aboard, its position lights and halos are on, the beacon flashes within 1.3 s, and the strobes stay off on the ground. |
| In the browser (e2e) | Enter the Iskra on the apron, taxi to runway 31, take off with the mouse, circle, and land back on the runway (mouse aim). With the yoke, steer onto runway 31 with `D` and `A` and keep to its centerline through the takeoff roll, easing off as the nose swings in (the airplane keeps turning for a moment after the nose wheel straightens), take off by pulling back, roll into a bank with the mouse, and see the yoke dot and slip ball move on the HUD. In the banked turn check, allow the roll to settle and verify a bank within 10° of vertical before measuring the change in heading over two seconds. |

## Proposed handling revision

**Status — awaiting review.** Let a helicopter pilot release Hover with confidence, and make the takeoff hints name the right gesture. (The fixed-wing turn proposal that was here is replaced by the yoke and the new pitch and roll model above.)

### Takeoff and hovering

- **Takeoff hints.** On-screen runway and water takeoff hints must name the actual gesture for the current yoke setting, flying mode and input device. (Tail-strike protection after the pilot's pitch input is now part of the model above.)
- **MD 500 hover release.** In powered flight at least 100 m above flat ground, hold a forward cyclic command until flying at 30 m/s or more. Hold Space (Hover on touch) until horizontal speed is below 1 m/s and vertical speed below 0.5 m/s. Release it with no further input. For the next 5 s horizontal speed must stay below 2 m/s and height within 3 m of release height. The prior forward tilt clears when leaving hover. A fresh pitch input after release must tilt the helicopter in the requested direction within 1 s.

After approval, write the failing unit cases in the helicopter suite first. After implementation, exercise the hover-release sequence through the browser controls, and check the takeoff hint in both yoke modes on desktop and touch.

## Model references

The aircraft use fitted fuselage contours and separate wing, float, rotor and tail landmarks. The glider tips slope down within the wing-contact tolerance. The Hercules tail sides meet the closed ramp while leaving the central opening clear. See [spec 50](50-vehicle-silhouettes.md) for the comparison views and budgets.

### The TS-11 Iskra

**Requested 2026-12-07:** the airfield's jet (vehicle id `jet`) is a Polish PZL TS-11 Iskra trainer in place of the Cessna A-37B ([reference](../docs/vehicle-references/air/ts-11-iskra.png)). The first version kept the A-37B's flight model. The [19 kN trainer](#altitude-and-iskra-performance) keeps its mass, handling, 6.5 g limit, 2.0 rad/s roll rate, spool-up and autopilot bank. Its airframe takes the real Iskra's size: 11.17 m long, 10.06 m across, 3.5 m tall.

- **Shape.** A pod-and-boom fuselage: a rounded nose, a long two-seat canopy, the jet's intakes in the wing roots, and its single nozzle under the slim tail boom. The straight, tapered wing sits mid-fuselage with no tip tanks. A tall swept fin carries the tailplane partway up. It's painted silver, with the red-and-white Polish checkerboard on the fin and the rear fuselage, and green wheel hubs. The sheet's side number isn't drawn.
- **Seats.** Two seats one behind the other: the pilot in front, a passenger behind and a little higher.
- **Gear.** Tricycle gear, as before retracting in 5 s: the nose leg forward into the nose, the main legs inward into the wing.
- **Weapons.** A cannon in the nose on the click and a rocket pod under each wing on **Q** ([its weapons](39-military-vehicles.md#the-ts-11-iskras-cannon-and-rockets)).
- **Parking.** Two Iskras face the taxiway at [Richardson Bay](80-richardson-bay-apron.md). The first (`jet`) is the arrival and [winter sleigh](48-seasons.md#the-sleigh-at-the-airfield) spot. The second (`jet-2`) stays beside the Cessna year-round.

## Altitude and Iskra performance

**Approved 2026-12-15 with 19 kN of thrust.** The Iskra keeps a strong climb at full power. Pull the throttle back in a climb and the airspeed starts dropping within a few seconds. A clean jet still glides well. Higher up, each airplane has less climb left, even at full throttle.

### Before tuning

Measured at `b35a95f2` in still air, Arcade, 120 steps/s, starting at 500 m above sea level and 200 kt true airspeed. Gear and flaps are up, wings level, with the wing set to carry the load for the initial flight path. Center the yoke to hold that path. Time starts at the first input.

| Flight path | Initial throttle and engine | Speed at 5 s | Speed at 10 s | Height gained in 10 s |
| --- | --- | ---: | ---: | ---: |
| Level | Already idle | 192.6 kt | 185.4 kt | −1 ft |
| Climbing 5° | Already idle | 184.5 kt | 169.4 kt | 268 ft |
| Climbing 5° | Full, then hold S | 198.3 kt | 182.8 kt | 288 ft |

In the last run the jet reaches 207.3 kt as the throttle hits zero at 2 s. The engine finishes spooling down at 2.5 s. After 10 s the height gained nearly equals the kinetic energy spent, expressed as height. Mouse aim gives the same result within 1 kt. Repeating the Arcade climbs at 5,000 m gives identical speeds.

The [old requirement](#the-ts-11-iskra) kept the A-37B's 25.4 kN of static thrust. At settled idle the original code gave zero thrust. The old clean drag coefficients imply a peak lift-to-drag ratio of 14.4. The measurements show excessive thrust during the transition. They don't establish the real airplane's idle glide ratio.

### How it flies

1. **Give the Iskra its own performance.** Use 19 kN static thrust by request for a deliberately lively trainer, with the real 17.5 m² wing area. Keep the game's 3,800 kg loaded mass, 6.5 g limit, roll rate, gear travel and controls. Fit thrust versus speed and clean parasitic and induced drag together. Keep the 2 s throttle travel and 2.5 s full engine travel. Retain zero net thrust at settled idle as a simplification. Keep propeller windmilling drag exclusive to propellers. Gear, flaps and pulling more lift should all increase drag through the existing forces.
2. **Use one atmosphere.** Compute standard air density from altitude above sea level, with sea-level density below zero and a continuous transition at 11 km. Use air-relative velocity for dynamic pressure, `q = ½ρV²`. Share it across lift, drag, control authority, load limits, lift-off, airborne starts, Arcade and mouse aim. Pro uses the same physics. Preserve true airspeed for motion and record both speeds in diagnostics. Use equivalent airspeed, `V × √(ρ/1.225)`, as the HUD's indicated-speed approximation and for flap and overspeed limits except the C-130 overspeed warning. This omits compressibility.
3. **Let climb fade naturally.** A full throttle command stays at 100%. Scale available output separately from engine spool. Model the 172 and Super Cub as normally aspirated, the Beaver with a gentler initial power loss through 5,000 ft, both Hercules variants as turboprops with a shared power curve, and the Iskra and F-16 with separate thrust curves. Keep propeller efficiency dependent on speed. Calibrate each curve against excess power. An airplane can trade speed for a brief climb above its sustained ceiling. Never clamp altitude or switch off the engine at a threshold.

This section covers powered fixed-wing aircraft. [Rotorcraft and the hang glider](#altitude-for-rotorcraft-and-the-hang-glider) share their atmosphere. The sleigh keeps its magic. Weather corrections, fuel burn and a separate speed brake are outside this pass.

### Measurements

The Iskra's clean drag coefficient is `0.025 + 0.077 × CL²`, giving a peak lift-to-drag ratio of 11.4. Full thrust at sea level falls linearly with forward airspeed from 19 kN at rest to 15.8 kN at 100 m/s. With the aim 10° up, it leaves level pavement after about 377 m. In the same 200 kt runs as above, it briefly peaks at 202.6 kt as you close the throttle in a climb.

| Flight path | Engine at the start | Speed at 5 s | Speed at 10 s | Height gained in 10 s |
| --- | --- | ---: | ---: | ---: |
| Level | Idle | 190.8 kt | 181.9 kt | −2 ft |
| Climbing 5° | Idle | 182.7 kt | 166.0 kt | 265 ft |
| Climbing 5° | Full, then hold S | 191.8 kt | 174.8 kt | 279 ft |

At a fixed forward airspeed, the factors below multiply full thrust. They approximate engine output without simulating individual propeller RPM or compressor stages. The climb figures use the clean excess-power estimate in the tests.

| Airplane | Output at 5,000 ft | Output at 10,000 ft | Best climb at sea level | Best climb at 10,000 ft |
| --- | ---: | ---: | ---: | ---: |
| 172 | 84% | 69% | 4.2 m/s | 1.9 m/s |
| Super Cub | 84% | 69% | 3.5 m/s | 1.4 m/s |
| Beaver | 92% | 78% | 3.3 m/s | 1.4 m/s |
| Both Hercules | 89% | 79% | 12.2 m/s | 8.5 m/s |
| Iskra | 83% | 69% | 34.3 m/s | 21.3 m/s |
| F-16 | 87% | 75% | 167.9 m/s | 124.6 m/s |

The Iskra reaches about 384 kt true at 5,000 m. Best climb falls through 0.5 m/s around 10,650 m (34,940 ft). The simulator omits compressibility and transonic drag, so the fastest jet's high-speed performance is approximate.

### Acceptance criteria

These are simulator tolerances. The idle figures are gameplay targets. The [Polish Air Force Museum](https://muzeumsp.pl/eksponaty/ts-11-iskra-mr-nr-boczny-10/) gives the Iskra's engine options, wing area, 14.8 m/s climb, 720 km/h at 5,000 m and 11,000 m ceiling.

| Input | Expected result |
| --- | --- |
| Repeat the 5° full-to-idle run above in Arcade and mouse aim | At most 193 kt true at 5 s, 168–178 kt at 10 s, gaining 240–300 ft. Peak speed below 204 kt. |
| Repeat both settled-idle runs | Lose 15–20 kt true in 10 s level and 31–37 kt climbing 5°. Hold level within 10 ft or gain 240–290 ft climbing. With gear already down, lose at least 4 kt more in level flight. |
| Still air, settled idle, clean, no stall, all three control modes | Over each second, specific energy expressed as height, `h + V²/(2g)`, decreases. A descent can regain speed. No assisted mode adds thrust to hold a path. |
| Iskra from rest on level pavement, full throttle, aim 10° up | Lift off at 42–56 m/s within 850 m, clear 20 m without a tail strike and remain flyable from Richardson Bay. |
| Clean Iskra at full output, still air | Best sustained sea-level climb 31–38 m/s. Maximum steady level speed at 5,000 m of 370–405 kt true. Best climb drops through 0.5 m/s between 10 and 12 km. Measure climb by maximizing excess power divided by weight over unstalled speeds at each height. |
| Sea level, 5,000 m, 11,000 m | Density within 1% of 1.225, 0.736 and 0.364 kg/m³ respectively. At 5,000 m, 200 kt true reads 155 ± 1 kt. The same configuration stalls at the same indicated speed within 1 kt in a steady 1 g comparison. |
| Full throttle at 0, 5,000 and 10,000 ft | 172 and Cub deliver 100%, 82–88% and 67–75% of sea-level output at equal forward airspeed. Beaver retains at least 88% at 5,000 ft. Both Hercules variants agree at each height. Each turbine delivers less at 10,000 ft than at sea level at equal true airspeed. |
| Full output, clean, still air, compare best sustained climb | Every included airplane climbs more slowly at 10,000 ft than at sea level. At 20,000 ft the 172 cannot sustain level flight and the Iskra still climbs at least 3 m/s. Descending restores the available output at a given height. |

Reference points for the atmosphere and power curves come from [NASA](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/earth-atmosphere-equation-metric/), the [FAA](https://www.faa.gov/newsroom/fly-safe-prevent-loss-control-accidents-28), the [Beaver flight manual](https://alaskafloats.com/wp-content/uploads/2024/05/Beaver-POH.pdf#page=11) and [Cessna](https://cessna.txtav.com/en/piston/cessna-skyhawk). See [MIT on excess power](https://web.mit.edu/16.unified/www/SPRING/propulsion/UnifiedPropulsion4/UnifiedPropulsion4.htm) for the climb calculation.

**Verification**

- [x] Cover the table in `tests/unit/flight-performance.test.ts` and replace the A-37B equality check while preserving geometry checks.
- [x] Measure idle, climb and top speed. Check taxiing, takeoff, trim, stall and flap warnings, approaches, floatplanes and Fire Season starts. Update the flight rules and measurements.
- [x] Verify the idle climb in `tests/e2e/05-flight.spec.ts` on Chromium and Firefox. Check both runway departures on Chromium and touchdowns in `tests/unit/flight.test.ts`.

## Altitude for rotorcraft and the hang glider

**Approved 2026-12-15.** Extend the [standard atmosphere](#altitude-and-iskra-performance) to the MD 500, Apache, gyrocopter and hang glider. Leave [Santa's sleigh](48-seasons.md#the-sleigh) unchanged, including its speed display, lift and landing behavior.

### What changes in flight

**Helicopters.** As you climb, it takes more collective to hover, and full collective gives less climb. Give each helicopter a smooth curve for the maximum lift available at full rotor speed. This curve includes the combined effects of thinner air on the turbine and rotor. Apply it once. Keep the 6 s spool-up, 12 s rundown and square-law response to rotor speed. Airframe and rotor drag use local density and velocity through the air.

Hover can raise collective only to 100%. At the hover ceiling the helicopter has just enough lift to stay level. Higher up, even with Hover held, it descends until it can hold height again. Moving forward through the air gives the rotor a modest efficiency gain, so near the ceiling you can still fly across a ridge that you can't hover over. Blend this gain in smoothly and preserve current low-level handling. Hover, the landing assist and the empty helicopter's autopilot all respect the available lift. Keep ground clearance for the landing assist and altitude above sea level for density.

**Gyrocopter.** The piston engine loses power with altitude like the Super Cub. The free rotor stays independent of the throttle. Use indicated airspeed for airflow spin-up, including the effect of sinking through the air. Use local dynamic pressure for rotor lift, drag and controls. Keep the existing pre-rotator, power-off autorotation and “Too slow!” behavior.

**Hang glider.** Use local dynamic pressure for the wing and controls. With the bar neutral in thinner air, it flies faster through the air and sinks faster, covering nearly the same distance per meter descended in still air. Keep the foot launch, wind, ridge lift, thermals and variometer. No engine or throttle effect in flight.

All four use the same indicated-speed approximation as the airplanes. True airspeed and actual motion remain available to the simulation. Use ground-relative motion for position hold, touchdown and landing scores. Preserve the existing controls in Pro, Arcade, mouse aim and touch.

### Measurements and acceptance

Before this change, starting the same 30 s run at 500 m and 3,000 m gave identical results. Over the last 10 s the MD 500 climbed at 7.70 m/s, the Apache at 7.83 m/s, the gyro at 4.44 m/s and the hang glider sank at 1.31 m/s. The glider trimmed at 13.96 m/s with a 10.5 to 1 glide.

Use still air, flat terrain, 120 steps/s and the game's current masses unless a case says otherwise. The following are **gameplay targets**. The [FAA helicopter performance chapter](https://www.faa.gov/sites/faa.gov/files/regulations_policies/handbooks_manuals/aviation/helicopter_flying_handbook/hfh_ch07.pdf) describes the effects of density, weight and airflow. The [FAA glider handbook](https://www.faa.gov/sites/faa.gov/files/Glider-Flying-Handbook.pdf#page=43) explains indicated and true speeds. Real hover ceilings vary with load and configuration, as illustrated by [MD Helicopters](https://www.mdhelicopters.com/wp-content/uploads/2025/04/FieldedFleet-4Pages-OnlineDownload.pdf#page=3).

| Input | Expected result |
| --- | --- |
| Both helicopters, level at rest in air, full rotor speed, full collective, measure vertical speed after 10 s | At 100 m both climb 6.5–9 m/s. At 3,000 m the MD 500 climbs 0.5–2.5 m/s and the Apache 1.5–3.5 m/s, at least 0.5 m/s faster than the MD 500. |
| Start level and stationary at 100 m, 1,500 m and 3,000 m, rotor at full speed, hold Hover for 10 s | Both hold within 2 m. Collective is 58–61% at 100 m, increases at each height, and exceeds 75% at 3,000 m. Indicated rotor speed stays at 100%. |
| Sweep altitude in 25 m steps, level at rest, full rotor and collective, clear of terrain | Maximum lift crosses weight at 3,500–4,000 m for the MD 500 and 4,250–4,750 m for the Apache. Lift decreases continuously through the crossing. At the same height, level at 20 m/s through the air, maximum lift exceeds weight by at least 3%. |
| Start 300 m above each hover ceiling, stationary, with Hover held for 5 s | Collective reaches 100% and height falls by at least 1 m. Return to 300 m below the ceiling at rest and Hover holds within 2 m for 10 s. No height clamp or engine cutoff. |
| All four at 3,000 m, 30 m/s through the air | HUD reads 50 ± 1 kt. A steady horizontal wind changing only groundspeed leaves the reading unchanged at equal airspeed. |
| Gyro, stationary on ground, then roll at 3,000 m | Pre-rotator reaches 60% in 5 s. After 5 s at 14 m/s true the rotor is below 95%, after 5 s at 14 m/s indicated it reaches at least 99%. |
| Gyro at full rotor speed, trimmed for 22 m/s indicated, full throttle, average climb over seconds 20–30 | At 500 m climb is 3–6 m/s. At 3,000 m it is positive and at least 1 m/s lower. At idle with 22 m/s indicated airflow the rotor stays above 95% for 10 s. The overspeed warning follows the existing 100 kt indicated limit. |
| Glider, neutral bar, start at 14 m/s indicated at 500 and 3,000 m, settle for 30 s | Trim stays within 13–15 m/s indicated. True speed and sink rate are each 10–18% higher at 3,000 m. Both glide ratios stay between 9 and 12 and differ by less than 5%. Holding W in flight makes no difference. |
| Sleigh at 500 and 5,000 m with identical initial motion, controls and clearance | Density factor stays 1, indicated equals true speed and the same 10 s inputs give matching velocity and displacement within 0.01 m/s and 0.1 m. |

### Measured performance in the simulator

At rest the maximum rotor thrust scales with the density ratio raised to 1.4 for the MD 500 or 1.17 for the Apache. Between 4 and 18 m/s of horizontal airflow, translational lift smoothly adds up to 20% of the fractional density loss as a multiplier on available thrust. For example, at 70% density the gain reaches 6%.

| Helicopter | Hover at 100 m | At 1,500 m | At 3,000 m | Full collective climb at 3,000 m | Hover ceiling in still air, sampled every 25 m |
| --- | ---: | ---: | ---: | ---: | ---: |
| MD 500 | 59.6% | 72.2% | 89.3% | 1.34 m/s | 3,800 m |
| Apache | 59.5% | 69.8% | 83.4% | 2.23 m/s | 4,500 m |

The gyro's climb fell from 3.94 m/s at 500 m to 2.27 m/s at 3,000 m. Over the same altitude range the glider's true speed rose from 14.39 to 16.29 m/s and its sink from 1.38 to 1.55 m/s. Glide ratios were 10.40 and 10.48. Measure glides by displacement over 30 s after 30 s of settling to average out the gentle pitch oscillation.

### Verification

- [x] Add failing tests in `tests/unit/altitude.test.ts` before implementation. Keep the sleigh regression and powered-airplane checks in `flight-performance.test.ts`.
- [x] Measure the changes. Verify hover, flare, landing, bailout, gyrocopter takeoffs, both glider launches and the existing wind and thermal challenges. Update [flight challenges](43-flight-challenges.md), [flight controls](59-flight-controls.md) and the roadmap.
- [x] Verify Hover at altitude in `05-flight.spec.ts` and gyro and glider indicated speed in `43-flight-challenges.spec.ts` in Chromium and Firefox. The full unit suite and the Chromium takeoff, landing, flare, Pro controls and flight challenge journeys passed.
