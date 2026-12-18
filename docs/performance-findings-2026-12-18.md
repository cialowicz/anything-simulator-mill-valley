# Formula 88 and scenery performance, 18 December 2026

The biggest repeatable delays on a Low LAN lap happened while drawing the hidden town map and when the camera first faced the Viewtower. The changes leave the pixel ratio, live race map, opponents, handling and server tick rate alone.

## Lap measurements

The table uses the worst frame interval within 25 m of each point along the Lagunitas Ridge survey. All times are milliseconds between completed frames. The original build was `750b8e2e`.

| Mac WebKit 26.4, Low LAN | Before | Map, haze and tree changes | All changes |
| --- | ---: | ---: | ---: |
| 1,532 m, town map tile | 71 | 20 | 21 |
| 1,670 m, Viewtower glass | 471 | 21 | 20 |
| 2,735 m, town map tile | 103 | 23 | 20 |
| Median / 95th / 99th percentile over 61 seconds | 17 / 20 / 25 | 17 / 20 / 25 | 17 / 20 / 24 |
| Longest frame anywhere | 471 | 131 | 140 |
| Intervals over 100 ms | 8 | 4 | 6 |
| Median draw calls | 335 | 234 | 231 |
| Median triangles submitted | 865,255 | 766,891 | 764,665 |
| 95th percentile triangles | 1,257,650 | 1,027,858 | 1,029,212 |

One run per build. These are Mac results, with no physical iPad measurement. Other loads varied. The outliers at different positions included time outside the measured update and render functions. The run still had stalls. Use the specific sections and the drawing counts to judge the changes. The median frame interval in WebKit was already close to the display interval.

- **Map.** In the first run the two tile updates took 53 and 85 ms. During racing the timing display covers the town minimap, so no town tiles are needed. In free driving or on a zoomed map, generate terrain rows in small batches and show the overview until a tile is ready.
- **Haze.** The original 471 ms frame spent 456 ms rendering. A separate trace of shader selection on this bend identified the first use of the Viewtower glass material. At about 3.8 km away it was already past the 900 m Low haze. Skip the glass and vehicle bodywork only when the whole box is beyond the current haze plus a margin. Keep lamps, terrain, tower structure and shadow passes.
- **Trees.** A chunk on Low starts loading inside 350 m. The old 420 m simplification check ran only inside the loading radius, so receding forests kept full detail until they unloaded. Switching in place cut average tree triangles from about 355,500 to 303,400 in samples taken every 50 m. All presets now reuse instance buffers across this transition.

On Chromium 148 with uncapped rendering on Metal, the same three sections went from 35.8, 24.8 and 65.7 ms to 5.0, 4.6 and 5.7 ms. The lap median went from 4.1 to 3.6 ms and the 99th percentile from 8.4 to 7.2 ms. The maximum went **up** from 65.7 to 122.6 ms because of a single pause near 757 m. On a separate 16-second pass with shader tracing, this section peaked at 12.1 ms and no new shaders appeared while moving. The cause of that pause remains unclear.

## Beyond the track

The standard High scenes ran back to back on the same M1 Max in Chromium using Metal, drawing at 2,160 × 1,350. Each sample lasted 12 seconds. Both scenes submitted fewer draws. Timing changes were small, particularly in flight.

| Scene | Median draws, before → after | Median interval (ms) | 95th percentile (ms) | 99th percentile (ms) |
| --- | ---: | ---: | ---: | ---: |
| Downtown drive | 2,406 → 2,151 | 13.3 → 13.0 | 16.9 → 15.9 | 20.8 → 21.0 |
| Flight | 2,136 → 1,960 | 11.7 → 11.7 | 18.2 → 18.0 | 24.7 → 24.6 |

Repeat with `npm run perf -- drive flight --quality high --seconds 12 --diagnostics`.

## Work between frames

Two separate Node 24 measurements isolate work repeated as the player moves. They measure CPU work in isolation and cannot predict an iPad frame time.

| Operation | Median before | Median after |
| --- | ---: | ---: |
| Reorder 5,952 scenery chunks, reach 1,500 m | 0.296 ms | 0.101 ms |
| Same, reach 4,350 m | 0.467 ms | 0.124 ms |
| Same, reach 6,150 m | 0.689 ms | 0.231 ms |
| One LAN snapshot and six reads, 150 NPCs | 0.293 ms | 0.120 ms |
| Same, 450 NPCs | 0.840 ms | 0.321 ms |

The scenery test moved 65 m at a time across a 96 × 62 grid of 320 m chunks with every 133rd chunk unsettled. Each distance used 10 warmup positions and 500 timed ones. The revised order matched the previous implementation at all 510 positions at each reach.

The LAN test split the NPCs evenly across five lists, shifted the IDs every eighth packet and measured 500 packets after 50 warmups. Matching once per snapshot pair avoids building ID maps at every simulation step. A separate comparison with the previous implementation matched 1,200 reads across 200 snapshots with changing order, missing entities, duplicate IDs across kinds and reads at earlier times.

## Repeating the check

Use the same unminified Vite build for both players. The measured runs used the LAN lobby and town simulator over loopback, two separate touch browser contexts, six Club rivals and a 1,133 × 744 viewport at device scale 2. Low limited drawing to 1,416 × 930. The second client stayed at the start with automatic rendering disabled. Only the driver was measured. The harness used the frame-end clock and drawing counters from [the performance script](../scripts/perf.mjs). No screenshots were encoded during the measurement.

For a comparable stress pass, use an isolated test lobby. After the start lights go out, hold the car at survey station 634 m for one second, then sweep along the centerline at 88 m/s for 61 seconds. The test sets the pose each update, including through bends, so it measures streaming and drawing at speed, independent of a driver's line. A real race also exercises braking, handling and contact.

For a quick check without the LAN server, use this practice lap in the desktop Chromium benchmark. The `street` scene starts the game and the setup moves the car to the circuit. In `lap.json.street.frames.json`, compare `dts[i]` to `pieces.meters[i + 1]` to locate a long interval.

```sh
npm run perf -- street --quality low --seconds 61 --diagnostics --out lap.json --setup '(() => {
  const { app, game, formula, world } = window.simulator;
  const { arrival, lap } = world.lagunitas;
  game.travel(arrival);
  formula.open();
  document.querySelector("[data-drive=practice]").click();
  if (game.current?.model !== "formula") throw Error("Failed to start practice");
  const car = game.car;
  let s = 634, last = 0;
  window.startFlyover = () => { last = performance.now() };
  app.on("update", () => {
    if (last) {
      const now = performance.now();
      s += 88 * Math.min(0.1, (now - last) / 1000);
      last = now;
    }
    const p = lap.at(s);
    car.place(world, p.x, p.z, p.yaw, p.y + 1);
    car.body.sleeping = false;
    car.body.velocity = car.body.forward.scale(88);
  });
  app.on("frameend", () => {
    if (last) (window.perfPieces.meters ??= []).push(s);
  });
})()'
```

### Device check still open

- [ ] On iPad Safari, start a fresh Low LAN race with two drivers and six Club rivals. Compare the first lap with a repeat lap, particularly through the bends around 1.5–1.7 km and 2.7 km. Note the iPad model, OS version, camera view and any remaining repeatable hitch.
- [ ] Check that the race map and nearby cars remain visible. Retire, drive away and check that the town minimap fills in and stays responsive. Look back through the forest and approach the tower to check the return to nearby detail.
