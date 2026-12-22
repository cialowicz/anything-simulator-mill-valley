# Ridge Lap Times

**Status** — Implemented

Drive anything with wheels across the start/finish line at [Lagunitas Ridge](64-formula-racing.md) and the clock starts. Finish the lap and you've a time to beat, with a ghost of that lap to chase. Every vehicle has its own best and its own ghost, so the bus and the 18-wheeler are worth a lap too.

## A lap

- **It starts by itself.** Cross the line forward in any car, truck or bike. There is nothing to sign up for, and nothing to end.
- **Every lap is a flying lap.** Crossing the line at the end of one starts the next.
- **From the pits.** The line runs across the pit lane too. Crossing it there starts a lap, so you can drive straight out of the pits against the clock. It never finishes one.
- **Around the whole circuit.** The lap is divided into 64 gates about 82 m apart, passed in order. They reach out to the barriers, so running wide on the grass or through the gravel costs only time.
- **What loses a lap:** cutting a corner past a gate, turning back for more than two gates, leaving the circuit, getting out, a reset or a tow, a wreck, changing the [driving model](82-driving-model.md) on the way round, or half an hour. The clock says why. The next crossing starts afresh.
- **Not while something else is running.** A job, a time trial, a story mission or a [Formula race](64-formula-racing.md) keeps its own time. Aircraft and boats aren't timed.
- The clock is the game's own, so pausing pauses the lap. The crossing is worked out between steps, to a hundredth of a second.

## Bests

- **One for each vehicle**, whichever one of that model you drive. A Formula 88 on its own is timed like any other. Its [Practice](64-formula-racing.md) keeps a time and ghost of its own.
- **Realistic is kept apart.** The [Default model](82-driving-model.md) has more grip in the corners. A vehicle that it handles has one best in Default and another in the two Realistic models. A vehicle that it leaves out, such as a bike or the 18-wheeler, has one.
- **Yours, in your browser.** In a LAN town every player has their own times and sees their own ghosts. They go in the [backup](41-menus.md#your-save) and are cleared by Start over.

## The ghost

- **The lap you're trying to beat,** driven by the same model of vehicle: see-through blue, like [Practice's](64-formula-racing.md). The 18-wheeler's trailer follows as it did.
- It sets off as you cross the line. It fades as you close in, so it never hides the road, and nothing collides with it.
- A quicker lap replaces it. The new ghost starts with the lap that follows.
- [Time trials and rally stages](24-activities.md#ghosts) have ghosts too, recorded and drawn the same way (`src/gameplay/ghost-path.ts`).
- **Saved small.** Position and heading five times a second, as the differences between whole centimeters and thousandths of a radian. A two-minute lap is about 10 KB, so all 33 vehicles fit in the browser's storage. Laps over four minutes are sampled less often.
- A save that's damaged, from another version, or impossible (too quick, or with a jump in it) is ignored for that vehicle alone.

## On screen

While you're driving on the circuit, the lap clock takes the mission panel's place:

| Part | Shows |
| --- | --- |
| Vehicle | Which best this is |
| Clock | This lap, or **Cross the line to start** |
| Gap | Ahead of the ghost (green, −) or behind (orange, +), from the last gate |
| Last, Best | The last finished lap and your best in this vehicle |

A finished lap shows its time and how it compares for a few seconds. The grandstand cheers a best.

## Any vehicle in the pit lane

- **The board** by the pit lane, **ANY CAR**, a few steps from the sports car at the racetrack's arrival. On foot, **E** (or **Use**) opens it.
- It lists every car, truck and bike in the [Your car](25-your-car.md) sections, each with its best lap in the current driving model.
- **Pick one** and you're sitting in it in the pit lane, facing the exit, with the clock ready to start at the line.
- **Delete** puts it back in the pit lane, repaired.
- One at a time: picking another takes the last one away. Left behind, it goes when you're out of sight, like a car taken from traffic. In a LAN town the others see it like one of those.
- Not while the police are after you or a mission has you, by the rules of [fast travel](13-navigation.md).

The Activities tab's **Racing & time trials** section has a **Lap times in any vehicle** row, with how many vehicles you've set a time in and your quickest. Its button takes you there and opens the board. The game stays paused, with the mouse free to pick, until you choose a vehicle or cancel.

## Verification

- Unit tests (`tests/unit/hot-laps.test.ts`) drive the tracker around the real circuit: starting, finishing and restarting, the pit lane, each way to lose a lap, both frame rates, the split at each gate, one best per vehicle and per kind of handling, the saved size, damaged saves, and playback within 20 cm of the lap that was driven.
- Unit tests on the real map check that every vehicle on the board fits in the pit lane clear of the walls and parked cars, and drives out of it.
- `tests/e2e/83-ridge-lap-times.spec.ts` opens the board from the Activities tab with the mouse free, picks the bus and starts a lap, and does the same on a touch screen before Play was ever pressed.
