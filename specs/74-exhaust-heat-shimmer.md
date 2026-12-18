# Exhaust heat shimmer

**Status** — Implemented 17 December 2026. Follow-up to [Flying at the limit](72-flight-effects.md) and [Graphics](35-graphics.md).

Looking across the tail of a running jet, see the edge of a hangar ripple through the hot exhaust. The effect should be most apparent against a detailed background. Leave the sky clear of painted waves, smoke or additional flames.

## When and where

| Input | Expected result |
| --- | --- |
| F-16 or Iskra | One plume aligned with the nozzle. Dry power produces a ripple. The F-16’s actual burner intensity increases its reach and strength. |
| Apache or MD500 | Two plumes at the Apache’s side exhausts, one at the MD500 tailpipe. Each follows the direction of its outlet, including in a hover. |
| Any C-130 variant | Four distinct sources at the turbine exhausts, clear of the propeller discs. |
| Engine stopped, wrecked, or unpowered | No shimmer. Use spooled engine output, so a running aircraft can shimmer on the ramp. |
| Low | Disabled. No scene capture, draw or extra rendering pass. |
| Medium, High, Ultra | Enable each preset only if it passes the performance check below. Keep Medium’s existing rendering path. |

## Appearance and cost controls

- Match the visible aircraft model in chase, on foot and from another nearby vehicle. Keep sources attached through turns and rolls. Draw only running, visible aircraft, closest first. Limit the frame to eight exhausts. Fade from full at 35 m to zero at 60 m on Medium, and from 60 m to 100 m on High and Ultra. Cull offscreen and subpixel plumes.
- Distort the background in a soft, irregular taper. At 1080p cap the displacement at 1 pixel on Medium and 2 pixels on High and Ultra, including afterburner. Fade at the edge of each plume and scale smoothly with power. Respect depth so nearby objects, the aircraft skin and cockpit stay solid. Leave the HUD, captions and reticle unchanged.
- Share scene color across all visible outlets. Prefer a bounded region or an existing rendering pass. Never render the world once per engine. When no plume qualifies, skip the extra work. Clear resources on quality changes and aircraft removal. Repeated switches must not accumulate render targets, callbacks or draw calls.

## Performance gate

Compare the same warmed-up scene with shimmer off and on at 1920 × 1080 on each candidate preset. Use the [existing profiling method](../docs/performance-findings-2026-12-04.md). Record device, browser, resolution, graphics preset, sample size and timings. Use alternating runs with at least 120 measured frames per state. Include a close F-16 at full afterburner, the four-engine Hercules and an empty view.

- Enable a preset if the median increase is at most **0.5 ms per frame** and the 95th percentile increase is at most **1.0 ms** in both active scenes. Verify zero extra draws and copies in the empty view.
- Prefer GPU timer queries. If unavailable, use uncapped frame timings with a repeatable workload on hardware acceleration. Report inconclusive results separately. A capped 60 FPS counter or software rendering alone cannot qualify a preset. Leave unverified or over-budget presets off by default.

## Measurements

Apple M1 Max, Chromium 148.0.7778.96, ANGLE Metal, WebGL 2 GPU timer queries, 1920 × 1080. Run `npm run build` then `node scripts/perf-exhaust.mjs medium high ultra`. The [benchmark](../scripts/perf-exhaust.mjs) holds each view still after warmup, renders the full scene, and advances the shimmer. It alternates 20-frame blocks in off/on/on/off order, discarding seven transition frames per block. The table counts distinct GPU samples. Small negative deltas reflect noise.

| Preset | Scene | Frames off / on | Median off → on (ms) | Δ median | p95 off → on (ms) | Δ p95 | Draws off → on |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Medium | Empty | 471 / 480 | 2.085 → 2.141 | +0.056 | 3.047 → 3.468 | +0.421 | 464 → 464 |
| Medium | F-16 | 480 / 480 | 2.998 → 2.869 | -0.129 | 4.049 → 3.721 | -0.328 | 716 → 717 |
| Medium | C-130 | 480 / 480 | 3.414 → 3.419 | +0.005 | 4.017 → 4.010 | -0.007 | 788 → 789 |
| High | Empty | 476 / 480 | 3.540 → 3.512 | -0.028 | 4.219 → 4.193 | -0.026 | 945 → 945 |
| High | F-16 | 480 / 480 | 6.418 → 6.331 | -0.087 | 7.331 → 7.268 | -0.063 | 1550 → 1551 |
| High | C-130 | 480 / 480 | 7.549 → 7.425 | -0.124 | 8.309 → 8.233 | -0.076 | 1777 → 1778 |
| Ultra | Empty | 480 / 480 | 17.405 → 17.306 | -0.099 | 22.129 → 22.409 | +0.280 | 2582 → 2582 |
| Ultra | F-16 | 480 / 480 | 23.951 → 23.602 | -0.349 | 30.261 → 30.182 | -0.079 | 3364 → 3365 |
| Ultra | C-130 | 480 / 480 | 24.482 → 24.444 | -0.038 | 31.012 → 31.253 | +0.241 | 3485 → 3486 |

Each active view used one extra draw and one partial color copy, including the four-engine Hercules. The empty view added neither. A preliminary 160-frame Ultra test exceeded the p95 limit by 0.647 ms on the C-130. After removing redundant render state changes, two 480-frame runs passed on all three presets. The first added at most 0.156 ms at the median and 0.061 ms at p95 in active scenes. The table shows the production build after correcting plume size during camera rolls. Its largest increases were 0.005 ms at the median and 0.241 ms at p95. The measurements apply to this machine and resolution.

## Delivery checks

- [x] After approval, write failing unit tests for outlets, power, burner response, range fades, visibility, preset eligibility and the source cap.
- [x] Implement the shared effect and benchmark each preset. Record the results and enable only qualifying presets.
- [x] Add browser coverage for the active and idle cases, four outlets, quality changes and cleanup. Inspect daylight, night, occlusion, HUD and cockpit views.
- [x] Update the graphics spec, flight guide, [spec 72](72-flight-effects.md) and roadmap with the verified presets and measured cost.
