# Independent wheel rotation, tire slip and differentials

**Status** — Approved. All six waves are implemented on 14 road cars, ten utility vehicles, Formula 88 and seven bikes. See [the measurements and rollout notes](../docs/dynamics-lab/rotation.md) for the selected settings and remaining work.

[Review decisions](#decisions-for-review) · [Wheel model](#wheel-model) · [Differentials](#power-and-differentials) · [Aids](#driver-controls-and-aids) · [Pilot checks](#2-sports-car-pilot) · [Drift tests](#3-keyboard-and-drift-checks) · [Fleet rollout](#fleet-rollout)

## What should change for the driver

- **Turning in.** A held steering key at road speed should produce a usable bend with either aid setting. Lift to tighten the line. A countersteer should start moving the front wheels back immediately, including the frame Space is pressed.
- **Rear-wheel drive.** In the sports car at about 30 mph, turn in, tap Space and get back on W. The rear tires should spin faster than the road, hold a small angle under power and regain grip as the driver lifts and straightens. A longer or badly timed input can still spin the car. Keep the coupe playful and the Nightcar capable of a longer power slide without Space.
- **Front-wheel drive.** On dirt the hatchback's front tires can pull the car through a turn while short rear locks renew the rotation. On pavement, too much power uses up front cornering grip.
- **All-wheel drive.** A road wagon pulls through a bend. A trail truck with one wheel unloaded can still climb. Both have a finite torque budget. The handbrake locks the rears while the fronts remain available.
- **Surfaces.** A driven tire can flare up on the wet shoulder, keep spinning over a crest and slow down as it bites again. Braking in the Lagunitas gravel should keep the recovery gained in [spec 68](68-vehicle-calibration.md#handbrake-and-runoff).

Keep WASD, arrows, touch, Space, the saved [**Driving Model**](82-driving-model.md) (this document covers its two Realistic choices) and the lab's **O** shortcut. No extra drift button, difficulty setting, forced yaw, scripted arc or grip boost for detecting a maneuver.

### Why these changes belong together

The [keyboard study](../docs/dynamics-lab/keyboard.md) found three separate problems. They need separate measurements.

| Existing observation | Proposed change | How we will tell |
| --- | --- | --- |
| At 50 mph with W+D and aids off, the sports car averaged 9.11 times the front peak slip angle. | Shape held keyboard travel at speed. Keep a direct steering input for the lab. | Measure change of **travel direction** at matched speeds and front slip relative to peak. |
| After a 150 ms rear lock, the assisted sports car spent 0.73 s sliding and none of that time delivering appreciable forward force at the rear. | Simulate wheel torque and allow controlled rear slip after a deliberate input. | Measure wheel overspeed, contact force, yaw, travel, speed and recovery together. |
| On dirt, a 25 ms increase in the hatchback's repeated handbrake pulses changed peak sideslip from 17° to 59° with aids off. | Let a released wheel spin back up from rest. Restore assistance progressively. | Sweep pulse lengths, speeds, turn directions and frame timing. Keep the misses in the report. |

On vehicles without a rotation profile, [Wheel.applyForces](../src/physics/vehicle.ts) assigns the longitudinal force directly, then sets the unlocked rotation rate to road speed divided by radius. A demand flag can indicate wheelspin even though the wheel cannot outrun the road. This proposal makes wheel speed persistent and derives tire force from slip. It retains the current suspension, terrain queries, load sensitivity, lateral curve, body inertia, aerodynamic forces and power ratings as the starting point.

### Decisions for review

1. Use one rotational state per real wheel, a bounded local solve and a simple peaked longitudinal curve. Keep the game’s current power and launch model. Defer gear ratios, clutch, RPM, wear, tire deformation and a full tire thermodynamics model.
2. Fit the sports car with a **power-side limited-slip rear differential**. Use open differentials where wheelspin on the unloaded side should be part of a vehicle's character. Keep the current AWD front/rear allocation.
3. Keep ABS with both settings. With aids on, allow moderate, deliberate slides at low and medium speeds. With aids off, remove active corrections while retaining the keyboard travel curve, mechanical differential and power limits.
4. Use the same tire physics for every driver of an enabled model. Roll back by model if a wave fails. Keep unmigrated vehicles on their existing path.

These criteria supplement the [driving](04-driving-physics.md), [dynamics](67-dynamics-lab.md) and [calibration](68-vehicle-calibration.md) specifications. **Starting tune** records the initial hypothesis. The [handling report](../docs/dynamics-lab/rotation.md) describes subsequent changes and their measured effects.

### Sports car calibration after review

The equations below are the starting design. The pilot uses these measured adjustments.

- First gear delivers 0.78 times vehicle weight. Straight-line pull blends to 0.52 over 20.6–22.6 m/s. A 65% pitch reaction to shaft torque on loaded driven wheels gives acceleration a longer pitch arm than the original hub. Mass, suspension and lateral tire constants are unchanged.
- With the default aids, [steer with the throttle](#steering-the-sports-car-with-the-throttle) through the first upshift on dry pavement. The [coupe comparison](../docs/dynamics-lab/rotation.md#steering-the-sports-car-with-w) measures both bends without a handbrake pulse.
- Player keys request a steering angle based on turn radius plus 0.75 times the nominal peak angle. On rear-drive cars with steering help off, the extra allowance blends from 0.75 at 15 m/s to 0.16 at 24 m/s. The short-wheelbase Maluch uses 0.04 from 10 m/s. Extra countersteer range on unaided rear-drive cars uses the smaller angle of axle travel in the correcting direction, zero if the axles disagree. With steering help on the full allowance lets the front axle reach its loaded peak during turn-in. Full range is available at parking speed, in reverse and during a lock. At full throttle in tight bends the maximum front reserve is 0.18. It returns to 0.45 on lift and by 22 m/s.
- On a dry road the sports car's handbrake window starts stability intervention at atan2(1.92 m/s, forward speed), limited to 9.5–12°. The cut reaches full authority another 10° later. Other surfaces use a 10° onset. The outside front brake has up to 1.75 times its usual torque authority within the window, subject to ABS. The tip check uses lateral acceleration along the path. Excess yaw has a separate cutoff. TC accounts for the torque that the idle pedal and rolling resistance consume, which matters on sand.
- At full trail assistance the car retains 0.28 g front and 0.26 g rear service demand. The faster rack response uses a gain of 4 on the trail-braking command. Assistance tapers out at 30 m/s, extending to 34 m/s when sustained cornering reaches 0.8 g. Hard braking from straight ahead retains its high-speed priority.
- The [solver](../src/physics/wheel-rotation.ts) integrates one implicit interval per chassis step. On the way back from wheelspin, sample the post-peak falloff at the midpoint of predicted slip when this would restore grip. Repeat once from the original state. The [drivetrain](../src/physics/drivetrain.ts) re-solves any axle whose coupling would add work, then bounds total positive shaft power. The [slide window](../src/physics/slide.ts) changes thresholds only. No drift angle or vehicle rotation is prescribed.
- For soaked pavement, street tires have a peak ratio of 0.11 and retain 78% of force at four times peak. Touring tires use 0.095 and 73%. Performance tires use 0.08 and 68%. Tread multipliers already set peak grip on exposed loose ground. Winter layers take precedence.
- Verify suspension loads, lateral grip and yaw over a crest and through a dip. Confirm the rear-engine Maluch, mid-engine sports car and front-engine sedan have the expected front load shares. See [the grip tests](../tests/unit/tire-grip.test.ts).

## Wheel model

### State, inputs and units

Use SI units. Angles are radians internally and degrees in the report. Positive rotation rolls the car forward on **both** sides. Only rendering may mirror a mesh axis.

| Quantity | Meaning |
| --- | --- |
| R, I | Effective rolling radius in m and wheel plus reflected driveline inertia in kg·m². Both finite and positive. Use the catalog radius. Starting tune for `sport` is R = 0.34, I = 1.20 per wheel. |
| ω, θ | Persistent signed angular velocity in rad/s and visual spin angle in radians. Reuse `Wheel.rate` and `Wheel.spin`. |
| u, v | Signed forward and rightward hub velocities in the steered wheel’s ground plane, including chassis rotation. Use the current contact normal and the same point where the tire force acts. |
| Fz, D, αp | Normal load, available pure longitudinal force before digging, and loaded peak lateral slip angle from [spec 67](67-dynamics-lab.md#tires). |
| T, B | Signed shaft torque after differential allocation and nonnegative resisting torque capacity, in N·m. Keep service brake, stability brake and rolling resistance separately observable. |
| Fx, Fy | Signed forces on the body in the wheel's forward and rightward directions, in N. Positive Fx pushes forward. |
| h | Duration of the local wheel step in seconds. Timers and pressure rates use elapsed simulation time. |

Per model, declare the rotation model, inertia per axle, tread, drive layout and differential on each driven axle. Reuse existing radius, weight distribution, brake balance, launch and tire settings. Require explicit valid entries for migrated catalog models. Test-only drivetrain swaps use an open differential on an unspecified driven axle and drop any differential on a free axle. A lookup by `style === 'sport'` would also enable Formula 88.

### Order of operations

1. Use the current driver commands. The game's [physics substeps](../src/gameplay/simulation.ts) are at most 1/120 s. Freeze the rack position for contact sampling and the force calculation. Keep today's rack update cadence. Space, lock release and aid toggles affect torque and brake eligibility on the current step.
2. [Sample all contacts](../src/physics/vehicle.ts) once, including suspension, tread, local wetness and snow. Build the wheel frames and read all starting angular rates before choosing torques. Snapshot axle data so reversing iteration order gives the same result.
3. Compute the available torque, service demand, aid limits, axle shares and differential transfer. Use measured slip from the start of the step for feedback. A controller can predict the effect of its request. Never read one wheel's partly updated state as another's input.
4. Solve longitudinal force and rotation together, then calculate combined lateral force. Apply the averaged force once at the existing hub, including the existing brake lever correction where applicable. Apply the opposite longitudinal reaction torque to the wheel. Apply gravity, suspension, aero and body integration once per chassis step.
5. Advance θ by the integrated rate, wrap it modulo 2π, update telemetry, skids, rendering and sound. The next step starts with the solved ω. A ground-speed change, collision or steering input must not overwrite it.

Use a fixed, bounded amount of work. Start with one local solve per normal physics step. Direct lab calls at 60 and 30 Hz may partition the wheel dynamics into two and four equal intervals. Sum impulses and use their time average for the body. Advance controller history exactly once per elapsed interval. Never repeat terrain queries, collision detection or the entire vehicle update just to converge wheel speed.

### Slip and surface response

For a loaded wheel define

- U = max(|u|, 1 m/s)
- longitudinal slip speed s = Rω − u
- longitudinal slip ratio κ = s / U
- lateral slip angle α = atan2(v, U)

Free rolling gives κ = 0. At u = 10 m/s a 12 m/s tread speed gives +0.20, a stopped wheel gives −1. At u = −10 m/s a −12 m/s tread speed gives −0.20. Keep raw κ for diagnostics. Use travel direction to distinguish acceleration and braking in reverse. Below walking speed use slip speed and requested direction for control, since the denominator floor makes a percentage misleading.

Keep the current nominal quarter-weight reference and load correction. With dfz clamped to [−0.8, 1.5], D = μ Fz (1 − 0.12 dfz). Include the current surface, tread, wetness, compound, sustained cornering, load and off-road rules exactly once. Retain the 4° nominal rear pavement peak angle for the sports car and the 0.9 front stiffness factor. Retain the separate loaded peak angles for both axles.

**Starting tune for longitudinal slip.** These are dimensionless gameplay parameters. κp is the magnitude at peak longitudinal force. The last column is the fraction left at four times κp and beyond. Interpolate dry to soaked by the wheel's local wetness. Use the winter layer's row when present. Tires and chains still change μ according to [spec 48](48-seasons.md#grip).

| Contact | κp dry → soaked | Sliding fraction dry → soaked |
| --- | ---: | ---: |
| Pavement | 0.10 → 0.08 | 0.82 → 0.68 |
| Dirt | 0.18 → 0.21 | 0.87 → 0.82 |
| Grass | 0.16 → 0.20 | 0.80 → 0.72 |
| Sand and gravel | 0.24 → 0.20 | 0.90 → 0.90 |
| Mud | 0.24 → 0.30 | 0.85 → 0.80 |
| Packed snow | 0.16 | 0.82 |
| Slush and powder | 0.22 | 0.85 |
| Ice, bare or layered | 0.06 | 0.65 |
| Shallow water | 0.20 | 0.80 |

At zero load there are no tire forces. Airborne spin has no valid contact slip. A flooded engine loses drive as today. Rolling resistance becomes a hub torque capacity R × rolling coefficient × Fz with the existing crawl fade, applied once. Keep separate hull, water and aerodynamic resistance.

### Stable contact calculation

Using the previous slip for the entire step risks oscillation between spin and lock. Use the following semi-implicit reference calculation or demonstrate the same behavior against the fixtures. Freeze load, hub velocity and the post-peak reduction for one local interval. Use the new angular speed to solve the steep part of the force curve.

1. Use the [loose-material rule](67-dynamics-lab.md#tires) d = max(0, 1 − tread) × k on exposed surfaces. k is 0.50 on dirt, 0.75 on grass, 1 on sand or mud and 0 elsewhere. Set Dy = D × (1 + d × min(1, |v| / 2)). Set Dx = D for thrust. A braking contact may use Dx = D × (1 + d) only for a service request above the 2% floor or active ESC brake, with u Fx < 0. Select the branch from a base solve without digging and re-evaluate at most once. Fall back to the base result if the new force would supply thrust. Do not credit reverse propulsion, coasting or locked-wheel release with extra drive.
2. Let a = 1 − (1 − sliding fraction) × clamp((|κ at entry| / κp − 1) / 3, 0, 1). Let g = 1 / √(1 + (c α / αp)²), with c = 0.45 for drive and 0.65 for braking. Define C = g Dx / (κp U), M = a g Dx and F(ω) = clamp(C (Rω − u), −M, M). This gives the steady pure curve a linear rise to peak, followed by a controlled decline. No additional 0.97 spin, 0.80 traction or 0.90 ABS force cap applies to migrated tires.
3. Compute H = Iω₀ / h + T − R F(0). If |H| ≤ B the brake can hold the wheel. Use ω₁ = 0, the signed resisting torque H and Fx = F(0). Otherwise set ωfree = ω₀ + h (T − sign(H) B) / I. Solve Fx = clamp(C (Rωfree − u) / (1 + h C R² / I), −M, M) and ω₁ = ωfree − h R Fx / I. Brake torque alone cannot reverse a stopped wheel.
4. For Dx and Dy positive, Fy = −Dy × lateralCurve(α, αp, wet pavement fraction) × √max(0, a² − (Fx / Dx)²). Use the existing [lateral curve](../src/physics/vehicle.ts). When either axis has zero capacity return zero tire force and skip ratios with zero denominators. At pure lateral slip the existing curve remains. Spinning far beyond peak cannot restore all lateral grip just because forward force fell.
5. With no contact set C, M and rolling torque to zero. Integrate shaft and brake torque only. A free airborne wheel coasts. A powered airborne wheel can accelerate up to the power and overspeed limits. Recontact uses its retained ω.

For positive capacities in the unlocked contact calculation require (Fx / Dx)² + (Fy / Dy)² ≤ 1 + 10⁻⁶ and Fx (u − Rω₁) + Fy v ≤ 10⁻⁶ W for frozen inputs. Apply each reaction exactly once. In particular, never apply the requested drive force directly to the chassis in addition to Fx. Wheel inertia represents rotational energy only. Keep the catalog vehicle mass and chassis inertia unchanged.

### Crawl, parking and hard lock

- Near rest, taper **braking** force to prevent jumping across zero. Start with a 0.5 m/s braking fade for a stopped wheel. Bound opposing impulses by the momentum available at that contact, accounting for all braking wheels together. Keep launch from rest available. If a crawl limit changes Fx, recompute the wheel rate and brake reaction from the accepted force so the wheel and body receive the same impulse.
- A stationary brake hold needs a separate static constraint because at u = ω = 0 the rolling equation yields zero. Below 0.3 m/s with deliberate braking, predict motion from non-tire forces including gravity. Solve for opposing impulses that hold the body and wheel at rest within the available combined grip and brake torque divided by R. If either budget runs out, allow rolling or sliding. Keep the existing braced and sleep checks. The idle brake alone cannot latch this constraint.
- Space is a separate mechanical constraint. Set both rear rates to zero on the first step, even in air. Discard their drive share, disengage their coupling and ignore rear ABS. Use the existing locked-wheel force vector −0.85 D (1 + d) × (u, v) / max(0.5, √(u² + v²)). Account for the removed rotational energy as a brake loss. Locked wheels supply no engine thrust.
- On release, the first unlocked solve starts from zero rear rate. Ground reaction and drive spin the wheels up. Do not synchronize them instantly, carry over a service brake cut from the lock or inject an impulse. Front brake and drive stay available throughout. A held handbrake does not cancel a front service brake.

## Power and differentials

### Torque budget

Keep the [current power, launch, reverse and grade limits](../src/physics/car.ts), condition losses, governing, chain speed limit and Formula heat adjustments. Compute the vehicle's signed drive request once per step. Convert its force equivalent to wheel torque using each driven radius. Never allocate the full engine output to each wheel independently.

Use the magnitude of chassis velocity for the existing power envelope so a sideways car cannot unlock more power. Also bound positive work **at the shafts**. A freely spinning wheel can demand far more power than chassis speed suggests. Use the final axle input Tₐ before coupling and the mean of each wheel’s starting and ending rates ω̄. For paired axles require h × Σᵢ max(0, Tₐ(i) ω̄ᵢ / 2) ≤ available wheel power × h, summing over all driven wheels including airborne wheels. For a single driven bike wheel use the whole drive torque. Scale axle inputs together if needed and recompute coupling from the scaled torques. Account for coupling losses separately so they never create more engine power. Use a bounded predictor and correction, with a conservative fallback if necessary.

As a starting tune fade positive drive on an axle as its fastest driven tread approaches 1.35 times rated road speed, beginning at 1.25 times. This is an overspeed guard for unloaded wheels. It cannot brake the body or clamp wheel speed acquired through ground contact. Reverse retains its own throttle taper. Keep idle drive zero and the game's 2% residual service demand.

### Open and limited-slip axles

An **open** axle divides its signed torque Tₐ equally. Each side spins independently. The low-grip side can accelerate rapidly while net road thrust stays small. Never copy the faster speed to its partner, discard excess torque before integrating the wheel or distribute torque in proportion to available grip.

A **limited-slip differential (LSD)** starts with that same equal split. A coupling resists the speed difference, bounded by the available input torque. The pilot uses power-side coupling with no preload. It releases on lift, service braking without drive, handbrake lock and a dead engine. Coupling stays mechanical with aids off.

For equal rolling radii on one axle, define Δ = ωL − ωR using the signed starting rates. Let J = IL IR / (IL + IR). Compute a transfer τ in N·m.

- τ = sign(Δ) × min(K × max(0, |Δ| − δ), b × |Tₐ|, J × |Δ| / h).
- TL = Tₐ / 2 − τ and TR = Tₐ / 2 + τ.
- Each axle preserves TL + TR = Tₐ. The last bound prevents the coupling alone from swapping the speed order. Its instantaneous power is −τ Δ ≤ 0. Require net coupling work −h τ (ω̄L − ω̄R) ≤ 0. Reduce transfer, down to zero if necessary, when the two predicted rates cross and violate that bound. No transfer at equal rates. The same signed rule works in reverse.

| Starting tune | Dead band δ, rad/s | K, N·m per rad/s | Fraction b | Largest torque split |
| --- | ---: | ---: | ---: | ---: |
| Open | — | 0 | 0 | 50/50 |
| Mild LSD | 1.5 | 12 | 0.15 | 65/35 |
| Sport LSD | 1.0 | 20 | 0.25 | 75/25 |
| Trail LSD | 0.5 | 35 | 0.35 | 85/15 |

The dead band allows ordinary inside/outside speed differences. Use different coupling strength for trucks as their inertia increases. Record the calibrated values by model. A locked spool, active yaw vectoring and a coast-side clutch are outside this pass.

**Worked example.** With +800 N·m at the sports car's rear axle, rates of +70 and +58 rad/s, 1.20 kg·m² per wheel and h = 1/120 s, the open axle delivers 400/400 N·m. The sport coupling requests 220, limited to 200, giving 200 left and 600 right. Mirror the rates and the torques swap. Reverse all signs and obtain −200/−600. These are shaft torques before tire reaction. The wheel with 600 N·m can still run out of road grip.

### All-wheel drive

Retain the current front share clamped to [0, 1], equal to 0.5 − cgBehind / wheelbase + frontBias × max(throttle, 0)². Use the model's existing bias and the +0.06 default. For a 50/50 static split and bias +0.06 the shares are 50/50 at zero throttle, 51.5/48.5 at half and 56/44 at full. Reverse uses the static split.

Treat this as a commanded center torque split with independent front and rear speeds. Send each axle's share to its own differential. No hard center lock, automatic transfer of unused torque or extra engine output when a wheel lifts. Under Space the rear share is unavailable. An AWD car with a 56% front share keeps at most that 56%. An FWD car retains its full front share. A RWD car gets zero driven torque until release.

## Driver controls and aids

Retain the five [existing aid flags](67-dynamics-lab.md#light-aids). The saved switch controls the player, and O in the lab temporarily toggles the flags. Toggling does not change tire parameters, differential, angular rate, phase or heat. Turning an aid off clears its pending intervention by the next physics step. AI, pursuit and mission drivers keep their own assistance. A replay can explicitly use player controls.

### Keyboard, stick and pedals

- Identify the **actual steering source** at the input boundary. `byStick === false` also occurs for scripted inputs, AI and older touch controls. Give player keys, including arrows, their own transfer curve. A raw lab command of ±1 still means mechanical lock with steering help off. Update the lab keyboard replay to exercise the same curve as the player and report direct runs separately.
- **Starting tune.** Retain the existing time ramps and fast return. For a held key above 5 m/s use a travel limit of min(mechanical lock, atan(wheelbase × rated lateral acceleration / speed²) + 0.75 × nominal front peak angle). Use the speed-dependent rating in m/s². Blend from full mechanical travel at 5 m/s to this range at 15 m/s. Apply it to the ramped command as an upper bound, preserving small taps. Use the current surface-specific mean nominal front angle. Keep full travel in reverse, at parking speed and with Space held. Keep countersteer available during a slide by adding up to the front axle's angle of travel relative to the nose in the correcting direction, capped at mechanical lock.
- **Final rear-drive calibration with steering assistance disabled.** Reduce the 0.75 allowance linearly to 0.16 between 15 and 24 m/s. The short-wheelbase Maluch uses 0.04 and reaches its road range at 10 m/s. Limit extra countersteer travel to the motion in the correcting direction shared by both axles. This prevents front-axle yaw from adding steering on entry. Check a one-second coasting turn at 45 mph with real keys in both browsers.
- Unwind from the actual rack angle on release, reversal or a change of lock range. No stored key ramp may steer farther into the released direction. Aids can ease a command to center. Only the driver may reverse it. Keep the existing touch curve and steering rate. With assistance enabled use the loaded peak and rear reserve after input mapping. A correcting driver gets the full correcting allowance.
- **Change to [spec 67](67-dynamics-lab.md#steering-and-pedal-checks).** Unaided *player keys* on migrated cars use this speed-dependent range. The 135 mph RS Tron full-lock check remains a direct mechanical command test. Bikes and the snowmobile keep their existing steering mappings. Test the player's high-speed range and short taps separately. No other raw or AI input is silently remapped.
- Preserve the 0.8 m/s forward/reverse pedal crossover, digital corner-braking ramp, analog and direct pedal exceptions, touch handbrake, controller priority and current steering geometry. Steering changes must be measured independently of the new tire forces.

### Slip-based ABS and traction control

ABS remains active in every driving model. Realistic (No Aids) means no steering correction, stability intervention, traction control (TC), trail-braking assistance or mountain bike assistance. Mechanical limits, the tire curve, keyboard mapping and driver brake balance remain.

For |u| ≥ 3 m/s use signed travel slip λ = sign(u) κ. Positive λ means overspeed in the direction of travel. Negative λ means braking slip. Normalize by the wheel's current κp, so the same controller can target different surfaces. Below 1 m/s use the crawl and launch rules. Blend in between 1 and 3 m/s. Use requested drive direction for a launch. Treat opposite-direction wheel motion during braking as braking slip. Clear stale feedback on direction changes and loss of contact.

| Controller | Starting behavior | Limits |
| --- | --- | --- |
| ABS | For a braking wheel reduce commanded brake torque above 1.05 κp of braking slip, restore below 0.80 κp, hold between thresholds. Start with 40 ms for full release and 120 ms for full reapplication. Include a prediction of impending lock. | Per physical wheel. On bikes use one brake actuator and one load-weighted slip observation per pair of contact samples. Never increase the original request, cancel a manual lock or prevent the final stop. Airborne wheels receive mechanical brake torque without contact feedback. |
| TC | Under forward or reverse drive use the largest positive λ / κp over loaded wheels on that axle. Reduce torque above 1.05, restore below 0.85. The 2% brake floor permits TC. Start with 60 ms to full reduction and 250 ms to restore. Use a launch estimate from available load and grip until feedback is reliable. | Reduce axle input before its split so open and LSD behavior survive. Remove drive progressively for a spinning wheel in air via the overspeed guard. Preserve the existing wet loose-ground recovery with smaller targets under large rear lateral slip. |
| Stability control (ESC) | Keep the normal slide and excess-yaw branches, outside-front braking, tip protection and recovery rate from spec 67. Use the mean nominal peak of contacting rear tires. | Combine TC and ESC by the more restrictive permitted drive fraction. Sum pedal and ESC brake demand before ABS. Track requested, allowed and delivered torques separately. |
| Trail braking | Keep the calibrated turn-in reserve and front/rear service split, including straight, direct pedal and Formula exceptions. | Apply to driver demand before ESC and ABS. Do not count a reduction twice. |

Integrate rates per second and clamp the resulting torque fractions to [0, 1]. A new brake application starts with the driver's request. Released pedals do not retain a hidden brake. Keep the idle floor distinct from a deliberate braking request. TC and ABS regulate torques. They never scale tire grip, set ω to a target, cancel a steering command or add energy.

### Deliberate slides

**Starting tune.** Preserve normal protection during ordinary W+D cornering. Permit the following temporary reduction in intervention after a deliberate handbrake turn. This is recognition of a driver's action, with no target angle imposed on the car.

1. **While held.** On cars, Space locks the rears and bypasses steering assistance, ESC braking and ESC engine cut. Clear pending ESC commands immediately and suspend rear TC. Keep front ABS, front TC and available front drive. Record the sign of the first steering demand with magnitude at least 0.4 during the lock, before rack limits and countersteer.
2. **On release.** Require an eligible driver and model, forward speed 8–20 m/s and a service request no greater than 10% at both press and release. Require 60–350 ms of continuous rear lock, a recorded turn direction and yaw above 5°/s into it on release. Require throttle of at least 0.25 or correcting steering within 150 ms of release. During this brief confirmation interval use the reduced response subject to the same overrides. Restore normal limits immediately if confirmation fails. Disqualify the pulse if any wheel encounters ice, a snow layer or water, or if an axle unloads, the car collides, tip protection activates or service braking exceeds 10% at any point in the lock. No benefit for a straight pull, parking, AI, or a fast emergency maneuver.
3. **Allow rotation.** For up to two seconds after release, start the ESC slip cut at 12° outward sideslip, reaching full intervention by 22°. Temporarily increase the yaw allowance from 1.15 to 1.35 times grip-limited yaw, preserving the lower tip threshold. Apply the adjusted limits to yaw steering correction, power reduction **and** outside braking. Halve the maximum steering reserve taken away as the tail moves out. For the rear-drive profile, raise the rear TC reduction threshold to 1.6 κp and the restore threshold to 1.3 κp while on throttle. Keep the ordinary front TC target.
4. **Different drivetrains.** Enable the rear-drive allowance initially on `sport`, then `coupe` and `nightcar`. On the hatchback and RS Wagon allow the same moderate rotation after a pulse while both rears are on exposed dirt or grass, keeping normal driven-wheel TC targets. Each qualifying pulse can renew the window. The fronts must pull the car out between taps. Keep standard ESC on all other models unless their wave specifically validates this behavior.
5. **Recover.** Begin returning to the normal limits on lift with no countersteer, below 8 m/s, at the time limit or once sideslip stays below 3° for 150 ms. Blend back within 250 ms, faster as speed rises from 20 to 22 m/s or sideslip rises from 18 to 22°. Cancel the allowance immediately on service braking above 10%, loss of a loaded axle, opposite spin, forbidden surface, impact, reversing, tip risk, speed ≥22 m/s, |sideslip| ≥22° or yaw above 1.6 times the grip-limited rate. Brake and tip overrides take priority. A new press still enforces the mechanical lock. Turning assistance off always takes priority over an active assist state.

Measure **power-only slides** separately. A driver should also be able to step the rear out with W+D on a powerful rear-drive car. Preserve this with driveline tuning and ordinary assistance. Never require a Space press to enable rear tire spin.

### Steering the sports car with the throttle

Use the coupe as the livelier reference. Test the mid-engine sports car with default aids, ordinary player keys, dry level pavement, a rolling 40 mph entry and 120 Hz physics. Mirror every turn. No service braking or handbrake at any point. Report outward body sideslip separately from the change in direction of the velocity vector. Count a powered slide only with both rear tires loaded, positive rear thrust over 5% of weight, at least one rear slip ratio over 5% and yaw into the bend above 5°/s.

- **Feed in, lift, feed in again.** Hold D for 500 ms, W+D for 1 s, D for 400 ms, W+D for 1 s, then release for 1.2 s. Aim for 5–8° on each application, at least 1.5° more than coasting through the same part of the turn. The tail should stay out under power for at least half a second per application and come back at least 1° on the lift.
- **Hold a steady arc.** At both 30 and 40 mph, hold D for 500 ms and W+D for 3 s. After the first second on power, stay between 4° and 8° with no more than 2.5° peak-to-peak variation. A constant pedal should not repeatedly break traction and regain it.
- **Modulate with keys.** After 500 ms of D at 40 mph, hold D through six 200 ms intervals. Compare coasting, pulsing W for the first 100 ms of each interval, and continuous W. Tapping should give intermediate mean sideslip and an intermediate change in travel direction. A lift should tighten the line.
- **Link opposite bends.** D for 400 ms, W+D for 1 s, A for 300 ms, W+A for 1.1 s, then release for 1.2 s. Also hold W through the change of direction. Turn the path at least 25° each way. Reverse yaw within 250 ms and sideslip within 500 ms of changing keys. Sustain at least 4° of outward powered slip for half a second in each bend, with lower peaks than the coupe.
- **Catch and settle.** Stay below 10° throughout these runs, returning below 3° sideslip and 5°/s yaw after release. Check neighboring entry speeds, small highway corrections, loose surfaces, braking and the existing deliberate slide tests. These angles are measurements, never commands to rotate the chassis.
- **Accelerate out.** From 30, 35 and 40 mph, turn for 400 ms, add W for 2 s, then center steering while continuing to accelerate. With no handbrake pulse, W alone should straighten the car to the same recovery limits within 1.2 s. Keep the rise in ESC brake demand below 4% of vehicle weight in any one step of this exit.

**Sports car calibration.** Require player input, steering, traction and stability assistance, all four tires loaded on dry pavement, and no handbrake or active handbrake window. Accelerate keyboard turn-in between 12 and 44 m/s with six m/s ramps at either end. The peak response multiplier is 1.7 plus 0.4 times brake pedal travel. Keep the normal tire peak, steering range and yaw limit.

**Power through a bend.** Multiply the steering demand into the bend by outward rear slip angle as a fraction of its loaded peak. Clamp to 0–1, apply fully from 14 to 40 m/s and taper to zero at 8 and 46 m/s. Use driver input before assistance unwinds the rack. Move this factor through its full range in 125 ms, or 300 ms when the steering key is released under power. Only the upper half of the blend eases the return to center between powered taps. Lifting or countersteering always uses the quick return. Drop the factor before applying drive on service braking, loss of eligibility, driver change or reset.

- At full blend use a shorter effective ratio in slow bends, then ease drive progressively in fast turns. The post-shift limit is 0.52 times weight on the straight. At full cornering demand it is 0.70 up to 28 m/s, interpolating to 0.21 at 39 m/s. Keep launch, the shaft power ceiling, the LSD and tire curves intact. Apply one quarter of the deliberate slide's rear TC allowance. The separate handbrake window takes precedence.
- In proportion to the blend and pedal, fade out the front steering reserve and raise the normal 4° ESC onset to 5°. Estimate the growth of outward sideslip from yaw rate minus the filtered turn rate of the path over 150 ms. Limit that prediction to ±2°, scale it with current slip up to onset and use it only in the sideslip correction. Keep the separate excessive yaw intervention.

### Braking into a corner and driving out

Check how the car responds when the player makes corrections roughly every quarter second, with the default aids enabled. The earlier runway tests hold a steering key for a full second under power. Also measure late acceleration, brief overlaps of steering and throttle, and the travel direction at the exit.

- On flat pavement approach at 70 or 80 mph. Hold S for 500 ms, add D for 250 ms, hold only D for 500 ms and add W for one second. At 80 mph turn the path at least 2.7° in the first 250 ms of steering while still slowing. Require a powered slide of at least 4° for 350 ms on the exit, with a peak between 5° and 9°. Repeat to the left. Keep straight stops and high-speed corrections intact.
- Start at 45–55 mph. Steer for 250 ms before accelerating. Hold W and alternate the steering key on, off, on for 250 ms each. The rear should start rotating before the driver makes the next correction. Seek at least 350 ms continuously above 4° under power, then straighten on W alone. A lift, braking or countersteering must still take effect promptly.
- At 35 and 50 mph a 150 ms W+D tap followed by W alone for 1.2 s must settle within 9° of the original heading.
- Repeat the approach on the circuit. Measure the closest point to the inside edge, then the delay before W. Verify contact with pavement, actual rear drive, exit heading and recovery. Do not use a handbrake input or require the driver to anticipate the apex to a single frame.

### Lagunitas first turn from the pits

The sports car must also hold a fast line with the default aids. Start the parked car at the pit bay, merge left and accelerate to 128–134 mph near station 1,105 m. Brake for about 1.8 s, steering right after the first quarter second. At 78–82 mph approaching the inside of the turn, switch directly from S+D to W+D. Hold through the crest without touching Space. Keep all tires on pavement through 1,320 m, with positive rear drive, at least 70 mph at the exit and travel within 12° of the exit tangent. Straightening must restore full acceleration. Repeat on the surveyed track with browser key events.

Also brake while steering for 1.5 s, coast under steering for another 1.25 s and return to W at about 80 mph just before station 1,240 m. Apply the same exit criteria. On level pavement brake for 1.25 s from 130 mph, add steering for 750 ms, then accelerate while steering for two seconds. Require more than 38° of travel change in that powered interval, increasing speed, peak sideslip below 9° and prompt recovery on W alone. Mirror the test.

The added driveline pitch moment and the [sustained cornering calibration](68-vehicle-calibration.md#sports-car-sustained-cornering) previously unloaded the front tires and reduced grip together on a long entry. Blend in the fast turn adjustment from 28 to 34 m/s, scaled by the assisted turn factor. At full demand retain 15% of the extra driveline pitch moment and extend the lateral acceleration filter from 1.2 to 5.2 s. Keep the immediate response to actual suspension loads, the peak and sustained tire limits, and the normal pitch from tire forces. Use no track coordinates in these adjustments. Preserve low-speed throttle slides, straight-line acceleration, highway corrections, raw driving and traffic.

### Assisted cornering across the fleet

Share the dry-road aid with other four-wheel vehicles. Use the driver's steering demand and tire slip, independent of the car's ESC thresholds or number of gears. Keep vehicle-specific steering response, engine strength, axle balance, differential, rear slip thresholds and tip protection. Preserve the softer trucks and Formula's heat and aero behavior. Exclude bikes, the snowmobile and tracked vehicles. Keep unassisted and direct inputs unchanged.

- From 80 mph steer for 250 ms and add full throttle for 1.5 s. Check travel direction separately in each interval, in both directions. Aim for at least 1.6° on keys or 0.8° at full stick on initial turn-in in road cars capable of the entry speed. Retain at least 90% of the coasting arc under power with both inputs. Straighten on W alone and recover within 1.2 s to less than 3° sideslip and 5°/s yaw. At 50 mph preserve distinct rear-drive rotation and improve the response of the front-drive cars.
- Run the Lagunitas right at attainable speeds with a rolling start, default aids and fixed keys. Start outside, brake straight for about 250 ms, add D and switch directly to W+D. Reach the inside half of the road, stay on pavement through 1,320 m and exit above 65 mph. Include the coupe near 75 mph, RS Wagon near 79 mph and RS Tron near 76 mph when W goes down. Keep the sedan and hatchback on pavement too.
- Keep the existing 30 and 50 mph off-roader and pickup limits on both surfaces. Preserve the 40 mph rear-drive slides, steering reversals, wet and loose-surface runs and straight-line performance. Compare the lab's full fleet and repeat representative runs with browser key events.

**Shared calibration.** Use the same eligibility and speed ramps as the sports car with these differences.

- Give keys the full response change. For a stick, blend from the normal rate at 65% travel to the faster rate at the rim. Keep the rear-drive multiplier above. For driven fronts, add 2.5 to the rate multiplier, falling to 0.75 extra under full braking as load transfers forward. Give keys up to 0.95 nominal front peak angles of travel beyond the geometric turn instead of 0.75. The loaded slip and tip limits still apply.
- Outside the sports car, blend in metering over 18–24 m/s. On FWD and AWD reach full demand at 75% of rear peak slip. Limit pull in proportion to demand without increasing available engine force. At full demand, interpolate the limit over 22–36 m/s from 0.25 to 0.28 times weight for FWD and from 0.50 to 0.35 for rear drive and AWD. Preserve the sports car's separate after-shift curve. At speed, extend the lateral load filter by up to 4 s on rear drive and the rear-biased RS Wagon, 0.5 s elsewhere.
- Use 62% of the blend and steering change on the long-travel RS Tron. Use 15% on the ten utility and heavy vehicles and Formula. Preserve the trailer torque cap. A slow vehicle may only reach the lower part of the steering ramp.
- In the coupe, Nightcar and police cruiser, allow up to 90% torque reduction when straightening under power. Ramp the request from 25% to 90% of rear peak slip, with full effect within 2% of stick center and none beyond 10%. Change the reduction by at most five per second. Reduce normal ESC onset by 72% of that request as the tires regain grip. The handbrake window still takes priority. Check steering release with both a centered stick and 1.5% residual input.

## Integration and observability

### Starts, handoffs and effects

| Event | Required state |
| --- | --- |
| New parked car, tow, ordinary reset, race grid, stopped race recovery | Zero angular speeds and controller history. Initialize phase consistently. Respect the existing Formula heat rules on recovery. Sleeping vehicles skip the solver. |
| Moving spawn, parked-car takeover already in motion, pursuit start, rolling lab entry or network ownership change without wheel data | After position, yaw rate, velocity and steering are final, initialize each unlocked wheel to its own u / R once. Include the velocity at each hub in a turn. A locked wheel starts at zero. |
| Coasting through the interpolated 70 mph benchmark crossing | Carry the existing slip through the interpolation or interpolate wheel rates too. Do not start the stop on a one-step false lock. |
| Ordinary wake, impact, surface change, wheel lift and landing, aid toggle, driver change on a continuously simulated car | Preserve wheel speeds. Discard controller requests belonging to the previous driver. Never re-seed on a routine update. |
| Car wash, scripted motion and carried vehicle | Script owns visual rotation while it owns motion. Suspend engine and tire reactions. On return to physics seed from actual release motion, including zero when stationary. |
| Remote driver, recorded ghost, ambient traffic and simplified race rivals | Keep current pose-based presentation and ownership. Exact remote spin is out of scope. No extra per-frame network fields or change to replay format. |

Audit [vehicle placement](../src/physics/vehicle.ts), [gameplay handoffs](../src/gameplay/simulation.ts), [lab starts](../src/lab/maneuvers.ts) and [calibration](../src/lab/calibration.ts) for velocity assignments after placement. Provide a single explicit initialization path. Advancing a solver solely to hide a bad starting state invalidates the measurement.

Use solved rotation in local wheel rendering. Keep the current visual orientation of meshes and avoid integrating phase twice. Base tire squeal, smoke, dust and skid marks on measured contact slip speed, load and surface. Preserve the existing lateral threshold. A loaded tire spinning above peak with at least 3 m/s of longitudinal slip can skid even at low road speed. An unloaded wheel emits no ground effects. A parked car holding W+Space on level ground makes no rear skid marks. Retain existing sound and effects budgets.

### Lab outputs

Extend [wheel telemetry](../src/lab/telemetry.ts) and the [keyboard measurements](../docs/dynamics-lab/keyboard.mjs). Keep the lateral slip angle in radians and brake force in N. For migrated models report service and ESC contributions separately. Attribute only the opposing longitudinal ground force to braking, limited by the accepted brake torque divided by R. Exclude rolling resistance and torque used solely to decelerate the wheel. Split the braking contribution in proportion to accepted service and ESC torque. Use the service portion for `deliveredBrake`, bounded by `requestedBrake`, and their combined signed ground contribution for the Formula braking lever correction. For each interval record entry slip for feedback and solved κ₁ using the same frozen u for verification. Add a versioned wheel model label and a steering input source to the result. Report both settings separately and label direct, keyboard and stick runs.

- **Per wheel when recording** — time, axle/side, load, surface/layer, wetness, u, v, Rω, ω, κ, κp, α, αp, Fx, Fy, Dx, Dy, lock/contact, requested and actual drive and brake torques, rolling torque, TC reduction and ABS intervention. Report null contact ratios in air. Keep shaft speed available.
- **Per axle and body** — nominal and final torque split, coupling transfer, engine power limit, driver demand, rack angle, path heading and turn rate, body yaw rate, sideslip, forward and ground speeds, ESC request and delivered brake side, slide allowance state and reason for exit.
- **Summary** — entry and exit speeds, distance, turn angle, peak slip, time with rear overspeed, longest continuous slide, powered time within it, recovery time, peak yaw, collisions and missed gates. Store individual unsuccessful trials as well as successful ones. Show before/after figures, units and thresholds. Avoid per-step history allocation in normal play.

## Verification plan

After approval, write failing unit tests for each increment before changing its runtime behavior. These are acceptance definitions, not results. Use stock vehicles, no damage, flat dry pavement and default aids unless a row says otherwise. Use 120 Hz for reference maneuvers. Feed existing idle pedal demand in gameplay replays. Wheel-only fixtures explicitly set torque inputs and omit idle demand, suspension transients and rolling drag unless specified.

### 1. Isolated wheel and axle checks

For the arithmetic fixture use R = 0.30 m, I = 1.20 kg·m², h = 1/120 s, D = 4,000 N, κp = 0.10, α = 0 and u = 10 m/s. Start rolling at ω₀ = 10 / R. Disable controller modulation. Allow 0.01 N, 0.0001 rad/s and 0.0001 slip-ratio error on the numerical examples.

| Input | Expected output |
| --- | --- |
| T = B = 0 | Fx = 0, no change in ω and no lateral force. |
| T = 400 N·m, B = 0 | Fx = +952.38 N, ω₁ = 34.1270 rad/s, κ₁ = +0.02381. |
| T = 0, B = 400 N·m | Fx = −952.38 N, ω₁ = 32.5397 rad/s, κ₁ = −0.02381. |
| Reverse u, ω₀ and T in each case | Reverse Fx, ω₁ and κ₁. Positive brake capacity never supplies power. |
| Airborne, T = 120 N·m, B = 0, then land on pavement | Δω = +0.8333 rad/s in air, zero body force there. Retain overspeed into the first loaded solve and respect the envelope. |
| On a tire dynamometer hold ω = (u + κU) / R at κ = 0, ±κp, ±4κp on each surface. Use v = U tan α with α = 0, ±αp, ±4αp | Pure longitudinal magnitudes 0, Dx and sliding fraction × Dx at zero angle. Pure lateral curve unchanged at zero longitudinal slip. Combined force and dissipation satisfy the bounds. Mirror signs. |
| One second of zero load under W, then two seconds rolling with throttle and brakes released | No tire force in air. Drive power stays bounded. After touchdown the speed difference decays, with no one-step synchronization or energy spike. |
| Isolated differential, open axle and sport LSD with the worked example and its mirrored and reverse inputs. Bypass engine and aid limits | Match shaft torques within 0.01 N·m. Total torque conserved, coupling work nonpositive. Repeat at equal speed, inside the dead band, at zero input and with one wheel airborne. |
| AWD front share example, then lock and release rears | Match all three fractions within 10⁻⁶. While locked deliver zero rear torque and no reallocation to the front. |
| Solve the same four contacts in opposite enumeration orders | Match forces, rates and body velocities to 10⁻⁶ in their respective units. |

### 2. Sports car pilot

**Numerical and control tests**

- Seed a straight 50 mph start and a steady 45.72 m circle. At 10 m/s on the circle and at the prescribed straight speed, before torque is applied each rolling wheel has |κ| below 10⁻⁵ at its own hub. Repeat on reset and ownership takeover. Confirm that a real skid survives an ordinary wake and switching aids.
- At rest and ±0.02 m/s, apply direct service brake = 1 and throttle = 0 for three seconds. Use direct commands for holds, since S would engage reverse near zero. No brake-induced sign oscillation above 0.02 m/s. From rest with W+Space on level ground, travel under 1 cm in two seconds. At 20 m/s apply Space for 200 ms. Rear rates are zero throughout, then recover continuously with no drive impulse. Keep the [countersteer and mirrored edge cases](04-driving-physics.md#handbrake-and-mixed-surface-regression-checks).
- At 8 m/s on dry dirt, accelerate straight for two seconds with and without TC. With TC off, at least one driven wheel exceeds 1.2 κp for 100 ms. TC reduces total time above that threshold and retains forward motion. At 20 m/s brake fully on soaked pavement. When ABS intervenes, no service-braked loaded wheel stays locked for 100 ms above 5 m/s. Repeat with aids disabled. Test authority independently with a brake request large enough to force ABS in the rig.
- With both rear tires initially rolling at 8 m/s, assign dry pavement to one side and bare ice to the other by wheel identity for the whole run. Use zero steering. Compare two seconds of full throttle with TC and ESC disabled under identical initial conditions. Over the first second the LSD delivers more integrated forward impulse at the high-grip rear contact and a smaller peak wheel-speed difference than an open axle. Swap sides and require mirrored yaw and impulse within 1%. Separately lift one driven wheel and require zero tire force there.
- On level ground and facing down a 15% dry paved grade enter at 5 m/s, brake directly to rest at full pedal, hold for five seconds, then release. After settling, drift under 5 cm during the hold. Roll downhill after release on the grade. On a 30% icy slope the static constraint must yield. Verify forward/reverse crossover and a free coast with no engine work. With the suspension settled and zero steering, total body plus wheel kinetic energy on the level must not grow by more than 0.1% over a five-second unpowered coast.
- Repeat low-speed, launch, slip recovery and brake checks at 30, 60, 100, 120 and 144 Hz **frame** cadence through the game partitioner. Also retain the direct [30/60/120 Hz lab checks](../tests/unit/dynamics-lab-physical.test.ts). Verify no non-finite state, negative loads, duplicate impulses or rate-dependent controller timers.

**Existing calibration gates**

| Maneuver | Pass condition |
| --- | --- |
| [Standing fleet test](../tests/unit/fleet-calibration.test.ts), both settings | 0–60 mph in 3.9–4.4 s, 50–0 mph in 22–25 m. Pull away more than 10 m horizontally on a 25% paved grade in six seconds. |
| [Road-test method](68-vehicle-calibration.md#inputs-and-outputs), both settings, 60 and 120 Hz | 0–60 after one foot in 3.7 ± 0.4 s, 70–0 in 148 ft ±10%, two-direction 300 ft skidpad 1.10 ± 0.05 g. Between rates, standing launch differs by <0.1 s, stopping distance by <2% and lap grip by <0.03 g. |
| Matched assisted turns at 50 and 100 mph, both directions | In the fourth second, within 2% of target speed, more than 1.06 g and less than 1.20 g. Peak sideslip below 10°. Keep at least 95% of the previous first half-second turns of 14.17° and 5.10° respectively. |
| Normal W+D from 30 mph, 1.5 s under power, 1.5 s released | Assisted peak body slip above 4° and below 15°. Finish below 3° with either setting. Retain the 80 km/h double lane change, high-speed taps, lift, trail braking and mid-corner pedal tests. |
| Full stop from 40 mph and release from 10 m/s sideways, dry, either setting | Stop within 30 m on dirt, 44 m on grass and 48 m on sand and mud. Sideways distances below 12.5, 18, 21 and 21 m respectively. Keep the wet and ice ordering, dry sand launch and [Lagunitas browser checks](68-vehicle-calibration.md#handbrake-and-runoff). |

### 3. Keyboard and drift checks

Use the [study's inputs and reference runs](../docs/dynamics-lab/keyboard.md). Run left and right, with telemetry each physical step. Measure **travel** from unwrapped velocity heading, independently of body yaw. For forward motion define outward slip as the positive magnitude of body sideslip when velocity is outward relative to the nose in the intended turn. With the lab recorder, outward slip is +β on a right turn and −β on a left turn. Normalize yaw and travel into the same turn direction.

**Cornering.** From 50 mph hold D for one second, then repeat with W+D. With player steering and active assistance disabled, require at least 28° and 24° of travel direction change respectively. Mean |front axle slip| / loaded front peak over the final 250 ms stays below 2.0 in each. With aids on keep at least 31° and 25°. Repeat with throttle pulses in five 200 ms periods as in the study. Among the 25 duty cycles choose the one nearest 50 mph exit per setup. Both must exit within 1 mph and the unaided turn must reach at least 90% of the assisted angle. A lower exit speed cannot substitute for tighter steering. Report the direct full-lock control separately.

**A powered rear-drive drift.** On dry pavement enter at 14 m/s with default aids. Hold D alone for 500 ms. Add Space for 125, 150 or 175 ms. Release both, hold W for two seconds, then coast straight for one second. Allow a single A press on release, fixed at 0, 100, 150, 200 or 250 ms for **all** runs of that model. Select and publish it before scoring the sweep. Always report the no-countersteer control too.

- At least two of the three timings per direction must give one continuous second at 8–20° outward slip, more than 8 m/s forward speed and more than 5°/s yaw into the turn after release. Travel direction changes by at least 5° into the turn during that second.
- For at least 0.75 s **within that same second**, require W, both rear wheels unlocked and loaded, their net forward contact force above 5% of weight and at least one rear wheel exceeding its free-rolling speed by 5% of |u|. Count coincident samples only. A handbrake skid, stopped burnout or rotating in place cannot pass.
- At all three timings stay below 30° absolute sideslip, avoid reversing, retain at least 8 m/s forward at throttle release and settle below 3° within the final coast second. Report the fastest and slowest successful pulses. Run the same sequence unaided and with only TC or ESC disabled for diagnosis. Aids off must leave the driver free to spin.
- Separately, from rest on the runway use W to reach about 31 mph, then the [sports-car keyboard sequence](../docs/dynamics-lab/keyboard.md#other-keyboard-runs) without Space. Record rear drive and recovery. Compare with the pure W+D hold. Preserve the different character of the coupe and Nightcar when their wave arrives.

**Driver sensitivity.** At 120 Hz the three pulses occupy 15, 18 and 21 ticks. Repeat the central case at 12 and 16 m/s and shift the central pulse by ±1 input frame at 60 Hz. Score these separately. At 14 m/s with default aids both neighboring frames must recover below 3° by one second after lift with peak sideslip below 30°. Record actual applied durations. Never average away a spin or select a new countersteer for each trial.

**High-speed control.** At 50 and 100 mph repeat the existing sustained-turn and emergency correction cases. Verify normal yaw and tip limits on release of Space above 22 m/s, no allowance for straight locks, and unchanged instantaneous cancellation of stability braking and engine cut when assistance is disabled. Test the turn-in, release and reversal inputs with keys and stick. Retain the standard front-wheel steering direction tests during the lock.

### 4. Browser and performance evidence

After implementation add `tests/e2e/81-tire-model.spec.ts` using the existing [controls](../tests/e2e/controls.ts). Run in Chromium and Firefox. Start from rest with real key events for launch, a sweeping turn, a powered slide and recovery on wide pavement. Use a repeatable rolling entry for the dirt and gravel cases. Verify that at least one completed assisted drift meets the same powered criteria on a wide paved section, with wheel contact, controls, speed and surface recorded. Use the lab rig for the exact timing sweep. Check held Space from rest, a simultaneous reversal, O, the saved setting, touch release and a rolling vehicle takeover. Replay the [Lagunitas rejoin](../docs/dynamics-lab/keyboard.md#3-gravel-and-mud) and the existing corner-braking tests. Include an ordinary free-drive run outside the lab.

Measure the physics cost before and after on the same machine and build, separately from scene rendering. Earlier Node 24 measurements on an M1 Max were **0.041 ms** per simulated 60 Hz frame for one active sports car and **0.365 ms** for eight full Formula bodies. The latter is a synthetic workload. [AI racers](64-formula-racing.md) use a simpler speed and lateral offset model. These figures are context only. They do not measure the proposed solver or iPad cost.

- Benchmark matched old/new single sports car and eight active migrated cars on the Lagunitas straight, two 120 Hz steps per frame. Keep placement, map loading, telemetry, AI and inter-car collision work outside the timed section. Warm up, run at least 30 paired batches, alternate order and report median and 95th percentile batch costs per frame. Include a repeated wheelspin/braking case. Measure sleep overhead separately.
- **Physics budget** on the reference Mac is an added median of at most 0.02 ms for one car and 0.15 ms for eight, with added 95th percentile batch cost ≤0.30 ms for eight. No extra ground samples, unbounded loops or per-tire history allocation in play. If over budget, profile contact evaluation, controller work and allocation separately before simplifying the model.
- Compare frame times on desktop and a physical iPad on the same quality preset, route, traffic and weather. Use three warmed 60 s runs per version and device. Flag a median-of-runs increase over 5% in the 95th percentile frame time. Record unavailable hardware as unverified. An emulated viewport measures layout only.

## Fleet rollout

Each wave starts with its own failing unit tests after approval. First capture the previous model's measurements in the same build and keep them available to the lab. Select the new solver by explicit catalog configuration at construction. Normal play has one choice per model. The aid setting never switches tire models. If a wave fails, revert its configuration while keeping earlier passing waves. No save migration or user-facing physics selector.

| Wave | Models | Axle and rollout checks |
| --- | --- | --- |
| 1 · Sports car | `sport` | Sport rear LSD. All pilot checks above, including the browser slide. Keep `formula` and every other model on their current code path. |
| 2 · Drivetrain comparisons | `coupe`, `nightcar`, `hatchback`, `rs6` | Sport rear LSD on the first two. Open front on the hatchback. Open front and mild rear LSD on the RS Wagon. Prove the different behaviors below. |
| 3 · Road cars | `maluch`, `police`, `compact`, `minivan`, `sedan`, `wagon`, `suv`, `rstron`, `webcar` | Maluch rear open, police mild rear LSD. Four front-drive cars open. SUV open at both ends. RS Tron and Webcar open front, sport rear LSD. Preserve pursuit, wet recovery and AWD launch order. |
| 4 · Utility and heavy | `offroad`, `pickup`, `humvee`, `wildland`, `tractor`, `fireEngine`, `plow`, `bus`, `schoolBus`, `transporter` | First five use mild front and trail rear LSD. Fire engine and plow use mild rear LSD. Buses and transporter rear open. Check grades, loose-ground pull, high center of gravity, governed speeds and trailer braking, reversing and jackknife protection. |
| 5 · Formula | `formula` | Sport rear LSD, calibrated separately. Share the same setup in free driving, the lab and races. Keep [Formula 88 handling](64-formula-racing.md#handling), heat, aero, steering, lap and recovery rules. |
| 6 · Two-wheel vehicles | `bmx`, `roadBike`, `mountainBike`, `scooter`, `dirtBike`, `sportBike`, `cruiser` | One rate and inertia per physical wheel, two virtual contact samples per wheel. Sum their road torques in one shared solve. Apply each contact's force once. No axle differential. Preserve linked braking, rider balance, wheelie limits, MTB hop/tricks and downhill control. |

Waves 1–5 cover the 25 cars, trucks, utility and race vehicles. Wave 6 uses a [shared angular speed](../docs/dynamics-lab/rotation.md#bikes) for the two contacts on each bike wheel. The snowmobile's skis and track retain their existing model and remain in the 33-vehicle regression suite. Leave the tank, trailer support geometry, aircraft landing gear, boats, NPC traffic paths and other non-tire systems unchanged.

### Additional wave checks

- **Rear drive.** Repeat the sports car drift sweep in the coupe. With aids on, enter at 40 mph and hold W+D for three seconds without Space. The coupe and Nightcar must each sustain at least one continuous second of powered 8–25° slip and settle below 3° within 1.2 s of lift. Use the same movement, rear-force and overspeed checks as the pilot. Keep the Nightcar high-speed corrections.
- **FWD and AWD on dirt.** On level dry dirt, enter at 14 m/s with default aids. Hold W throughout. Steer D for 300 ms, then repeat four cycles of D+Space for the selected pulse, A for 100 ms, straight for 100 ms, D for 200 ms. Use 125, 150 and 175 ms. Release all keys for one second. Mirror the test. Starting 550 ms after initial turn-in, require at least two timings per direction per car with a continuous second of 8–25° outward slip, forward speed above 8 m/s, turn yaw above 5°/s and at least 5° of travel direction change. All three must remain below 30° and end below 3°. Require positive net front drive averaged over each interval between locks. Rear thrust is unnecessary here. Report the same unaided and speed sensitivity runs as the pilot.
- **Road AWD.** At 4 m/s on ice, full throttle and aids off, the RS Wagon, RS Tron and Webcar must each reach a simultaneous λ > κp on all four driven wheels within 0.5 s. Preserve the existing quarter-to-full-lock power tests with direct controls and keep the RS Tron quicker to 60 mph than the RS Wagon. Verify no center transfer when the rear is locked.
- **Utility.** Keep the [40% uphill dirt results and speed requirements](68-vehicle-calibration.md#playground-tuning-follow-up), wet and dry hill stops, and clean fire-road minima. Use a split-grip test with a lifted wheel on each driven axle. Check at least one complete transporter departure, stop and reverse with the trailer attached.
- **Formula.** Keep 2.5–3.5 s to 100 km/h on warm tires and 215 ± 2 mph terminal speed. Check cold launch, warm high-speed grip, braking balance and the existing workload calculation using delivered contact forces. Verify stopped recovery preserves heat. Repeat practice, a seeded seven-opponent sprint, ghost playback and a LAN takeover or rejoin. Validate the existing simpler AI against player pace.
- **Bikes.** With equal hub velocities, swapping left and right samples must preserve physical wheel rate and total force. Confirm a single service request and a single rotational inertia per wheel. A free-spinning airborne wheel can land on one sample without double torque. Preserve [bike acceptance checks](68-vehicle-calibration.md#3a-bike-braking-and-handling) in both modes. The mountain bike keeps its own Space action.

### Regression policy

Run the [fleet](../tests/unit/fleet-calibration.test.ts), [road](../tests/unit/calibration.test.ts), [weather](../tests/unit/wet-ground.test.ts), [surface](../tests/unit/surface-grip.test.ts), [playground](../tests/unit/playground-tuning.test.ts) and [driving aids](../tests/unit/driving-aids.test.ts) suites. Run `npm run lab` and compare all 33 vehicles at both aid settings after each wave. Require all 924 hill stops, no loss of lane-change speed and no loss of previously clean descents using the existing driver, route, speed, drift and slip criteria. Keep non-migrated vehicles' same-build benchmark outputs unchanged. Report route or fixture changes independently.

Keep the [reviewed Physical baseline](../tests/fixtures/driving/physical.json) and [tolerances](../tests/unit/dynamics-lab-baseline.test.ts) independent of report generation. Preserve the existing comparisons of skidpad grip, both gradients, response time and yaw gain. A material departure requires showing the old and new results and explaining the tradeoff before changing an approved target. Keep archived Classic data intact.

Some current assertions detect force caps rather than the behavior they approximate. Replace only those assertions **for migrated models**, with failing state-based checks first. In particular, measure actual angular overspeed in the ice launch, compare wet-grass intervention over 250 ms from 15 m/s with 2 m/s lateral speed, and compare loose-surface drive, braking and hard lock at controlled equal load. In that wet-grass test keep assisted rear drive positive and below half the unaided mean. Keep the existing two-second wet recovery on straightening. At 8 m/s on each bare loose surface require peak braking force >1.1 times and full locked drag >1.05 times the sustained spinning drive force at 4 κp under the same load. In the [surface checks](../tests/unit/surface-grip.test.ts), compare requested rolling torque divided by R Fz with the local rolling coefficient at steady road speed. Contact force now also accelerates the wheel. Keep first-step checks for manual lock, contact selection and cancellation of disabled aids. Keep distances, recovery and driver input tests. Never regenerate the fixture to make a failure disappear.

### Delivery checklist

- [x] Human review of this proposal before TDD.
- [x] Capture the current sports car and fleet results, including an unmodified player-key reference. Write the failing solver, differential, aid and gameplay unit tests in that order as the corresponding work begins.
- [x] Measure three intermediate sports car configurations against the baseline. First isolate the new tire forces with direct steering. Then compare open versus limited-slip rear drive at identical inputs. Finally add the proposed input and aid tuning. Record the contribution of each change.
- [x] Verify the sports car in both browsers and [publish timing, handling and physics measurements](../docs/dynamics-lab/rotation.md), including misses. The performance figures cover physics only.
- [x] Verify [assisted throttle steering](../docs/dynamics-lab/rotation.md#steering-the-sports-car-with-w) in both directions with the coupe as reference, including steady holds, repeated power, linked bends and straightening on W alone.
- [x] Extend [assisted cornering](../docs/dynamics-lab/rotation.md#cornering-across-the-fleet) across the four-wheel fleet. Check track exits, short keys, stick response and recovery on power.
- [x] Record [desktop frame timing](../docs/dynamics-lab/rotation.md#desktop-frame-times) on the M1 Max. Three warmed 60 s runs per build gave +1.7% at the 95th percentile.
- [ ] Repeat the paired frame-time check on a physical iPad. No device was available for this run.
- [x] Migrate the coupe, Nightcar, hatchback and RS Wagon. Check their powered slides or repeated dirt locks in both browsers.
- [x] Migrate the nine remaining road cars and compare all existing clean descents, hill stops and lane changes.
- [x] Migrate ten trucks and utility vehicles. Keep the off-roader and pickup within 5% of their earlier turns and exit speeds. Verify the 18-wheeler departs, turns without damage, stops and reverses.
- [x] Verify Formula 88 with real W input, heat from contact forces, a solo lap, sprint, ghost and two-client rejoin.
- [x] Migrate the bikes with one shared angular speed per pair of contacts. Add unit tests before each implementation and browser coverage afterward. Record vehicle-specific inertia, axle settings and controller tuning with each wave.
- [x] Update [driving physics](04-driving-physics.md), [the lab](67-dynamics-lab.md), [calibration](68-vehicle-calibration.md), [player guide](../docs/how-to-play.md), lab reports, road test references, relevant vehicle specs and the [roadmap](../ROADMAP.md) as each behavior ships. Remove superseded wheel code only where all users of that path have migrated. Retain the historical comparison data.
