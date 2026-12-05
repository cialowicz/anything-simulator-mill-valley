# Flight

**Status** — Approved and implemented. This spec replaces the arcade flight rules in the [browser prototype spec](01-browser-prototype.md).

Every airplane flies with real aerodynamics: lift, drag, stalls, and thrust. You fly it like a real airplane, with the mouse as the yoke: move it left or right to roll into a bank, and back to raise the nose. A neutral yoke holds the bank you set, and in a turn you pull back a little to hold your height. The [settings](09-settings.md) can switch to **mouse aim** instead, where you point where you want to go and an autopilot banks and pulls to fly there; touch screens always use mouse aim. Up and down work like a yoke in both: pull the mouse back (down) to climb, push it forward (up) to dive, unless the settings turn that off. `W` and `S` set the throttle. The Cessna 172 is gentle. The A-37B is a fast jet that needs a long take-off run.

## Controls

### Yoke (the default with a mouse)

| Input | On the ground | In the air |
| --- | --- | --- |
| Mouse | Moves the yoke. Back raises the nose for take-off. | Moves the yoke: left and right roll, back pulls the nose up, forward pushes it down. 350 pixels (at a mouse sensitivity of 1) move it from the center to full deflection. It stays where you leave it; nothing centers it. |
| Mouse wheel, `[` / `]` | Pitch trim: wheel toward you, or `]`, trims nose up; away, or `[`, nose down. Each step is 0.02 of full elevator, up to ±0.6. The trim sets where the yoke's center sits, and the yoke's travel spans from there to the stops, so full back is full back however it's trimmed (half back from a trim of −0.4 is 0.3). Before, the trim added to the yoke: trimmed for speed, a full pull reached only about 60% of full back. | Same |
| Middle click, `C` | Centers the yoke (not the trim). | Same |
| Right mouse (hold) | Looks around: the mouse turns the view instead of moving the yoke. Letting go looks ahead again. | Same |
| `W` / `S` | Raise or lower the throttle. It holds its setting when released. | Same |
| `A` / `D` | Steer the nose wheel, and the rudder. | Rudder: yaw the nose left or right. |
| `↓` / `↑` | Full nose up or down, overriding the yoke's pitch. | Same |
| `Space` | Wheel brakes | — |
| `V` | Chase view or cockpit view. Both look along the nose. | Same |

The HUD shows the yoke's position as a dot in a small square, the trim as a mark beside it, a slip ball (centered when the turn is coordinated; step on the rudder on the side the ball has rolled to), a cross where the nose points, and a ring where the airplane is actually going.

### Mouse aim (assisted, and always on touch screens)

| Input | On the ground | In the air |
| --- | --- | --- |
| Mouse | Moves the aim circle, at 0.0016 radians per pixel. Left and right steer the nose wheel toward it, easing off ahead of time as the nose swings onto it so it doesn't swing past. While `A`/`D` or the touch stick steer, the aim follows the nose, so it neither fights the turn nor swings back to the old heading when you let go. Pulling the mouse back raises the aim and lifts the nose for take-off. | Moves the aim circle: left and right turn, back climbs, forward dives. The autopilot banks toward the circle and pulls to hold the circle's height, then rolls the wings level as the airplane comes onto its heading. |
| `W` / `S` | Raise or lower the throttle. It holds its setting when released. | Same |
| `A` / `D` | Steer the nose wheel and work the rudder together, as with the pedals. The nose wheel does the steering at taxi speeds; as the speed builds on the take-off roll the rudder bites and takes over. | Rudder: yaw the nose left or right into a skid. The aim circle follows where the airplane is actually going, so it keeps the new heading and settles calmly when you let go. |
| `↓` / `↑` | Raise or lower the nose, like pulling back or pushing forward on a yoke, overriding the mouse. | Same |
| `Space` | Wheel brakes | — |
| `V` | Chase view or cockpit view. Both look along the aim. | Same |

### Taxiing by touch

On a touch screen the stick can't hold a throttle setting the way a key held for a moment does, so on the ground it asks for a speed instead. This holds for every airplane with an engine on its wheels or floats (not the hang glider or the helicopters), while it's slower than 16 m/s:

| Stick | What happens |
| --- | --- |
| Pushed forward | Taxis at up to 8 m/s, as far as it's pushed. The game sets the throttle from the airplane's thrust and weight to get there and stay there, and brakes if it's going too fast, as down a slope. |
| Pushed to the side | Steers as far as it's pushed, and the speed it asks for eases toward a walking pace, 3 m/s, as far as it's pushed aside: all the way to the side alone, it creeps off from a stop and turns right around; forward and to the side, it slows for the turn. |
| Let go, or pulled back (more back than to the side) | Throttle to idle and brakes on, down to a stop, and it holds there. |
| Held all the way forward for 1 s | **Take-off power**: the throttle goes to full and stays full, whether you keep holding the stick or not, until you're in the air or pull the stick back. |

Faster than 16 m/s, on a landing roll say, the throttle works as it does in the air: the stick raises or lowers it and it holds where it's left, and **Brake** stops you. Below 16 m/s the hold takes over again and brings you to a stop.

Before this, the stick raised the throttle by half its range a second and left it there, and the F-16's engine takes a couple of seconds to follow, so a light push overshot taxi speed and a car-like tap did nothing.

The HUD draws the aim circle and a small cross where the nose points. In both modes it shows airspeed in mph, altitude above sea level in feet, vertical speed in feet per minute, throttle, and a stall warning.

## Model

- **Rigid body.** This is the same 3D rigid body the cars use. Three landing-gear wheels use the car suspension and tire model. The nose wheel steers, and the main wheels brake.
- **Steering on the ground never tips it over, and turns it round at a walking pace.** Each wheeled aircraft's gear sets how hard it can corner before it rolls over: the distance from its center of gravity out to the line between the nose wheel and a main wheel, over the center of gravity's height. That's about 0.45 g for the F-16, whose main wheels sit close together under a tall fuselage, 0.65 g for the Cessna, 0.75 g for the C-130 and 1.15 g for the A-37B. The nose wheel castors up to 1.1 rad (63°) at a walking pace (to 2 m/s), easing to 0.6 rad (34°) by 5 m/s and less as the speed grows (half as far at 14 m/s). It castors past 34° only on firm ground, by the grip under it: all the way on dry pavement, not at all on grass or snow, where a sharply turned nose wheel plows instead of rolling (from a stop on grass, the extra castor had slowed a quarter turn from 4.1 s to 4.7 s in the A-37B and from 5.6 s to 8.3 s in the Cessna, and the A-37B taxiing off the grass at Richardson Bay swung so wide it clipped a parked F-16's wing). It never turns so far that the turn would need more than 77% of the tip limit, or swing the nose round faster than 1.1 rad/s: a small airplane's main wheels sit right under its center of gravity, so only the nose wheel can stop a spin, and faster pivots kept swinging for a second or more after the stick was reversed. As the rudder bites (its authority, growing with dynamic pressure to full at 1.2 times the stall speed), the nose wheel hands it that share of the tip limit, so on the take-off roll you steer with the rudder, as in a real airplane. Together they never ask for a faster turn than the tip limit, and on the ground the yaw settles toward their combined turn rather than damping out the nose wheel's. Past the limit, whatever swung it there, the tires scrub the extra turn off within about a twentieth of a second. Before, the nose wheel took the whole limit at any speed and the rudder got nothing, so on the take-off roll A and D barely turned it (9° in 3 s in the Cessna at 17 m/s, 2° in the F-16). So each turns around about a point near its gear at a walking pace, and at taxi and take-off speeds full steering makes a wide turn instead of rolling it over. Before the tip limit, full steering rolled the F-16 over from 7 m/s, the sleigh from 5 m/s, and with full rudder too, the gyrocopter from 12 m/s and the Cessna at 30 m/s. With half the tip limit, as it was at first, at 8 m/s the Cessna turned no tighter than 24 m and the F-16 32 m, and turning around took a wide loop.
- **Lift and drag.** Angle of attack is measured between the airflow and the wing. The lift coefficient rises linearly from the spec's zero-angle lift to its maximum, then falls past the stall. Lift acts at right angles to the airflow. Drag is parasitic drag plus induced drag. Sideslip produces a side force.
- **Thrust.** Propeller thrust fades with airspeed. Jet thrust stays nearly constant.
- **Authority.** Every control and stability moment grows with dynamic pressure, up to 1.3 times its strength at 1.2 times the stall speed, so the controls are soft when slow and crisp at cruise.
- **Pitch.** The elevator and trim together (a pitch input from −1 to 1) set the angle of attack the tail trims the wing to. Neutral trims the wing to 45% of its maximum lift. Full back trims it 2° past the stall angle, so a held pull stalls the wing, unless that's more than the airframe is built to carry (*the g limit*, below). Full forward trims it 6° below the zero-lift angle. Pitch stability pulls the wing toward that angle at 14 rad/s² per radian, with damping on how fast the angle of attack changes (5, taken the short way round, so sliding tail-first across ±180° gives no kick) and on the pitch rate (1). So a neutral yoke holds an angle of attack, not an attitude. Bank, and the lift tilts with the wings, the airplane sinks, and the nose drops with it unless you pull. Slow down, and it sinks until it gathers speed again. Past the stall the nose drops, as if trimmed 3° lower plus half the angle past the stall.
- <a id="g-limit"></a>**The g limit.** In the air the elevator never trims the wing to more lift than the airframe is built to carry: 9 g for the F-16, 6 g for the A-37B, 3.8 g for the Cessna, the Super Cub and the Beaver, 3 g for the C-130 (Spooky), 4 g for the hang glider and the sleigh, 3.5 g for the gyrocopter (`loadLimits` in `src/physics/plane.ts`). So a full pull at speed pulls the limit and no more; slower, the wing stalls first. Rolled to 90° and pulled fully back, the nose sweeps round at about g × limit ÷ speed: the F-16 at 21–24°/s from 120 to 200 m/s (half the yoke, 14–18°/s), the A-37B at 20°/s at 150 m/s, the C-130 at 12°/s at 130 m/s, the Cessna at 34°/s at 55 m/s. Before, nothing limited it: a C-130 pulled about 7 g at speed and out-turned the F-16, which managed 17–20°/s. The F-16's strakes and leading-edge flaps keep its wing lifting to a maximum lift coefficient of 1.9, at about 22° (it was 1.6, at 18°).
- **Roll.** The ailerons set a roll rate the airframe settles toward: 1.2 rad/s at full deflection (2.0 for the A-37B, 0.7 for the C-130), 40% of that in a stall. Three more effects add to it, each set per airplane:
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
  | A-37B | 0.15 | 0.3 | 0.8 | 0.6 |

- **Mouse-aim autopilot.** The aim is a world direction. The autopilot works out the climb or dive the aim asks for and the lift that flies it (pulling harder in a bank, by one over the cosine of the bank, up to 2), and sets the elevator for that angle of attack, never past 90% of the stall angle. It banks by how far the aim is to the side of the flight path, 2° of bank per degree, up to 45° (40° in the C-130, 60° in the A-37B), and rolls toward that bank. It works the rudder to keep the slip ball centered, so adverse yaw never makes it wander. Empty airplanes after a bail-out fly on with the same autopilot.

## Take-off, landing, and crashes

- Take off from anywhere you have room. When the wings lift the weight, the airplane leaves the ground. The Cessna lifts off at about 27 m/s and the A-37B at about 53 m/s.
- **Tail-strike protection.** On the ground and within 3 m of it, the elevator never trims the wing to an angle of attack that would raise the nose more than 10° above the horizon, so the nose stays at or below about 11° however hard you pull, in both modes and with the arrow keys.
- A **landing** happens when the gear touches down with a descent of at most 4 m/s, a bank of at most 15°, and only the wheels touching. After a landing, stopping at 0.5 m/s or less on either runway (Richardson Bay's 13/31 or Stinson Beach's 14/32) shows **Landing complete**. In the air, the HUD points to the nearest runway.
- A **crash** happens on any of these: touching down too hard or banked; touching the ground with a wing, the nose, or the tail while airborne; scraping them into the ground faster than 1.5 m/s while taxiing; hitting a building or tree faster than 3 m/s; or hitting the water faster than 20 m/s. Slower than that, the airplane floats for a moment and then sinks ([water](20-water.md)). The engine dies and you take 30 damage ([spec 08](08-player-and-carjacking.md)). The crash takes most of its speed and spin, and from then on it's a wreck: no thrust or lift, but still a body, so one that hit a tower high up falls to the ground at its foot, tumbles and scrapes to a stop, and a blast or a car can push it. Press **Delete** (Backspace) to reset it at its parking spot, or **E** to climb out of the wreck. To reset a wreck later, climb back in and press **Delete**.
- **Bailing out.** In the air, **E** jumps out beside the cockpit (out the back of the C-130 with its ramp down) into free fall, carried along at the airplane's speed, and the prompt reads **E · Bail out**. You fall free, up to 120 mph, however low you jump; **E** again opens the parachute, as in [spec 27](27-cargo-plane.md). The empty airplane flies on, wings level, on its heading. If it comes down without crashing, its engine stops and its brakes go on. A crashed airplane can't be bailed out of; E climbs out of the wreck.
- Flying more than 2 km beyond the map edge shows a turn-back warning. At 3 km beyond, it counts as a crash.

## Retractable gear

The A-37B, the F-16 and the C-130 raise and lower their landing gear with **G**, as the real ones do. The Cessna 172, the Super Cub's and Beaver's floats and the helicopter's skids are fixed.

| Aircraft | Gear | Seconds up or down |
| --- | --- | --- |
| Cessna A-37B | Retracts | 5 |
| F-16 Fighting Falcon | Retracts | 4 |
| C-130 Hercules | Retracts | 8 |
| Cessna 172, Piper Super Cub, de Havilland Beaver, MD 500 | Fixed | — |

- **G** starts the gear moving up or down, and pressing it again while the gear is moving turns it around. The gear takes its full time from one end to the other. You see the legs fold into the airplane, and hear the motor whine and the gear thunk into place at the end. Turned around mid-swing, the first whine fades out at once and a new one starts for the way back.
- **On the ground the gear stays down.** A switch on the gear legs senses the airplane's weight, so **G** shows **Gear stays down on the ground**. In a fixed-gear aircraft **G** shows **Fixed gear**.
- **Drag.** Each airplane's drag is tuned with its gear down. Fully raised gear cuts its parasitic drag by 20%. Part-way, it cuts in proportion.
- **Wheels only carry the airplane down and locked.** While the gear is up or moving, the wheels don't touch anything. Touching the ground then is a **belly landing**, a crash with the reason **Belly-landed with the gear up**.
- **Gear warning.** In the air, with the gear not down, below 60 m above the ground and sinking faster than 1 m/s, the HUD flashes **Gear up! · G** and a warning horn beeps.
- The HUD's flight panel reads **Gear down**, **Gear up**, or **Gear moving** in airplanes with retractable gear.
- The gear is down whenever an airplane is parked, reset with **Delete**, or towed back. A bail-out leaves the gear as it was.
- **Touch screens:** **Gear** in the ⋯ actions menu, in airplanes with retractable gear.
- **Multiplayer:** other players see your gear up, down or moving.

## Seaplanes

Two floatplanes wait at the **seaplane base**, a wooden dock out into Richardson Bay's channel near Seaplane Adventures on Redwood Highway (the real hangar's water is under the airfield's fill, so the dock goes where the channel comes closest, beside a road). The **Piper Super Cub** is a yellow two-seater, pilot and passenger one behind the other. The **de Havilland Beaver** is a white-and-red bush plane with a big radial engine, seating six. Both sit on two floats with water rudders, and land and take off only on the water.

- **The base.** The game finds it when the map loads: the nearest water to the hangar at least 1.5 m deep, with a shore 14–60 m away and a road within 80 m. The dock runs out from the shore, turned up to 45° toward the longest stretch of open water so the moored airplanes point down at least 300 m of water. It's 2.4 m wide, 45 cm above the water, on pilings, and you can walk and drive on it. At its end it forks into two 12 m fingers, each turned 30° off the dock's line. The Beaver is moored on the outside of one finger and the Cub on the outside of the other, each with its door beside the deck, its nose along its finger, and 40 m of open water ahead. Their wings reach in over the fingers without overlapping, and since the fingers spread apart, each airplane can taxi straight out without its wings touching the other's. A car waits on the shore, and **Seaplane base** is a fast-travel place.
- **Getting in and out.** Walk along the dock to the door, or swim up to it. At the dock you climb out onto the deck; away from it you climb out into the water and swim.
- **Floats.** Each float is sampled at 8 points along its keel. Buoyancy grows with how deep each sits (60% of the float's box displaces water), with heave damping, so the airplanes float level with their floats about a third under (the Cub draws 24 cm, the Beaver 33 cm). The keels resist sliding sideways, but never by more than would stop the slide in one step, so a hard knock sideways dies away rather than flinging the airplane off.
- **Water resistance.** It is a share of the weight the water carries: 3% when slow, rising to 18% at the hump (40% of the stall speed), then easing to 6% as the floats plane on their steps. On the step the water's support gathers under the center of gravity, so the elevator can raise the nose; if the nose drops 2° the bows dig in and the support spreads forward again, lifting it. A keel resists sliding sideways.
- **Water rudders.** `A` and `D` turn the airplane at taxi speeds, up to 0.6 rad/s, fading out between 8 and 16 m/s, where the air rudder takes over.
- **Take-off.** Full power with the aim raised: the Cub runs onto the step and lifts off at about 27 m/s within 450 m, the Beaver within 800 m.
- **Landing on water** follows the runway rules (at most 4 m/s down, 15° of bank, and nothing but the floats touching), plus two of its own: touching down faster than 1.9 times the stall speed, or more than 5° nose down, crashes. A wingtip, the nose or the tail in the water faster than 8 m/s cartwheels it. Floatplanes don't crash for touching the water fast the way wheeled airplanes do. Stopped on the water after a landing shows **Landing complete**. There are no brakes on the water: throttle back and the water slows you.
- **On land** the floats slide on their keels and hold still when stopped.
- In the air the HUD points to the seaplane base, and the objectives say "land on the water".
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

Each gyrocopter faces along a lane at least 120 m long, as wide as its rotor, that is level, open and clear for its takeoff run.

You fly the MD 500 as a helicopter: the collective lifts it and the cyclic tilts it to go. A flight computer keeps it upright and turns it to face the aim, and a hover autopilot can bring it to a stop.

| Input | What it does |
| --- | --- |
| Mouse left and right | Turn: the helicopter swings to face the aim, at up to 1.2 rad/s. |
| Mouse up and down (the look) | The cyclic. Look down toward the ground and the nose pitches down: the rotor's thrust tips forward and it flies forward. Look up and the nose pitches back: it slows, then flies backward. Within 2° of level the cyclic is centered; 25° past that is the full tilt, 20° nose down or 15° nose up. Pulled back while flying forward faster than 5 m/s, the full tilt grows to 35° nose up at 20 m/s and beyond, to flare to a stop; pushed forward while flying tail-first as fast, it grows to 35° nose down. Mouse back looks up with the yoke style on, as a real cyclic pulls the nose up. |
| `W` / `S` | Raise or lower the collective, from 0 to 100% in 2.5 s. It holds its setting when released. |
| `A` / `D` | In a hover, sidestep left or right at 8 m/s. Flying forward they're the pedals: from 10 m/s they blend over, and from 20 m/s they swing the nose left or right as the mouse does, at up to 0.8 rad/s and no faster than its path can follow at a 40° bank (about 12° a second at 40 m/s), so it banks into the turn and doesn't slide. |
| `Space` (held) | Hover: the autopilot brings it to a stop, whatever the look, and holds its height, setting the collective to match, so it keeps hovering when you let go. |
| `↓` / `↑` | Full nose up or down, like the airplanes' yoke keys, overriding the look. |

- **The rotor** spools up over 6 s once you're aboard (the HUD says "Rotor spooling up…") and runs down over 12 s after you get out. Its thrust grows with the square of its speed.
- **The collective** sets the rotor's thrust, from none to 1.7 times the weight. It hovers at about 59%. Air flowing through the rotor resists climbing and sinking, so each setting settles at a rate of climb: level, full collective climbs at about 8 m/s and none sinks at about 11 m/s.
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

- The position lights and beacon are on whenever someone is at the controls or the engine is running (an empty airplane flying on after a bail-out keeps them). A parked, empty aircraft is dark. The strobes flash only in the air.
- The lenses glow in their own color by day and night. At night each lit light also gets a soft halo that keeps about the same size on screen far away (0.003 × the distance, between 0.12 m and 9 m), so airplanes show as moving lights from across town. A strobe's flash shows by day too.
- The pattern and sightseeing airplanes always show their lights and strobes. So do other players' aircraft in [multiplayer](31-multiplayer.md), strobing once they're off the ground.
- Each aircraft flashes out of step with the others.

## Acceptance checks

These checks are unit tests in `tests/unit/flight.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Tail-strike protection | With the aim 40° up, or with full throttle and the yoke held fully back, the A-37B takes off within 850 m without its nose passing 12.5° while within 2 m of the ground, and climbs past 20 m without a strike. |
| Rests on its gear | Both aircraft settle on three wheels, level, with their weight on the mains. |
| Steering never tips it over | Each wheeled aircraft (the Cessna, the C-130, the A-37B, the F-16, the gyrocopter and the sleigh), held at speeds from 3 m/s up to 45 m/s or 70% of its stall speed, whichever is lower, with full nose wheel steering, full rudder and the nose held down for 6 s, never crashes or banks more than 5°, and each main wheel keeps at least 15% of its share of the weight. At 3 m/s, full steering still turns each tightly, at least this far in 6 s: 290° the Cessna, 250° the A-37B, 140° the F-16 and 50° the C-130, as before; the gyrocopter 280° and the sleigh 230°, a little wider than before (330° and 280°, when the sleigh's inside wheel kept only a third of its weight). |
| Turning on grass (`flight.test.ts`) | From a stop on grass with A or D held and a little power (Cessna 0.3, A-37B 0.25, F-16 0.15), each turns a quarter round within 6 s, 4.4 s and 5.5 s, its nose wheel never past 0.6 rad. |
| Take-off roll | With full throttle and the aim raised 10°, the Cessna leaves the ground between 22 and 30 m/s within 600 m. The A-37B leaves between 42 and 56 m/s within 850 m. Below those speeds, nose-up input does not lift the airplane. |
| Yoke-style pitch and gentler aim | In mouse aim, moving the mouse down raises the aim. Each pixel moves the aim 0.0016 rad. `↓` pitches the nose up. |
| Elevator trims the angle of attack | Trimmed for level flight at 50 m/s, the Cessna holds its height within 40 m for 30 s with no input. Each airplane's pitch input for an angle of attack (`pitchFor`) undoes `pitchTarget`. Full back from cruise stalls the Cessna within 8 s. |
| Back-pressure in a bank | The Cessna, trimmed level at 50 m/s and banked 30° with the yoke neutral, loses more than 25 m in 12 s. Pulling just enough to hold height, it stays within 10 m. |
| A full pull in a 90° bank (`flight.test.ts`) | Trimmed level and rolled to 90°, the yoke pulled fully back from the trim: the Cessna at 55 m/s, A-37B at 150, F-16 at 200, C-130 at 130 and Beaver at 60 pull 85–108% of their g limit and turn at 75% or more of g × limit ÷ speed. The F-16 at 200 m/s turns faster than 23°/s, at least 1.8 times the C-130's rate; half the yoke turns it faster than 14°/s; at 150 m/s a full pull turns it faster than 19°/s. Full back is full back at any trim. |
| Bank stability | The Cessna at 50 m/s, held level by pitch alone with the ailerons neutral: released at 20° the bank eases to 10–20° after 12 s; released at 60° it steepens past 65°. |
| Adverse yaw | From level flight at 35 m/s, a second of full right aileron with no rudder slips the Cessna more than 6° with the nose left of the flight path; the A-37B at 110 m/s slips less than 3°. Holding full rudder into the roll (D with right aileron), the Cessna slips less than half as much. |
| Yoke in the game | Moving the mouse right rolls right and stays deflected; back raises the nose (forward with the yoke style off). 350 px is full deflection. The wheel and `[`/`]` trim by 0.02 per step up to ±0.6, and boarding resets yoke and trim. Middle click or `C` centers the yoke. Holding the right button turns the view without moving the yoke. A full-throttle take-off with the yoke pulled halfway back lifts the Cessna off between 22 and 30 m/s within 600 m. |
| Mouse aim on touch | On a touch screen the airplanes fly by mouse aim whatever the setting. |
| Aim steering on the ground | Taxiing at 3 or 8 m/s, with the aim swung 20° or 90° to one side, the Cessna, the A-37B, the F-16 and the C-130 come onto the new heading without the nose swinging more than 4° past it (before, up to 11° in the Cessna), and settle within 2° of it within 8 s (14 s for the C-130, which turns slowly at any speed). |
| Steering on the take-off roll | At 70% of the stall speed, full steering and rudder for 3 s turn the Cessna at least 18°, the A-37B 15°, the C-130 10° and the sleigh 28°, without tipping (the Cessna and the A-37B turned 9° and 6° before). In mouse aim, `A`/`D` on the ground work the rudder as well as the nose wheel. |
| Turning around on the ground | At 1.5 m/s with full steering, each turns 180° within: the Cessna 6 s and 2.5 m of its turn's center, the A-37B 6 s and 3 m, the F-16 7 s and 3.5 m, the C-130 18 s and 8 m, the gyrocopter 5 s and 2 m, the sleigh 6 s and 2.5 m. At 8 m/s, full steering and rudder turn the Cessna no wider than 17 m, the F-16 25 m, the C-130 26 m and the sleigh 23 m. |
| Turning around by touch | By touch on the ground, with the stick pushed all the way to the side alone, the Cessna, the F-16 and the C-130 turn 180° within 7, 9 and 18 s, never faster than 3.6 m/s, staying within 8, 12 and 25 m of where they started; pushed the other way they turn back within 3.5, 4 and 8 s, and let go they stop. Taxiing at 8 m/s, the F-16 with the stick pushed forward and to the side slows below 5.5 m/s and turns 180° within 14 s. Pulled back and a little to the side, it stops. After a turn, let go, the nose holds its new heading within 10° (e2e: the A-37B at the airfield turns around by a sideways push alone). |
| Taxiing by touch | By touch on the ground, the Cessna, the F-16 and the C-130, with the stick pushed all the way forward (short of take-off power), settle at 7–9 m/s within 15 s and stay there; pushed halfway, at 3–5 m/s. Let go, each stops within 10 s and stays put. Held at the rim for 1 s, take-off power runs the throttle to full and keeps it there with the stick let go; half a second does nothing. Pulling back cancels it and stops. Faster than 16 m/s on the ground, letting go leaves the throttle where it was. With a mouse or keys, `W` raises the throttle as before. |
| Mouse aim turns | In level cruise, aiming 90° to the right turns the heading at least 80° to the right within 25 s, never banked more than the autopilot's limit plus 5°. The airplane banks right while turning and returns to wings level within 15° once the aim is reached. Dragging the aim steadily at 15°/s, the Cessna's bank stays within 15° of its mean once the turn is under way. |
| Climb and descend | Aiming 10° above the horizon at full throttle climbs. Aiming 5° below descends. Altitude holds roughly level when the aim is on the horizon. |
| Stall | Holding the nose high with no throttle lets airspeed bleed off until lift drops and the nose falls. |
| Rudder | In the air, holding `D` (or `A`) for 3 s swings the heading more than 20° right (or left) with less than 30° of bank, the nose stays within 20° of the flight path, and the aim circle within 3° of the flight path. After letting go, the wings stay within 12° of level for 8 s, the bank changes sign at most once (no rocking), and the heading then holds within 3° for 2 s. The A-37B and the C-130 also stay within 15° of level after 2 s of full rudder. On the ground, `A` and `D` still steer the nose wheel. |
| Landing rules | A gentle touchdown on the runway lands and brakes to **Landing complete**. A 7 m/s touchdown, a 30° bank, a wingtip strike, or a touchdown on the bay at landing speed crashes. |
| Wrecks (`flight.test.ts`) | The Cessna flown into a tower 50 m up crashes there, falls to the ground at its foot (not through it), comes to rest, and stays put at full throttle. |
| Seaplanes float (`tests/unit/seaplanes.test.ts`) | The Super Cub and the Beaver float level (within 2.5° of pitch, 1° of roll) with their hulls dry and their floats under 70% of their depth in the water; at a quarter throttle they taxi at 1.5–9 m/s and full right water rudder turns them 60–240° in 6 s. |
| Seaplanes take off and land (`seaplanes.test.ts`) | At full power with the aim 8° up, each lifts off from the water between 0.85 and 1.45 times its stall speed, the Cub within 450 m and the Beaver within 800 m, and climbs past 15 m. Gliding in at 1.25 times the stall speed, sinking 1.2 m/s, each lands, stays afloat and slows below 2 m/s. Touching down at 6 m/s, banked 30°, or at 2.2 times the stall speed crashes. On land they rest on their floats. A Cessna still crashes on the water. In the game, you board from the water, climb out into it away from a dock, and a landing completes once stopped on the water. |
| Seaplane base (`tests/unit/seaplane-base.test.ts`) | On a test shoreline, the dock runs from dry land out into water at least 1.5 m deep, within 80 m, pointing over 300 m of open water. It forks at its end, and the Beaver and Cub sit on the outsides of the two fingers with at least 0.85 m of water under each float, facing out, with a door beside the deck. Each can taxi 60 m straight ahead without its footprint touching the other airplane's. The deck is walkable at 45 cm above the water. On the real map, the base is within 800 m of the hangar, both airplanes float there, a car waits, and **Seaplane base** is a fast-travel place. |
| Seaplane in the browser (e2e) | Fast travel to the seaplane base, walk down the dock to the fork and out along the Super Cub's finger, climb in, and take off from the water with the mouse. |
| Helicopter (`tests/unit/helicopter.test.ts`) | The MD 500 rests level on its skids with the rotor still. With someone aboard, it can't lift off until the rotor spools up. With the cyclic centered, the hover collective holds its height within 0.5 m/s, full collective climbs at 6.5–9.5 m/s and none sinks. Nose down 20° at the hover collective it speeds past 20 m/s and loses height; at full collective it flies at 55–80 m/s, nose down, without losing height. Pitched back at 50 m/s with the hover collective it slows below 40 m/s and climbs. From over 65 m/s, pulled all the way back with the collective down, it's below 38 m/s within 4 s, neither falling 10 m nor climbing 25 m, its nose more than 20° up; with full collective it's below 40 m/s and has climbed more than 35 m. Turned around from over 65 m/s, nose down at full collective, it faces the new way within 5° and is below 35 m/s after 4 s, slides sideways under 3 m/s a second later, and flies forward the new way after 9 s. A centered cyclic below 6 m/s settles into a hover within 2 m/s. The hover autopilot stops it from 40 m/s, holds its height within 5 m and leaves the collective at a hover. Turning 90° at speed it ends within 10° of the new heading, banked over 10° into the turn. It sidesteps at 80% of 8 m/s. With the collective down from 40 m it touches down below 1.5 m/s and lands. With no power from 25 m, or a blade tip on the ground, it crashes. Empty, it settles to the ground. In the game: W raises the collective and lifts off, looking down flies forward, looking up slows it, Space hovers, S lands it, Space on the ground does nothing, and after a bail-out it lands by itself and its rotor runs down. On the real map, each civilian airfield's apron has one (not Bolinas Ridge Air Base), at least 1 m beyond the reach of every other vehicle there. Tam Valley Elementary's ball field has one too: its rotor disc inside the field, the ground under the disc level within 0.4 m, at least 1 m clear of the backstop and bleachers and every other vehicle's reach, out of the trees, facing the school; it rests there level without crashing. Flying forward at over 25 m/s in the game, D swings the nose more than 18° right in 2 s, sliding sideways at under 4 m/s, and it flies on the new heading when let go; hovering, A sidesteps it left at over 70% of 8 m/s without turning it. |
| Aircraft around town (`tests/unit/fleet-aircraft.test.ts`) | Each listed aircraft is parked within 400 m of its place (Old Mill's within 60 m, Boyle Park's within 150 m). Its reach over the ground is level within 0.4 m, above the water, off the roads, out of the trees (Forest clutter), clear of buildings, park equipment and the challenges' targets, and at least 2 m beyond every other parked vehicle's reach. Each gyrocopter's 120 m lane ahead stays within 1.5 m of its height and clear of buildings and trees. The helicopters and gyrocopters rest there level without crashing. |
| Helicopter in the browser (e2e) | At Richardson Bay Airfield, climb into the MD 500, wait for the rotor, lift off with W, look down to fly forward, hold Space to hover, lower the collective with S and land: **Landing complete**. Set flying at 66 m/s with the collective down, look all the way up: within 4 s it's below 38 m/s and hasn't fallen 10 m. Set flying at 66 m/s again with the collective up, look down and swing the mouse half a turn: after 4 s it's below 35 m/s, and 5 s later it flies forward the new way, sliding under 3 m/s. Fast-travel to Tam Valley Elementary: the MD 500 on the ball field is in reach of a short walk, and climbing in starts the rotor spooling up. |
| Tail-first (`flight.test.ts`) | An F-16 sliding backward at 40 m/s, its angle of attack crossing from just under 180° to just over −180°, changes its pitch rate by under 0.5 rad/s in that step (it was 16). |
| Knocked sideways (`seaplanes.test.ts`) | The Cub and the Beaver, knocked sideways at 15 and 25 m/s on the water, never exceed the knock by 3 m/s, and slide under 3 m/s after 2 s (the Cub was flung off at 500 m/s). |
| Retractable gear (`tests/unit/retractable-gear.test.ts`) | The A-37B (5 s), the F-16 (4 s) and the C-130 (8 s) retract; the Cessna, Cub, Beaver and MD 500 don't. On the ground G leaves the gear down with **Gear stays down on the ground**; in the Cessna it shows **Fixed gear**. In the air G raises the gear in its time and G again lowers it; pressing G mid-way turns it around. Gliding from 100 m/s with the engine idle, the A-37B with its gear up is faster after 5 s than with it down. A gentle touchdown with the gear up crashes **Belly-landed with the gear up**; the same touchdown with the gear down lands. Sinking below 60 m with the gear up sets the gear warning; with it down, or climbing, there's none. Delete brings the gear back down. The models fold each leg up into the airplane, its wheel rising by at least 1.5 wheel radii, and other players' copies carry the gear's position. |
| Gear in the browser (e2e) | Take off in the A-37B, press G: the HUD reads **Gear moving**, then **Gear up**. G again: **Gear down**. |
| Lights | Each aircraft has its red light at the left wingtip, green at the right and white on the tail, on the model. Unpowered, all are dark. Powered, the position lights stay on and the beacon flashes about once a second, lit 15% of the time; the strobes flash twice every 1.2 s, only in the air (`tests/unit/nav-lights.test.ts`). |
| Lights in the browser (e2e) | At night, the parked A-37B is dark; aboard, its position lights and halos are on, the beacon flashes within 1.3 s, and the strobes stay off on the ground. |
| In the browser (e2e) | Enter the A-37B on the apron, taxi to runway 31, take off with the mouse, circle, and land back on the runway (mouse aim). With the yoke, steer onto runway 31 with `D` and `A` and keep to its centerline through the takeoff roll, easing off as the nose swings in (the airplane keeps turning for a moment after the nose wheel straightens), take off by pulling back, roll into a bank with the mouse, and see the yoke dot and slip ball move on the HUD. |

## Proposed handling revision

**Status — awaiting review.** Let a helicopter pilot release Hover with confidence, and make the takeoff hints name the right gesture. (The fixed-wing turn proposal that was here is replaced by the yoke and the new pitch and roll model above.)

### Takeoff and hovering

- **Takeoff hints.** On-screen runway and water takeoff hints must name the actual gesture for the current yoke setting, flying mode and input device. (Tail-strike protection after the pilot's pitch input is now part of the model above.)
- **MD 500 hover release.** In powered flight at least 100 m above flat ground, hold a forward cyclic command until flying at 30 m/s or more. Hold Space (Hover on touch) until horizontal speed is below 1 m/s and vertical speed below 0.5 m/s. Release it with no further input. For the next 5 s horizontal speed must stay below 2 m/s and height within 3 m of release height. The prior forward tilt clears when leaving hover. A fresh pitch input after release must tilt the helicopter in the requested direction within 1 s.

After approval, write the failing unit cases in the helicopter suite first. After implementation, exercise the hover-release sequence through the browser controls, and check the takeoff hint in both yoke modes on desktop and touch.

## Model references

The aircraft use fitted fuselage contours and separate wing, float, rotor and tail landmarks. The glider tips slope down within the wing-contact tolerance. The Hercules tail sides meet the closed ramp while leaving the central opening clear. See [spec 50](50-vehicle-silhouettes.md) for the comparison views and budgets.
