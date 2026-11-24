# Sound

**Status** — Approved and implemented

Continuous sounds that follow the game moment to moment, like engines, tires, wind, propellers, jets and horns, are synthesized live with the Web Audio API. Short, sharp sounds are [recorded](#recorded-sounds), because synthesis struggles to make those sound real. Sound starts when you press Play, because browsers only allow audio after a click. The **Volume** [setting](09-settings.md) sets the overall level, and **M** mutes. Nothing plays while the game is paused.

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
- **Crashes**: a hard hit makes a metal crunch, louder for harder hits.
- **Footsteps** sound with each step on foot, faster when running, and match the ground: hard steps on pavement, soft ones on dirt, grass, sand and mud.

## The town

- **NPC drivers honk** when you're in their way. A driver who has waited behind you on foot or in your vehicle honks after a while: 2 s for cautious drivers and 1 s for bold ones. Reckless drivers lean on the horn while they charge. Each driver honks at most once every 4 s.
- **Passing traffic**: the nearest NPC car within 30 m plays its engine, louder when it's close and fast.
- **Airplanes in the pattern** drone as they fly over. The nearest NPC airplane within 600 m plays its propeller, fading with distance.

## Sound in space

- **Direction**: sounds from the town (honks, monsters, passing traffic, airplanes and rocket bursts) come from where they are, through head-related (HRTF) panning. They sound ahead, behind, above or below you, not just left or right. Positions are measured from the camera, so they turn with your view. Town sounds fade with distance out to about 120 m, airplanes out to 600 m.
- **Doppler**: passing cars and airplanes rise in pitch as they come toward you and drop as they pass, by the speed of sound (343 m/s). Your own motion counts too. The shift is capped at half or double pitch.
- **Echo**: every sound echoes off its surroundings through a reverb whose impulse responses are made in code. A **street** echo (short and dense, about 0.8 s) grows with the buildings around you. A **canyon** echo (about 2.5 s, with slapback off the far walls) grows with the hillsides that rise above you. Out in the open there's only a trace of either. Under water there's no echo. The game checks the surroundings twice a second, in eight directions out to 100 m, and fades between echoes smoothly.

## Recorded sounds

These sounds are CC0 recordings, credited in [ASSET_CREDITS.md](../public/ASSET_CREDITS.md):

| Sound | Recordings | Variants |
| --- | --- | --- |
| Pistol | Walther PPQ 9mm and Colt 1911 .45, from The Free Firearm Sound Library | 3 |
| Shotgun | Benelli Nova and Mossberg 190, from the same library | 2 |
| Rifle | Tikka T3 .30-06, from the same library | 2 |
| Car machine guns | AK-47 single shots, cut short, from the same library | 2 |
| Rocket burst | qubodup's synthesized explosion, over a low synthesized rumble | 1 |
| Bat hit | Independent.nu wood impacts, with a qubodup punch thud | 3 + 3 |
| Crash | qubodup's metal impacts | 3 |
| Footsteps | Fantozzi's stone steps (hard) and sand steps (soft) | 6 + 6 |

- **Variation**: each play picks a random variant, never the same one twice in a row, and shifts the pitch by up to ±6%, so repeats don't sound mechanical.
- **Files**: `scripts/build-sounds.mjs` trims each source recording to its onset, fades it out, levels it to −1 dBFS and saves it as a mono 16-bit WAV in `public/audio/`. Gunshots are 32 kHz and the rest 22.05 kHz. Altogether the files stay under 1.5 MB. WAV plays in every browser, and it has no encoder delay to blur the start of a shot.
- **Loading**: the recordings load after **Play**. Until they arrive, or if any fail, the synthesized versions play.
- The rocket's launch hiss, the bat's whoosh and the reload click stay synthesized.

## Acceptance checks

These checks are unit tests in `tests/unit/sound.test.ts`, `tests/unit/engine-dsp.test.ts`, `tests/unit/samples.test.ts`, `tests/unit/spatial.test.ts` and `tests/unit/traffic.test.ts`, except where marked.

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
| Distance | A town sound 120 m away is silent, and an airplane 600 m away. |
| Direction | Facing north, a sound to the east is to your right, one to the north is ahead, one to the south is behind, and one overhead is above. Looking up turns a sound ahead into one below you. |
| Doppler | A still source and listener keep their pitch. A car coming at 15 m/s is about 4.6% higher, and one going away is lower. A source passing sideways isn't shifted. Your own approach raises the pitch. The shift stays within half to double. |
| Echo | Open ground has almost no echo. Buildings all around give mostly street echo, and hillsides rising above you mostly canyon echo. Under water there's no echo. The surroundings check finds buildings and hills in a test world. The impulse responses are stereo with different left and right channels, decay to below −60 dB by their length, and the canyon's is longer than the street's. The same seed gives the same response. |
| Recorded sounds | Every file in the sample list exists in `public/audio/`, is a mono 16-bit WAV under 2 s at its listed rate, and the set totals under 1.5 MB. Every source pack is credited. Picks never repeat the last variant and cover every variant. Pavement takes hard steps, and dirt, grass, sand and mud take soft ones. |
| In the browser (e2e) | After pressing Play, the audio context is running, the modeled engine is loaded and every recording has loaded. Driving the Maluch raises the engine pitch above idle, and **H** sounds the horn. Firing the pistol plays a recorded pistol shot. Downtown, where you start, has street echo. |
