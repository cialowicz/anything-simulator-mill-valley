# Anything Simulator browser prototype

**Status** — Implemented, then superseded in part. The map moved to Mill Valley ([spec 03](03-mill-valley-map.md)), driving and flight physics were replaced ([spec 04](04-driving-physics.md), [spec 05](05-flight.md)), and the textured assets were replaced by code-built models ([spec 07](07-low-poly-look.md)). The player goal, the race rules, the view, and the pause behavior still apply.

## Player goal

Start on a city sidewalk next to a cheerful green Fiat 126p (the Maluch). Explore the block on foot or drive the Maluch to the trailhead, where a pickup is parked for the muddy time trial. Continue to the airstrip to take off and land. The entire trip takes place on one map. Players can explore freely, drive to the airstrip without racing, and repeat any activity.

## The map

- One city block with a sidewalk loop, paved streets, and a few solid building exteriors. The Maluch is parked within 3 meters of the starting sidewalk spawn point.
- One off-road course connected to the street and the airstrip access road. It has a pickup parked beside the trailhead, a marked start, three numbered checkpoints, and a separate finish. It passes through dirt, a visibly muddy stretch, and turns bordered by rocks and trees.
- One airstrip with a marked runway, a turnaround area, and a small plane parked facing down the runway. The plane can circle the block and the trail, line up for an approach, and land on the same runway. Roads, the trail, and the runway are recognizable from the air.
- Use simple, stylized 3D shapes for the prototype. Buildings, large rocks, and tree trunks block the player and both ground vehicles. The map leaves room to turn around them.

## Textures and materials

- Use CC0 textures from Poly Haven for the environment. Start with **Asphalt 02** for roads and the runway, **Dirt** for the dry trail, and **Brown Mud 02** for the muddy sections. Use the same library for concrete, rock, and bark, with ambientCG as a backup. [Asphalt 02](https://polyhaven.com/a/asphalt_02) · [Dirt](https://polyhaven.com/a/dirt) · [Brown Mud 02](https://polyhaven.com/a/brown_mud_02) · [Poly Haven license](https://polyhaven.com/license) · [ambientCG license](https://docs.ambientcg.com/license/)
- Make road markings, checkpoint signs, and runway markings for the game. Use simple solid-color materials on the truck and plane. Bundle the textures with the game, start with 1024-pixel versions, and record each downloaded asset's source and license in `ASSET_CREDITS.md`.
- For the Maluch, use the stock variant of **Fiat 126p Maluch - free** by **NETRUNNER_pl**. The Sketchfab listing offers three low-poly variants with individual textures and labels the download Creative Commons Attribution and NoAI. Credit the creator, link the source and license, and note the recolor in `ASSET_CREDITS.md` and the credits distributed with the game. [Model and texture download](https://sketchfab.com/3d-models/fiat-126p-maluch-free-907fe3ed09694c71b6b0e8b001d25d8d)
- Recolor the painted body panels to a cheerful apple green (`#80C84D` as the starting swatch) in Blender or an image editor. Keep the supplied details for the lights, trim, and wheels. Export only the stock variant as a GLB with its textures embedded in `public/assets/models/`. [PlayCanvas GLB export guide](https://developer.playcanvas.com/user-manual/assets/models/exporting/)

## Controls and game rules

The prototype supports one player on a desktop browser with a keyboard and mouse. The screen shows the controls for the current mode.

| Mode | Input | Expected result |
| --- | --- | --- |
| On foot | `W` / `S`, `A` / `D` | Walk forward / backward and left / right relative to where the camera is looking horizontally. |
| Maluch or pickup | `W` / `S`, `A` / `D`, `Space` | Accelerate / reverse, steer left / right, and brake. Pressing reverse while moving forward slows the vehicle before it backs up. |
| Plane | `W` / `S`, `A` / `D`, `↑` / `↓`, `Space` | Raise / lower throttle, steer on the ground or bank and turn in the air, raise / lower the nose, and brake on the ground. Throttle holds its setting when the keys are released. |
| Any mode | Move mouse | Look left, right, up, and down. Mouse look changes the view without steering the vehicle. |
| Any mode | Hold right mouse, move mouse | [Glance around](#camera-and-mouse): turn the view alone, leaving heading, aim and steering as they are, and swing back on letting go. Where the right button aims or looks already, it keeps doing that. |
| Any mode | `V` | Switch between first-person and third-person once per press. |
| Any mode | `E` | On foot, enter the closest grounded vehicle within 3 meters if it is moving at 0.5 m/s or less and the prompt appears. In a vehicle, exit beside it under the same ground and speed conditions if there is room to stand. |
| Any mode | `Delete` / `Backspace` | Return to the starting sidewalk on foot or to the active vehicle's original parking spot. Clear motion and throttle. Pickup reset cancels the current race and preserves the session best. Plane reset clears flight and landing messages. |
| Any mode | `Esc` | Release the cursor and pause. Losing browser focus or mouse capture also pauses and clears held controls. The simulation and race timer stay frozen during pause. Pausing lowers the binoculars, so they never cover the menu, however the pause comes. The big map is itself a pause, drawn over the menu ([spec 13](13-navigation.md#the-big-map)). |

A compact bar at the bottom lists the keys for what you're doing. Pale green shortcuts stand out from mixed-case descriptions, and each shortcut wraps with its action. A long one, such as the F-16's or the C-130's, wraps onto a second line of about the same length instead of running off the screen.

### Camera and mouse

- A road vehicle’s chase view follows translation exactly and eases its heading. On an unobstructed straight, alternating short and long frames at 55 m/s must change the camera distance by less than 1 cm. When a wall, ceiling or terrain blocks the view, pull in immediately and ease back out after clearing it. Keep the speed-dependent field of view.

- A fresh page starts in third person. First person looks from the character's eye level, the driver's seat of the Maluch or pickup, or the plane's pilot seat. In third person, the mouse orbits the camera around the active character or vehicle. If a wall blocks the camera, it moves closer to the character or vehicle, to 0.3 m clear of the wall, smoothly as the wall nears rather than in steps. On foot it comes in at once when a wall comes between and eases back out once it's gone.
- **Glancing around** (`src/gameplay/glance.ts`). Hold the right mouse button and move the mouse to turn the view on its own, wherever the right button has no other job: on foot (walking, running, swimming, on skis, skates or snowshoes, on a horse, with the jet pack, a hero flying, swinging or gliding), driving, on a bike, in a boat, flying by mouse aim, in a helicopter, the hang glider and the gyrocopter by mouse aim, and riding along in someone's vehicle. Nothing you steer or aim changes while you glance: not your heading, nor a mouse-aimed plane's aim, nor a helicopter's heading and cyclic, nor a turret's aim, which also hides its crosshair. In third person the camera swings around its focus, all the way round and up to 70° up or down, never past straight up or down, and comes in from walls and the ground as it always does. In first person you turn your head. Let go and the view swings back in about a quarter of a second. Changing views or vehicles, or resetting, centers it at once.
  - Where the right button already has a job, it keeps it. With a weapon or a power that aims in hand, on foot or riding, it [aims](18-weapons.md). Flying by the yoke and in the [Apache](39-military-vehicles.md#the-apache), it looks around in their own ways. Through binoculars and at the AC-130's gun, it does nothing.
  - Glancing uses only the mouse. On a touch screen, dragging already looks around, and the touch Aim button shows only where the right button aims.
- Keep the selected view when entering, exiting, or resetting a vehicle. Center the camera on the character or vehicle's forward direction when changing views, changing vehicles, or resetting.
- Click **Play** to capture the mouse in the game. Click **Resume** after a pause to capture it again. Play starts or resumes once the browser confirms capture. Mouse movement while paused leaves the camera in place. [Pointer Lock specification](https://www.w3.org/TR/pointerlock/)

### Truck time trial

*Retired 2026-11-29.* The Activities tab's [time trials](24-activities.md#time-trials) replace this race. The pickup still waits at the trailhead and the trail keeps its muddy stretch, but there are no gates, no clock and no session best, and the pickup goes home like any other vehicle. What follows is the prototype's race as it was.

1. Driving the pickup forward across the start line starts the timer at zero. The HUD shows elapsed time and the next checkpoint. Passing any race marker in the Maluch leaves the race state unchanged.
2. The truck must drive through checkpoints 1, 2, and 3 in order. Crossing a later checkpoint early leaves progress unchanged. Leaving the trail is allowed.
3. Crossing the finish line in the course direction after all three checkpoints stops the timer. The HUD displays the result and the fastest completed time since the page loaded. An early finish crossing leaves the race running.
4. Crossing the start line forward again after a finish starts another attempt. Crossing it during a race leaves the timer running. Leaving the truck also leaves the timer running, and only a truck under player control can advance the race. Reloading the page clears the session best.

Mud must affect handling. On flat test sections, braking from the same speed must take at least 25% more distance on mud than on pavement with the same truck and braking input.

### Flight

1. The plane accelerates along the runway as throttle rises. From the runway, holding `↑` at 24 m/s or faster lifts it off. Below that speed, it stays grounded.
2. The player controls climb, descent, and turns in the air. The HUD shows speed, throttle, and height above the runway. Use forgiving arcade handling so the player can circle the map and line up for another approach.
3. At first ground contact after takeoff, a valid touchdown requires the wheels to be within the marked runway, forward speed of 15–32 m/s, descent of at most 4 m/s, bank of at most 15° from level, and heading within 20° of either runway direction. The plane then rolls on its wheels.
4. The HUD shows **Landing complete** once the plane slows to 0.5 m/s or less while still on the runway after a valid touchdown. An invalid touchdown or flying beyond the map boundary shows **Press Delete to reset** and freezes the plane until reset.

## Proposed implementation

- Use the standalone PlayCanvas Engine with TypeScript and Vite. Keep the scene, game logic, and tests in this repository and build a static web app. Use WebGL 2 for the prototype and PlayCanvas physics for collisions and ground contact. [PlayCanvas standalone guide](https://developer.playcanvas.com/user-manual/engine/standalone/) · [PlayCanvas physics](https://developer.playcanvas.com/user-manual/physics/)
- Build on the [project scaffold](00-project-scaffold.md). Put input and camera code in `src/controls/`, map generation in `src/world/`, gameplay rules in `src/gameplay/`, and bundled assets in `public/assets/`.
- Keep separate movement controllers for walking, driving, and flying. Share the map and input handling, and route controls to one mode at a time. Keep traction, takeoff speed, and touchdown limits in named settings so they can be tested and adjusted as play feel is tuned.
- Limit this version to one map, one Maluch, one pickup, one aircraft, and one timed course. Later versions can add building interiors, race opponents, multiplayer, touch and gamepad controls, persistent records, and deforming mud.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Explore and switch modes | From a fresh page, the green Fiat 126p is visible and within entry range. Walk around the block, return and drive the Maluch to the trailhead, then switch to the pickup. Drive to the airstrip, park and exit, then enter the plane. On each entry or exit, the camera follows the new subject and the HUD shows its controls. |
| Look and switch views | From both views, move the mouse left, right, up, and down while on foot, while driving, and while flying. The image follows the mouse. While in a vehicle, moving the mouse leaves steering and flight controls unchanged. `V` switches the view once per press, and entering or exiting a vehicle keeps that view. |
| ~~Race and retry~~ | Retired with the race (2026-11-29). Now: in the pickup, the HUD reads Driving with no race objective, pausing freezes it, and Backspace puts it back at the trailhead. |
| Fly and land | Take off under player control, fly over the city, turn back, touch down on the runway, brake to a stop, and exit. The success message appears only after a valid landing and stop. An off-runway touchdown offers reset and the plane can take off again after reset. |
| Recover and resume | Reset returns the player on foot or each vehicle to its own starting position. Pressing `Esc` or switching tabs during a race releases the cursor and pauses the timer and movement. Clicking **Resume** restores mouse look and clears any previously held driving inputs. |
| Load models and textures | The Maluch and its green paint and trim, along with pavement, dirt, mud, concrete, rock, and bark, load from the static game build. Every downloaded model and texture has a source and license entry in `ASSET_CREDITS.md`. |
| Browser and performance | The static build runs in desktop Chrome and Firefox with WebGL 2. On the development computer in Chrome at 1280 × 720, target a median of at least 30 FPS in each mode during a representative playthrough. Record the machine and results with the test run. |

## Initial build asset status

The first build bundled the six environment textures and a procedural green Maluch. The supplied Fiat GLB matches the selected listing and contains the tuned version. The [vehicle-switching spec](02-vehicle-switching.md) supersedes that roster and documents the imported models.

## Test and review order

1. Approve this spec before writing tests or game code.
2. Write failing unit tests in `tests/unit/` for control handoffs, view switching and pause, ordered checkpoint tracking and timing, surface grip, and takeoff and landing rules. Then implement the prototype.
3. Add `tests/e2e/01-browser-prototype.spec.ts` after implementation. Exercise the walk, race, and flight sequence through browser controls, plus view switching, mouse capture and release, and the invalid finish and recovery paths. Check mouse look and texture appearance on a playthrough and record the performance run separately.

## Smooth motion

Each rendered frame advances the game by that frame's own duration, split into equal steps of at most 1/50 s, with a long hitch capped at 0.1 s. On a 120 Hz screen, every frame moves the world, and on a 60 Hz screen every frame is one step, even one stamped a little late (17.5 ms); a 1/60 s limit made those two steps and ran the whole town twice. Vehicle physics and ragdolls substep on their own, in equal substeps of at most 1/120 s and 1/55 s. Camera smoothing is based on elapsed time rather than frame count, so the camera follows the same way at any frame rate. Before this, the game stepped at a fixed 60 Hz. On fast screens, every other frame stood still, and fast vehicles shuddered against the camera.

| Check | Pass condition |
| --- | --- |
| Camera near a wall (`camera-reach.test.ts`) | With a wall stepping closer behind you 1 cm at a time, the camera stays 0.3 m in front of it (within 3 cm) and never moves more than 3 cm between steps; it pulls in at once and takes most of a second to ease back out. |
| Glancing (`glance.test.ts`) | Holding the right button, the mouse turns only the glance: on foot it leaves your heading, in a car the cabin look, in a mouse-aimed plane its aim, and in a helicopter its heading. Letting go sets the glance back to zero, and the camera eases back to ahead, most of the way within a quarter second. With a gun in hand the right button aims and the mouse turns you as before, and flying by the yoke it keeps its own look. A glance turns a third-person camera about its focus, keeping its distance, and a first-person one in place. It stops at 70° up or down, and short of straight up or down when the view already looks up or down. |
| Frame steps | `tests/unit/timing.test.ts` shows that steps add up to the frame time at 30–240 fps, never exceed 1/50 s, give a single step per frame at 120 fps and for 60 Hz frames from 16 to 20 ms, and cap at 0.1 s. |

## Initial build verification

On November 23, 2026, desktop Chrome 157.0.8103.79 on a 64 GB M1 Max MacBook Pro rendered a median of 60 FPS at 1280 × 720 in each measured activity: walking, driving the Maluch, racing the pickup, and banking the airborne plane. Each sample used real animation-frame intervals over 2.2 seconds on the production build. These measurements describe this machine.

The browser playthrough checks the pickup at the trailhead (once its race: a skipped checkpoint and a completed run), a flight circuit over town, a runway landing, and off-runway recovery. On macOS, headless Chromium uses a test substitute for OS pointer capture. Firefox uses native pointer capture during the automated playthrough, and the desktop Chrome performance run used native capture.
