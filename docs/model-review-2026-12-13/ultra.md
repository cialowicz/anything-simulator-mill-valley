# Ultra rendering · 14 December 2026

[The final fixed-camera comparison](#final-ultra-comparison) passed all four checks. Earlier runs below explain the camera and timing issues.

## Where the work went

Downtown, Ultra was submitting most of Mill Valley twice. Its separate depth pass feeds screen-space ambient occlusion (SSAO), which darkens contacts around shoes, wheels and corners. The 40 km view only needs to be drawn in full for the main picture. [The new bounds test](../../src/engine/contact-depth.ts) drops distant boxes only while the contact pass runs. The complete list is restored before drawing the scene. Shadows, 4× multisampling, eight half-resolution AO taps, bloom, traffic, tree distances and map coverage stay the same.

The cutoff depends on PlayCanvas 2.24.2. Check `extras/effects/ssao/glsl/ssao-ps.js` and `extras/effects/ssao/passes/render-pass-ssao.js` when upgrading. A tap's distance must be below the 0.65 m radius. Its projection on the normal must also exceed 0.001 times the eye depth. No tap can satisfy both beyond 650 m. Include another radius for occluders and 10 m of margin. Test the nearest part of each box along the view axis so wide-angle views and large blocks remain covered. Keep draws with custom visibility or disabled culling. Revisit this optimization if another effect starts reading the same prepass.

## Pass diagnostics

Each row is one 12 s instrumented Ultra street sample. The three temporary overrides isolate costs and are absent from the game. GPU times are timer-query samples. CPU render and GPU work can overlap. Run-to-run variation makes these approximate.

| Build or override | Draws | Submitted triangles p50 | CPU render p50 ms | GPU p50 / p95 ms | GPU samples |
| --- | ---: | ---: | ---: | ---: | ---: |
| `5c86f757` | 7,407 | 19.80 M | 15.2 | 25.38 / 31.77 | 458 |
| Skip sun shadows | 6,421 | 18.35 M | 14.1 | 23.22 / 29.65 | 453 |
| Empty depth prepass | 4,342 | 11.28 M | 10.7 | 19.82 / 26.45 | 598 |
| Disable AO | 4,239 | 10.75 M | 9.8 | 18.26 / 19.83 | 648 |
| Limit contact depth | 4,853 | 13.63 M | 11.2 | 19.41 / 26.30 | 560 |

## Picture check

Freeze the simulation after five seconds with traffic off and the far map ready. At 1200 × 750, render the same scene with the original pass, the filtered pass and the original again. Compare RGB before JPEG encoding. Summit, storm, night shops, boardwalk, Richardson Bay and watershed matched exactly. In the street view six pixels differed by at most 2/255 per channel. Two pixels also varied by 1/255 between control renders. No visible loss in these views. In the summit frame submissions fell from 6,766 to 3,597 draws and 19.96 M to 12.29 M triangles.

The [browser check](../../tests/e2e/35-graphics.spec.ts) exercises live preset changes and confirms the camera regains its entire opaque list at the summit. [Unit coverage](../../tests/unit/contact-depth.test.ts) includes camera rotation, a box crossing the cutoff, exceptions and radius changes.

## Downtown with live traffic

Production builds on Apple M1 Max, Chromium 148.0.7778.96, WebGL 2 via ANGLE Metal, 2160 × 1350 at pixel ratio 1.5. Run `npm run perf -- street --quality ultra --seconds 30 --census --out sample.json` on each build with a different output file each time. Each run warms for eight seconds. Use the [paired comparator](../../scripts/perf-compare.mjs) on the three before/after pairs. Frame times below are milliseconds. Thermal state was unavailable.

| Pair | Before p50 / p95 / p99 | After p50 / p95 / p99 | Draws before → after |
| --- | --- | --- | --- |
| 1, before first | 26.8 / 31.4 / 46.8 | 19.6 / 26.6 / 33.1 | 7,436 → 4,874 |
| 2, after first | 24.2 / 29.0 / 30.6 | 18.1 / 32.4 / 33.3 | 7,407 → 4,893 |
| 3, before first, invalid | 18.1 / 31.8 / 33.3 | 18.6 / 32.2 / 33.4 | 5,113 → 4,891 |

**Timing unverified in this set.** The third baseline saw only 428 downtown detail meshes in its camera census, against 930 in the other five runs. The low draw count persisted throughout that sample. The automatic comparator flagged baseline spread of 48% at p50 and 53% at p99. Discard the comparison even for percentiles that pass its numerical checks. Repeat with the same camera position and aim, retaining live traffic.

## Fixed-camera follow-up and timing correction

Use the same command with the following `--setup` expression. All six runs of the first repeat drew 837 detail meshes, 815 tree batches and 402 terrain meshes in the camera census. The scene differs from the uncontrolled spawn view above. Compare only within each set.

```js
(() => {
  const { app, cameraRig } = window.simulator;
  const cam = app.root.findByName('Camera');
  cameraRig.update = () => {
    cam.setPosition(-15.68, 22.27, 67.62);
    cam.lookAt(-18.68, 21.37, 56.62);
  };
})()
```

The legacy benchmark used the timestamp supplied to `requestAnimationFrame`. The first fixed repeat suggested a median improvement of 29.95% and p95 and p99 regressions of 19.53% and 13.83%. Baseline spread exceeded 50% at all three percentiles, so the comparison was inconclusive. In the faster runs, many 31 ms timestamps were followed by intervals under 2 ms.

To check the clock, collect three signals during the same frames in three more pairs, this time with the combined rendering and beach build. Compare browser timestamps with `performance.now()` at the callback and at PlayCanvas `frameend`, after the application submits its draw commands. The table gives the three p95 times in milliseconds for each run.

| Run | Browser timestamp | Callback arrival | PlayCanvas frame end | Browser intervals under 2 ms |
| --- | ---: | ---: | ---: | ---: |
| Before 1 | 25.5 | 25.5 | 25.6 | 0 |
| After 1 | 30.5 | 21.6 | 21.6 | 89 |
| Before 2 | 25.5 | 25.5 | 25.6 | 0 |
| After 2 | 30.0 | 21.4 | 21.4 | 89 |
| Before 3 | 31.2 | 31.2 | 31.2 | 0 |
| After 3 | 31.2 | 29.0 | 29.0 | 62 |

Neither callback arrivals nor game frame ends had any intervals under 2 ms. In each run all three signals had the same sample count. With the original clock, p95 rose 17.65% and p99 rose 12.28%. With game frame ends the same runs measured drops of 15.62% and 13.36%. The third baseline was slower across all clocks. This diagnostic set still exceeds the spread limit.

The [benchmark](../../scripts/perf.mjs) now records differences between consecutive PlayCanvas frame ends, including every stall. This measures game frame cadence on the main thread. GPU completion needs timer queries and display presentation requires a separate measurement. Raw files keep the frame ends and browser timestamps. The [comparator](../../scripts/perf-compare.mjs) rejects mixed clocks. Historical comparisons between two older captures still work. Use the updated harness on both builds for new comparisons.

## Final Ultra comparison

**Pass on this desktop view.** Rerun both `5c86f757` and the contact-depth change with the updated benchmark, fixed camera above, 8 s warmup and 30 s timed, with live traffic. Order was before/after, after/before, before/after. Every census showed 837 downtown detail meshes, 815 tree batches and 402 terrain meshes. The median of the three draw totals fell from 5,940 to 3,865. Paired changes below use the median of the three percentage differences.

| Metric | Before, ms | After, ms | Median paired change | Baseline spread |
| --- | --- | --- | ---: | ---: |
| p50 | 21.7, 21.9, 21.9 | 15.5, 15.4, 15.5 | −29.22% | 0.92% |
| p95 | 25.7, 25.3, 27.2 | 21.8, 21.7, 21.7 | −15.18% | 7.51% |
| p99 | 28.0, 26.9, 29.1 | 24.4, 23.8, 23.9 | −12.86% | 8.18% |
| Ready | 17423, 17319, 17443 | 17438, 17460, 17408 | +0.09% | 0.72% |

The 10% limit applies to each frame metric separately. Results cover this camera on this desktop. Repeat on other routes and hardware before extending the verdict.
