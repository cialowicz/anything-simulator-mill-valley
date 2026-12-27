# Project scaffold and build pipeline

The scaffold establishes the local development and test workflow for Anything Simulator. The [gameplay spec](01-browser-prototype.md) builds on this foundation.

| Input | Expected result |
| --- | --- |
| `npm ci` with Node.js 24 | Install the exact dependencies in `package-lock.json`. |
| `npm run dev` | Start Vite and open the app at the printed local URL. A PlayCanvas WebGL 2 scene renders the town and displays **PlayCanvas ready**. |
| `npm run build` | Type-check the source and tests, then generate a static site in `dist/`. |
| `npm run preview` after a build | Serve the static build locally. |
| `npm run lan` | Build, then serve the game over HTTPS to other devices on the home network, with a setup page for trusting its certificate. See [Playing on the home network](#playing-on-the-home-network). |
| `?stats` on the game's address | Show a frame-stats overlay at the top of the screen. See [Frame stats](#frame-stats). |
| Other options on the game's address | Set up a visit without the menus, for tests and playtesting; see [Browser-test tools](#browser-test-tools). |
| `npm test` | Run the Vitest unit tests. The startup checks cover successful initialization and a readable failure state. Tests that build or simulate the real map get time limits several times their usual run time, so a slow CI runner or a busy development machine doesn't fail them. |
| `npm run lint` | Run ESLint for likely bugs only, with no style rules: promises nobody waits on or that are passed where a plain callback is expected, `switch`es over a union that miss a case, `==`, self-comparisons, unreachable code and the like. The TypeScript rules read types. It skips build output and private test configs left by other sessions (`.*-dist/`, `playwright.*.config.ts`). |
| `git commit` after `npm install` | `npm install` points Git at `.githooks/`, whose pre-commit hook copies the staged files (not the working tree, which may hold another session's unfinished work) to a temporary folder and runs the typecheck, lint, Playwright test discovery and unit tests there, with the project's own installed tools (never `npx`, which could fetch another version while `node_modules` is being reinstalled). Discovery (`playwright test --list`) checks that Node can load all specs without starting a browser or preview server. Any failure stops the commit. `git commit --no-verify` skips it. |
| `npm run test:e2e` with Playwright Chromium and Firefox installed | Build the app, start a local preview server, and run the startup and gameplay tests against the static build. |
| `npm run screenshots` with Playwright Chromium installed | Build the game into a temporary folder, serve it, and stage each scene in a headed Chromium on the real GPU, saving the README and player's guide screenshots as 1280×720 JPEGs in `docs/screenshots/`. `npm run screenshots -- fly dive` retakes just those shots, and an unknown name lists the shots. `SHOTS_HEADLESS=1` stages them without opening windows. |
| Push to `main` on GitHub or manually run **Build and test** | Install from the lockfile, lint, run the unit tests, and build `dist/` once. Eighteen parallel jobs then run the browser tests against that build, each printing one line per test, its tests allowed 50 minutes: the multiplayer file on its own in two halves for each browser (each half runs in order on its own LAN server, and only a failed test retries on a fresh server; whole, it took Chromium 31–47 minutes, and once ran past 50 with nothing failing), and the rest split by test rather than by file, so the long flight and town files don't all land on one shard, into eight shards for Chromium and six for Firefox. Chromium takes about 1.75 times as long per test on CI's software renderer, so equal counts left Firefox's shards done while Chromium's set the run's length. A failing shard keeps its `test-results/` traces for 7 days. When every shard passes, `dist/` is retained as the `anything-simulator` workflow artifact, and on `main` it is also published to GitHub Pages (see [Playing on the web](#playing-on-the-web)). |

The scaffold keeps engine startup, future controls and gameplay, world files, and static assets in separate folders. The initial build replaced the placeholder cube with the playable world. Walking, camera controls, terrain, racing, and flight are tracked in the gameplay spec.

The build job has 30 minutes for installation, lint, unit tests, typechecking, bundling and upload. On a slow runner the previous 20-minute limit cut off the unit suite before the browser jobs could start.

Browser tests run each case in Chromium and Firefox. Headless Chromium on macOS draws with SwiftShader, a software renderer, so its cases take 20 to 40 s. Headless Firefox on macOS draws with the real GPU and finishes the same cases in 2 to 3 s. Both draw the same scene, with about 260 draw calls per frame.

On Linux, as on the GPU-less CI runners, both browsers draw with Mesa's llvmpipe software renderer instead. It is several times faster than SwiftShader, which let slow frames back up until keyboard input stalled. Headless Firefox on Linux has no WebGL, so it runs headed, and CI wraps the tests in `xvfb-run` to give it a display. CI also starts a PulseAudio null sink, because without a sound card Firefox leaves the Web Audio context suspended.

Chromium reaches llvmpipe through ANGLE on EGL, which needs the `libegl1` loader. Without it, Chromium silently falls back to SwiftShader. Each CI job first checks that the browser's WebGL renderer is llvmpipe, so a missing package fails the job in seconds rather than through gameplay-test timeouts. The check gets one retry: now and then Firefox starts on a cold runner with WebGL blocked, so on Linux it skips its GPU blocklist (`webgl.force-enabled`), and if a browser still refuses, the check prints the reason it gave.

The e2e jobs cache the system packages' `.deb` files per runner image and browser, so a job installs them in seconds without the Ubuntu mirror. It installs them with `dpkg`, not `apt-get`: handed a `.deb` file whose version its index also lists, apt downloads that version from the mirror instead of using the file. Until 24 December every job did that, and one package the mirror had since replaced made the whole cached install fail and start again; on a slow mirror that took one job 13 minutes and ran another past its 15-minute limit. If the cached install fails, the job downloads the packages and leaves a warning on the run. On 8 December a mirror answering at 20–50 kB/s kept seven jobs in apt for 15–42 minutes, and they ran out of time mid-test. On a cache miss, apt now gives up on a silent mirror after 10 s rather than 30. The test step has its own 50-minute limit, and the job has 20 minutes more for setup.

On Linux, Chromium runs as the full browser in its new headless mode (`channel: 'chromium'`), not Playwright's default headless shell. With the shell, each 80 ms test step took about 370 ms on llvmpipe. With the full browser it takes about 200 ms, against about 120 ms in Firefox. Before the switch, the longest Chromium cases ran into their 3-minute limits.

On these software renderers, the game takes a while to load before Play is enabled: about 15–20 s on most CI runners and 20–30 s on the slower ones, which a run gets by chance. Tests wait for Play through the shared `waitForPlay` helper, which allows 60 s rather than Playwright's 5 s default. A test that sets no limit of its own gets 90 s in all, enough for the slowest load and a short test after it. Playwright's default of 30 s ran out during the load on slow runners, and the retry, on the same runner, ran out too.

Playwright loads the browser-test files, and any game module they import, with Node's own module loader rather than Vite. Node 24 refuses a JSON module imported without `with { type: 'json' }`, and one such import anywhere below a test file stops the whole file loading, failing every shard before a test runs. So every JSON import in `src/` carries the attribute, which a unit test checks.

Dependabot proposes updates monthly: npm minor and patch bumps as one grouped pull request, each major bump on its own, and GitHub Actions bumps grouped. Pull requests run the same **Build and test** jobs, without the deploy. Two updates are held back in `.github/dependabot.yml`: TypeScript 7, which typescript-eslint 8 doesn't accept yet, and Playwright past 1.60, whose newer Firefox loses its WebGL 2 context on CI's llvmpipe (no WebGL 2, crashed pages, no game after a reload), on a different shard each run.

## Browser-test tools

**Options on the address.** Each lasts one visit and saves nothing:

| Option | What it does |
| --- | --- |
| `?quality=low\|medium\|high\|ultra`, `?traffic=off` | The graphics level and traffic ([settings](09-settings.md#saving)). |
| `?time=`, `?weather=`, `?season=` | Time of day, Weather and Season, by their values, as `?time=noon&weather=clear&season=winter` ([settings](09-settings.md#saving)). |
| `?hour=11` | A running clock starts at that hour rather than 2 pm ([settings](09-settings.md#saving)). |
| `?at=hawk-hill` | Start at a fast-travel place, built around while the menu loads ([where you start](13-navigation.md#where-you-start)). |
| `?detail=on`, `?detail=off` | [Surface detail](35-graphics.md#surface-detail) on or off at any graphics level, to compare frame rates on a device. |
| `?discover=off` | Nothing is discovered, so no "Discovered" or field-guide line covers the E prompt ([discoveries](22-story.md#items-and-discoveries)). |
| `?input=touch\|mouse`, `?stats`, `?drivelog` | Touch or mouse controls, the [frame stats](#frame-stats), the [drive log](30-touch-controls.md). |

**Helpers in `tests/e2e/controls.ts`.** Beside `startPlaying` and `advanceTime`:

- **`skipDrawing(page)`**: from then on `advanceTime` steps the game without drawing it (PlayCanvas's `autoRender` off for the step), and `keepDrawing(page)` turns drawing back on. On CI's software renderer, drawing is almost all of a step's cost: 8 s of play took 33–35 s drawn and 1.4 s undrawn, with the game exactly as far on. Everything the game does runs in its update step; drawing only lays out the picture (and gives the photo album a frame to copy). Tests that look at what's drawn, its pixels, flicker, draw calls or photos, keep drawing. Each `advanceTime` turns drawing off again as it starts, since a trip's town building turns it back on when it's done. `E2E_DRAW=1` in the environment draws anyway, to tell whether a failure has to do with not drawing.
- **`drawNow(page)`** draws the game as it is, once, without stepping it: before a screenshot in a test that skips drawing (one saved for a person to look at), or to compile the shaders of what's in view before checking for shader errors.
- **`until(page, check, seconds)`**: steps the game until `check`, run in the page, is true, or fails once `seconds` of game time have passed. It counts game time, not time on the clock, so a slow or busy machine waits just as long in the game.
- **`captureMouse(page, button)`**: presses Play or Resume and waits until you're playing. After a jump it first waits, up to 60 s, for the town to be built there: with a 10 s limit, High on a slow Firefox runner failed three of four CI runs on December 24–26, 2026.
- **`place(page, { x, z, yaw })`**: puts you on foot at a spot, as fast travel does, and fails if the game won't (in a match, in jail, or chased).

| Check | Pass condition |
| --- | --- |
| Undrawn steps (e2e, `00-project-scaffold.spec.ts`) | Half a second drawn draws frames; after `skipDrawing`, a second of play draws none and the game is a second on, and `drawNow` draws one frame without moving the game on; after `keepDrawing` frames are drawn again. |
| Until (e2e, `00-project-scaffold.spec.ts`) | Waiting until two seconds of play have passed returns after about two seconds of game time; waiting for something that never happens fails after the seconds given, in game time. |

## Playing on the web

The game is at <https://cialowicz.github.io/anything-simulator-mill-valley/>, linked from the top of the README. GitHub Pages serves the built `dist/` as static files, so there is no server of our own.

- **Publishing.** The **Build and test** workflow's `deploy` job publishes the same build the browser tests ran against, only from `main` and only after every shard passes. A failing run leaves the last published game up. Deploys take turns rather than overlap. If only the deploy fails, **Re-run failed jobs** publishes the tested build again, for a day after the run (the build is kept that long); each attempt uploads under its own name, because Pages refuses two uploads with the same one.
- **Settings.** In the repository's **Settings › Pages**, the source is **GitHub Actions**. Nothing else is configured, and no branch holds built files.
- **A subfolder.** The game is served from `/anything-simulator-mill-valley/`, so every file it asks for is relative to the page (Vite's `base: './'`). A browser test serves the build from that subfolder the way Pages does, compressed on the way, and finds nothing asked for outside it and a loading bar that knows how much is coming.
- **No multiplayer.** Pages can't run the lobby server, so the page's `net` check gets a 404 and **Join game** stays hidden. Multiplayer stays on the home network.
- **Saves** are in each player's own browser.
- **Size.** A first visit downloads about 20 MB, mostly [the terrain file](03-mill-valley-map.md#the-terrain-file). Pages has a soft limit of 100 GB a month, around 5,000 first visits.
- **Link preview.** The page's `<head>` has a one-sentence description, plus Open Graph and Twitter card tags, so a link shared in a chat or a post shows the T. rex roaring in Lytton Square with a line about the game. Sites that make previews don't resolve relative addresses, so the page and picture addresses are the full ones on Pages, even in a build served at home. The picture is `public/link-preview.jpg`, 1200×630 and under 300 KB. `npm run screenshots -- preview` retakes it. The game itself never downloads it.

| Check | Pass condition |
| --- | --- |
| Link preview (unit, `link-preview.test.ts`) | The page has a description of 50–160 characters, and the preview tags repeat it with the title. The page address is the README's play link. The picture's address is under it, and the file is a 1200×630 JPEG under 300 KB. |
| Link preview (e2e, `00-project-scaffold.spec.ts`) | Served from the Pages subfolder, the preview picture is at the address the page gives, and playing doesn't download it. |

## Playing on the home network

`npm run lan` builds the game and serves it to phones and tablets on the same Wi-Fi. It serves two ports:

| Port | Serves |
| --- | --- |
| 8443, HTTPS | The game. Its address is the Mac's Bonjour name, like `https://mcmac.local:8443`, or its IP address. |
| 8080, plain HTTP | A setup page with the steps below and a link to the certificate authority file, `lan-ca.crt`. |

The game must come over HTTPS. Browsers allow the engines' AudioWorklet and the Gamepad API only in a secure context, and a plain `http://192.168.…` address isn't one.

The first run makes a certificate authority and a server certificate with `openssl` and keeps them in `.cache/lan-cert/`, which git ignores. Every later run reuses them.

- **The authority** is valid for 10 years. Its private key never leaves the Mac.
- **The server certificate** names the Bonjour name, `localhost`, `127.0.0.1` and every IPv4 address the Mac has. It is valid for 397 days, within Apple's limit, and allows server authentication only.
- **A new server certificate** is made when the Mac's names or addresses change, or when the old one has under 30 days left. The authority stays the same, so the devices don't need to trust it again.

Each iPad trusts the authority once:

1. Open `http://<mac>.local:8080` in Safari and tap **Download certificate**, then **Allow**.
2. In Settings, tap **Profile Downloaded**, then **Install**.
3. Go to **Settings › General › About › Certificate Trust Settings** and turn on full trust for **Anything Simulator LAN CA**.
4. Open `https://<mac>.local:8443`.

## Frame stats

With `?stats` in the address, the game shows a small overlay at the top center, below where the touch Pause button sits, updated twice a second:

- the frame rate
- the slowest frame in the last second, in milliseconds (real time, so it goes past the 100 ms the game steps at most; a gap of over 2 s is the tab having been in the background, and isn't counted)
- draw calls per frame
- the JavaScript heap, where the browser reports it (Chromium does, Safari doesn't)

For the frame rate alone, players have a [setting](09-settings.md#other-settings). The overlay doesn't take touches or clicks. It doesn't count primitives, because PlayCanvas counts those only in its profiler build.
