# 86 · Rally cars: GRP-B and WR-C

**Requested 2026-12-21.** Two all-wheel-drive rally cars, waiting side by side at the start of every [rally stage](85-rally-stages.md). The **GRP-B** is a super powerful short coupe after the 1985 Audi Sport quattro S1 E2 of Group B. The **WR-C** is a slightly toned-down four-door after the mid-1990s Subaru Impreza world rally car. Like the other branded cars they carry no maker's or sponsor's name or badge: only colors, stripes and a door number.

## Where they are

- **At the start of all three stages**, next to each other, facing the start gate, 23 to 40 m from it. Each pair has fixed spots in [the stage plans](../src/gameplay/rally.ts), on ground level enough that neither rolls off when you get in. They replace the sports car and RS Wagon that stood in before. Going to a stage from the Activities tab brings both back to their spots, repaired, and puts you beside the GRP-B.
- **In the Your car list**, under **Performance**, and so on the [pit lane board](83-ridge-lap-times.md) too, in any paint. The stripes, arcs, wheels and door plates stay.
- Not parked in town, for sale or in traffic.

## How they drive

| | GRP-B | WR-C | Why |
| --- | --- | --- | --- |
| Length, width, height | 4.24 × 1.86 × 1.36 m | 4.34 × 1.77 × 1.42 m | The real cars', standing a little higher on gravel suspension. |
| Wheelbase, track | 2.224 m, 1.50 m | 2.52 m, 1.50 m | The S1's shortened wheelbase is why it turns so quickly. |
| Mass, rated power | 1,090 kg, 400 kW | 1,230 kg, 260 kW | The S1 E2 was quoted at 350 to 440 kW. The Impreza had about 225. Like every land vehicle they get 15% on top ([spec 68](68-vehicle-calibration.md)). |
| Drive | All four wheels | All four wheels | Even split at rest, by weight. |
| 0 to 60 mph | 2.7 to 3.1 s | 3.1 to 3.6 s | The GRP-B is the quickest car in town off the line, ahead of the RS Tron. |
| Top speed on the flat | 153 mph | 141 mph | Short rally gearing: both real cars ran out at around 140 to 146. |
| Clearance, travel | 0.19 m, 0.22 m | 0.18 m, 0.20 m | High for sporty cars (the sports car has 0.11 and 0.10). |
| Springs, shocks | 1.8 Hz, 0.55 of critical | 1.8 Hz, 0.5 | Firm enough to stay flat, and to settle after a crest in one bounce. |
| Grip, cornering | 1.55, 1.08 g | 1.50, 1.04 g | The GRP-B corners a touch harder than the sports car. |
| Tires | Knobby, 25% more grip on loose ground | Knobby, 20% more | On dirt the GRP-B corners as hard as the RS Tron, and the WR-C nearly so. |
| Steering | 0.62 rad | 0.6 rad | A quick rack and a lot of lock for catching slides. |
| Seats | 2 | 2 | Driver and co-driver. |
| Explosion points | 110 | 120 | Light, but caged ([spec 36](36-explosions.md)). |

On the [Default model](82-driving-model.md) both flick easily, and the GRP-B's power holds a slide longest of any car.

**Sound.** The GRP-B has a ferocious turbocharged inline five (reworked 2026-12-21, by request):

- **The five.** It fires every 144°, never in step with the crank's turns, for the off-beat warble. Its exhaust runners differ in length, so some pulses reach the turbo late. That puts a growl under the note which grows with the revs, until it howls at 8,000 rpm. The exhaust is nearly open: raspy, hard-edged, and about 3 dB louder than before near the redline.
- **The big turbo.** It lags. Below half revs there's little of it; flat out it takes about a second to spool, its whistle climbing to 6 kHz over a rush of air.
- **Flutter.** Lift off or change gear on boost and the air chatters back through the compressor, "stu-tu-tu", about 25 beats a second and slowing as the pressure goes.
- Pops from the exhaust when you lift off, and [a bang with every flame](#flames-on-the-shift).

The WR-C has a flat four whose uneven exhausts give it a low burble. Both are synthesized like the rest ([spec 10](10-sound.md)).

## Flames on the shift

**Requested 2026-12-21.** Both bark flames out of the exhaust when they change gear, as cars with anti-lag do.

| | GRP-B | WR-C |
| --- | --- | --- |
| Upshift, on half throttle or more | Three pops in a quarter of a second, the first 1.3 m long, each smaller than the last | Two pops, the first 0.95 m long |
| Downshift, above 8 m/s (18 mph) | Two pops, up to 0.9 m | Two pops, up to 0.6 m |
| [Lifting off](#lifting-off) at high revs | Three or four uneven pops in half a second, up to 1.2 m | Two or three, up to 0.7 m |

- **You hear every pop you see.** Each is a sharp bang from the tailpipe over the engine's note, louder for a bigger flame and muffled from inside the cabin like the rest of the car ([spec 10](10-sound.md#your-vehicle)).
- The shifts are the ones the engine's sound makes, so flames and revs agree, sound on or off.
- Each is a fat, ragged fireball with a white-hot core, different every frame. It comes out of the tailpipe as drawn, bulges and licks up behind the car where the chase camera sees it, and moves with the car. It lights nothing, burns nothing and changes nothing about how the car drives.
- Embers spit out of the pipe with each pop, and the flame throws a soft glow round itself and on the road under it.
- Nothing on easing up through the gears, in reverse, standing still, with a dead engine or in a burnt-out car. Getting in at speed or being moved sets nothing off. Pausing freezes it.
- Only the car you're driving does it. In LAN play you don't see them on someone else's.

### Lifting off

**Requested 2026-12-21**, for both rally cars and the [Formula 88](73-formula-runoff-and-effects.md#2-make-the-cars-movement-visible). Come off the gas at high revs and the fuel left over goes off in the exhaust.

- It takes at least 60% gas for 0.3 s, then off it within 0.4 s (the W key is off at once; a trigger or the touch stick may take a moment), at 65% of the redline or more, driving forward faster than 8 m/s.
- The pops are uneven in time and size. Each car has three patterns and takes them in turn, so no two lifts running sound alike.
- Back on the gas, the rest of them stop. A gear change meanwhile takes over with its own.
- Easing off, dabbing the gas and lifting at low revs set nothing off.

They're drawn the way the [Formula 88's flames](73-formula-runoff-and-effects.md#2-make-the-cars-movement-visible) are, in one mesh that's drawn only while something burns.

## What they look like

Both are drawn from the photos the user sent, through the shared car builder, with their own parts in [rally-cars.ts](../src/world/models/rally-cars.ts). Each stays within the strict 1,800-triangle body limit ([spec 50](50-vehicle-silhouettes.md#triangle-and-rendering-limits)).

**GRP-B**

- A short, square two-door coupe: a flat hood, an upright cabin set well back and a short tail.
- Big square arches stand 6 cm out from the doors over all four wheels, the rear ones with a tall black mesh vent on their leading edge.
- A deep front air dam slopes out ahead of the bumper. Six round lamps: two high in front of the black grille, four in a row below them.
- A full-width rear wing on two side plates, level with the roof, its ends curling up.
- White, with a yellow band under the windows and along the sills, red, gray and black stripes across the hood and roof pillars, a black swoosh over each front wheel, and a black 2 on each door.
- White five-spoke wheels and orange mud flaps. Two black grilles between the dark taillights, and an antenna on the roof.

**WR-C**

- A rounded four-door sedan with a hood scoop, a vent at the front of the roof and a hooped wing on the trunk.
- Gently flared arches, wide lamps with yellow inner lenses, and square fog lamp covers in the bumper.
- Deep blue, with yellow brush strokes on the doors, rear fenders and trunk: one tall curve and three short slashes. A white plate with a black 1 on each front door.
- Gold six-spoke wheels, one big exhaust, and an antenna on the roof.

Their paint can be changed. The stripes, strokes and plates stay as they are.

Up close on High and Ultra each has a [detailed body](50-vehicle-silhouettes.md#detailed-bodies) in the same livery, its tailpipe ending where this one's does, so the flames start from it.

## Verification

- `tests/unit/exhaust-flames.test.ts`: the pops at each shift and on lifting off, how they fade, the same at 30, 60 and 120 frames a second, agreement with the engine's gearbox, and everything that must set nothing off. `rally-cars.test.ts` finds each drawn tailpipe where its flame starts. `sound-routing.test.ts` sends the bang through your own car's sounds. `engine-dsp.test.ts` measures the GRP-B's growl, turbo lag, whistle and flutter.
- `tests/unit/rally-cars.test.ts`: sizes, the launch times and their order, top speeds, clearance and travel against the sports car, that each settles within a second of landing from a drop, dirt grip against the sports car and RS Tron, how far a flick swings each on dirt, the engines, the picker, and each model's lamps, arches, wing, wheels and livery in stock and other paint.
- Every shared check runs on both: models, seats, sound, damage, explosions, silhouettes and triangle budgets, driving models and aids.
- `tests/unit/rally.test.ts`: a careful driver finishes each stage in both cars within the silver time, and a tidy run is needed for gold. `tests/unit/activity-list.test.ts`: both stand at every stage start, close together, clear of each other and the road, with a clear run to the gate.
- `tests/e2e/86-rally-cars.spec.ts`: from the Activities tab to a stage, both cars there, into the WR-C from beside the GRP-B, and away. Under power each throws a flame at its shift, seen from behind, and none before it or once it's over.
