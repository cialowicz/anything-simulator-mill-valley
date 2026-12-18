# Flying at the limit and exiting moving vehicles

**Status** — Implemented 17 December 2026.

In a Cessna, feel the elevator start to tremble before the stall horn. In an F-16, see the burner light on takeoff, pull hard enough to leave two curling ribbons over the bay, then ease off and watch the mist lift off the wings. The center of the view stays clear even at 9 g.

Extends [flight](05-flight.md), [flight controls](59-flight-controls.md), [military aircraft](39-military-vehicles.md), [sound](10-sound.md) and the [steerable canopy](54-steerable-canopy.md). The numbers below describe in-game tuning.

## 1. Light the F-16 afterburner

**Hold W to 100%, release it, then press W again for afterburner.** The regular throttle stops at 100% dry power. Afterburner is a separate setting beyond that stop, available on the runway and in flight. Use the same rule in Pro, Arcade and Mouse aim.

| Input or event | Result |
| --- | --- |
| Press W below 100% and keep holding, including keyboard repeat | Raise the commanded throttle to 100%. Stay there indefinitely with the burner off. Show **100% · W for AB**. |
| Fresh W press with the throttle already at its upper stop | Select **100% + AB**. Use the actual throttle command for this check, even if a lower value rounds to 100% on the gauge. The pilot can select AB while the engine is still spooling up. |
| Release W or press W again with AB selected | Keep AB selected. No additional stages. |
| Press S | Deselect AB immediately. In the air, a tap returns to 100% dry. Holding S beyond 0.2 s continues reducing throttle. On the ground preserve immediate idle and braking. S wins if both keys are down. |
| Touch | Reaching full throttle by lever or stick stays dry. At 100%, show a separate **AB** button. Tap to engage, tap again to return to dry power, or lower the throttle to cancel. |
| Engine failure, reset, ejection, travel or pilot change | Clear AB. A full-power spawn or autopilot command alone never selects it. |

Keep the current dry engine spool rate. For the F-16 only, use 75% of available thrust at full dry power, proportional to spooled engine power below that. Once the engine reaches full power with AB selected, ramp in the remaining 25% over 0.4 s. At sea level and standstill this gives 95.25 kN dry, 111.125 kN halfway through ignition and the existing 127 kN with full AB. On cancellation fade augmentation to zero within 0.2 s, scaling total thrust with engine output. Keep altitude and speed corrections. Test the existing maximum performance with AB explicitly engaged and dry performance separately.

Replace the current automatic roar above 85% with the actual burner intensity for local and remote jets. At 100% dry there is no burner roar or flame. As the burner lights, brighten the **AB** indicator and grow a blue-orange plume with a bright core from the nozzle to about 3 m at full AB. Show a few brighter bands at close range. Keep it attached through rolls and visible in daylight without washing out the night view.

## 2. Double-tap to exit any moving vehicle

Use the same exit rule for drivers, riders, pilots and passengers, including multiplayer. Apply it to all vehicles, including cars, trucks, bikes, watercraft and every aircraft. This rule extends beyond the airplanes that get the flight effects below.

An aircraft in the air always requires **E twice**, even in a stationary hover. Otherwise use the magnitude of horizontal velocity over the ground, including reverse and sideways motion. Above **0.5 m/s** counts as moving. At or below **0.5 m/s** a single **E** exits normally, including from a parked jet. This matches the existing stopped prompt and ignores suspension movement and wave bobbing. Keep the separate 4 m/s threshold for tumbling and damage.

| Input or event | Result |
| --- | --- |
| First E press or tap of **Use** while moving | Stay aboard and in control. Change **E twice · Exit** to **E again · Exit** for 450 ms. Name the actual action, such as **Get off**, **Jump out**, **Bail out** or **Eject**. On touch use **Tap Use twice** then **Tap Use again**. Keep urgent warnings visible. |
| Release and press again within 450 ms, inclusive, in the same seat and vehicle | Perform the indicated exit exactly once. Holding a key, keyboard repeat or a held touch cannot confirm. Consume the press so it cannot reboard, take the helm or open a parachute. |
| Window expires | Stay aboard. The next press starts a fresh window if still moving. |
| Stop, pause, focus loss, crash, reset, travel, seat change or change of exit action | Clear the pending press. Re-evaluate the next input from the current state. Stopping alone never exits. |

**What happens on confirmation**

- **F-16 and TS-11 Iskra** — Eject in flight or while rolling on the runway, including taxiing. This overrides the current taxi exit restriction for both jets. A crashed jet uses the ordinary wreck exit.
- **Other aircraft** — Bail out in flight with the existing autopilot and manual parachute, including helicopters, the glider and the C-130's open rear ramp. A fresh single **E** or **Space** in free fall still opens the chute. Retain existing stop-before-exiting restrictions where an exit is blocked on the ground.
- **Land vehicles and boats** — Apply the current exit outcome at the speed of the second press, including door clearance, stepping out, falling, coasting, getting onto the deck or entering the water. Include leaving Formula practice in a moving car. Keep race start and retirement controls intact.

Only voluntary exits use this confirmation. Boarding, taking the helm, using equipment, talking, horse handling, opening a parachute and other interactions keep their own controls. Forced removals, crashes, scripted transitions and resets do not wait for a double-tap.

**Acceptance** — Test 0.5 and 0.51 m/s, reverse, lateral slide, a moving boat, a bicycle, a passenger, an airborne hover and each jet on the runway. At 450 ms the second press confirms, at 451 ms it starts over. At 2 m/s the first press leaves the driver in control and the second steps out without damage. At 8 m/s only the second press starts the existing tumble. A stopped jet always allows a normal single-press exit.

### Ejection sequence

On confirmation, release the cockpit canopy with a sharp pop, launch the occupied seat along the aircraft's local up axis at an extra 24 m/s, and follow the pilot in chase view. Inherit the jet's velocity and bank. Show a short rocket puff. At low speed, separate after 0.6 s and deploy the [existing parachute](27-cargo-plane.md#jumping). Above 85 m/s, deploy a small drogue after 0.25 s to slow pilot and seat together. From 0.6 s on, separate and deploy the main canopy when airspeed falls to 85 m/s, when within 60 m of a surface, or when within two seconds of impact. Recheck throughout the descent. Limit the total delay to 4 s from launch. The released seat tumbles away as the main canopy inflates. Let the player steer and flare as usual. Consume the confirming press once. Ignore further interactions during seat travel. The seat and discarded canopy are short-lived visual effects with no collision damage.

Keep the existing empty-plane autopilot, gear, flaps and challenge abandonment rules. In the Iskra, a rear passenger can eject independently with the same gesture without disturbing the pilot. If the pilot ejects with a passenger aboard, release the passenger into an automatic parachute descent too. Ordinary disconnects retain [existing ride rules](31-multiplayer.md). Reset restores an intact jet.

**Acceptance** — At 400 m above flat terrain in level flight, test the Iskra at 60 m/s and the F-16 at 200 m/s. Both seats clear the cockpit, the pilot separates above the jet, and the chute starts opening without a third press. With 500 m clearance at 300 m/s, the drogue is out at 1.5 s and the main canopy is deploying by 3.5 s. At 20 m the same horizontal launch opens the main after 0.6 s. Verify launch direction at 60° bank. Ground or water contact during the sequence uses existing landing rules. A low or inverted ejection can still go wrong.

The visual references are [Martin-Baker’s Mk16 tests, 0:21–0:41](https://www.youtube.com/watch?v=1oKwuZzaBdA&t=21s) and [Eurofighter tests, 0:33–0:46](https://www.youtube.com/watch?v=f3G59XbUY48&t=33s). The [Air Force ACES II overview](https://www.safety.af.mil/Portals/71/documents/Magazines/FSM/1990s/199804%20-%20FlyingSafetyMagazine.pdf#page=8) describes how a drogue slows the occupied seat. The two in-game jets share simplified timing and the game's steerable canopy.

## 3. Measure the load and keep the view flyable

The flight HUD, buffet and vapor use the same physics sample. Cover the 172, Super Cub, Beaver, both jets and all Hercules variants in Pro, Arcade and Mouse aim, including touch. Leave helicopters, the gyrocopter, hang glider and sleigh unchanged. Keep existing stall protection and positive and negative load limits.

Measure signed normal g from the non-gravitational flight forces projected onto the aircraft's up axis, divided by weight. Use the forces actually applied in moving air. Exclude ground contact and crash impulses. Smooth the reading with a 0.10 s time constant. Show one decimal beside airspeed in both cockpit and chase views. Show **1.0 g** while parked. Clear stale readings, shake and dimming when leaving flight.

| Steady input | Expected HUD and view |
| --- | --- |
| Straight and level, coordinated level turn at 60° bank, unloaded arc | About 1.0, 2.0 and 0.0 g respectively, within 0.1 g in steady test fixtures |
| Push to −1 g | −1.0 g, clear view |
| Through +4 g | Clear view |
| +5, +6.5, +8 g | Black vignette at 12%, 30%, 48% maximum opacity respectively |
| +9 g or more | Cap at 60% edge opacity. Keep displaying the measured load. |

Interpolate linearly with positive g. Keep the central 40% of the view's width and height clear, feather smoothly to the edges, and draw the HUD, aiming cues, warnings, menus and touch controls above it. Ease in over 0.35 s and out over 0.5 s once the reading returns to 4 g or below. Never cut control authority, force a blackout or stop weapons from working. Landing, resetting or ejecting clears the effect immediately.

## 4. Feel the stall coming

Use the current angle of attack divided by the stall angle with the actual flaps. Require forward airflow and airborne flight. Buffet starts above 80% of the stall angle and builds smoothly to full strength at stall. Retain it through the stall break and fade within 0.3 s after recovery. Smooth over the rapid transitions the [stall warning](05-flight.md#stall-warning) already handles.

- On the 172 and other propeller planes, add a fine, irregular 8–13 Hz tremor to the visible elevator and a small pitch vibration to the view. Scale stall buffet from 50% at idle to 100% at full engine power. At the same stall angle, a power-on 172 stall has twice the amplitude of a power-off stall.
- For both jets, also ramp a lighter rumble from 80% of the positive g limit to half strength at the limit. Use the stronger of this and the stall cue. A fast 9 g pull can produce buffet without a stall warning.
- At full strength cap surface motion at ±2° within its travel and camera pitch at ±0.2°. Add a low flutter under the existing warnings. Respect audio settings and suppress camera shake for reduced motion. Leave control inputs, trim, aim, flight forces and the existing stall break alone.

**Acceptance** — In Pro, approach a 172 stall with power, hear and see the cue before the warning, then unload. Repeat at idle and with flaps down. Below both thresholds the cue settles to zero. A stationary aircraft, taxi run or fast, unloaded dive gives no buffet.

## 5. Draw condensation where the air supports it

Use the game's precipitation and fog at the airplane's height as a moisture estimate. Take the largest of rain, hail, 0.7 × snow and local fog strength, each on a 0–1 scale. Fade fog strength to zero through the top of the fog layer. Clear air above the layer gets no moisture from fog below. Use indicated airspeed relative to the current flap stall speed so the 172 and F-16 can each leave a trail.

**Wingtips.** Multiply three factors, each rising linearly from zero to one across its range and clamped outside it.

| Factor | Zero | Full |
| --- | --- | --- |
| Moisture | 0.2 | 0.8 |
| Indicated speed / flap stall speed | 0.85 | 1.5 |
| Positive load | 0.8 g | 3 g |

Emit a narrow translucent ribbon from each physical wingtip, clear of the F-16's missile rails. Leave each sample in the air as the wing moves away, drift it with the wind and fade it within 1.5 s. In wet air, a fast 1 g pass leaves faint threads and a 3 g turn leaves two distinct arcs. Dry air, taxiing, reverse airflow and unloaded flight emit none. Stop emission on touchdown. Clear history on resets, teleports and vehicle changes.

**F-16 wing and tail vapor.** A separate, short-lived sheet forms above the wing roots, sweeps over the flaperons and curls off the stabilators. Multiply a 4–7 g ramp by a 70–95% stall-angle ramp. Scale that result from 35% in dry air to 100% at full moisture so a hard, slow pull is always rewarding. Fade within 0.25 s of unloading. At 7 g and 95% stall angle in wet air, show the full sheet and buffet. At 9 g and 50% stall angle, show the load cue without the sheet. At a 1 g stall, give buffet alone if the air is dry.

## Delivery checks

- [x] After approval, write failing unit tests first for holding W at 100%, a fresh W press, dry and augmented thrust and sound, cancellation, touch, moving and stopped exits across vehicle types, confirmation boundaries, the Iskra passenger and seat transitions, signed loads, vignette cap, buffet, weather and trail cleanup.
- [x] Implement and run existing flight performance, stall, autopilot, sound, multiplayer and parachute tests. Reuse bounded trail buffers. Check that repeated flights and resets leave no orphan effects.
- [x] Then add `tests/e2e/72-flight-effects.spec.ts` and update the [Iskra bailout scenario](../tests/e2e/05-flight.spec.ts) and affected vehicle exit scenarios. Exercise keyboard and touch, dry power through AB and back, single versus double presses on land, water and in a hover, the 172 stall, wet and dry passes, a sustained F-16 pull and recovery, both ejections and an ordinary bailout. Check the 9 g cap in the force and shade tests. Inspect the reticle, center and controls during an 8 g pull in chase and cockpit views on Low, wing vapor on High by day and touch controls on Low at night.
- [x] Update the play guide, vehicle switching, player, bikes, watercraft, flight, controls, military, sound, touch, parachute and multiplayer specs, and roadmap with the implemented behavior and tuning.

## Other ideas for later

- **Exhaust heat shimmer.** Prototype one shared distortion pass on High and Ultra for nearby, visible jet exhausts, Apache side vents, the four Hercules engines and the MD500 exhaust. Measure the extra GPU time at 1080p with the effect off and on, especially behind the Hercules. Target at most 0.5 ms per frame. Skip the pass when no exhaust is visible.
- **Peak g marker.** Hold the highest reading beside the live meter for three seconds after a pull so the pilot can look outside during the turn.
- **Flyby camera.** Watch a pass from the runway fence, with the jet sound catching up after the airplane passes at supersonic speed.
- **An energy challenge over the bay.** Enter and exit through the same gate in opposite directions. Score the tightest level turn that keeps enough speed to get home. A vapor arc shows where speed was spent.
