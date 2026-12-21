# Driving Points

**Status** — Implemented

Slides, near misses and jumps score points as you drive. String them together and they multiply. Crash and you lose the lot.

## What scores

| Feat | When | Points |
| --- | --- | --- |
| **Slide** | At least half a second with the car 12° or more off the way it's going, above 18 mph | Angle × speed, for as long as it lasts: a 30° slide at 55 mph is worth 150 a second. At most 1,500 a slide |
| **Near miss** | Passing a car in traffic within 1.2 m without touching it, at 27 mph or more and closing on it (or it on you) at 22 mph or more | 100, and 4 for each m/s between you |
| **Jump** | Every wheel off the ground for half a second, landing on your wheels | 250 a second |

- **A slide to the other side is a new feat.** Swing from one bend into the next and each slide counts.
- **Moving cars only.** People and animals never score, and nor do cars parked or waiting at a light.
- Any car, truck or bike. A [Formula race](64-formula-racing.md) has its own scoring.

## The chain

- **Each feat multiplies the chain:** two are worth double, three triple, up to five times.
- **Drive on cleanly for 2.5 seconds** and it's banked. A slide or jump still going holds the clock.
- **You lose it** when the vehicle is damaged, when it spins past 110°, or on a reset. Getting out banks it.
- Your total and your best chain are kept in the browser, in the [backup](41-menus.md#your-save), and are cleared by Start over.

## On screen

The feat, the chain and its multiplier show in large type above the car while a chain is alive. They turn green when it's banked, with **Best chain!** when it is, and orange when it's lost. Nothing shows until you score, and it never takes the mouse or a touch.

## When

Driving anywhere on your own time, on a [timed lap](83-ridge-lap-times.md), in a [time trial](24-activities.md#time-trials) and on a [rally stage](85-rally-stages.md). Not in a job, a story mission, a match or a race on foot, where it would only be in the way.

The Activities tab's **Racing & time trials** section has a **Driving points** row with your best chain and total. Its button takes you to the sports car at Lagunitas Ridge.

## Verification

- `tests/unit/driving-points.test.ts` checks each feat's edges and worth, the multiplier, banking and losing the chain, at 30 and 120 steps a second, and the saved record. It also flicks a real car, and passes one in traffic.
- `tests/e2e/84-driving-points.spec.ts` slides a car and reads the chain on screen until it's banked.
