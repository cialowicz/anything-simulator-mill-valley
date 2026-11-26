# Settings

**Status** — Approved and implemented

A **Settings** panel in the start and pause menus lets you tune the game to your computer and to how you like to play. Changes apply right away, so you can see the difference before you press Resume. The browser remembers your choices for next time.

## Options

| Setting | Choices | Default |
| --- | --- | --- |
| Graphics | Low, Medium, High | High |
| Traffic | On, Off | On |
| Mouse sensitivity | 25% to 250% | 100% |
| Flying | Yoke, Mouse aim | Yoke |
| Pull back to climb (yoke) | On, Off | On |
| Volume | 0% to 100% | 70% |
| Time of day | Cycle, Morning, Noon, Sunset, Night | Cycle |
| Weather | Changing, Clear, Windy, Stormy | Changing |

## Graphics levels

| Level | Roads, buildings | Detailed buildings | Trees | Full-detail (5 m) terrain | Shadows | NPC cars |
| --- | --- | --- | --- | --- | --- | --- |
| Low | 700 m | 250 m | 350 m | 200 m | Off | 30 |
| Medium | 1500 m | 450 m | 800 m | 350 m | 1024 px | 50 |
| High | 3600 m | 900 m | 1900 m | 650 m | 2048 px | 70 |

- On High the ground-level haze also reaches farther, fading out at about 3.4 km instead of 2.4 km, so from a hilltop you see the houses and lights across the valley.
- Lowering the level trims traffic down to the new car count, removing the cars farthest from you first. Raising it lets traffic fill back in over a few seconds.
- Distant chunks fade in and out with the new radii as you move. The town doesn't reload.

## Other settings

- **Traffic off** removes every NPC car, pedestrian and airplane. Turning traffic back on fills the town around you again.
- **Mouse sensitivity** scales looking around, mouse-aim flying, and how far the mouse moves the yoke.
- **Flying** picks how the mouse flies the airplanes ([flight](05-flight.md)): **Yoke** moves the control surfaces directly, as in a flight simulator; **Mouse aim** points where you want to go and an autopilot flies there. Touch screens always use mouse aim. The helicopter flies the same either way.
- **Pull back to climb** is the yoke style from [flight](05-flight.md): moving the mouse down raises the nose. Turning it off makes moving the mouse up raise the nose. The ↑ and ↓ keys follow the same choice.
- **Volume** sets the level of every [sound](10-sound.md). **M** mutes and unmutes while playing.
- **Time of day** either runs the [day and night](12-day-and-night.md) cycle or pins the clock to one time.
- **Weather** lets the [weather](20-water.md) change on its own or pins it to clear, windy or stormy.

## Saving

- Settings are saved in the browser's local storage and loaded at startup. If storage is blocked or holds something unreadable, the defaults are used and the game still starts.
- The URL options `?quality=low|medium|high` and `?traffic=off` override the saved settings for that visit only and aren't saved. Tests use them.

## Acceptance checks

These checks are unit tests in `tests/unit/settings.test.ts`, `tests/unit/simulation.test.ts`, and `tests/unit/traffic.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Defaults and validation | With empty, broken or throwing storage, loading returns the defaults. Values out of range are clamped, unknown choices fall back to the default, and a saved and reloaded settings object comes back unchanged. |
| URL overrides | `?quality=low&traffic=off` overrides the saved graphics and traffic settings without changing what's stored. |
| Mouse | At 200% sensitivity, the same mouse movement turns twice as far as at 100%. With the yoke off, moving the mouse down lowers the aim. |
| Flying | Flying defaults to Yoke; saved settings without it load as Yoke, an unknown value falls back to Yoke, and Mouse aim saves and loads back. |
| Traffic size | Lowering the car count trims traffic to the new size, farthest cars first. Clearing traffic leaves no cars, people or airplanes, and spawning fills it again. |
| In the browser (e2e) | Open Settings, choose Low graphics and turn traffic off: the town has no NPCs and shadows are off. After a reload, the choices are still selected. |
