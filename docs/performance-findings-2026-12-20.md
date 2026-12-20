# Driving southeast on Miller Avenue, 20 December 2026

The simulator already had the map in memory. Neither drive from downtown requested another file. WebSocket updates continued throughout. When new blocks came into range, the client built roads and buildings, then prepared detailed parked cars in groups of consecutive frames. On Low, 38 of 38 frames that spent at least 5 ms preparing road sections took over 20 ms in total. The same was true of 62 of 69 frames that spent at least 5 ms preparing parked models.

## What changed

- **Roads and buildings.** A chunk could take 16 ms on Low before drawing the frame. The game now pauses between batches while preparing its geometry. Once the chunk is ready it uploads and appears in one piece. The final upload and individual batches can still exceed the 3 ms target.
- **Parked and moving cars.** When checking how far a drawn tire can rise, a front wheel used to test the entire body at 500 tread positions. The game now excludes distant panels once per wheel. In a separate Node 24 check, the median time spent on clearance for all 144 parked model and paint combinations fell from 891 to 175 ms across four passes. All serialized wheel mounts and limits matched. The calculation affects the model only. Vehicle physics and graphics presets are unchanged.

## Measuring the drive

Use the built game in a fresh Mac WebKit touch context at 1,133 × 744 and device scale 2. Join an isolated loopback lobby with the town simulator running and one driver. The original build was `index-CbJyvsh3.js`, the same asset served by the LAN host on port 8443. The test used local HTTP and WebSockets. It does not measure Wi-Fi, other players or the iPad's GPU and memory limits.

Use the Miller Avenue Sprint centerline from `activities.map.trials` during free driving with the town minimap visible. Place the RS Tron at the start, enter it and wait 2.2 seconds. On each update, move it along the polyline at 44.704 m/s for 2,400 m, limiting any one advance to 100 ms. Set the heading from the current segment and velocity along the car's forward axis. Suppress damage and injuries to keep the driver in the car through traffic. Discard any run that leaves the car. Use the [benchmark's](../scripts/perf.mjs) frame-end clock, scenery method timers and draw counters. Monitor browser requests and check the car's mode throughout.

| One full drive per build and preset | Low before | Low after | High before | High after |
| --- | ---: | ---: | ---: | ---: |
| Frames with over 10 ms in scenery update | 47 | 6 | 49 | 14 |
| Frames with over 10 ms in roads and simple buildings | 19 | 1 | 12 | 0 |
| Median parked model preparation when measurable, ms | 8 | 5 | 8 | 5 |
| Median frame interval, ms | 17 | 17 | 28 | 26 |
| 95th percentile interval, ms | 26 | 23 | 45 | 37 |
| 99th percentile interval, ms | 37 | 30 | 66 | 50 |
| Intervals over 100 ms | 6 | 0 | 8 | 7 |
| Peak pending scenery tasks | 8 | 8 | 12 | 13 |

Compare the time spent in individual tasks first. The total work to build roads stayed similar on Low (387 to 386 ms) and rose on High (865 to 978 ms). Spreading it out reduced the number of expensive frames. Traffic, system load and warm caches vary between runs. The live minimap's tile work peaked at 3 ms on the original drives. On both, the measured lobby receive callback took at most 1 ms per frame. This does not cover network latency or all browser processing.

**Unresolved stalls.** On the first full drives, rendering alone took 552 ms on Low and 326 ms on High around 570 m, with another pause near 1.1 km. Neither pause repeated in separate shader traces over the first 1.5 km on the original build. First use of dust and debris shaders showed up on Low, but took only 6 ms each in that trace. The evidence does not identify the cause of the longest pauses. The Mac did not reproduce sustained unplayable frame rates on Low.

## iPad check

- [ ] Between sessions, restart with `npm run lan` and reload the iPad. The running LAN server keeps its startup build. Use `https://mcmac.local:8443/?stats` on Low and record the iPad model, OS, camera, player count and season.
- [ ] Drive southeast on Miller in the RS Tron at about 100 mph. Compare a first run and a repeat in the same tab, especially 500–600 m and 1.0–1.2 km from downtown. Note the FPS and worst frame time, whether the slowdown persists when stopped, and any missing road sections.
- [ ] If severe stalls persist, compare Play and Join game at the same preset. Capture a Safari timeline during the slower pass to separate scripting, rendering and waiting on the device.
