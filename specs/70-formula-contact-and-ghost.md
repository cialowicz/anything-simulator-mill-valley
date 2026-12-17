# Formula racing · Car contact and practice ghost

**Status** — Approved and implemented. This replaces the non-contact rule in
[Formula racing](64-formula-racing.md#4-from-the-menu-to-the-flag). The existing garage,
three-lap format, handling, AI difficulty levels and clean-lap rules remain in place.

## Racing wheel to wheel

Enable contact by default between active racers in AI and LAN races, including AI
against AI. A driver can defend a line. A rival coming up behind must brake or move
into an open lane to pass. Keep the response forgiving. A brush should cost a little
speed or track position. A hard hit can spoil a corner. Race contact alone causes
no permanent damage, automatic retirement, penalty or loss of a clean lap.

Use the Formula car's footprint, orientation and height. Check the path between
updates so fast cars cannot pass through each other. Resolve closing motion along
the contact normal, preserve tangential motion and limit rotation. Separate resting
overlaps without adding speed. Apply the response to the player's actual car and to
the AI's speed and lane motion so the next steering update keeps the result.

The local race director resolves offline contact. On LAN the host resolves each
impact once, including those involving AI. Each client applies its own correction
once, even if a snapshot repeats. Keep race cars out of duplicate town collision
handling. Ignore stale poses and discontinuous jumps. After recovery or reconnect,
fade a car while it overlaps another racer and restore contact once clear. A driver
cannot use a correction or recovery to skip a gate.

| Input | Expected result |
| --- | --- |
| Hold throttle through the five lights, then race from the grid | No contact before green. The field retains its staggered launch and smooth merge. |
| Run two cars side by side at 40 m/s with 0.25 m clear between them | Neither changes course or speed because of the other. |
| Brush doors at 40 m/s with 1 m/s of lateral closing speed | The cars separate and each retains at least 95% of its forward speed. Neither spins. |
| Drive at 50 m/s into the back of a car doing 35 m/s on a straight | The trailing car slows, the leading car gains speed, and the cars stay in order through impact. The collision adds no kinetic energy. |
| Approach a slower car with a clear passing lane, then repeat with both lanes blocked | AI passes through the gap on the first run and brakes on the second. |
| Cross over a vehicle in the access tunnel, or pass a retired or finished racer | No contact. Other free-driving collision rules remain unchanged. |
| Repeat a LAN impact update, then recover into traffic | One response per car. No second shove, sudden launch or free gate. Both clients resume normal contact once separated. |

## Beat your best lap in Practice

Record the player's fastest clean **Practice** lap at Lagunitas Ridge. Store one
record across liveries. A translucent, cool-blue Formula 88 replays the actual
drive, including the player's braking points, line and elevation. Fade it further
near the camera so it leaves the road visible in both views. The ghost is silent,
has no collision body and never participates in timing, standings or LAN traffic.

Use the existing interpolated start and finish crossing times. Play by elapsed
simulation time, interpolating between recorded poses. Keep the best time and
recording together as one versioned [progress save](../src/gameplay/saves.ts).
Keep only the best and current lap in memory, bound the recording size, reuse
the Formula meshes and release the actor on exit. If storage is unavailable, keep
the best for the current session. Ignore corrupt or incompatible recordings.

| Input | Expected result |
| --- | --- |
| Start Practice without a saved lap or drive out of the pits | No ghost on the out lap. The first forward crossing starts recording. |
| Finish a clean 1:45.000 lap | Best reads 1:45.00. The ghost begins that run at the same crossing as the next timed lap. |
| Brake earlier, pause for five seconds, then resume at a different frame rate | The ghost pulls ahead under braking, freezes with the simulation and resumes at the same lap time. Replay passes recorded checkpoints within 0.05 s at 30 and 60 fps. |
| Drive through the ghost or fall behind by the finish | No impulse or obstruction. The ghost disappears at its recorded finish and waits for the next timed start. |
| Tie the best, run slower, cut a corner, miss a gate or recover | Keep the existing best and replay. A reset never splices a teleport into the saved lap. |
| Beat the record cleanly, change livery and reload | The new time and path return together. Start over clears both. |
| Enter an AI or LAN race | No ghost. Race results and other drivers cannot replace the practice record. |

## Verification

- [x] Before implementation, add unit tests for impact response, passing, blocked lanes, recovery, repeated LAN updates, recording, playback and save validation.
- [x] After implementation, test AI contact, a two-browser LAN impact and a practice personal best through the garage UI. Retain the launch and three-lap regression checks.
- [x] Check repeated practice entry and exit against the existing [WebKit memory measurements](64-formula-racing.md#memory-check), and update the racing guide, original spec and roadmap.

Chromium and Firefox both passed the garage, AI contact, saved replay and two-client LAN checks. The browsers ran on one machine.

### Practice memory

Compared with `f6abf1bb` on macOS WebKit using Medium, touch input, traffic off and direct entry at Lagunitas Ridge. Each run included three Practice sessions with a simulated clean 105 s lap each. Page peak excludes graphics. Held includes graphics 2.6 s after the third exit. Values in MiB show the median and range for three tablet runs and a single phone run per build.

| Profile and measurement | Before | With contact and ghost |
| --- | ---: | ---: |
| iPad Mini page peak | 1,885 (1,823–1,926) | 1,813 (1,812–1,849) |
| iPad Mini held | 1,364 (1,327–1,653) | 1,650 (1,320–1,663) |
| iPhone 15 Pro page peak | 1,898 | 1,841 |
| iPhone 15 Pro held | 1,814 | 1,849 |

All peaks stayed under 2,100. Both builds sometimes exceeded the 1,600 held target. The higher tablet median warrants monitoring. Large differences were already present before entering Practice. Within each run graphics memory stayed flat across exits and held memory after exit three was within 14 MiB of or below exit one. These samples cannot establish equivalence or predict crash rates on physical iOS devices.
