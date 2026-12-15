# Model close-ups and the gorge bridge · 14 December

Start with the [raptor](index.html#craft-raptor) or the [bridge from below](index.html#craft-below). These changes are easy to see even at half size. The [sedan](index.html#craft-sedan) reads more clearly from the front, especially with the running lights on. The trainer laces and forelock mainly reward a close look.

The 18 comparisons use the same camera, scale and pose on each side. Before is `62872ea2`. After includes only this model and bridge pass, isolated from concurrent mission work. The gallery files are review material and stay out of the production build.

## Geometry

The counts are triangles per model at gallery detail. Car counts cover the body alone, excluding wheels and switched lights. All details use existing meshes, joints and materials.

| Model | Before | After | What to look for |
| --- | ---: | ---: | --- |
| [Sedan](index.html#craft-night) | 1,524 | 1,600 | The lit inserts sit in the glass. Two small fog lenses flank a lower center intake. |
| [Pickup](index.html#craft-pickup) | 1,654 | 1,690 | The lip and dark seals frame two reflectors. |
| [Maluch](index.html#craft-maluch) | 1,626 | 1,638 | The squared lenses gain depth without moving the indicators. |
| [Runner](index.html#craft-face) | 1,594 | 1,630 | The bill bows over the eyes. [Three laces](index.html#craft-runner) follow each trainer. |
| [Golden retriever](index.html#craft-golden) | 698 | 730 | The ears fold away from the temples and taper below the cheeks. The black Lab shares this shape. |
| [Chestnut](index.html#craft-mane) | 672 | 722 | The mane sweeps down one side and the forelock lies across the forehead. |
| [Raptor](index.html#craft-raptor) | 1,010 | 1,220 | The sockets frame amber eyes. A tongue and tapered gums fill the open jaw. Check the [same jaw closed](index.html#craft-closed). |
| [Compy](index.html#craft-compy) | 684 | 832 | A golden iris surrounds the pupil and the tooth rows turn around the nose. |
| [T. rex](index.html#craft-roar) | 1,328 | 1,404 | The front teeth complete the bite and the lower gums cover exposed roots. |

The old raptor and compy placed teeth on a straight line above a curved jaw. The [geometry check](../../tests/unit/predator-mouth.test.ts) looks through the mouth toward each jaw, finds the gum or jaw surface under each tooth and checks that the root enters it while the tip projects past it. Inspecting the closed raptor caught a second issue in the first revision. The longer teeth showed through the side of the lower jaw. Shortening and turning them inward cleared the cheek. The open views hold the hinge at −31° for comparison. These are fixed poses. Gait, bite timing and behavior are unchanged.

## Alpine Dam gorge

The camera at the [deck joint](index.html#craft-cap) shows the bearing meeting the grade of the road. From the [water](index.html#craft-pier), check the dark concrete at the bottom and the taper above it. The tallest supports here rise about 250 m from their footings. Their old uniform 1.2 m depth made them look like thin poles. The new depth grows with height up to 6 m. The full footing and cap have to clear roads and paths. In a tight crossing the original narrow profile stays in place.

High, 1,200 × 750, clear weather, traffic off, simulation frozen after scenery settled. The counts cover the whole scene, including other model changes. Draw counts matched in each pair. The largest triangle increase was 0.060%.

| Camera | Draws per frame | Before | After | Extra triangles |
| --- | ---: | ---: | ---: | ---: |
| Waterline | 1,020 | 2,317,091 | 2,318,487 | 1,396 |
| Deck connection | 1,000 | 2,207,640 | 2,208,868 | 1,228 |
| Below the span | 976 | 3,151,235 | 3,152,571 | 1,336 |
| Adjacent hillside | 1,242 | 2,303,261 | 2,304,165 | 904 |

## Frame times

These timings precede the final fitting of each footing corner to the terrain and the removal of excess uniform detail. The fixed views above include both corrections.

Three alternating 30-second pairs of the live street scene on High, with an eight-second warmup. Chromium 148, WebGL 2 on Apple M1 Max via ANGLE Metal, 2,160 × 1,350 at pixel ratio 1.5. Use `npm run perf -- street --quality high --seconds 30 --census --out sample.json` on each build and pass the three before/after pairs to `scripts/perf-compare.mjs`. The street has moving actors and traffic, so live counts can vary.

| Metric | Before, ms | After, ms | Paired change | Verdict |
| --- | --- | --- | ---: | --- |
| Median | 12.8 / 12.8 / 12.6 | 13.1 / 13.0 / 12.7 | +1.56% | Within the High limit of 6% |
| p95 | 15.4 / 14.9 / 14.4 | 15.1 / 14.9 / 14.6 | 0.00% | Unverified, baseline spread 6.94% |
| p99 | 17.6 / 16.2 / 15.4 | 16.5 / 16.8 / 15.5 | +0.65% | Unverified, baseline spread 14.29% |
| Ready | 14,838 / 15,077 / 15,054 | 14,689 / 14,797 / 15,655 | −1.00% | Within the startup limit |

The High street scene held above 76 fps at the median in all six runs. One-minute system load at launch varied from 12.07 to 20.23. Live draw counts ranged from 3,041 to 3,097 before and 3,048 to 3,070 after. The still comparisons above are a better way to isolate geometry cost.

- [x] Compare the gallery and fixed bridge views. Check vehicle fit and moving parts, person skinning, riding, a dinosaur encounter and driving and walking on the bridge.
- [ ] Repeat High on a quiet machine for the two unverified percentiles. Measure other scenes and devices before signing off Low, Medium, High and Ultra against the respective 6%, 6%, 6% and 10% limits.

## 14 December · First pass through the eight phases

[Watch the T. rex grab](index.html#grip) at normal speed, then half speed. In the original, a steady simulation point left the character hanging beyond the moving jaws. The drawn pelvis now follows the midpoint of two moving mouth landmarks. The camera and gameplay still use the steady point. The clips use the same adult in the first paddock, clear midday, High, traffic off, and a scripted 2.4-second hold at 20 frames per second. They isolate contact. Review the live approach, release, guest view and any limb intersections separately.

The [predator](index.html#pass-rex) gained fuller thighs and a stronger taper through the neck and tail. The [horse](index.html#pass-horse) comparison prompted another change to close the gap between the neck and breast. Gallery triangle counts changed from 1,404 to 1,554 for rex, 1,220 to 1,370 for raptor, 832 to 842 for compy, 730 to 770 for the golden retriever and 722 to 810 for the chestnut horse. Compare the [alloys](index.html#pass-rims) and [redwoods](index.html#pass-redwoods) at play distance. The tree change affects shading only.

### High · rex · WebGL 2

Three pairs against 6a4fded8, production builds, alternating order AB / BA / AB. Chromium 148.0.7778.96 on Apple M1 Max via ANGLE Metal at 2160 × 1350. Each run used `node scripts/perf.mjs rex --quality high --seconds 30` without diagnostics. The measured build predates the final pteranodon shoulder correction. Brief unit checks overlapped startup on the second pair. No full suite ran during sampling.

| Time (ms) | Reference | Candidate | Median paired change | Reference spread | Result |
| --- | --- | --- | ---: | ---: | --- |
| Median | 5.8 / 5.4 / 6.3 | 5.5 / 5.9 / 6.2 | −1.59% | 16.67% | Unverified |
| p95 | 7.4 / 7.1 / 8.4 | 7.0 / 7.6 / 8.1 | −3.57% | 18.31% | Unverified |
| p99 | 8.9 / 8.0 / 10.0 | 7.9 / 8.9 / 9.1 | −9.00% | 25.00% | Unverified |
| Ready | 14,473 / 14,719 / 14,547 | 14,558 / 14,603 / 14,511 | −0.25% | 1.70% | Within startup limit |

All six samples had 975 draw calls. Heap snapshots ranged from 1,038–1,519 MB before and 952–1,222 MB after. These single readings cannot establish retained memory. The comparison tool flagged all three frame metrics because baseline variation exceeded the 6% budget. Repeat on a quiet machine before drawing speed conclusions. See the [remaining checks](../../specs/62-models-and-motion.md#14-december-implementation-checklist).
