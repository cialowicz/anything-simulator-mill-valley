# Airfield lights

**Status** — Built (2026-12-12)

Both airport runways get the lights a pilot lands by. A **PAPI** at each end shows, day and night, whether you're high, low or on the glide slope. From sunset to early morning the runway's and taxiways' lights come on, and a turning **beacon** says from miles off what kind of field it is. The seaplane bases have a beacon too.

The airfields are [Richardson Bay Airfield](03-mill-valley-map.md) (runway 13/31, 900 m) and [Bolinas Mesa Air Base](38-military-base.md) (15/33, 2,400 m). Hero Headquarters' deck isn't an airport and has none of this.

Where everything goes and what it shows is in `src/world/airfield-lights.ts`; `src/engine/airfield-lights.ts` draws it.

## PAPI

A precision approach path indicator is a row of four lights beside the runway, square to it. Each shines **white** above its own angle and **red** below it. The light nearest the runway has the highest angle:

| You see (far light to near) | You are |
| --- | --- |
| ⚪⚪⚪⚪ | Too high (over half a degree) |
| ⚪⚪⚪🔴 | A little high |
| ⚪⚪🔴🔴 | On the glide slope |
| ⚪🔴🔴🔴 | A little low |
| 🔴🔴🔴🔴 | Too low |

- The units are set 0.5° and 0.17° either side of the glide slope, as real ones are, and turn from red to white over 0.05° (3 minutes of arc), through pink.
- They're lit day and night, dimmer at night, and shine down the approach: full within 12° of the centerline, gone by 30°.

### Each runway's glide slope

3° is standard, and steeper where something stands under it. The slope and the distance from the threshold come from the map's own terrain, trees and buildings, out to 4.6 km (2.5 nautical miles) and 5° either side:

| Landing on | Glide slope | From the threshold | Tallest thing under it | Why |
| --- | --- | --- | --- | --- |
| 31, Richardson Bay | 3.0° | 150 m | 1.0° | In over the open bay |
| 13, Richardson Bay | 5.0° | 250 m | 4.0° | Trees and houses on the Tiburon hillside, from 290 m out |
| 15, Bolinas Mesa | 3.5° | 360 m | 2.5° | A building on the mesa, 220 m out, right under the approach |
| 33, Bolinas Mesa | 3.0° | 460 m | 0.8° | In over the mesa's edge |

- **The rule**: on the glide slope you're at least 0.9° above everything in that area, and the lowest light still shows red at least 0.4° above it, so one white light is always a safe height. Past 4.6 km, runway 31's passes near Mesozoic Mountain's peak: as on a real chart, it isn't for use beyond that.
- 5° is steep, but the sink at a light airplane's approach speed is under 3 m/s, inside the 4 m/s a [landing](05-flight.md) allows.
- The row is on the left of the runway as you land, except at the base, where the ground on the left is a steep cut or a longer drop: both its rows are on the right, so from the left they read red first. Their lamps are all at one height, on longer legs where the ground falls away.

### Whose eye

- Flying an aircraft, the lights show what its **pilot** sees, from the seat's eye, in every camera view: the chase camera rides above and behind, high enough to be a light out close in. On foot or anywhere else they show what the camera sees.
- A screen can't split four lights 8 m apart from kilometers off, as an eye can. So from more than about a kilometer the row is drawn farther out from the runway and wider, up to 5 times, so they can still be counted at 4 km and stay clear of the HUD's flight-path marker.

## Runway and taxiway lights

On from sunset to early morning, with the [street lights](12-day-and-night.md): from 20 minutes before sunset until 20 minutes after sunrise, in every season.

- **Runway edges**: white, at most 60 m apart, down both sides. Over the last half of the runway or 600 m, whichever is less, they're **yellow** to whoever is rolling toward that end.
- **Thresholds**: a row across each end, **green** from outside it and **red** from the runway.
- **Taxiways**: **blue** along the edges, at most 30 m apart, and round the aprons' open edges.
- On grass each stands on a short stake; on pavement it's flush. None is solid, and none stands where a building does. The fixtures are there by day, unlit.

## Beacons

A rotating beacon turns 12 times a minute. Two beams sweep round, and you see a flash as each passes you:

| Field | Flashes | Where |
| --- | --- | --- |
| Richardson Bay Airfield (civil) | White, green | The control tower's roof |
| Bolinas Mesa Air Base (military) | White, white, green: two quick whites, so it can't be taken for a civil field | The control tower's roof |
| Manzanita and Phoenix Landing (seaplane bases) | White, yellow | A pole on the dock, at its shore end |

- Lit the same hours as the runway lights; by day they stand still.
- They turn by the shared clock, so everyone in a town sees the same flash.
- The dock's pole is solid, and clear of the moored airplanes' wings.

## How it's drawn

- Lights are points that keep a least size on screen, so they show from afar, with a soft glow round each. Each is a single draw: every runway and taxiway light of a field, and every PAPI light and beacon flash.
- They shine through haze about three times as far as you can see in it (PAPIs and beacons five), and fade beyond: in the marine layer the runway comes up at about 700 m. Hills and buildings hide them.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| PAPI colors (`airfield-lights.test.ts`) | Along a glide slope from 4.6 km to 300 m the row reads white, white, red, red. 0.3° high or low is three of a kind, 0.8° four. Sideways of the approach it's dark. |
| Clear of the ground (`airfield-lights.test.ts`) | On the real map, at all four ends, the rule above holds for terrain, trees and buildings. |
| Landable (`airfield-lights.test.ts`) | At 1.3 times its stall speed, each light airplane's sink down the steepest slope is under 4 m/s. |
| The row (`airfield-lights.test.ts`) | Four units at each end, level, square to the runway, 9 m or more off its edge, clear of taxiways, buildings and taxiing wings; nearest the runway set highest. |
| Runway lights (`airfield-lights.test.ts`) | Both edges lit end to end at most 60 m apart; yellow only toward the near end; thresholds green outside and red inside. Taxiway lights are blue, off the runway and off every taxiway. None is inside a building. |
| Beacons (`airfield-lights.test.ts`) | Seen from any side, one turn flashes white-green, white-white-green or white-yellow, in that order, dark between. One at each airfield's tower and each seaplane base's dock. |
| Hours (`airfield-lights.test.ts`) | In every season lit at sunset, midnight and half an hour before sunrise, and off at noon. |
| In the browser (e2e, `61-airfield-lights.spec.ts`) | At noon the PAPI is lit and the runway lights and beacons aren't. At night all are. Lined up in the air on 31's glide slope the PAPI reads white, white, red, red; 60 m lower, all red. No shader errors. |
