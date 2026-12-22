# Formula 88 · Runoff, sparks and exhaust flames

**Status** — Approved and implemented. Extends [Formula racing](64-formula-racing.md)
and preserves the [clean Practice ghost](70-formula-contact-and-ghost.md).

## 1. Keep racing after a trip through the gravel

Separate **race progress** from **clean lap eligibility**. In AI and LAN races,
extend each of the 64 timing gates across the available runoff on each side,
including the finish. Use the surveyed barrier faces at that station. At a pit
opening use the normal track edge plus runoff on that side. Preserve at least the
existing 1.6 m edge allowance for a valid crossing. Keep the gate height check.

| Input | Expected result |
| --- | --- |
| Cross a gate forward 4 m beyond the asphalt in a 5.5 m runoff, or 12 m out in a 14 m gravel bed | Credit the gate once. No missed gate message, forced recovery, clock adjustment or extra lap. Grip loss and the distance driven determine time lost. |
| Stay wide through two gates, rejoin, then finish lap three | Keep position based on actual progress. Record the finish at the interpolated crossing time. A trip off track excludes that lap from best clean time only. |
| Cross the finish in the runoff on the track side of the wall | Count the lap, including on the final lap. |
| Bypass the finish behind the pit wall, cut across the infield, pass underneath the track, reverse, teleport or recover | Keep ordered gate, direction, height and jump checks. No credit for skipped gates. A genuine missed gate still offers recovery. |
| Repeat in Practice | Keep existing Practice gate and clean-lap rules. A wide lap cannot replace the saved time or ghost. |

Apply the same race rules to human drivers and AI in the local and host race
directors. Leave tire grip, vehicle handling and recovery controls unchanged.

## 2. Make the car's movement visible

Use short bursts on the player's Formula 88 and nearby rivals in Practice,
AI and LAN races. Your own car has them everywhere else too: from the board by the
[pit lane](83-ridge-lap-times.md), as Your car, or on any road in town. (Until 2026-12-21 only the
events had them, so laps against the clock showed none.) The following values are initial in-game tuning.

| Input | Expected result |
| --- | --- |
| Brake at 75% or more from at least 30 m/s on pavement | A shower of white-hot sparks streams back from the floor for a quarter of a second as the nose loads up. Holding the brake produces no continuous stream. Re-arm below 50% brake. |
| Hit a bump or compression on pavement at 20 m/s or more, with a wheel reaching 85% of suspension travel | Trigger a burst even off the brakes. Re-arm below 65% travel. Allow at most one combined burst per car every 0.30 s. |
| Run at 60 m/s (134 mph) or more on pavement | Downforce holds the floor down on the road, and it scrapes: a small burst every 35 m or so, two a second flat out. |
| Cruise below that on smooth pavement, crawl in the pits, drive on gravel or go airborne | No new sparks. Existing ones fall, bounce, cool from white through amber to red and fade within 0.8 s in world space. |
| Upshift under power at 50% throttle or more | Two quick pops from both modeled tailpipes, the first a fireball up to 1.1 m long. Match the engine's gear change even with sound muted. |
| Downshift above 8 m/s | Two smaller pops, up to 0.75 m. |
| [Lift off at high revs](86-rally-cars.md#lifting-off) | Four or five uneven pops in half a second, up to 1 m. Steady gear, idle and reverse produce no flame. |
| Spawn, recover, resume after a stale LAN pose or change views | No false burst or replay of old shifts. Pause freezes effects. Leaving the event clears them. |

**Pops and bangs (2026-12-21, by request).** The flames were two flat orange cones that made no sound, and the
sparks one tidy row of short sticks. Now:

- Every pop on the car you drive bangs, in or out of a race: a sharp crack, brighter and shorter than the
  [rally cars'](86-rally-cars.md#flames-on-the-shift), louder for a bigger flame. Rivals' flames are silent.
- Each flame is the rally cars' ragged fireball with a white-hot core, with embers and a
  soft glow round it and on the road. No light is cast on anything else.
- A strike streams sparks for as long as it lasts instead of dropping them in one frame, so there's no row. Most are
  fine and quick; one in six is a bigger ember that flies higher and bounces. Each is a thin streak along its
  motion past the car, so at speed they rake back. The road glows where the floor scrapes, fading out with no visible rim even at night.
- The same number fly at any frame rate.

Follow the car's orientation and pitch. Keep flames attached to the exhausts
and leave the driver's sightline clear. No effects on the practice ghost,
garage preview or parked cars. Effects never change speed, damage or timing.

Use player brake input, wheel contact, suspension travel and the existing
gearbox logic. For rivals without wheel telemetry, infer braking and shifts from
continuous speed samples and bumps from changes in track grade. A rival has lifted off once it slows faster than 3.2 m/s². Ignore jumps
and contact corrections. No new LAN messages. Reuse a fixed pool of at most
384 spark streaks and two flame tips per active car, cull beyond 120 m, and
avoid shadow casters, dynamic lights and per-frame mesh creation.

## Verification

- [x] Before implementation, test both runoff sides, asymmetric widths, pit and tunnel exclusions, final-lap timing, Practice records, trigger thresholds, cooldowns and resets.
- [x] After implementation, exercise an AI sprint and a two-client LAN crossing through runoff. Verify a clean Practice record survives a wide lap.
- [x] Check chase and cockpit views under braking and shifting, including a rival, muted sound, pause and recovery. Verify bounded effects at 30 and 60 fps and release after repeated exits on a mobile WebKit profile.
- [x] Update the racing guide, original timing spec and roadmap with the shipped behavior.
- [x] Take a Formula 88 from the pit board outside any event: it flashes on an upshift and sparks under braking, and both stop when you get out.
- [x] (2026-12-21) Off the gas at high revs it pops at least three times and sparks again under braking, and a shift's first bang is a full, sharp one (`73-formula-runoff-and-effects.spec.ts`). `formula-effects.test.ts` holds the same number of sparks at 30, 60 and 120 fps, and `engine-dsp.test.ts` the V12's overtones, growl and rising loudness.

### Mobile memory check

On macOS WebKit with the iPad Mini profile, Medium graphics, touch input and
traffic off, repeat three Practice sessions with a saved ghost and simulated
braking and shift bursts. The engine reported 164.63 MiB of graphics memory
in each session and 164.58 MiB after each exit. The effects entity was gone
after each exit. One 1,056-vertex position and color buffer takes 16.5 KiB
(11,592 vertices and 181 KiB since 2026-12-21, for the bigger flames and showers;
the memory figures here are from before that).

Page peak excluding graphics measured 2,009 MiB against the 2,100 target.
Total held memory including graphics measured 1,895, 1,398 and 1,419 MiB
2.6 seconds after each exit. The first exceeded the 1,600 target. This is a
single cleanup check. Physical iOS crash rates remain unverified.
