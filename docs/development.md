# Developing Anything Simulator

How to run, test and change the game. For what's in it, see the [README](../README.md). For how to play, see the [player's guide](how-to-play.md).

## Run it locally

Install [Node.js 24](https://nodejs.org/) with npm. If you use `nvm`, run `nvm use` in this folder.

```sh
npm ci
npm run dev
```

Open the local URL that Vite prints and click **Play** to capture the mouse. The game runs in a desktop browser with WebGL 2, a keyboard and a mouse, or on an iPad with touch.

These URL options apply to one visit:

| Option | Effect |
| --- | --- |
| `?quality=low`, `medium`, `high` or `ultra` | Graphics quality. A touch screen plays a saved Ultra on High, but takes Ultra from the URL. |
| `?traffic=off` | No traffic or townspeople. |
| `?input=touch` or `mouse` | Touch controls, or mouse and keyboard, whatever the device. |
| `?stats` | Show the frame rate. |

In development, open `/gallery.html` to see every vehicle, person, tree and prop on a turntable.

For the [close model study](model-review-2026-12-13/geometry.html), try `/gallery.html?only=rex&geometry=rich&fov=39`. Choose `rex`, `brachio`, `chestnut` or `plane` and `current`, `rich` or `maximum`. Add `&close` or `&count=12`. The [study notes](model-review-2026-12-13/geometry.md) explain how to capture and time all three levels.

## Play on iPads and with friends

`npm run lan` builds the game and serves it over HTTPS to phones and tablets on your home Wi-Fi, along with the multiplayer lobby. It prints a setup page. Open it once on each device to download and trust the game's certificate, then open the game's address. One computer runs the shared town for everyone. See [Playing together](../specs/31-multiplayer.md) for how it works.

## Build and test

| Command | Result |
| --- | --- |
| `npm test` | Run the Vitest unit tests. |
| `npm run typecheck` | Check TypeScript across source, tests, and configuration. |
| `npm run lint` | Run ESLint for likely bugs, with no style rules. |
| `npm run build` | Check TypeScript and create the static site in `dist/`. |
| `npm run preview` | Serve an existing `dist/` build locally. |
| `npm run lan` | Build, then serve the game over HTTPS on the home network, with the multiplayer lobby. |
| `npx playwright install chromium firefox` | Install Chromium and Firefox for browser tests. Run this once, and again after upgrading Playwright. |
| `npm run test:e2e` | Build and test the static site in Playwright Chromium and Firefox. The tests manage their own preview server on port 4175. |
| `npm run screenshots` | Retake every screenshot in `docs/screenshots/` in a headed Chromium at Ultra graphics. Add shot names, like `npm run screenshots -- fly dive`, to retake just those. |
| `npm run map:fetch` | Download OpenStreetMap, elevation and LiDAR data into `.cache/map/`. |
| `npm run map:build` | Regenerate `public/data/` from the cached sources. |

`npm install` also turns on a pre-commit hook. It typechecks, lints and unit-tests the staged files in a temporary copy, so half-finished edits elsewhere in the tree don't get in the way.

The GitHub Actions workflow lints and runs the unit and browser tests on pushes to `main`, with the browser tests split across shards. Passing runs attach a downloadable `anything-simulator` build artifact and publish the same build to [GitHub Pages](https://cialowicz.github.io/anything-simulator-mill-valley/) (see [Playing on the web](../specs/00-project-scaffold.md#playing-on-the-web)). To serve it on another static host, use the contents of `dist/`.

## How we work

Every feature starts as a spec in [`specs/`](../specs/): what it does and the acceptance checks that prove it. Then come unit tests, then the code, and then a browser test that plays it through the UI. There's one `tests/e2e/NN-<area>.spec.ts` for each `specs/NN-<area>.md`. Finished work moves to Completed in the [roadmap](../ROADMAP.md).

The browser tests run the game on a fake clock: no frames run until a test advances time, so the same steps give the same result on a fast laptop and in software-drawn CI.

## How it's built

The game is TypeScript on [PlayCanvas](https://playcanvas.com/), built with Vite. Everything you see is made in code: every car, person, tree and building is a low-poly mesh colored with gradients, and from Medium graphics up the ground, buildings and trees wear [textures painted in code](../specs/35-graphics.md#surface-detail).

| Folder | Purpose |
| --- | --- |
| `src/engine/` | PlayCanvas startup, world and actor rendering, the camera, the HUD and panels. `game.ts` builds the game and runs each frame; features with a lot of their own state install themselves from `game-*.ts` (winter, sound, weapons, multiplayer, menus, character), each taking what it needs from the game in one setting object and handing back what the frame calls. |
| `src/controls/` | Keyboard, mouse, touch, and pause handling. |
| `src/physics/` | Rigid bodies, sprung wheels and tires, cars, aircraft and boats. |
| `src/gameplay/` | Vehicles, the rules of the game, traffic and signals, police, monsters, animals, superheroes, the story, activities and jobs, weapons, water and weather, and the time of day. |
| `src/audio/` | The modeled engines, the synthesized sounds, playback of the recordings, and 3D placement, Doppler and echo. |
| `src/world/` | The Mill Valley map, trees, parks, and the low-poly mesh builder and models. |
| `src/net/` and `server/` | The home-network server, the lobby, the shared town, and other players. |
| `scripts/` | The map download and build pipeline, `screenshots.mjs` (stages and retakes the screenshots), `build-sounds.mjs` (trims the CC0 recordings into masters in `sound-masters/`) and `encode-sounds.mjs` (encodes those to the MP3s in `public/audio/`), `bake-clips.mjs` (retargets the CC0 animation clips onto our people), and `lan.mjs` (the home-network server). |
| `public/data/` | The generated Mill Valley map. |
| `tests/unit/` and `tests/e2e/` | Unit tests, and one browser test per spec. |
| `specs/` | What each feature does, and how we check it. |
| `docs/` | The [player's guide](how-to-play.md), this page, and the screenshots. |

### The map

The town is real. Streets, trails, buildings, parks and traffic signals come from OpenStreetMap. The terrain is a 5 m grid from USGS elevation data. About 90% of buildings take their height from Microsoft's building footprints, and roofs and the 1.4 million trees come from a USGS LiDAR scan. `npm run map:fetch` downloads the sources into `.cache/map/`, and `npm run map:build` turns them into the compact files in `public/data/`: roads and buildings as JSON, and the terrain and trees packed and gzipped. See [the map spec](../specs/03-mill-valley-map.md).

### Screenshots

`scripts/screenshots.mjs` builds the game, serves it, and stages each scene in a headed Chromium through the page's `window.simulator` debug hook. It moves the player, sets the time, weather and season, boards vehicles, starts jobs, and for some shots holds the camera still or flies a chase camera alongside (`orbitCam`: above, beside or in front of a vehicle, the walker or a dinosaur) with the HUD hidden. The multiplayer shots start the real LAN server and join from separate pages, the way separate iPads would. Every shot uses Ultra graphics (the iPad shot too, since the URL asks for it) and is saved as a 1280-wide JPEG. To retake a shot again and again without rebuilding, serve a build yourself (`vite preview`) and point the script at it: `SHOTS_URL=http://127.0.0.1:4173/ npm run screenshots -- skiing`. The multiplayer shots also need `SHOTS_DIST=<the build's folder>` then. `SHOTS_HEADLESS=1` keeps windows from popping up. A hand-composed shot starts with `stage`, which adds `window.stage` to the page: a camera to `hold` still or `orbit` something, `along` to drive a road, and `pose` to hold an aircraft in the air.

To retake the new README scenes, run the following command. You can also pick just the names you need.

```sh
npm run screenshots -- rallymovie firstcar hangreen roar pets grade tide-mother rallycars pacenotes pack busghost streetformula \
  jumpers radio ridge fjord dipsea muirwoods zipline glider sugar seasons skiing sleigh backflip team tower chase
```

`roar` and `pacenotes` leave the game controls and objectives on screen. `preview` retakes the T. rex without them, cropped to 1200×630, as `public/link-preview.jpg`, the picture a [shared link](../specs/00-project-scaffold.md#playing-on-the-web) shows. Most of the action shots end with `freeze`, which stops the world and picks the camera by its angle round the subject: 0 looks it in the face, 90 at its left side, 180 from behind. That way you can try several views of the same moment. `grade` stops with the zombies in the headlights, before they reach the car, and `tide-mother` with a tracer in the air. For `busghost`, the script feeds a clean lap to the lap clock, then positions the bus behind the replay.

The rally shots use `slide`, which holds a car at an angle along a stage and leaves the springs, tire smoke, flames and points to the game. `rally` waits for the flame of a gear change. `rallymovie` makes the moving picture at the top of the README, `rally-flick.webp`, stepping the game's clock one frame at a time so it plays smoothly however slow the computer is. It needs Python 3 with [Pillow](https://python-pillow.github.io/).

`jumpers` saves two views of the same jump. The README and the [player's guide](how-to-play.md#fire-season) use the one from inside the plane, `open-ramp.jpg`, and `smokejumpers.jpg` shows the crew from behind their parachutes. `team` stops the world on the frame the T. rex reaches the heroes, before it bites, and then moves the camera low behind them. Where it charges changes from run to run, so check the picture. `chase` hides the story's route arrows on the road.

For the two fog shots, `tower` follows Steelsuit past Vindicators Viewtower and `radio` stages Tanker 122's drop over Mill Valley at sunset. The script uses the game's tanker and retardant effects in free roam because the Fire Season mission clears the fog.

## Credits

The project's own work is under the [MIT License](../LICENSE). Map data is © OpenStreetMap contributors and © Microsoft (ODbL). Sounds and motion clips are CC0 or public domain, except one sound under the Pixabay Content License; see the [credits](../public/ASSET_CREDITS.md).
