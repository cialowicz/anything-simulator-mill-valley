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
