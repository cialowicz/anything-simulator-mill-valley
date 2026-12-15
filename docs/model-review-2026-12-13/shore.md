# Stinson Beach · 14 December 2026

[Open five matched views](index.html#coast-high-beach) and move the divider over the dry beach, then along the foam. The clearest change is the pale sand where an unbroken strip of golden grass used to divide the beach in two. Look for the smaller change at the waterline where more of the damp shelf shows through between streaks of foam.

## What caused the steps

At x = −8350 m the last dry ground sample at z = 1025 m sits about 0.89 m above the water. Five metres farther south the first submerged sample is about 1.26 m below it. Moving along the beach, that jump happens in different rows. The land consists of triangles and the water reads a linearly filtered depth map.

A prototype reconstructed the two planes through each cell with two extra filtered depth reads in the shallows. It passed a GPU comparison against the gameplay surface but made the foam trace straight lines and sharp corners. We discarded it. The [near view](index.html#coast-high-bank) shows the chosen solution. A thin film clears first between drifting streaks, with the existing 15 cm fade still protecting the dry boundary. Some angular corners remain in the [view along the beach](index.html#coast-high-tide). Removing those completely would require addressing the underlying coastal heights and checking collisions, vehicles and swimming together.

## Costs and checks

The new ground lookup only runs when building colors for low, unsettled wild land. It checks precomputed offsets in order of decreasing sand influence. The tint tapers out within 40 m of sand or submerged samples and below 4.5 m elevation. The seabed grades from damp sand to its previous color over 2.5 m of depth. No terrain positions, normals, indices, snow coverage, water depth samples or wave displacement changed. The fragment shader reuses the existing foam streaks. It adds arithmetic but no texture reads, buffers or passes.

Seven matched views on each of Low and High used the same 1200 × 750 camera, 13:00 in clear weather, five seconds of fixed steps and traffic off. The renderer submitted identical draws and triangles across each pair over twelve frozen frames. These counts include all passes. They do not measure time spent shading pixels or building terrain.

| View | Camera → target, metres | Low draws / triangles | High draws / triangles |
| --- | --- | ---: | ---: |
| Along the tide | −8350, 8, 1042 → −8290, 0, 1060 | 422 / 898,627 | 1,181 / 3,014,841 |
| Bank | −8310, 22, 1080 → −8295, 0, 1065 | 26 / 206,247 | 163 / 855,918 |
| Dunes | −8390, 6, 982 → −8260, 1.1, 1090 | 392 / 886,621 | 1,079 / 3,544,249 |
| Inlet | −8480, 5, 965 → −8410, 0, 990 | 386 / 909,836 | 1,139 / 3,141,364 |
| Beach | −8410, 58, 1090 → −8280, 1, 1055 | 503 / 1,047,653 | 1,117 / 2,589,116 |
| Coast | −8510, 28, 1070 → −8020, 0, 1280 | 442 / 943,254 | 1,113 / 3,041,208 |
| Richardson Bay | 6030, 55, 5550 → 5750, 0, 4200 | 642 / 866,793 | 1,482 / 3,876,558 |

## Live High timing

The shoreline change stayed within the High budget in this view. Compare the Ultra optimization alone against the combined build, using the same M1 Max, Chromium, WebGL 2 and render dimensions as [downtown](ultra.md). Keep live traffic and the default benchmark clock. Use the street benchmark with this override for the full 8 s warmup and 30 s measurement, passing the expression as the value of `--setup`.

```js
(() => {
  const { app, game, cameraRig } = window.simulator;
  const cam = app.root.findByName('Camera');
  game.travel({ x: -8350, z: 1042, yaw: 0 });
  cameraRig.update = () => {
    cam.setPosition(-8350, 8, 1042);
    cam.lookAt(-8290, 0, 1060);
  };
})()
```

The initial three pairs using browser animation timestamps showed changes of 0%, 0% and −0.74% at p50, p95 and p99, with startup up 0.45%. After [checking those timestamps](ultra.md#fixed-camera-follow-up-and-timing-correction), we repeated all six runs measuring consecutive PlayCanvas frame ends. Use the second set below for the decision.

| Metric | Before, ms | After, ms | Median paired change | Baseline spread |
| --- | --- | --- | ---: | ---: |
| p50 | 8.1, 8.0, 8.0 | 8.2, 8.2, 8.2 | +2.50% | 1.25% |
| p95 | 10.1, 9.9, 10.0 | 10.1, 10.2, 10.2 | +2.00% | 2.02% |
| p99 | 13.4, 13.4, 13.6 | 13.9, 13.6, 14.0 | +2.94% | 1.49% |
| Ready | 14319, 14276, 14305 | 14290, 14289, 14328 | +0.09% | 0.30% |

Order was before/after, after/before, before/after. All four checks passed. Browser coverage on the combined build includes the storm, diving, dock exit, Stinson swell and three preset-switch checks. Low captures use desktop Chromium. Physical mobile timing and thermal behavior remain open.
