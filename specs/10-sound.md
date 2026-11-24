# Sound

**Status** — Approved and implemented

Every sound in the game is synthesized live with the Web Audio API. The game ships no audio files, in keeping with the [low-poly look](07-low-poly-look.md). Sound starts when you press Play, because browsers only allow audio after a click. The **Volume** [setting](09-settings.md) sets the overall level, and **M** mutes. Nothing plays while the game is paused.

## Your vehicle

- **Engines** are modeled, not looped. Each cylinder's firing sends a pressure pulse down the exhaust, and the pipe's echoes and the muffler shape the note. Every cycle varies a little, so engines sound rough rather than like a tone. The model runs in an `AudioWorklet`. If a browser can't load it, the game falls back to the older two-oscillator engine. Each vehicle has its own engine:

| Engine | Vehicles | Firing | Revs |
| --- | --- | --- | --- |
| Air-cooled twin | Maluch | 2 cylinders, evenly every 360° | 800–5500 |
| Inline four | Compact, coupe, hatchback, minivan, sedan, SUV, wagon | 4, every 180° | 900–6000 |
| Cross-plane V8 | Trail pickup, off-roader, sports car | 8, every 90°, into two exhaust banks that each fire unevenly, which makes the burble | 800–6000 |
| Scooter single | Scooter | 1, with a CVT that holds the revs | 1600–8000 |
| Dirt-bike single | Dirt bike | 1 | 1400–10000 |
| Sport-bike four | Sport bike | 4, every 180° | 1200–12000 |
| 45° V-twin | Cruiser | 2, at 0° and 405°, the uneven "potato" lope | 800–5500 |

  The pitch is the firing rate: RPM ÷ 60 × cylinders ÷ 2. Bicycles have no engine.
- **Gearbox**: cars and motorcycles shift through five gears. RPM comes from the wheel speed within the engine's range. The box shifts up at 87% of the redline and down below 37%. At each upshift the engine cuts for 0.15 s. Pulling away, the clutch slips, so the revs rise with the gas before the car is moving. The scooter's CVT holds the revs up with the gas instead of shifting.
- **Load**: with the gas down, the pulses are stronger and the muffler opens, so the engine is louder and brighter. Lifting off leaves a soft burble. Intake roar rises with the gas.
- **Rev limiter**: held at the redline with the gas down, the engine cuts its sparks in bursts and bounces off the limiter.
- **Overrun pops**: lift off at high revs in the sports car, the off-roader, the trail pickup or the sport bike, and the exhaust pops and crackles now and then.
- **Passing traffic** uses the same engine model, matched to each NPC car's style, with its own gearbox.
- **Tires** squeal when skidding on pavement, louder the more they slide. On dirt, gravel and grass they crunch instead.
- **Wind** rises with the square of your speed in any vehicle, and while falling or tumbling.
- **Airplanes**: the Cessna's propeller buzzes at its blade rate, between 700 and 2700 RPM with the throttle. The A-37's jets whine higher and roar louder with throttle.
- **Horn**: **H** honks your car's horn.
- **Crashes**: a hard hit makes a thump, louder for harder hits.
- **Footsteps** tap with each step on foot, faster when running.

## The town

- **NPC drivers honk** when you're in their way. A driver who has waited behind you on foot or in your vehicle honks after a while: 2 s for cautious drivers and 1 s for bold ones. Reckless drivers lean on the horn while they charge. Each driver honks at most once every 4 s.
- **Passing traffic**: the nearest NPC car within 30 m plays its engine, louder when it's close and fast.
- Sounds from the town are panned left or right and fade with distance, out to about 120 m.

## Acceptance checks

These checks are unit tests in `tests/unit/sound.test.ts`, `tests/unit/engine-dsp.test.ts` and `tests/unit/traffic.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Gearbox | RPM is the idle speed when stopped, rises with speed within a gear, drops after an upshift, and never goes outside the engine's range. Top gear covers the top speed. An upshift cuts the engine for 0.15 s. With the gas down at a standstill, the clutch slip lifts the revs above idle. The scooter's CVT never shifts, and its revs rise with the gas. |
| Engine voice | The Maluch, a four-cylinder car and a V8 at the same RPM have firing rates in the ratio 1 : 2 : 4. Each vehicle gets the engine in the table. Full throttle is louder than coasting, and the shift cut removes the load. |
| Engine model | A four at 3000 RPM fires 100 times a second, and its output repeats every 10 ms. Full load is louder than none. The V-twin's firings alternate 405° and 315° apart. Output stays finite and within the gain for every engine across its range. Zero gain, or no cylinders, is silent. The same seed gives the same sound. |
| Limiter and pops | At the redline with the gas down, some firings are skipped. Below it, none are. Lifting off at high revs pops the sports car's exhaust but never a four's, and never with the gas down. |
| Tires and wind | Tire squeal is silent without skidding and grows with slip. Dirt crunches instead of squealing. Wind grows with the square of speed. |
| Silence | Paused or at zero volume, every voice is silent. On foot and standing still, engine and wind are silent. |
| Airplanes | The Cessna's propeller pitch and the A-37's jet whine both rise with throttle. |
| Honking | A cautious driver blocked by the player honks once after 2 s and not again within 4 s. A bold driver honks after 1 s. A driver blocked by another NPC car doesn't honk. |
| Distance | A town sound 120 m away is silent. Sounds to your right pan right. |
| In the browser (e2e) | After pressing Play, the audio context is running and the modeled engine is loaded. Driving the Maluch raises the engine pitch above idle, and **H** sounds the horn. |
