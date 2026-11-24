# Project scaffold and build pipeline

The scaffold establishes the local development and test workflow for Anything Simulator. The [gameplay spec](01-browser-prototype.md) builds on this foundation.

| Input | Expected result |
| --- | --- |
| `npm ci` with Node.js 24 | Install the exact dependencies in `package-lock.json`. |
| `npm run dev` | Start Vite and open the app at the printed local URL. A PlayCanvas WebGL 2 scene renders the town and displays **PlayCanvas ready**. |
| `npm run build` | Type-check the source and tests, then generate a static site in `dist/`. |
| `npm run preview` after a build | Serve the static build locally. |
| `npm test` | Run the Vitest unit tests. The startup checks cover successful initialization and a readable failure state. |
| `npm run test:e2e` with Playwright Chromium and Firefox installed | Build the app, start a local preview server, and run the startup and gameplay tests against the static build. |
| Push to `main` on GitHub or manually run **Build and test** | Install from the lockfile, run the unit tests, and build `dist/` once. Eight parallel jobs then run the browser tests against that build, four shards per browser, each printing one line per test. A failing shard keeps its `test-results/` traces for 7 days. When every shard passes, `dist/` is retained as the `anything-simulator` workflow artifact. |

The scaffold keeps engine startup, future controls and gameplay, world files, and static assets in separate folders. The initial build replaced the placeholder cube with the playable world. Walking, camera controls, terrain, racing, and flight are tracked in the gameplay spec.

Browser tests run each case in Chromium and Firefox. Headless Chromium on macOS draws with SwiftShader, a software renderer, so its cases take 20 to 40 s. Headless Firefox on macOS draws with the real GPU and finishes the same cases in 2 to 3 s. Both draw the same scene, with about 260 draw calls per frame.

On Linux, as on the GPU-less CI runners, both browsers draw with Mesa's llvmpipe software renderer instead. It is several times faster than SwiftShader, which let slow frames back up until keyboard input stalled. Headless Firefox on Linux has no WebGL, so it runs headed, and CI wraps the tests in `xvfb-run` to give it a display. CI also starts a PulseAudio null sink, because without a sound card Firefox leaves the Web Audio context suspended.

Chromium reaches llvmpipe through ANGLE on EGL, which needs the `libegl1` loader. Without it, Chromium silently falls back to SwiftShader. Each CI job first checks that the browser's WebGL renderer is llvmpipe, so a missing package fails the job in seconds rather than through gameplay-test timeouts.

On Linux, Chromium runs as the full browser in its new headless mode (`channel: 'chromium'`), not Playwright's default headless shell. With the shell, each 80 ms test step took about 370 ms on llvmpipe. With the full browser it takes about 200 ms, against about 120 ms in Firefox. Before the switch, the longest Chromium cases ran into their 3-minute limits.

On these software renderers, the map takes several seconds to load before Play is enabled. Tests wait for Play through the shared `waitForPlay` helper, which allows 30 s rather than Playwright's 5 s default.
