# Grandma Dot’s speedboat trip

**Status** — Approved and implemented, 17 December 2026. Extends [Speedboat challenges](47-speedboat-challenges.md). See the [play guide](../docs/how-to-play.md#speedboat-challenges).

Dot needs powdered sugar for a batch of cookies. Her sister Ruth is coming back to Angel Island for the first time since the two of them set a speedboat record in 1968. Dot wants the player to deliver the cookies. She also wants to see if that record will survive the afternoon.

![Three connected courses on the game map, from Richardson Bay Marina to Tiburon, Ayala Cove and Horseshoe Cove](../docs/speedboat/dots-route.svg)

## One trip, three ways to drive

| Leg | Route | Challenge | Finish | Par |
| --- | --- | --- | --- | --- |
| 1 · Grandma’s Sugar Run | Richardson Bay Marina → Corinthian Yacht Club, 5.9 km | Carry three sacks gently around Belvedere. Five guide gates mark the safe line. | Stop by Dot’s dock in Tiburon. | 3:38 |
| 2 · Cookie Tin Slalom | Corinthian Yacht Club → Ayala Cove, 2.2 km | Weave across Raccoon Strait through eight gates with Dot’s blue cookie tin strapped aboard. | Pass gate 8, then slow down for the handoff to Ruth at Angel Island. | 1:45 |
| 3 · Golden Gate Dash | Ayala Cove → mouth of Horseshoe Cove, 6.0 km | Chase the sisters’ lavender pace boat through seven gates past the west side of Angel Island and down the Sausalito waterfront. | Cross gate 7 at speed, with open water ahead. | 2:50 |

### 1 · Sugar Run

> **Dot** — “I need three sacks of powdered sugar. Two for the cookies and one because I’ve seen you drive.”

Keep the [sugar physics](47-speedboat-challenges.md#the-sugar), sacks, white puffs and warnings. Give the driver a chance to correct before losing sugar. Show **Ease off** when smoothed acceleration reaches 5 m/s², **Spilling** above 6, and clear the warning below 5. Keep the percentage visible. The five gates are optional, so a wide, smooth turn is a valid choice.

At the dock, Dot waves and gives her existing verdict on the load. With any sugar left, add “Take the blue tin to Ruth at Ayala Cove. Mind the lid. That’s our logbook.” An empty delivery gets the empty-sack line and a retry. The standalone slalom remains available with a spare batch.

### 2 · Cookie Tin Slalom

> **Dot** — “Ruth used to call the turns. I’d steer, she’d shout, and somehow the cookies always made it. Eight gates, then pull up easy at Ayala Cove.”

The first two turns are wide. Gates 4–6 tighten the rhythm. The last two straighten the approach into the cove. Highlight the next gate in gold and preview the following one in orange on the minimap. Tell the player when a gate was skipped. The tin stays secure through hard turns, so the player can push harder here.

Ruth waves from the Ayala Cove dock. On delivery, remove the tin from the boat. Show its open lid on the result card with **Dot & Ruth · 1968** and three handwritten times. Give the times text equivalents.

> **Ruth** — “She told you I called the turns? I drove the last mile. Go on, turn the lid over. Think you can beat us?”

### 3 · Golden Gate Dash

> **Dot** — “All right, she drove the last mile. I was holding the cookies. Seven gates to Horseshoe Cove. Let’s see what you’ve got.”

Show the time to beat before launch even when picked first. A translucent lavender speedboat follows the route on the challenge clock. It starts alongside, accelerates from rest and banks into the turns. It has no collision, wake force, traffic AI or network presence. It crosses gate 3 at **0:53.0**, gate 5 at **1:43.0** and gate 7 at **2:42.0**. It disappears at the line. Keep the player’s run going when the sisters finish first.

At gates 3 and 5 show the difference from the lid for three seconds, e.g. **1.4 s ahead** or **0.8 s behind**. Use elapsed times rounded to tenths for display and comparison. Equal times show **Level**. At the finish, beating 2:42.0 through all seven gates puts the player’s name and time below the sisters’ on the lid. Save the fastest qualifying time and show it on later visits. Keep their original time as the opponent.

- **New record** — Dot says “Ruth, get a pencil. We’ve got a third name for the lid.”
- **Clean tie** — Ruth says “Dead even. Split the last cookie?”
- **Clean but slower** — Show the gap. Dot says “You should’ve heard Ruth cheering for you. I’m beginning to wonder whose side she’s on.”
- **Missed a gate** — Show the count and **All 7 gates needed for the record**. A faster shortcut still earns its ordinary score. Never claim a record on a missed gate.

## Playing straight through or picking a leg

- Keep Dot on the Tiburon dock and her single [Activities row](46-activities-tab.md). Show each available leg’s endpoints, goal, par and best. All three are selectable from the outset. Standalone briefings introduce Ruth as Dot’s sister and co-driver. No prior delivery, medal, time of day or cutscene is required.
- After a nonempty sugar delivery or the tin handoff, offer **Y · Next leg** and a **Next leg** touch action for the existing 30-second retry window. Show the next destination. Choosing it opens the next briefing with **Let’s go!** and **Stay here**. The latter leaves the player at the finish. Ignoring the prompt leaves the boat under normal control. No automatic launch or trip back to Dot.
- Start each leg stopped, repaired and pointed at gate 1 in the same Richardson Bay speedboat. Reset only that leg’s clock, cargo, gates and pace boat. **Delete** or **Retry** repeats the current leg. Preserve the existing quit, exit, capsize, weather and launch restrictions. Exiting, starting another activity or expiry clears the next-leg prompt. Recheck availability on launch. Never move an occupied boat out from under another player.
- On the HUD, name the destination and show the next gate and distance. Within 250 m of an eligible docking finish, show **Slow to a stop** until stopped. The dock circle, beacon and minimap agree. Use short, one-time lines at landmarks, e.g. at the Belvedere turn, “Dot · Give that point some elbow room.” Keep spill warnings, splits and docking instructions readable over chatter. Clear cues on retry or exit.

## Rules and route checks

- Keep IDs `sugarRun`, `slalom`, `goldenGate`, levels 1–3, old bests, medals and journal entries. An old score cannot establish a time on the lid. Missing or invalid record data loads as no record. Keep the new time independent of best points.
- Sugar earns 60 times the fraction delivered. Each other leg earns 60 times the fraction of gates passed. Keep [time scoring, rounding and medals](47-speedboat-challenges.md#scoring). A capsize or timeout never counts as a delivery, finish or record. Only successful arrivals advance the trip.
- Keep 28 m gates. A forward crossing between buoys counts once. Taking a later gate forfeits skipped ones. A missed final gate stays targeted until crossed correctly. Both docking circles require distance ≤25 m from the marker and speed <2 m/s. The slalom also requires gate 8. A dash finish requires gate 7.
- The map shows course centerlines in game coordinates. Launch within 250 m of the named dock. Place the Ayala handoff about 40 m west of its pier, away from moored boats. Leave at least 300 m of clear water past the dash finish. Check depth ≥1.5 m and 3 m clearance from solids every 3 m along each leg, at gates and at both endpoints. Keep the [winter ice checks](48-seasons.md) for each course independently. Missing required docks disable affected routes. Without Dot’s dock or the challenge boat, omit the activity.
- The calm-water autopilot takes every gate, earns at least silver on each leg and beats the sisters’ record. The minimap scales to include the following gate and returns to docking scale for the handoff.

## Acceptance checks

Unit coverage lives in [speedboat-challenges.test.ts](../tests/unit/speedboat-challenges.test.ts) and the activity, ice and touch suites. [Playwright](../tests/e2e/71-grandma-dots-speedboat-trip.spec.ts) checks the keyboard and touch flows in Chromium and Firefox.

| Input | Expected result |
| --- | --- |
| Drive all three routes on the loaded map | Three distinct starts. Each subsequent start is within 250 m of the previous finish. The real boat can take every gate, finish each leg with at least silver and beat the sisters on a clean fast run. |
| Cross the sugar warning thresholds, then deliver 75% at par | The warning precedes loss. The result is 45 sugar + 40 time = 85, silver. The tin run is offered. Zero sugar offers retry only. |
| Reach Ayala without gate 8, then cross it and approach the marker | No early handoff. At 25 m and 2 m/s the run continues. At 25 m and 1.9 m/s it ends. Six gates at par yield 85 points. The lid appears once. |
| Pass gate 3 at 51.6 s and gate 5 at 103.8 s | The HUD reads 1.4 s ahead, then 0.8 s behind. Retry resets both clocks and split messages. |
| Finish the dash in 161.9, 162.0 or 162.1 s with all gates | Only the first beats the record. The second ties and the third trails by 0.1 s. Six gates at 161.9 s cannot earn the inscription. A slower replay cannot erase it. |
| Load a pre-update save, then set a record and reload | All three bests and medals survive. The lid gains a time only after a qualifying finish, including when the old points best was 100. |
| Choose a later leg first, retry, cancel continuation, or start when frozen | Briefing makes sense on its own. Retry uses that leg’s start. Cancel leaves position and progress unchanged. No frozen course launches. Flight challenges are unaffected. |
| Browser · keyboard and touch | Use Dot’s menu, deliver sugar, continue twice without revisiting her, see the tin, splits and final verdict, then reload. Check that retry, exit and expiry leave no stale cargo, prompts or pace boat. |

The existing [sugar run browser check](../tests/e2e/47-speedboat-challenges.spec.ts) also covers manual acceleration and the original delivery. The browser tests sample gate crossings and arrivals. The autopilot test drives the full distances.
