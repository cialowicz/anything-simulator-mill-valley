# Settings

**Status** — Approved and implemented

A **Settings** panel in the start and pause menus lets you tune the game to your computer and to how you like to play. Changes apply right away, so you can see the difference before you press Resume. The browser remembers your choices for next time.

## Options

| Setting | Choices | Default |
| --- | --- | --- |
| Graphics | Low, Medium, High, Ultra | High; Medium on touch screens until you pick one |
| Traffic | On, Off | On |
| Mouse sensitivity | 25% to 250% | 100% |
| Flying | Yoke, Mouse aim | Yoke |
| Pull back to climb (yoke) | On, Off | On |
| Volume | 0% to 100% | 70% |
| Time of day | Cycle, Morning, Noon, Sunset, Night | Cycle |
| Weather | Changing, Clear, Windy, Stormy | Changing |
| Season | Summer, Winter ([seasons](48-seasons.md)) | Summer |
| Blood and gore | On, Off | On |

## Graphics levels

| Level | Roads, buildings | Detailed buildings | Trees | Full-detail (5 m) terrain | Shadows | NPC cars | Pixels per screen point |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Low | 700 m | 250 m | 350 m | 200 m | Off | 30 | Up to 1.25 |
| Medium | 1500 m | 450 m | 800 m | 350 m | 1024 px | 50 | Up to 1.5 |
| High | 3600 m | 900 m | 1900 m | 650 m | 2048 px | 70 | Up to 1.5 |
| Ultra | 3600 m, then everything on the map out to 40 km ([far view](35-graphics.md#ultra-everything-in-view)) | 900 m | 1900 m, then every tree on the map | 650 m | 2048 px | 70 | Up to 1.5 |

- On High the ground-level haze also reaches farther, fading out at about 3.4 km instead of 2.4 km, so from a hilltop you see the houses and lights across the valley.
- Lowering the level trims traffic down to the new car count, removing the cars farthest from you first. Raising it lets traffic fill back in over a few seconds.
- Distant chunks fade in and out with the new radii as you move. The town doesn't reload.
- Roads and buildings are built inside their radius and let go once they're 300 m beyond it, so Low keeps the town to about 1 km around you. The margin stops a chunk being rebuilt every time you cross its edge.
- **Long roads are drawn piece by piece.** Each road is cut where it crosses from one chunk into the next, and each chunk draws only its own stretch. So a long road, a trail or a 2.4 km runway shows wherever it's inside your radius, not only near its middle or one end. The pieces meet exactly: lane dashes and the runway's centerline keep their rhythm across the cut, the runway's threshold markings are drawn once at each end, and a bridge's piers keep their 30 m spacing.
- **Touch screens start on Medium.** A phone or iPad usually has less memory than a computer, and High can use more than Safari allows one tab, so it closes the game; Medium keeps the town's detail and shadows within that. A device with a touch screen (it reports touch points, or its main pointer is a finger) plays on Medium until you pick a level in Settings. A computer with a touch screen counts too. Settings saved before this rule count as not picked. A computer keeps the High default.
- **Ultra is for any device that can take it.** It is High near you, plus a [far view](35-graphics.md#ultra-everything-in-view) of the whole map out to the horizon. Touch screens list it too, since many tablets and phones are powerful enough; it's never a touch screen's default, only picked. A pick of Ultra (or High) is kept on a touch screen like any other. `?quality=ultra` works anywhere, for tests.
- Low also draws at most 1.25 pixels per screen point instead of 1.5. A Retina screen has 2, so the picture is a little softer, and the iPad has fewer pixels to fill each frame.

## Other settings

- **Blood and gore** (on by default) shows blood when [Mesozoic Mountain](45-mesozoic-mountain.md#being-attacked)'s predators bite; off, they only toss and knock you out.
- **Traffic off** removes every NPC car, pedestrian and airplane. Turning traffic back on fills the town around you again.
- **Mouse sensitivity** scales looking around, mouse-aim flying, and how far the mouse moves the yoke.
- **Flying** picks how the mouse flies the airplanes ([flight](05-flight.md)): **Yoke** moves the control surfaces directly, as in a flight simulator; **Mouse aim** points where you want to go and an autopilot flies there. Touch screens always use mouse aim. The helicopter flies the same either way.
- **Pull back to climb** is the yoke style from [flight](05-flight.md): moving the mouse down raises the nose. Turning it off makes moving the mouse up raise the nose. The ↑ and ↓ keys follow the same choice.
- **Volume** sets the level of every [sound](10-sound.md). **M** mutes and unmutes while playing.
- **Time of day** either runs the [day and night](12-day-and-night.md) cycle or pins the clock to one time.
- **Weather** lets the [weather](20-water.md) change on its own or pins it to clear, windy or stormy.

## Saving

- Settings are saved in the browser's local storage and loaded at startup. If storage is blocked or holds something unreadable, the defaults are used and the game still starts.
- The URL options `?quality=low|medium|high|ultra` and `?traffic=off` override the saved settings for that visit only and aren't saved. Tests use them.

## Acceptance checks

These checks are unit tests in `tests/unit/settings.test.ts`, `tests/unit/simulation.test.ts`, and `tests/unit/traffic.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Defaults and validation | With empty, broken or throwing storage, loading returns the defaults. Values out of range are clamped, unknown choices fall back to the default, and a saved and reloaded settings object comes back unchanged. |
| Touch screens | With nothing saved, or settings saved without a picked level, a touch screen loads Medium and a computer loads High. Once a level is picked in Settings, it loads on either, Ultra included. `?quality=` still overrides it. |
| Detail radius | Each level lets go of roads and buildings 300 m past its radius: 1 km on Low. Low draws at most 1.25 pixels per point, Medium and High 1.5. |
| Roads in pieces (`scenery.test.ts`) | Every road's pieces run end to end over its whole length, each inside one chunk. Drawn piece by piece, the Bolinas Mesa runway, a long highway and a long bridge each cover the same ground as drawn whole, with the same paint, and every piece's vertices lie within its chunk (widened by the road's half-width, and by the 38 m threshold markings at a runway's ends). |
| URL overrides | `?quality=low&traffic=off` overrides the saved graphics and traffic settings without changing what's stored. |
| Mouse | At 200% sensitivity, the same mouse movement turns twice as far as at 100%. With the yoke off, moving the mouse down lowers the aim. |
| Flying | Flying defaults to Yoke; saved settings without it load as Yoke, an unknown value falls back to Yoke, and Mouse aim saves and loads back. |
| Traffic size | Lowering the car count trims traffic to the new size, farthest cars first. Clearing traffic leaves no cars, people or airplanes, and spawning fills it again. |
| In the browser (e2e) | Open Settings, choose Low graphics and turn traffic off: the town has no NPCs and shadows are off. After a reload, the choices are still selected. A computer and a touch screen both list Ultra; a touch screen starts on Medium. |
| Runway in view (e2e) | On Low, standing at the north-west end of the Bolinas Mesa runway, far from its other end, the runway's chunks around you are built with their stretch of it. |
