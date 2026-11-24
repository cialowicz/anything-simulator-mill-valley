# Anything Simulator

"Anything Simulator" is a computer/video game that I am building together with my 10-year-old son. He's just getting started coding and using AI. Most of the interactions and prompts here will be written by him.

Explore a small Polish town on foot, drive any of eleven parked vehicles, or fly either Cessna from the airstrip. You start beside a cheerful green Fiat 126p Maluch. The game runs locally in a desktop browser with WebGL 2, a keyboard, and a mouse.

## Run it locally

Install [Node.js 24](https://nodejs.org/) with npm. If you use `nvm`, run `nvm use` in this folder.

```sh
npm ci
npm run dev
```

Open the local URL that Vite prints. Click **Play** to capture the mouse. Walk with WASD, look with the mouse, and press **E** beside a stopped vehicle to enter or exit. **V** switches view, **R** resets your current vehicle, and **Esc** pauses.

Walk up to a door or cockpit until its name appears. Press **E** to take control. Stop and press **E** to step back out. Each vehicle stays where you park it until you reload. Look along the cross streets for the nine passenger vehicles.

The race pickup is parked at the first trail gate. Drive through the numbered gates in order. At the airstrip, the Cessna 172 faces down the runway. The A-37B is on the apron beside the hangar. Taxi onto the runway, then hold **W** to raise throttle and **↑** to lift off at 24 m/s. Approach at 15–32 m/s, ease the nose down with **↓**, then hold **Space** to stop. The runway accepts approaches from either end.

## Build and test

| Command | Result |
| --- | --- |
| `npm test` | Run the Vitest unit tests. |
| `npm run typecheck` | Check TypeScript across source, tests, and configuration. |
| `npm run build` | Check TypeScript and create the static site in `dist/`. |
| `npm run preview` | Serve an existing `dist/` build locally. |
| `npx playwright install chromium firefox` | Install Chromium and Firefox for browser tests. Run this once and again after upgrading Playwright. |
| `npm run test:e2e` | Build and test the static site in Playwright Chromium and Firefox. The test manages its own preview server on port 4175. |

The GitHub Actions workflow runs the unit and browser tests on pushes to `main`. Passing runs attach a downloadable `anything-simulator` build artifact. To serve it on a static host, use the contents of `dist/`.

## Project layout

| Folder | Purpose |
| --- | --- |
| `src/engine/` | PlayCanvas startup, physics, camera, and instruments. |
| `src/controls/` | Keyboard, mouse, and pause handling. |
| `src/world/` | Town, trail, runway, scenery, and vehicle meshes. |
| `src/gameplay/` | Walking, driving, flight, and race rules. |
| `public/assets/` | Models and textures that the build will serve. |
| `tests/unit/` and `tests/e2e/` | Unit tests and browser tests. |
| `specs/` | Requirements and acceptance checks. |

See the [scaffold spec](specs/00-project-scaffold.md), the [gameplay spec](specs/01-browser-prototype.md), the [vehicle-switching spec](specs/02-vehicle-switching.md), and the [roadmap](ROADMAP.md).

All thirteen vehicle models and the six environment textures ship with the game. Their creators, licenses, and modifications are documented in the [asset credits](public/ASSET_CREDITS.md).
