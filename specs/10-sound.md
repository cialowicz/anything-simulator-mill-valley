# Sound

**Status** — Approved and implemented

Every sound in the game is synthesized live with the Web Audio API from oscillators and noise. The game ships no audio files, in keeping with the [low-poly look](07-low-poly-look.md). Sound starts when you press Play, because browsers only allow audio after a click. The **Volume** [setting](09-settings.md) sets the overall level, and **M** mutes. Nothing plays while the game is paused.

## Your vehicle

- **Car engines** run through a simple automatic gearbox with five gears. RPM comes from the wheel speed, between 900 at idle and a 6000 redline. The box shifts up at 5200 RPM and down below 2200. The pitch is the engine's firing rate, which depends on its cylinders:

| Engine | Cars | Firing rate |
| --- | --- | --- |
| Two-cylinder putter | Maluch | RPM ÷ 60 |
| Four-cylinder | Most cars | RPM ÷ 30 |
| V8 rumble | Trail pickup, off-roader, sports car | RPM ÷ 15 |

  Pressing the gas makes the engine louder and brighter. Lifting off leaves a softer idle.
- **Tires** squeal when skidding on pavement, louder the more they slide. On dirt, gravel and grass they crunch instead.
- **Wind** rises with the square of your speed in any vehicle, and while falling or tumbling.
- **Airplanes**: the Cessna's propeller buzzes at its blade rate, between 700 and 2700 RPM with the throttle. The A-37's jets whine higher and roar louder with throttle.
- **Horn**: **H** honks your car's horn.
- **Crashes**: a hard hit makes a thump, louder for harder hits.
- **Footsteps** tap with each step on foot, faster when running.

## The town

- **NPC drivers honk** when you're in their way. A driver who has waited behind you on foot or in your vehicle honks after a while: 2 s for cautious drivers and 1 s for bold ones. Reckless drivers lean on the horn while they charge. Each driver honks at most once every 4 s.
- **Passing traffic** hums. The nearest NPC car within 30 m plays a soft engine sound, louder when it's close and fast.
- Sounds from the town are panned left or right and fade with distance, out to about 120 m.

## Acceptance checks

These checks are unit tests in `tests/unit/sound.test.ts` and `tests/unit/traffic.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Gearbox | RPM is the idle speed when stopped, rises with speed within a gear, drops after an upshift, and never goes outside 900–6000. Top gear covers the car's top speed. |
| Engine voice | The Maluch, a four-cylinder car and a V8 at the same RPM have firing rates in the ratio 1 : 2 : 4. Full throttle is louder than coasting. |
| Tires and wind | Tire squeal is silent without skidding and grows with slip. Dirt crunches instead of squealing. Wind grows with the square of speed. |
| Silence | Paused or at zero volume, every voice is silent. On foot and standing still, engine and wind are silent. |
| Airplanes | The Cessna's propeller pitch and the A-37's jet whine both rise with throttle. |
| Honking | A cautious driver blocked by the player honks once after 2 s and not again within 4 s. A bold driver honks after 1 s. A driver blocked by another NPC car doesn't honk. |
| Distance | A town sound 120 m away is silent. Sounds to your right pan right. |
| In the browser (e2e) | After pressing Play, the audio context is running. Driving the Maluch raises the engine pitch above idle, and **H** sounds the horn. |
