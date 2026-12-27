# Settings

**Status** — Approved and implemented

A **Settings** panel in the start and pause menus lets you tune the game to your computer and to how you like to play. The season, time of day, weather and graphics level sit beside Play instead ([menus](41-menus.md#next-to-play)), always in view. Changes apply right away, so you can see the difference before you press Resume. The browser remembers your choices for next time.

## Options

| Setting | Choices | Default |
| --- | --- | --- |
| Graphics | Low, Medium, High, Ultra (a toggle beside Play) | None: [picked on the first visit](#picking-a-level-first). For players from before that: High; Medium on touch screens until they pick one |
| Traffic | On, Off | On |
| Mouse sensitivity | 25% to 250% | 100% |
| Driving Model | Default, Realistic, Realistic (No Aids) | Default |
| Airplanes | Arcade, Pro, Mouse aim | Arcade |
| Helicopters | Arcade, Pro, Mouse aim | Arcade |
| Pull back to climb (yoke) | On, Off | On |
| Volume | 0% to 100% | 70% |
| Radio volume | 0% to 100% | 70% |
| Time of day | Cycle, Morning, Noon, Sunset, Night | Cycle |
| Weather | Changing, Clear, Foggy, Windy, Stormy, Thunderstorm | Changing |
| Season | Summer, Winter ([seasons](48-seasons.md)) | Summer |
| Blood and gore | On, Off | On |
| Frame rate (FPS) | On, Off | Off |

## Picking a level first

The graphics level is the one setting the game can't guess well: a fast computer wants Ultra and an old laptop or a phone wants Low or Medium, and the wrong one either wastes the computer or closes the tab. So the first time ever, you pick it before playing.

- **Beside Play**, under Season, **Graphics** is a toggle of four: **Low | Medium | High | Ultra**, like the season's. It's the Graphics setting, saved and applied at once like the rest, and always in view, before playing and paused. It's no longer in the Settings tab.
- **On the first visit ever** none of the four is chosen, and a line under them says **Pick one to start: High suits most computers, Medium phones and tablets.** Until you pick one, Play, the three how-to-play cards and Join game don't start anything: pressing one brings the toggle into view, highlights it and says **Pick a graphics level to start: …**, with the focus on it. Picking one lets them all work at once, and the line goes. Meanwhile the town behind the menu is drawn at the old default (High, Medium on a touch screen).
- **A first visit** is one with no level picked here, never having pressed Play or a story's button (the menu's [first visit](41-menus.md#the-first-visit)), and no saved settings. Someone who has played before is never stopped: they keep the level they had. A backup restored onto a new browser counts as having played.
- **`?quality=`** in the URL counts as a pick for that visit (tests and the screenshot script use it), without saving one.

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
- **Frame rate (FPS)** (off by default) shows a very small counter, such as `60 FPS`, in the top right corner, on the menu and while playing. It's the average over the last second, refreshed twice a second. It sits in the empty strip above the mission panel, left of the full-screen button where there is one, and takes no clicks or touches. On a phone it is smaller still, in the 8 px above Pause and the mission. The address's [`?stats`](00-project-scaffold.md#frame-stats) shows more, for judging a device.
- **Traffic off** removes every NPC car, pedestrian and airplane. Turning traffic back on fills the town around you again.
- **Mouse sensitivity** scales looking around, mouse-aim flying, and how far the mouse moves the yoke.
- **Driving Model** sits beside the aircraft controls. Default is the [flick handling](82-driving-model.md#flick-handling), made for fun. Realistic is physical handling with its aids, and Realistic (No Aids) turns all five off. The choice applies at once without resetting the vehicle, follows the player between vehicles and survives reload. Missing and invalid saves start on Default, and a [Driving Aids choice saved before](82-driving-model.md#the-setting) carries over. The lab's O key is a temporary comparison and never writes this preference. `?driving=default`, `realistic` or `unassisted` picks one for the visit.
- **Airplanes** and **Helicopters** each pick how those fly, on every device ([flight controls](59-flight-controls.md#pro-arcade-and-mouse-aim)): **Arcade** (the default) holds the bank and climb you leave it in and coordinates the turns; **Pro** moves the control surfaces (or tips the rotor) directly, as in a flight simulator; **Mouse aim** points where you want to go and an autopilot flies there. Saved from before they were apart (one **Flying** setting), Mouse aim carries into both and anything else starts on Arcade, since Pro was the default for a day and not necessarily picked.
- **Pull back to climb** is the yoke style from [flight](05-flight.md): moving the mouse down raises the nose. Turning it off makes moving the mouse up raise the nose. The ↑ and ↓ keys follow the same choice.
- **Volume** sets the level of every [sound](10-sound.md). **M** mutes and unmutes while playing. **Radio volume** is the [car radio](89-car-radio.md#sound)'s, on top of it.
- **Time of day** either runs the [day and night](12-day-and-night.md) cycle or pins the clock to one time.
- **Weather** lets the [weather](20-water.md) change on its own or pins it to clear, [foggy](12-day-and-night.md#fog), windy, stormy or a [thunderstorm](20-water.md#thunderstorms) (Thundersnow in winter).

## Saving

- Settings are saved in the browser's local storage and loaded at startup. If storage is blocked or holds something unreadable, the defaults are used and the game still starts.
- The URL options `?quality=low|medium|high|ultra` and `?traffic=off` override the saved settings for that visit only and aren't saved. Tests use them.
- So do `?time=cycle|morning|noon|sunset|night`, `?weather=changing|clear|foggy|windy|stormy|thunder` and `?season=summer|autumn|winter`, the Time of day, Weather and Season choices by their values (`windy` is winter's Snowy and autumn's Showers; `thunder` is winter's Thundersnow). An unknown value is ignored.
- `?hour=` followed by an hour from 0 to 24 (decimals allowed, `?hour=19.5`) starts a running clock at that hour rather than 2 pm. It only sets where the clock starts: a pinned Time of day keeps its own hour, and a shared town's clock is the server's. Anything else is ignored.

## Acceptance checks

These checks are unit tests in `tests/unit/settings.test.ts`, `tests/unit/simulation.test.ts`, and `tests/unit/traffic.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Defaults and validation | With empty, broken or throwing storage, loading returns the defaults. Values out of range are clamped, unknown choices fall back to the default, and a saved and reloaded settings object comes back unchanged. |
| Picking first | With nothing stored, a level must be picked; not once a level was picked, Play was pressed before (welcomed), or settings were saved; nor with `?quality=` in the URL. Throwing storage asks too (nothing is known). |
| Touch screens | With nothing saved, or settings saved without a picked level, a touch screen loads Medium and a computer loads High. Once a level is picked in Settings, it loads on either, Ultra included. `?quality=` still overrides it. |
| Detail radius | Each level lets go of roads and buildings 300 m past its radius: 1 km on Low. Low draws at most 1.25 pixels per point, Medium and High 1.5. |
| Roads in pieces (`scenery.test.ts`) | Every road's pieces run end to end over its whole length, each inside one chunk. Drawn piece by piece, the Bolinas Mesa runway, a long highway and a long bridge each cover the same ground as drawn whole, with the same paint, and every piece's vertices lie within its chunk (widened by the road's half-width, and by the 38 m threshold markings at a runway's ends). |
| URL overrides | `?quality=low&traffic=off` overrides the saved graphics and traffic settings without changing what's stored. So do `?time=noon&weather=stormy&season=winter`; unknown values (`?weather=soup`) leave the saved choice. |
| Start hour (`url-options.test.ts`) | `?hour=11` and `?hour=19.5` start the clock there; `?hour=0` and `?hour=24` are midnight; a missing, empty, negative, over-24 or non-numeric hour is none. |
| Mouse | At 200% sensitivity, the same mouse movement turns twice as far as at 100%. With the yoke off, moving the mouse down lowers the aim. |
| Driving Model | Start on Default. Pick Realistic (No Aids) while driving, change vehicles and reload. Verify physical handling and zero aids, then pick Default again and verify the flick handling with all five aids. The aircraft controls stay independent. |
| Flying | Airplanes and Helicopters default to Arcade, each saved and loaded apart; an unknown value falls back to Arcade; the old one Flying setting: Mouse aim carries into both, anything else loads as Arcade; `?flight=` sets both for one visit and `?heli=` the helicopters alone. |
| Traffic size | Lowering the car count trims traffic to the new size, farthest cars first. Clearing traffic leaves no cars, people or airplanes, and spawning fills it again. |
| URL options in the browser (e2e) | `?time=noon&weather=stormy&season=winter` shows Noon, Stormy and Winter in Settings and the town has them, and a reload without them brings back what was saved. `?hour=11` shows 11:00 am on a running clock. |
| In the browser (e2e) | On a first visit no level is chosen and Play doesn't start the game: the line asks for a pick. Picking High lets Play start, with shadows. Pausing, picking Low beside Resume and turning traffic off in Settings: the town has no NPCs and shadows are off. After a reload, Low is still chosen, traffic still off, and nothing asks for a pick. On a touch screen all four are offered with none chosen; a pick of Ultra is kept. |
| Frame rate (`settings.test.ts`, `frame-stats.test.ts`, e2e) | Off by default and anything but true or false loads as off. The rate is averaged over the last second, below 10 frames a second too, and a pause of over 2 s (the tab was in the background) doesn't count as a frame. In the browser there's no counter until Frame rate is checked in Settings; then `#fps` reads a number and FPS at the top right, clear of the mission panel and the full-screen button, on a computer and on a phone, and is there after a reload; unchecking takes it away at once. |
| Runway in view (e2e) | On Low, standing at the north-west end of the Bolinas Mesa runway, far from its other end, the runway's chunks around you are built with their stretch of it. |
