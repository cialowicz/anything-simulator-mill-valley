# Rendering and model trials · 12 December 2026

[Compare the models](comparison/index.html) · [Spec 62](../../specs/62-models-and-motion.md) · [Measurement script](../../scripts/perf.mjs)

**Keep WebGL 2 as the default.** The T. rex gains visible detail without changing its number of draws. The single-mesh prototype reduces submissions further, particularly in groups. Its weighted joints still need inspection in motion and on mobile before enabling it. No GPU backend change, compiler download or profiler is required to play.

## What changed in the game

| Subject | Original → revised triangles | What to look for |
| --- | ---: | --- |
| [T. rex](comparison/after-rex-41.jpg) | 694 → 1,328 | A wide skull, recessed amber eyes under the brow, tapered snout, staggered teeth, palate and tongue, and three spreading toes on each foot. The [old profile](comparison/before-rex-41.jpg) had a thin jaw and rectangular feet. |
| [Redwood](comparison/after-redwood-16.jpg) | 362 → 362 close | Varied spacing between the lower branches and deeper notches. The difference is subtle. The tips match at both detail levels. |
| [Eucalyptus](comparison/after-eucalyptus-16.jpg) | 352 → 352 close | More of the fork shows under the higher crown. The four variants keep the same trunks. |
| [Trough](comparison/after-trough-24.jpg) | 24 → 44 | Shaded inner sides and a waterline 8 cm below the lip. |
| [Fuel can](comparison/after-fuelCan-15.jpg) | 44 → 68 | Daylight is visible under the handle. |
| [Hay bales](comparison/after-hayBales-23.jpg) | 108 → 108 | Darker twine stands out against the straw. |

The rex now bends its knees to account for the lowest edge of the toes or heel and the pitch of the torso. The hips remain lowered through takeoff. The tail tip follows the base by an eighth of a stride. The rex braces before opening its mouth and lowers its head after the roar. The original 88 steps/min at 20 m/s still produces a long airborne phase. Changing that cadence would also change sound timing.

[Unit tests](../../tests/unit/rex-motion.test.ts) transform every lower-leg vertex at 30, 60 and 120 Hz on level ground. The planted sole stays within 5 cm, and the body moves under 1 cm across a 1 ms straddle of takeoff and landing at 9, 17 and 20 m/s. The [browser test](../../tests/e2e/62-models-and-motion.spec.ts) checks the rendered actor's body and jaw. Uneven ground, feeding events and the other species remain separate work.

The first spacing change left only two tiers above Canopy Line deck 5 after clearance trimming. The [course test](../../tests/unit/canopy-line.test.ts) caught it. The final redwood keeps the original spacing of the upper three tiers and varies only the lower ones. The gallery shows that correction. The frame measurements below predate this last adjustment to vertex positions, which changed no triangle or draw budgets.

## Paired frame times

The reference is the unmodified game at `d89d9af7`. The same benchmark drives both builds. Headed Chromium 148 on an Apple M1 Max using ANGLE Metal, High, 1440 × 900 CSS pixels, 2160 × 1350 render target. The fixed paddock view isolates the chase gait. The animal runs in place to prevent AI, changing scenery or a player death from moving the camera. This does not simulate a complete pursuit.

Each pair uses 8 seconds of settling followed by 30 seconds of sampling. Run order is original/revised, revised/original, original/revised. CPU and GPU instrumentation is off. A first trial of the rex alone returned median paired changes of zero on all three frame metrics. Baseline spread was 11.54%, 8.82% and 14.29%, respectively, too noisy for the 6% limit. The combined trial below repeats the comparison with the tree and prop updates included.

| Metric | Original runs | Revised runs | Median paired change | Limit |
| --- | --- | --- | ---: | ---: |
| Median frame (ms) | 5.2, 5.3, 5.3 | 5.3, 5.4, 5.3 | +1.89% | +6% |
| p95 (ms) | 6.8, 6.9, 7.0 | 6.9, 6.9, 6.9 | 0.00% | +6% |
| p99 (ms) | 7.7, 7.8, 7.9 | 7.7, 7.9, 7.8 | 0.00% | +6% |
| Navigation to Play enabled (ms) | 14,786, 14,595, 14,503 | 15,237, 14,517, 14,502 | −0.01% | +10% |

[Paired results](comparison/paired.json). All six runs submitted a median 1,000 draws. Reference spread stayed below 3% on each metric. The measured changes pass in this scene. With a 5.3 ms reference, 6% is about 0.32 ms total allowance. Treat the 0.1 ms scale of the observed shifts cautiously. This cannot establish performance in a dense forest or across the full game.

## Where the frame goes

These are **diagnostics**, each from a single eight-second run on Miller Avenue. Times in ms are medians. The render column includes the main thread's render work, including submission. The GPU can work concurrently. Simulation and rendering omit other CPU jobs. Do not add columns to estimate elapsed time.

| Preset | Elapsed | Simulation | Render | GPU | GPU samples | Draws | Submitted triangles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Low | 6.6 | 1.7 | 2.3 | 3.95 | 1,199 | 831 | 1,195,556 |
| Medium | 8.6 | 2.1 | 3.6 | 5.32 | 908 | 1,375 | 2,176,566 |
| High | 12.4 | 2.4 | 6.7 | 8.21 | 641 | 3,075 | 5,669,832 |
| Ultra | 27.2 | 4.4 | 15.0 | 25.34 | 297 | 7,448 | 19,841,809 |

Low renders at 1800 × 1125. The other three use 2160 × 1350. The strongest sign of GPU pressure is Ultra. Profile its depth, shadows and distant geometry first. High has substantial submission cost too. Test smaller visible batches against extra draws before raising repeated tree budgets. Preserve quality and draw distance during comparisons.

The other High scenes ran for 12 seconds with diagnostics. Median GPU times were 8.54 ms driving, 6.41 ms from the summit, 5.41 ms through Muir Woods, 2.15 ms at the reef and 7.86 ms at the Dipsea start. A separate original 30-second drive had a 206.5 ms maximum frame. The short diagnostic drive did not reproduce it. A longer trace at the same route position is needed before attributing it to streaming or moving chunk construction into a worker. There is no evidence yet that GPU culling would justify a second implementation.

The old summit camera subscribed to an event this PlayCanvas version never emits. The replacement uses `prerender`. Discard old summit measurements for this comparison. The old triangle field also returned zero on release PlayCanvas. The new diagnostic counter includes instances and all passes and excludes points and lines. Missing counters or timers are unavailable. Repeated readings of the same completed GPU query count once.

## Skinning experiment

Same original 694-triangle mesh, same event timing and camera for each mode. The main camera saw ten meshes per original rex and one per skinned rex. All-pass draw counts include the rest of the scene. Each row is a short diagnostic sample on desktop High.

| Scene | Mode | Draws | Triangles | Frame p50 / p95 (ms) | CPU render p50 (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| One rex | Parts | 1,000 | 4,102,810 | 6.1 / 7.8 | 3.0 |
| One rex | Single mesh, rigid | 964 | 4,102,810 | 5.7 / 7.2 | 2.7 |
| One rex | Single mesh, blended | 964 | 4,102,810 | 5.8 / 7.9 | 2.8 |
| Twelve | Parts | 1,505 | 4,167,765 | 6.1 / 7.9 | 3.0 |
| Twelve | Single mesh, rigid | 1,073 | 4,167,765 | 5.7 / 7.4 | 2.8 |
| Twelve | Single mesh, blended | 1,073 | 4,167,765 | 5.6 / 7.3 | 2.7 |

The twelve-animal scene is a synthetic workload. A 432-draw reduction there does not predict the frame rate in town. The blended option shares motion only near the neck, hips and tail roots. Feet and jaw keep their existing transforms. Repeat on the revised mesh and measure palette uploads, partial visibility, animated bounds, memory and distortion before extending to other animals.

## WebGPU compatibility

The first attempt lacked GLSL translation. The lab can fetch four [version-matched PlayCanvas example files](https://github.com/playcanvas/engine/tree/v2.24.2/examples/assets/wasm) totaling 2,736,055 bytes before compression. It verifies SHA-256 locally and serves them only with the experimental build. Set `PERF_COMPILERS` to a local directory containing the four files to run offline.

With the compilers, Chromium selected WebGPU and reported draws while the 3D canvas was blank behind the HUD. Reject those timings. Low and High reported a reserved WGSL identifier in the autumn shader, fixed by renaming it, and a derivative-uniformity error from sampling the mipmapped surface noise inside a conditional. The latter needs a shader change that preserves filtering at distance. Check snow, water, foliage, depth and post-processing on every preset before timing again. The runner now checks shader diagnostics and samples the canvas itself. With WebGPU hidden, the lab successfully selected WebGL 2. A failure after WebGPU initializes is distinct from an unavailable adapter.

## Memory and repeatability

For the final redwood spacing, compare production builds `d89d9af7` and `01319fa0` on macOS WebKit, Medium, with the Playwright iPhone 15 Pro profile. Each fresh session loads the game, waits eight seconds, then travels to Mesozoic Mountain Landing. The [first three pairs](comparison/webkit-first.json) ran alongside the test suites. Baseline travel and settled footprints varied by over 40%. The [repeat](comparison/webkit.json) ran after the suites finished, alternating original/revised, revised/original, original/revised.

| Metric | Original median | Revised median | Median paired change | Baseline spread | Verdict |
| --- | ---: | ---: | ---: | ---: | --- |
| Loading peak | 1,876 MB | 1,879 MB | +0.16% | 1.01% | Within 6% and 2,100 MB |
| Travel peak including graphics | 1,257 MB | 1,277 MB | +1.51% | 4.14% | Within 6% and 2,100 MB |
| Settled including graphics | 1,210 MB | 1,246 MB | +2.98% | 5.23% | Within 6% and 1,600 MB |
| Travel build time | 0.8 s | 0.8 s | 0.00% | 14.29% | Unverified |

The comparison uses the median of the three percentage changes. The travel timer prints tenths of a second. Both builds reported 0.8, 0.7 and 0.8 seconds in pair order, but the baseline spread exceeds 10%. Save finer timing before drawing a conclusion. Physical iPad and iPhone performance remains unverified.

```sh
mkdir -p .cache/review
npm run perf -- street drive flight summit forest reef race rex paddock --quality high --seconds 30 --out .cache/review/run.json
npm run perf -- street --quality ultra --diagnostics --census --out .cache/review/ultra.json
npm run perf -- rex --capture --clip --out .cache/review/rex.json
npm run perf -- rex paddock --skin blend --diagnostics --capture --out .cache/review/skin.json
npm run perf -- street --backend webgpu --test-fallback
npm run memory -- --quality medium --runs 3 --travel "Mesozoic Mountain Landing"
```

The `--clip` option records a silent ten-second WebM from the game canvas after timing. For the rex it shows one second watching, two seconds roaring and seven seconds of chase gait. For saved builds use `PERF_DIST` with a local Vite output directory. The harness writes raw frames beside each JSON report. For skinning compare `--skin parts`, `--skin rigid` and `--skin blend`. For WebGPU omit `--test-fallback` to exercise the actual backend. These switches use Vite's `render-lab` mode. A normal game build ignores them.

Use `node scripts/perf-compare.mjs base1.json next1.json base2.json next2.json base3.json next3.json` with the baseline file first in each pair regardless of run order. The command checks timings and prints the original samples, baseline spread and median changes. It returns a nonzero exit code for an overrun or an unstable baseline. Review visual evidence, new stalls, scene content, memory and loading separately.
