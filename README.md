# Anything Simulator

"Anything Simulator" is a computer/video game that I am building together with my 10-year-old son. He's just getting started coding and using AI. Most of the interactions and prompts here will be written by him.

Explore the real streets of Mill Valley, California, on foot, in any of eleven parked cars and trucks, on three bicycles and four motorcycles, or in two airplanes. Make your own character in the creator, then restyle at the town's real barbers and clothes shops. Real OpenStreetMap streets, fire roads and buildings, with heights from aerial imagery and roofs measured by LiDAR, sit on real elevation data among 280,000 real trees found in the same scan, from the redwood canyons of Mt. Tamalpais down to Richardson Bay. NPC cars drive the streets and stop at the town's real traffic lights and stop signs, people walk the sidewalks and trails (some with their dogs), and small airplanes fly the pattern. Deer graze the hillsides, and coyotes and mountain lions will come after you if you're on foot. Out past the edges of town, zombies, runners, brutes and slimes roam, especially at night. Downtown, the airfield and Tam Valley Elementary are safe. The sun crosses the sky, fog rolls in over the ridge, storms blow through, and the town lights up at night. Richardson Bay has waves, and you can dive to find fish, sharks, rays, seals, reefs and a sunken sailboat. Hold your breath, and don't drive into the bay! Mayor Rosa needs your help: talk to the town's people (look for the yellow **!**) to scout monster sightings, collect slime samples, defend Tam Valley Elementary and destroy the monster nest on Mt. Tamalpais, while hunting for golden acorns and discovering the town's parks and viewpoints. The parks have their real tennis and basketball courts, ball fields and soccer fields, and playgrounds full of swings, slides and play structures. **J** opens your journal, and your progress is saved. Between missions, stop in a green arch to race a time trial for a medal, help Maya find her dog Biscuit, deliver pizzas for Chef Gio, and press **P** at the camera tripods on the peaks and lookouts to fill your photo album. Stop at a real repair shop, tire shop or car dealer to fix up your car and bolt on twin machine guns, a rocket pod, a ram plate or armor. Every engine is modeled cylinder by cylinder, and tires, wind and horns are synthesized as you play. Gunshots, crashes, bat hits and footsteps are real CC0 recordings. Sounds come from where they are, passing cars and airplanes shift pitch as they go by, and downtown streets and redwood canyons each echo in their own way. Every model is low poly and code-generated, colored with gradients instead of textures, and people walk, run, jump and swim with CC0 motion clips retargeted onto them. You start downtown, beside a cheerful green Fiat 126p Maluch. The game runs locally in a desktop browser with WebGL 2, a keyboard, and a mouse.

## Run it locally

Install [Node.js 24](https://nodejs.org/) with npm. If you use `nvm`, run `nvm use` in this folder.

```sh
npm ci
npm run dev
```

Open the local URL that Vite prints and click **Play** to capture the mouse.

| Where | Controls |
| --- | --- |
| On foot | WASD walk, Shift run, Space jump, mouse look. Walk up to a vehicle and press **E**. Walk up to a slow car in traffic and press **E** to take it! **1** bat, **2** pistol, **3** shotgun, **4** rifle, **Q** put it away. Click to swing or fire, right-click to aim (the rifle zooms), **F** to reload. |
| Driving | W gas, S brake then reverse, A/D steer, Space handbrake (slide around corners!), **H** horn. **E** gets out at any speed: you tuck and roll, or ragdoll if you're going fast, and it hurts. Crashes dent the car and can wreck the engine. **R** tows it back, good as new. |
| Flying | Point the mouse where you want to go: the airplane banks to follow the circle. Up and down work like a yoke: pull the mouse back (down) to climb. W/S set the throttle. On the runway, pull back to take off. A/D and ↓/↑ override roll and pitch. Space brakes the wheels. After a crash, E climbs out. |
| Anywhere | **V** switches first and third person, **R** resets, **Tab** opens the big map, **C** dives under water, **M** mutes, and **Esc** pauses. The pause menu can jump you downtown, to the Old Railroad Grade, to Tam Valley Elementary, or to the airfield, give you directions to any of them, and has **Settings**. |

Your health bar is under your vehicle's name. Bailing out at speed, getting hit by a car, and crashing all hurt. Health slowly comes back while you rest. At zero you're knocked out and wake up downtown. Most drivers stop if you step in front of them, some swerve around you, and a few reckless ones might just run you over!

The Trail pickup waits at the bottom of the **Old Railroad Grade**. Drive up through the start gate and race the three checkpoints to the finish. There's a muddy stretch on the way. The Cessna 172 and the A-37B jet are parked at **Richardson Bay Airfield**, a made-up island airstrip in the bay. Taxi onto the runway, take off, explore, and land back on the runway.

Open **Settings** in the menu to choose Low, Medium or High graphics, turn traffic off, change the mouse sensitivity or volume, switch off the yoke-style flying, or pin the time of day. The browser remembers your choices. The URL options `?quality=low` and `?traffic=off` still work for one visit.

To rebuild the map from OpenStreetMap and the elevation tiles, run `npm run map:fetch`, then `npm run map:build`.

## Build and test

| Command | Result |
| --- | --- |
| `npm test` | Run the Vitest unit tests. |
| `npm run typecheck` | Check TypeScript across source, tests, and configuration. |
| `npm run build` | Check TypeScript and create the static site in `dist/`. |
| `npm run preview` | Serve an existing `dist/` build locally. |
| `npm run lan` | Build, then serve the game over HTTPS to phones and tablets on the home network, with the multiplayer lobby. Open the printed setup page on each device once to trust its certificate. See [Playing together](specs/31-multiplayer.md). |
| `npx playwright install chromium firefox` | Install Chromium and Firefox for browser tests. Run this once and again after upgrading Playwright. |
| `npm run test:e2e` | Build and test the static site in Playwright Chromium and Firefox. The test manages its own preview server on port 4175. |
| `npm run map:fetch` | Download OpenStreetMap and elevation data into `.cache/map/`. |
| `npm run map:build` | Regenerate `public/data/` from the cached sources. |

The GitHub Actions workflow runs the unit and browser tests on pushes to `main`. Passing runs attach a downloadable `anything-simulator` build artifact. To serve it on a static host, use the contents of `dist/`.

## Project layout

| Folder | Purpose |
| --- | --- |
| `src/engine/` | PlayCanvas startup, world and actor rendering, camera, and HUD. |
| `src/controls/` | Keyboard, mouse, and pause handling. |
| `src/physics/` | Rigid bodies, sprung wheels and tires, cars, and aircraft. |
| `src/gameplay/` | Vehicle specs, game rules, the race, NPC traffic and traffic lights, air traffic, directions, car damage, and the time of day. |
| `src/audio/` | The modeled engines, the synthesized tire, wind, horn and town sounds, playback of the recorded sounds, and 3D placement, Doppler and echo. |
| `src/world/` | The Mill Valley map, trees, and the low-poly mesh builder and models. |
| `scripts/` | The map download and build pipeline, `build-sounds.mjs`, which trims the CC0 recordings into `public/audio/`, and `bake-clips.mjs`, which retargets the CC0 animation clips onto our people. |
| `public/data/` | The generated Mill Valley map. |
| `tests/unit/` and `tests/e2e/` | Unit tests and browser tests. |
| `specs/` | Requirements and acceptance checks. |

In development, open `/gallery.html` to see every vehicle, person, tree, and prop on a turntable.

See the [specs](specs/) and the [roadmap](ROADMAP.md). Map data is © OpenStreetMap contributors (ODbL). See the [credits](public/ASSET_CREDITS.md).
