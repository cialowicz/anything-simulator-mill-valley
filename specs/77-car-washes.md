# Car washes

**Status** — Approved and implemented.

Follow the arrows and stop anywhere on the belt before the brushes. A conveyor rolls your car through a curtain of
foam, spinning brushes and a rinse. The blowers chase the last bubbles off the
hood, the exit light turns green and you drive away fully repaired. A wash is
free, even if you just want to take a spotless car through again.

## Two locations

| Sign and map label | Latitude | Longitude | World center (x, z) in meters |
| --- | ---: | ---: | ---: |
| Shineology | 37.890002915229154 | -122.51608171956204 | 2804.35, 1835.33 |
| Mill Valley Car Wash | 37.90129451784441 | -122.52638077916988 | 1899.75, 578.36 |

- Center each tunnel within 0.5 m of its [projected point](../scripts/map-area.mjs).
  Both points fall inside generic houses in the current map. Replace just those
  two footprints, including their collisions. Keep neighboring buildings and
  streets intact. Leave a clear paved route from the street through the wash
  and back out, free of parked spawns, trees and street furniture.
- Give each wash a lit name sign, pavement arrows and a marked stop line.
  Show a bubble icon on the big map and minimap, distinct from a garage wrench.
  List both by name under **Activities → Around town** with a hint to drive in.
  **Go** lands on foot beside the entrance. Drive your own car to the map marker to repair it.

## Taking a ride

Accept the following [vehicle styles](../src/gameplay/vehicles.ts) without a
trailer, excluding Formula variants. The car must be on its wheels, above 0%
condition and free of fire.

`maluch`, `compact`, `coupe`, `hatchback`, `minivan`, `offroad`, `pickup`,
`sedan`, `police`, `sport`, `suv`, `wagon`, `rs6`, `rstron`, `nightcar`, `webcar`.

| Input | Expected result |
| --- | --- |
| Drive an eligible car onto the belt facing in | Show “Stop for a free car wash”. Accept the car's center from 2 m before the yellow line through the first pair of brushes (−12 m to −1.85 m along the tunnel), across the full belt width (±1.5 m). Keep the heading within 30° of the arrows. |
| Stay in that area at or below 1.5 m/s for one continuous second with a clear lane and exit | Start automatically on keyboard and touch. Ease the car into line and pull forward from where it stopped. Reach the tunnel center at 4 s even after a late stop. Turn the entry light red, keep the driver seated and let them look around. Ignore throttle, steering and brakes during the ride. |
| Pass by, enter backwards, leave early or exceed the speed limit while waiting | Clear the entry timer. No wash or repair. |
| Approach on foot, on a bike, in a heavy or special vehicle such as a tank, bus, Formula car or tow rig, or in a wreck | No automatic movement or repair. |
| Another vehicle or person blocks the lane or exit | Wait with a red light. If already moving, stop the conveyor and wash clock until clear. Never move the other occupant or push through them. |
| Exit the car, reset, change location or lose the car before completion | Cancel immediately. Clear effects, sounds and control overrides. The wash grants no repair. Normal exit, reset and travel rules still apply. |

## Eight seconds in the tunnel

Use simulation time. Move the actual vehicle continuously, with its wheels
turning. Keep the car visible in chase view and preserve the driver's choice
of [seat view](58-seat-view.md). Brushes and jets never cause impact damage.

| Elapsed time | What the driver sees and hears |
| --- | --- |
| 0–2 s | Jets hiss from the sides and overhead. Thick white and pastel suds cling to the hood, roof and windows. Loose bubbles rise around the car. |
| 2–5 s | Striped rollers spin down both sides and sweep over the roof with a rhythmic swish. Fluffy clumps of foam tumble off the car. |
| 5–7 s | A rinse arch sprays sheets of water that wash the foam down the glass and body. |
| 7–8 s | A gust from the dryers blows the droplets and stray bubbles off the back. A chime and green light signal the exit. |

Keep the HUD readable. Respect sound settings. On Low, use fewer bubbles and
droplets while keeping all four stages visible. Stop emitting particles and
playing wash sounds when idle.

## Repair only

At 8 s, stop clear of the brushes, restore control and show “All clean! Car
repaired to 100%.” Apply the [damage repair](14-car-damage.md) once to the
same car. Restore full engine power, smooth all dents, replace broken glass
and clear damage smoke and steam. Keep the car's paint, tires, fittings,
ammunition and ownership. Leave player health and wanted status alone.
No [garage panel or reload](21-garage.md), fee, reward or saved progress.
A new ride requires approaching the entrance again.

## Browser checks

In Chromium on Low, a damaged pickup passed through [Shineology at noon](../docs/car-washes/shineology.png)
in chase view and [Mill Valley Car Wash at night](../docs/car-washes/mill-valley.png)
from the seat. At Mill Valley the pickup drove past the stripe and stopped
more than 2 m down the belt. Both trips kept the three remaining rockets. Double-tapping **E**
on the conveyor ended a third trip with the damage intact. In a separate
[two-player test](../tests/e2e/31-multiplayer.spec.ts), the driver selected a
personal RS6 so earlier damage to the town's RS6 could not affect the ride.
The driver used the on-screen **Use** button. The other player saw the dent during the ride and
saw it disappear at the exit. These checks used desktop browsers.

## Delivery checks

- [x] After approval, write failing unit tests for both sites on the real map,
  lane clearance, entry boundaries, vehicle eligibility, blocked lanes,
  stage timing, cancellation and repeat visits.
- [x] Check both edges of the belt and a late, off-center stop near the brushes.
  Verify the conveyor pulls forward from that spot and repairs only at the exit.
- [x] Test a dented car at 25% with cracked glass and three rockets left.
  It stays damaged until completion, then has 100% condition, full power,
  intact glass, no dents and exactly three rockets. Check a pristine car too.
- [x] Implement both washes. Verify normal garages still repair and reload.
- [x] Add [browser coverage](../tests/e2e/) in `77-car-washes.spec.ts` after
  implementation. Drive through both sites, verify the four stages and repair,
  drive away under player control and cover an interrupted ride.
- [x] Inspect chase and seat views, day and night, keyboard and touch. Check
  that a second player sees the car travel through and its dents clear at the
  exit. Update the [guide](../docs/how-to-play.md), related specs and
  [roadmap](../ROADMAP.md) with the verified behavior.
