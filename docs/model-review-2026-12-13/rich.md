# Rich models in play · 14 December 2026

[Compare the game views](index.html#rich-plane) · [Original three-level study](geometry.html) · [Specification](../../specs/62-models-and-motion.md#integrate-rich-on-high-and-ultra)

High and Ultra use the same close geometry. Low and Medium retain the base shapes. The previous [gallery measurements](geometry.md) include experimental versions that cost more, especially the Cessna wheels. Maximum remains a gallery option.

## Where the triangles go

| Subject | Base | Rich | What to look for |
| --- | ---: | ---: | --- |
| Cessna, assembled with stationary propeller | 1,352 | 2,852 | Rounder cowling and spinner, vents, cabin frames and step. Same hub and blade sweep. |
| Sedan, per wheel | 292 | 420 | Rounder tire edge on player vehicles built from road car profiles. Body damage stays on the original mesh. |
| Person, reference hero look | 1,630 | 2,444 | Eyelids, ears, hair and clothing contours. Exact cost varies by outfit. |
| House or shop entrance | — | +16 | Two diagonal supports meet the existing porch or awning. |
| Doe | 690 | 1,418 | More volume in the haunches, a shaped neck and a lower jaw. |
| Golden retriever | 770 | 1,858 | Paw toes, muzzle and rib cage. |
| T. rex | 1,554 | 3,798 | Brow, jaw, stripes and taper of the moving tail. |
| Brachiosaurus | 546 | 2,412 | Weight-bearing legs and a continuous neck silhouette. |
| Chestnut horse | 810 | 2,476 | Shoulders, knees, hooves, locks of mane and a fuller tail. |

Counts are triangles in each assembled model or indicated part before extra passes such as shadows. The nine dog and wildlife models range from 1,396 to 1,866 triangles at Rich. The ten horse coats range from 2,476 to 2,584 before the saddle. The same joints, moving vertex ranges and gameplay contact points serve both levels.

## When it switches

At a 60° camera field of view, actors enter Rich inside eight times their characteristic size and leave at ten. A narrower field of view can extend the radius up to twice as far. Distance includes camera height. Group selection slightly favors existing choices to avoid rapid exchanges. The player, eligible local vehicles and up to three townspeople, three wild animals, two leashed dogs, two horses and two supported dinosaurs per herd can receive the extra detail. Masks and other dinosaur species keep their existing meshes. Ridden and bucking horses get a larger radius.

Street fronts follow the preset's close building radius. The renderer keeps the old batch visible until it finishes a replacement within the existing building work limits. Lights and the distant model remain separate.

## Gameplay performance screen

Chromium 148, WebGL 2 on Apple M1 Max via ANGLE Metal, 2,160 × 1,350 drawing buffer. Each cell shows the previous build at `ae9a0aca` followed by the candidate. One instrumented 12-second run per scene and build, after eight seconds of warmup. High ran base first and Ultra ran Rich first. The street includes live traffic. The paddock stages twelve rexes.

| Preset and scene | p50 ms | p95 ms | p99 ms | Median triangles | Draws | GPU p50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High street | 17.0 → 21.6 | 25.3 → 27.3 | 27.6 → 34.1 | 5,691,724 → 6,064,448 | 3,049 → 2,976 | 9.82 → 11.07 |
| High paddock | 9.3 → 9.3 | 12.0 → 12.3 | 20.8 → 21.8 | 4,165,825 → 4,186,539 | 1,477 → 1,477 | 10.62 → 10.40 |
| Ultra street | 32.7 → 32.8 | 39.4 → 40.9 | 60.5 → 49.5 | 13,567,368 → 13,631,316 | 4,856 → 4,857 | 32.88 → 34.31 |
| Ultra paddock | 18.1 → 18.6 | 29.3 → 30.1 | 32.9 → 37.2 | 7,167,633 → 7,131,947 | 2,086 → 2,083 | 15.95 → 15.70 |

**Release checks remain open.** High street exceeded 6% at all three percentiles and Ultra paddock exceeded 10% at p99. The High street triangle increase of 6.5% also requires investigation. The machine's one-minute load average varied from 8.6 to 42.4. Street draw counts differed, and Ultra was still streaming scenery. The street heap samples rose about 12% on both presets while the paddock samples fell 6–24%. These individual JavaScript heap readings cannot establish retained memory. Time to the Play button changed by at most 1.2% in these runs.

Repeat with `PERF_DIST=<build> node scripts/perf.mjs street paddock --quality high --seconds 12 --diagnostics --capture --out <file.json>` and repeat on Ultra. Keep the original build for alternating longer runs on an idle machine. Include transitions, driving, flight, mounted play, travel and repeated memory samples on the release device matrix before signing off.

### Same-scene street comparison

To check how much of the street difference was geometry, a second diagnostic used one loaded page per preset with traffic off and the simulation clock stopped. It kept the preset's render settings and toggled the close building flag and actor quality input. The latter also controls nearby sea detail. Each switch completed outstanding building work before sampling. The sequence was base, Rich, Rich, base, base, Rich, with 1.75 seconds to settle and seven seconds per sample. These are the medians of the three readings per level. This isolates steady rendering more closely and excludes the normal cost of moving and streaming.

| Preset | p50 ms | p95 ms | p99 ms | Median triangles | Draws | GPU p50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High | 12.5 → 12.6 | 15.4 → 15.5 | 16.9 → 17.2 | 5,737,958 → 5,785,822 (+0.83%) | 2,407 → 2,407 | 8.70 → 8.89 |
| Ultra | 24.3 → 25.0 | 28.6 → 30.1 | 32.9 → 39.2 | 13,410,538 → 13,490,032 (+0.59%) | 4,075 → 4,075 | 32.61 → 32.55 |

For Ultra the first base sample still had 12 fewer draws. Ultra p99 varied from 31.8 to 47.8 ms at base and 32.2 to 42.7 ms at Rich. The **19.1% increase in median p99** warrants a longer repeat with all far scenery settled. Both presets added less than 1% to the median triangle count in this check. Avoid using the short samples to infer a sustained frame rate or certify the full budget.
