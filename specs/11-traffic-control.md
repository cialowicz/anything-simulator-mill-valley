# Traffic lights and stop signs

**Status** — Approved and implemented

Mill Valley's real traffic signals and stop signs now stand at their junctions, and NPC drivers obey them in their own style. Before this, NPC cars only yielded to whatever was right in front of them.

## Where they come from

- `npm run map:fetch` downloads the OpenStreetMap nodes tagged `highway=traffic_signals`, `highway=stop` and `highway=give_way`. `npm run map:build` attaches each one to a junction:
  - A tag on the junction node itself controls that junction. Signals and all-way stops (`stop=all`) control every approach. A stop with a `direction` controls only the approach arriving along that way in that direction.
  - A tag a little way up an approach, within 40 m, controls the junction it faces. `direction=forward` or `backward` picks the junction ahead along the way or behind it.
  - A junction with signals gets no stop signs.
- The built map has 76 signalized junctions and 437 stop-sign approaches, saved under `controls` in `public/data/mill-valley.json`.
- **Filling the gaps**: when a residential street, service road or link meets a tertiary or bigger road at a junction OSM leaves unmarked, the smaller street gets a stop sign.

Each stop sign faces approaching traffic and spells STOP in white on red. Fifteen flat strokes replace four solid blocks, reducing the sign from 86 triangles to 68 in the same mesh.

## Traffic lights

- Signal junctions within 40 m of each other, like the two halves of a divided road, form one intersection that shares a cycle.
- Each approach belongs to one of two **axes**, by its heading. Approaches within 45° of the first approach's heading line, in either direction, share its axis. The others form the second axis.
- The cycle is 14 s green, 3 s yellow and 1.5 s all-red for one axis, then the same for the other, for 37 s in all. Each intersection starts at its own offset, so the town's lights aren't in sync.
- Every signalized approach has a pole on its right at the stop line, with a red, yellow and green lamp. The lit lamp glows.

## Stop signs

- Each stop approach has a red octagon sign on a pole on its right, at the stop line.

## How drivers obey

The stop line is where an approach's turn into the junction begins, 1 m before the turn curve.

| Situation | Cautious (60%) | Bold (30%) | Reckless (10%) |
| --- | --- | --- | --- |
| Red light | Stops at the line | Stops at the line | Runs it during the first 1.5 s of red, otherwise stops |
| Yellow light | Stops if it can at 4 m/s² or gentler | Goes if within 2 s of the line, otherwise stops | Always goes |
| Stop sign | Stops fully, waits 1.5 s | Stops fully, waits 0.8 s | Rolls through at up to 3 m/s |

- A car already past the stop line, or already turning, keeps going when the light changes.
- After its stop, a car at a stop sign goes once no other car is turning through that junction. It goes anyway after waiting 4 s, so traffic never locks up.
- Cars behind a stopped car queue up behind it as before.

## Acceptance checks

These checks are unit tests in `tests/unit/traffic-control.test.ts` and `tests/unit/mill-valley.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Real data | The built map has at least 60 signalized junctions and 300 stop approaches, all on real junctions with three or more edges. |
| Gap filling | At an unmarked junction where a residential street meets a tertiary road, only the residential approaches get stop signs. |
| Axes and clusters | At a four-way crossing, opposite approaches share an axis and crossing approaches don't. Signal junctions 20 m apart share one cycle. |
| Cycle | Axis A is green for 0–14 s, yellow for 14–17 s and red after that, and axis B is green from 18.5 s. The two axes are never both green or both yellow. |
| Red and green | An NPC car approaching a red light stops before the stop line, then drives through after the light turns green. |
| Yellow | When a light turns yellow 30 m ahead of a cautious car at 12 m/s, it stops. A reckless car in the same spot goes through. |
| Stop sign | A cautious car comes to a full stop at a stop sign, waits, then continues. A reckless car never drops below 2 m/s there. |
| No gridlock | With cars arriving on every approach of a four-way stop for two minutes, every car eventually passes through. |
| In the browser (e2e) | Downtown, the scene has signal and stop sign props, and NPC cars wait at a red light. |
