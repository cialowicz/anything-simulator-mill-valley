# Sound

**Status** — Approved and implemented

Car and motorcycle engines, tires, wind, rain and horns are synthesized live with the Web Audio API, so they follow the game moment to moment. Airplane engines, short sharp sounds, and the voices of people, animals and monsters are [recorded](#recorded-sounds), because synthesis struggles to make those sound real. Sound starts when you press Play, because browsers only allow audio after a click. The **Volume** [setting](09-settings.md) sets the overall level, and **M** mutes. Nothing plays while the game is paused.

## Your vehicle

- **Getting in and out.** Getting into a car, truck or van, its door opens and shuts, then its engine cranks and catches if you're driving. Getting out, the engine is switched off, then the door opens and shuts behind you. A motorcycle has no door, only its engine; a bicycle has neither; a passenger hears only the door. (It used to go silent the instant you got out.)
- **Engines** are modeled, not looped. Each cylinder's firing sends a pressure pulse down the exhaust, and the pipe's echoes and the muffler shape the note. Every cycle varies a little, so engines sound rough rather than like a tone. The model runs in an `AudioWorklet`. If a browser can't load it, the game falls back to the older two-oscillator engine. Each vehicle has its own engine:

| Engine | Vehicles | Firing | Revs |
| --- | --- | --- | --- |
| Air-cooled twin | Maluch | 2 cylinders, evenly every 360° | 800–5500 |
| Inline four | Compact, coupe, hatchback, minivan, sedan, SUV, wagon | 4, every 180° | 900–6000 |
| Cross-plane V8 | Trail pickup, off-roader, sports car, police cruiser, RS Wagon, RS Tron (electric, really: [spec 51](51-rs-tron.md)) | 8, every 90°, into two exhaust banks that each fire unevenly, which makes the burble | 800–6000 |
| V8 diesel | Humvee, fire engine, city bus and school bus, under a recorded diesel ([military vehicles](39-military-vehicles.md#sounds)) | 8, as the V8, slow and clattering | 640–3400 |
| Gas turbine | Tank, a low rumble under its recorded whine ([military vehicles](39-military-vehicles.md#sounds)) | 4 | 1000–3000 |
| Scooter single | Scooter | 1, with a CVT that holds the revs | 1600–8000 |
| Dirt-bike single | Dirt bike | 1, rough and loud, crackling off the gas | 1400–10000 |
| Sport-bike four | Sport bike | 4, every 180°, with an airbox howl | 1200–12000 |
| 45° V-twin | Cruiser | 2, at 0° and 405°, the uneven "potato" lope, through two straight pipes | 800–5500 |

  The pitch is the firing rate: RPM ÷ 60 × cylinders ÷ 2. Bicycles have no engine.
- **Motorcycles** sound rawer than cars: shorter, more open pipes, and a bright tick of valve train and chain with every firing (`clatter`). Their light engines rev up and down about twice as fast as a car's (`response`). Riders feel 1.5 times the wind.
- **Bicycles**: coasting, the freewheel ticks once per pawl, 24 times per turn of a 2.1 m wheel, so it buzzes faster with speed. Pedaling, the freewheel goes quiet and the chain whirs instead, louder with speed. Braking isn't pedaling.
- **Gearbox**: cars and motorcycles shift through five gears. RPM comes from the wheel speed within the engine's range. The box shifts up at 87% of the redline and down below 37%. At each upshift the engine cuts for 0.15 s. Pulling away, the clutch slips, so the revs rise with the gas before the car is moving. The scooter's CVT holds the revs up with the gas instead of shifting.
- **A recorded idle.** The speedboat's twin V8s idle on a recording of a big-cammed V8 loping at 720 RPM, played twice, once per engine: from different points in the loop, 0.6% apart in speed, a little left and right. It plays loud, at well over twice the gain of the modeled idle it stands in for, so the lope carries. As the revs rise it fades into the modeled engine as it's played from 1.15 to 1.5 times as fast as recorded (about 830 to 1080 RPM), so it's never sped up enough to turn muddy. If the recording can't load, the modeled engine idles alone.
- **Lumpy cams and twin engines.** A big cam (`lope`) makes the idle lope: each firing's strength varies widely and the revs hunt up and down about once a second. It smooths out as the revs rise. A twin installation (the speedboat's) runs two engines, the second 0.6% faster, so they beat against each other. An engine with `roar` gets louder with the revs as well as the gas. An open exhaust's `rasp` adds the turbulence that rides on each pulse, a broad band of noise around 650–1750 Hz rising with the revs, loud with the gas down and faint at idle: the speedboat's is matched to a recorded big-cam V8 revving, with about a sixth of its sound above 1 kHz.
- **Load**: with the gas down, the pulses are stronger and the muffler opens, so the engine is louder and brighter. Lifting off leaves a soft burble. Intake roar rises with the gas.
- **Rev limiter**: held at the redline with the gas down, the engine cuts its sparks in bursts and bounces off the limiter.
- **Overrun pops**: lift off at high revs in the sports car, the off-roader, the trail pickup or the sport bike, and the exhaust pops and crackles now and then.
- **Passing traffic** uses the same engine model, matched to each NPC car's style, with its own gearbox.
- **Tires** squeal when skidding on pavement, louder the more they slide. On dirt, gravel and grass they crunch instead.
- **Wind** rises with the square of your speed in any vehicle, and while falling or tumbling.
- **Airplanes** play recorded engines that loop seamlessly, played faster and louder with the throttle:
  - The **Cessna** plays three recordings of piston airplanes, at its engine's RPM (700–2700) against the RPM each was recorded at, never below half or above 1.6 times as recorded (slowed further a recording turns to mud):
    - **Low throttle**: a Cessna taxiing and idling with its prop wash, recorded at about 900 RPM. It plays alone up to 1000 RPM.
    - **Flight power**: a Cessna 172S cruising at 2250 RPM, alone from 1450 RPM up. Between 1000 and 1450 RPM the two crossfade, keeping their loudness even, so opening the throttle takes the engine from the taxi's burble to the cruise's drone with no step.
    - **The cabin**: a Cessna 414's cabin in flight, its deep drone recorded at about 2350 RPM, joins under the cruise as it comes in, at under half its loudness, so in the air you hear it from inside. The open-cockpit gyrocopter doesn't play it.
  - **Starting up and shutting down.** Taking a piston airplane's pilot's seat on the ground (slower than 5 m/s, not in the air) plays a Cessna's starter cranking, the engine catching and settling to idle; its running loops are silent until it catches, coming in between 2 and 3.5 s after you sit down. Getting out on the ground plays it shutting down: idling, then the mixture cut and the propeller winding to a stop. Getting into one already flying, or bailing out of one, plays neither. The Beaver plays them 15% deeper, the gyrocopter 10% higher. Jets, turboprops, helicopters, the glider and the sleigh play neither.
  - The **C-130** plays a turboprop four times, once per engine. Each starts from its own point in the loop (0, 31%, 57% and 83% of the way in), and runs a touch off speed (−1.2%, +0.4%, −0.4% and +1.2%), so the four beat against each other like a real one. They're spread left to right across the wings. Constant-speed propellers barely change pitch, so the throttle mostly makes them louder. A faint synthesized turbine whine rides on top.
  - The **Iskra** plays a jet, its whine rising with the throttle.
  - The **Super Cub** plays the Cessna's recordings 6% faster and a little quieter. The **gyrocopter** plays the taxi and cruise 12% faster (900–3200 RPM). The **Beaver**'s big radial (650–2200 RPM) plays a radial of its own at low throttle: a Focke-Wulf 190's BMW radial taxiing, rumbling and crackling, taken as about 1000 RPM. Between 950 and 1400 RPM it crossfades into the Cessna's cruise played at 82% of its rate, and louder, with a three-bladed propeller's beat, and the cabin under it.
  - The **MD 500 helicopter** plays a turbine helicopter, winding up and down with the rotor (at up to 1.15 times its recorded speed, never below half), with a synthesized five-blade buzz near 41 Hz layered on top, since the recording's two-bladed rotor beats slower than the MD 500's five.
  - The **Apache** plays the Huey, as recorded at full rotor speed and slower as it winds up (never below half), louder than the MD 500, under its synthesized four-blade buzz near 19 Hz.
  - The **F-16's Vulcan** plays its recorded burst as recorded while the click is held, with the synthesized buzz at 30% under it, and the burst's end when you let go.
  - Until the recordings load, or if they fail, the synthesized propeller and jet play instead.
- **Horn**: **H** honks your car's horn. On a bicycle it rings the bell, two quick dings.
- **Siren**: with a police cruiser's lights and siren on (**L**), it wails, sweeping from 700 Hz up to 1600 Hz and back every 4 s. The siren is a square wave through a horn-like filter.
- **Crashes** build up with the force of the hit. Every crash crunches metal over a low thud of the body. Above 8 m/s, debris clatters down a little after. Above 12 m/s, glass breaks. Above 18 m/s, the metal crumples a second time.
  - Other vehicles' crashes sound where they happen, fading out by 250 m: a car or boat hitting something faster than 4 m/s (a building, a dock, another vehicle), an aircraft coming down (yours too, at 10 m/s or more however gently it crashed), a tank crushing a car, and police cruisers ramming traffic. Each vehicle crashes at most once every 0.3 s. A hit on your own car is your crash, and plays once, as yours.
  - In the shared town, a crash any player's vehicles have goes out with their update, with its choice of recordings and delays, so everyone hears it where it happened and as its driver did.
- **Footsteps** sound with each step on foot, faster when running, and match the ground: hard steps on pavement, soft ones on dirt, grass, sand and mud.

## The town

- **NPC drivers honk** when you're in their way. A driver who has waited behind you on foot or in your vehicle honks after a while: 2 s for cautious drivers and 1 s for bold ones. Reckless drivers lean on the horn while they charge. Each driver honks at most once every 4 s.
- **Fire**: the nearest fire within 90 m roars and crackles where it burns (a recorded car fire, looped): a burning vehicle, in traffic or not, at full heat, or a patch of burning ground by how hot it still is. It fades with distance.
- **Passing traffic**: the nearest NPC car within 60 m plays its engine, louder when it's close and fast, fading in by the distance model from 60 m rather than cutting in. The car it's playing keeps the voice until another is clearly nearer (under three quarters of its distance), so two cars about as near don't swap it back and forth.
- **Airplanes in the pattern** drone as they fly over. The nearest NPC airplane within 600 m plays the recorded piston engine, fading with distance.
- **Sirens in town**: the two nearest NPC cruisers with their sirens on, within 400 m, wail where they are, out of step with each other and shifted by Doppler as they pass. So does a cruiser you left with its siren on.
- **Townspeople** cry out when they're hit, and yelp in surprise when they jump out of a vehicle's way, at most once every 3 s each. Adults have higher or lower voices, and children's are higher still. A dog that's hit yelps, and dogs out on a walk bark now and then when you're near.
- **Wild animals**: when a herd of deer takes fright, its nearest adult snorts. Coyotes snarl as they bite, and a mountain lion snarls as it pounces. Any animal knocked over or defeated cries out. At night, coyotes howl in the distance now and then.
- **Monsters**: zombies and runners groan, brutes roar when they smash, and slimes squelch. Each happens with an attack, and now and then from monsters within 40 m.

## Impacts

- **Bullets striking.** Where a gun's bullet lands it clanks on a car or other vehicle, thuds on a person, animal or monster, and off the world every third one ricochets (recorded ricochets) while the rest strike dully. At most one impact plays in 70 ms, so a burst doesn't pile up, and they fade out by 120 m.
- **You.** Hurt, you grunt (at most once a second). Coming down on your feet faster than 7 m/s, you land with a thud, louder the harder.

## Ambience

Out and about, the place sounds like itself (it used to be silence but for footsteps). Four recorded loops play under everything, each twice from points apart in the loop and panned left and right so it sounds wide, at levels set by where you hear from:

- **Birds** by day, waking through the first light and fewer in a busy town.
- **Crickets** at night, coming out as the light goes.
- **The town's hum**, a faint distant traffic everywhere and louder where it's busy: by how many cars are within 250 m (a dozen is as busy as it gets).
- **Surf** near the sea: from the water in two rings round you (35 m and 80 m out, eight points each; three in the water is the shore itself), by how open that water is to the ocean's swell, so Stinson Beach breaks and Richardson Bay only laps.

Rain thins the birds and crickets to a quarter (the rain has its own sound).

<a id="cabin"></a>**In a vehicle**, the ambience comes through its body, whichever camera you're watching from, since you're sitting in it. Each kind lets through a share of the loudness and muffles what's left with a low-pass:

| Vehicle | Loudness | Low-pass |
| --- | --- | --- |
| Bicycles, motorcycles, scooters, a horse, the boats, the hang glider, the gyrocopter | all of it | none |
| The open car | 85% | 12 kHz |
| The Humvee | 30% | 1.5 kHz |
| Closed cars, SUVs, pickups, vans, buses and the fire engine | 15% | 900 Hz |
| Airplanes and helicopters | 5% | 600 Hz |
| The tank | 2% | 300 Hz |

<a id="height"></a>**Up high**, the ambience fades with your height over the ground or water below you, since birds, crickets, the town and the surf are all down there. Each fades by the distance model above as if that height were its distance: birds carry 200 m, crickets 120 m, surf 600 m and the town's hum 1 km, so birds are half as loud 40 m up and gone by 200 m, and the town is gone a kilometer up. The air soaks up their highs over that height too. Under water it's gone, and a fifth loop takes over: the deep's own murmur (Fission9's underwater ambience). Paused or at zero volume, it's silent.

## Rain

Rain is modeled drop by drop, not a recording or a steady hiss, so it never loops and changes with the weather. Like the engines, the model runs in an `AudioWorklet`. If a browser can't load it, a filtered-noise hiss plays instead. It's made of five layers, each different in the left and right ear so the rain surrounds you:

- **Wash**: the far-off roar of countless drops, a broad hiss that peaks around 2–4 kHz, softened above 7 kHz, with some low body. It grows faster than the drops do, so light rain is mostly separate drops and a downpour is mostly roar.
- **Drops**: nearby drops land one at a time, up to about 140 a second in each ear in heavy rain. Most are soft and a few are loud. Each is a click, a burst of noise under 1 ms colored around its own pitch from 1.5 to 5 kHz, gone within about 2 ms. Drops never ring on as a tone, which sounds like bubbles bloop-blooping rather than rain.
- **Plinks**: about one drop in 25 lands in a puddle and plinks, a brief rising tone at 2–5 kHz lasting about a millisecond, mixed in quietly.
- **Drips**: three drips from gutters and leaves fall now and then, each every 0.4–1.5 s with a little jitter. Each splats: a fat burst of noise at 0.9–2.5 kHz, placed between your ears.
- **Gusts**: the rain swells and eases over a few seconds, and quickly flutters. Wind deepens the swells, from calm (2 m/s) to a storm's 16 m/s. In a strong wind the rain also comes in the same [waves with the gusts](20-water.md) that you see: its level follows the rain as shown.

**Under a roof** (in first person inside a car, an airplane or the helicopter, but not on a bike), rain drums on the roof instead. Drops become short, dull taps at 250–900 Hz and come faster, and the wash is muffled under about 1 kHz. Under water, the rain is silent.

## The mute switch

<a id="silence"></a>On an iPhone or iPad, the game asks for a media playback audio session when its sound starts, so it plays with the ring/silent switch on, as video does. Without that, iOS gives a page a session the switch silences, and the game could start mute with no hint why. Where there's no such setting, the sound starts as before.

## Sound in space

- **Direction**: sounds from the town (honks, monsters, passing traffic, airplanes and rocket bursts) come from where they are, through head-related (HRTF) panning. They sound ahead, behind, above or below you, not just left or right. Positions are measured from the camera, so they turn with your view.
- <a id="distance"></a>**Distance**: each sound carries a range (about 120 m for sounds around town, 40 m for footsteps, 400–600 m for sirens, airplanes and explosions). Within a tenth of its range it's at full strength. Beyond that it spreads as real sound does, by the inverse of the distance: 6 dB quieter each time the distance doubles. Over the last quarter of its range it eases smoothly to silence, so nothing cuts off at an edge. The air also soaks up a sound's highs as it travels (absorption grows with the square of the frequency, about 0.1 dB/m at 8 kHz): a sound far off passes through a gentle low-pass whose cutoff falls with the square root of the distance, from 20 kHz close up to about 4 kHz at 100 m and 1.4 kHz at 1 km. Loops that stay (traffic, sirens, airplanes, fire, another player's jet pack) follow their source's distance as it changes.
- **Doppler**: everything heard where it happens shifts in pitch by its motion and yours along the line between you, by the speed of sound (343 m/s): passing cars and airplanes, sirens, horns, horses, dinosaurs and animals on the move, other players and their jet packs, and still things as you drive past them. The shift is capped at half or double pitch. Your own sounds never shift.
- <a id="echo"></a>**Echo**: sounds out in the world (shots, crashes, sirens, traffic, horns, voices) echo off their surroundings through a reverb whose impulse responses are made in code. Rain, wind, the ambience, and your own engine, airplane loops and cockpit tones don't: they're around you or inside your cabin, and an echo only smeared them. A **street** echo (short and dense, about 0.8 s) grows with the buildings around you. A **canyon** echo (about 2.5 s, with slapback off the far walls) grows with the hillsides that rise above you. Out in the open there's only a trace of either. Under water there's no echo. The game checks the surroundings twice a second, in eight directions out to 100 m, and fades between echoes smoothly.

## The radio

When someone in the story calls you on the radio (a message starting `📻`, [specs/22-story.md](22-story.md#on-the-road)), a burst of radio chatter plays with it: a squelch as the key goes down, about 2.2 s of a voice too fuzzy to make out, and a squelch as it's let go. There are five recordings, made by `scripts/build-sounds.mjs`: three stretches of real radio chatter and two of a weather radio, each squeezed through a walkie-talkie's band (350 Hz–2.4 kHz), a little overdriven, over a bed of FM static that also makes the squelches. Each call picks one (never the same twice running), pitched for who's speaking: deepest for Coach Sam, then Ranger Kai and Pilot Frank, and higher for Dee, Mayor Rosa and Dr. Patel, all within 15% of the recording. It's your radio, so it plays at the same level wherever you are, without echo. One plays at a time: a new call cuts the last short.

## Recorded sounds

These sounds are CC0 or public-domain recordings, credited in [ASSET_CREDITS.md](../public/ASSET_CREDITS.md):

| Sound | Recordings | Variants |
| --- | --- | --- |
| Pistol | A 9 mm pistol shot (Pixabay), at three pitches | 3 |
| Shotgun | Two shots of a pump shotgun (Pixabay), each followed 0.38 s later by its pump being worked | 2 |
| Rifle | An M1 Garand (Pixabay), at two pitches | 2 |
| Reload | A magazine changed (dragon-studio), or for the shotgun its pump worked, as a reload starts; a click as it ends | 1 + 1 |
| Car machine guns | The last shot of an AR-15's burst, with its tail (Pixabay), at two pitches | 2 |
| Rocket burst | A Marine Corps disposal blast and an explosion, both from US military videos, over a low synthesized rumble | 2 |
| Vehicle blowing up | A windswept explosion from a US government video and Nox_Sound's explosion with falling debris, with the rocket's burst pitched down under it and a long synthesized roar | 2 |
| Rocket or missile launch | An M142 HIMARS rocket and an AGM-114 Hellfire leaving their rails (US Army); the car's and Apache's small rockets play them 15% higher and quieter, and a Sidewinder 10% higher | 2 |
| The F-16's Vulcan stopping | The end of an M61A2's burst and its echo, played when you let go | 1 |
| Bat hit | Independent.nu wood impacts, with a qubodup punch thud | 3 + 3 |
| Crash | A real car-on-car crash, loud metal crashes and collisions, a layered car crash and a dumpster boom, from Freesound | 5 |
| Glass and debris | A glass panel shattering and a pane breaking; debris and scrap metal falling | 2 + 2 |
| Knocked-over pole | qubodup's metal impacts | 3 |
| Footsteps | Running on a hard floor (thumblegray) for pavement, and walking on gravel (blendertimer) for dirt, grass, sand and mud, each step cut before the next lands (Pixabay) | 6 + 6 |
| Hoofbeats | At a walk or trot, single clean beats from a trot on a rural road (Oscar de Ávila) and a clip-clop downhill (swiftoid); at a gallop, a whole stride (three beats, near together) once every 6.5 m, from a horse running (tanweraman, Pixabay) | 6 + 4 |
| The horse you ride | Now and then, about every 12–35 s of riding, at moments set by the horse and the shared clock (so other players hear the same call from it, where it is, fading by 150 m): a snort (bruno.auzet, o_ciz) or, a quarter of the time, a whinny (foxen10, shadoWisp) | 4 + 2 |
| Water | Going in: qubodup's splash and two takes of Nox_Sound's jump into water, louder and a touch lower the harder you hit (from a 10 m/s fall, full). Swimming at the surface: a stroke every 1.6 m, from a length of a pool (tbsounddesigns) | 3 + 4 |
| Getting in and out | A car door's handle (RutgerMuller) and slam (monotraum, ninebilly); an engine cranking and catching (RutgerMuller, snakebarney) and switched off (Caitlin_100) | 1 + 2 + 2 + 1 |
| Fire | A car on fire (florianreichelt), looped | 1 |
| Impacts | Bullet ricochets (aust_paul, cedarstudios), a body landing hard (leonelmail); the clank, thud and debris sets above; your grunt is the townspeople's lower hurt voice | 6 + 1 |
| Bicycle bell | BigSoundBank bike bells | 2 |
| Townspeople | Hurt grunts and startled yells, in lower and higher voices: unfa, ArcadeParty, BigSoundBank and cicifyre | 3 + 3 + 3 + 3 |
| Dogs | Barks (BigSoundBank, kwahmah_02) and yelps (qubodup) | 4 + 2 |
| Deer | Bleats from a herd (msantoro11) | 4 |
| Coyotes | Yips (National Park Service) and howls (dkaufman, National Park Service) | 2 + 3 |
| Mountain lion | A tiger's roar, and a cat's growls lowered by 30% | 3 |
| Zombies and runners | Groans and moans by artisticdude and EmoPreben; runners play them 20% higher | 5 |
| Brutes | Deep monster roars by trazzz123 and ecfike | 3 |
| Slimes | Slime attacks and squishes by qubodup and ezduzziteh; small slimes play them 40% higher | 4 |
| T. rex and mosasaur | Roars from febixaj5's edited dinosaur roars, played 8% deeper, chasing; a low growl by dragon-studio as the T. rex prowls; gsmsea's screech and that growl together, deep, as its far-off cry; the raptors' snarl, a third deeper, hunting ([calls](45-mesozoic-mountain.md#calls)) | 3 + 1 |
| T. rex footfalls | Two stomps from dragon-studio's colossal footsteps, driven hard; mostly echo far off, the thud close up ([footfalls](45-mesozoic-mountain.md#footfalls)) | 2 |
| Raptors | A snarl and a screech (freesound_community, gsmsea) | 1 + 1 |
| Pteranodons | High shrieks (freesound_community); compys chirp with them, 70% higher and quiet | 2 |
| Big plant eaters | A long low call (freesound_community), pitched for each kind; a triceratops' snort is the horse's, well down; a stegosaurus' and a parasaurolophus' grunts are the reindeer's, down ([calls](45-mesozoic-mountain.md#calls)) | 1 |
| Thunder | The island storm's: u_q2hb2391vb's thunder clap and a crack from soundreality's thunder in rain close by, universfield's strike and another of soundreality's (its rain hiss filtered down) farther off, and three of dragon-studio's dry thunder rolls far off ([thunder](45-mesozoic-mountain.md#thunder)); loaded the first time the storm or the island is near | 2 + 2 + 3 |

Starting and shutting down a piston airplane are Cheeseheadburger's Cessna starting, idling and stopping, seen from in front: 4.5 s from the starter engaging (the engine catches about 1.5 s in), and 4.5 s from the last of its idle as it's shut down.

Airplane engines are loops of 1.5–4 s:

| Airplane | Recording |
| --- | --- |
| Cessna, Super Cub, gyrocopter and Beaver at flight power, and the airplanes in the pattern | A Cessna 172S cruising at 2250 RPM (TheRandomSoundByte2637) |
| Cessna, Super Cub and gyrocopter at low throttle | A Cessna taxiing and idling with its prop wash, at about 900 RPM (Cheeseheadburger); 3.07 s from 46 s in, the steadiest stretch |
| Beaver at low throttle | A Focke-Wulf 190 A-5's BMW 801 radial taxiing at an airshow (Fight2FlyPhoto); 3.39 s from 10 s in |
| The cabin, in the Cessna, Super Cub and Beaver | A Cessna 414's cabin in flight, its twin engines droning at 117 Hz (Daveshu88); 3.89 s from 13 s in, where it meets itself best |
| C-130 | A Dash 8 Q400's turboprops, recorded outside as it climbs away, played four times |
| Iskra | A jet turbine test from a US government film |
| MD 500 helicopter | A Bell 206 JetRanger, the same Allison 250 turbine family, running at full rotor speed on the ground; 3.81 s, 50 passes of its two blades |
| Apache | A UH-1 Huey hovering overhead, its two big blades slapping at 10.64 Hz; 1.974 s, 21 slaps |
| F-16's Vulcan | The steady middle of an M61A2's 6,000-rounds-a-minute burst on an F-35; 1.6 s, at 32 kHz |

The speedboat idles on a 2.0 s loop of a Dodge Charger's big-cammed V8 loping at 720 RPM, twelve turns of its cycle. It and the [dinosaurs'](45-mesozoic-mountain.md#dinosaurs) calls are from Pixabay, under the Pixabay Content License. The Cessna's taxi, start-up and shutdown (Cheeseheadburger) are under Creative Commons Attribution 4.0 and the Beaver's radial (Fight2FlyPhoto) under Attribution 3.0: free to use and share, with credit, which [ASSET_CREDITS.md](../public/ASSET_CREDITS.md) gives.

- **Voice limit**: at most 32 recordings play at once; one more cuts off the oldest. Each lets go of its nodes when it ends.
- **Variation**: each play picks a random variant, never the same one twice in a row, and shifts the pitch by up to ±6%, so repeats don't sound mechanical.
- **Voices** come from where they happen and fade with distance: a townsperson's cry out to 60 m, a dog's bark to 80 m, a deer or coyote to 90–100 m, a mountain lion and monsters to 120 m, and a coyote's howl to 500 m. A dinosaur's carry from 80 m (a compy) to 400 m (a T. rex's roar). Each townsperson keeps their own pitch: shorter people sound a little higher, and children higher still. A beard means a lower voice, and long hair or a ponytail a higher one. Otherwise, people under 1.68 m have higher voices.
- **Files**: `scripts/build-sounds.mjs` trims each source recording to its onset, fades it out, levels it to −1 dBFS, ends it 10 ms after it last rises above −60 dB of its peak (past that it's inaudible, and every second kept costs memory once decoded), and saves it as a mono 16-bit WAV master in `sound-masters/`, then encodes it as the MP3 the game ships in `public/audio/` (`scripts/encode-sounds.mjs`). For a loop, it crossfades the stretch just past the end into the start, so the loop wraps without a click, and blocks rumble below 30 Hz. A sound can be lowered in pitch as it's built. Gunshots are 32 kHz and the rest 22.05 kHz.
- **Even within a set.** Leveled by peak alone, variants of one sound could differ by 12 dB (one shell burst much louder than its sibling, two hoofbeats much quieter than the rest). So the encoder measures each variant's loudness (the RMS of its loudest 100 ms) and writes down the gain that brings it to its set's median, by at most 12 dB; the game applies it as it cuts the sound out. The masters stay leveled by peak.
- **MP3, cut back to the sound.** The MP3s are mono, 80 kbit/s for the 32 kHz gunshots and 64 kbit/s for the rest: about a fifth of the WAVs (1.1 MB for what was 5.9 MB). Every browser decodes an MP3 a little late and a little long, by the codec's start delay (1105 samples in Chromium and Firefox, 576 in WebKit) and its padding, and leaves both in. So the encoder writes down each sound's own length in `src/audio/encoded.json`, and the game, before its first sound, decodes a 0.1 s reference chirp (300 Hz to 3 kHz) encoded the same way at each rate, finds how late it comes out, and cuts every sound it decodes back to just the sound: a shot starts on time and lasts as long as its master. A loop is encoded with 2048 samples of its own end before it and its start after it, so its seam sits inside sound rather than against the silence the codec starts from, then cut back to its exact length. If the chirp can't be had, the game assumes Chromium's 1105 samples. Each sound is decoded at its own rate (22.05 or 32 kHz), not the audio context's (usually 48 kHz), and playback resamples it: decoded, the recordings take about 12 MB rather than 26 MB, which counts on an iPad. The shipped files stay under 3 MB, and their masters under 10 MB. `node scripts/build-sounds.mjs <sources> [names…]` rebuilds every sound, or only those whose names start with the given names.
- **Loading**: the recordings load after **Play**. Until they arrive, or if any fail, the synthesized versions play.
- The bat's whoosh, the click as a reload ends, the bicycle's freewheel and chain, and a crash's low thud stay synthesized.

## Acceptance checks

These checks are unit tests in `tests/unit/sound.test.ts`, `tests/unit/engine-dsp.test.ts`, `tests/unit/samples.test.ts`, `tests/unit/spatial.test.ts`, `tests/unit/crash.test.ts`, `tests/unit/voices.test.ts`, `tests/unit/animals.test.ts` and `tests/unit/traffic.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Radio chatter (`radio.test.ts`, `sound-system.test.ts`, e2e) | Each speaker of the story's radio calls has a voice, read from the message: Coach Sam's the lowest, Dr. Patel's the highest, all within 15% of the recording. A call plays a recording of chatter at its speaker's pitch, and cuts the last call short. In the browser, a radio message plays chatter for its speaker. |
| Gearbox | RPM is the idle speed when stopped, rises with speed within a gear, drops after an upshift, and never goes outside the engine's range. Top gear covers the top speed. An upshift cuts the engine for 0.15 s. With the gas down at a standstill, the clutch slip lifts the revs above idle. The scooter's CVT never shifts, and its revs rise with the gas. |
| Engine voice | The Maluch, a four-cylinder car and a V8 at the same RPM have firing rates in the ratio 1 : 2 : 4. Each vehicle gets the engine in the table. Full throttle is louder than coasting, and the shift cut removes the load. |
| Engine lope and twins | A lumpy cam (`lope`) makes the firings vary much more at idle than near the redline. A twin installation fires twice per firing of one engine, the second engine a touch off speed. The speedboat's `rasp` puts at least 10% of its sound above 1 kHz at 2500 RPM flat out, at least twice what it would without, and under 1% at idle. |
| Engine model | A four at 3000 RPM fires 100 times a second, and its output repeats every 10 ms. Full load is louder than none. The V-twin's firings alternate 405° and 315° apart. Output stays finite and within the gain for every engine across its range. Zero gain, or no cylinders, is silent. The same seed gives the same sound. Clatter adds high-frequency sound. A quicker response fires more often in the first 0.1 s after the revs jump. |
| Motorcycles | Every motorcycle engine responds faster and clatters more than a car's four. A rider gets more than 1.3 times a car's wind at the same speed. |
| Bicycles | Coasting, the freewheel ticks at speed ÷ 2.1 m × 24 per second, twice as fast at twice the speed, and goes silent below 0.5 m/s. Pedaling, the freewheel is silent and the chain whirs, quieter when slow. Cars and motorcycles have neither. |
| Limiter and pops | At the redline with the gas down, some firings are skipped. Below it, none are. Lifting off at high revs pops the sports car's exhaust but never a four's, and never with the gas down. |
| Tires and wind | Tire squeal is silent without skidding and grows with slip. Dirt crunches instead of squealing. Wind grows with the square of speed. |
| Silence | Paused or at zero volume, every voice is silent. On foot and standing still, engine and wind are silent. Hiding the tab suspends the sound at once (a hidden tab gets no frames for the fade), and showing it takes it up again (`sound-system.test.ts`). Starting the sound asks for a `playback` audio session where the browser has one, and starts as before where it doesn't (`sound-routing.test.ts`). |
| Gear turned around (`sound-system.test.ts`) | Turning the gear around a second into a 4 s swing cuts the first whine off within 0.2 s, and the new whine runs its own time. |
| Guns handled (`sound-system.test.ts`) | A reload plays the magazine change, or the pump on a shotgun. A shotgun shot plays its pump 0.25–0.6 s later; a pistol shot plays only the shot. |
| Hoofbeats (`sound-system.test.ts`) | At a walk or trot a hoofbeat is a single beat; at a gallop, a whole stride. |
| The horse's calls (`horse-voice.test.ts`, `sound-system.test.ts`) | Riding 20 minutes, the horse calls between 1200/35 and 1200/12 times, never closer than 12 s apart, with fewer whinnies than snorts but some; not ridden, it never does. Each call plays its own recording. |
| Ambience (`sound.test.ts`) | In a park at noon birds sing and no crickets; at midnight crickets and no birds; rain halves both or more; a busy town hums more than twice as loud as a quiet one, over fewer birds; an open shore breaks surf and inland has none; each vehicle lets it through as the table says: a bike, a horse and a boat all of it, a car, an airplane and the tank less in that order, the same from either camera; it fades with height above the ground and the water, so 100 m up birds and crickets are under a third, 300 m up gone, and in a plane at 300 m all of it is under 2% of a park's on foot, with its highs cut; under water only the deep's murmur plays; paused, at zero volume or with nothing known of the surroundings it's silent. |
| Where you are (`surroundings.test.ts`) | On an open shore the surf is near full, on a sheltered bay under half that, and inland none; 40 m up a beach it's still full. Six cars within 250 m make the town half busy, thirty make it full, and cars 400 m off don't count. |
| Ambience in the browser (e2e) | All four loops load. Downtown by day birds sing and the town hums, with no surf; 10 m up the sand at Stinson Beach the surf breaks; sitting in a closed car downtown from the chase camera, the birds and the hum are a fifth or less of what they were on foot; chosen night, crickets chirp and the birds are quiet. |
| Water (`sound-system.test.ts`, e2e) | A hard splash plays at more than twice a gentle one's level, and a stroke plays its own recording. Dropped 6 m into Richardson Bay, the last sound is the splash and there's no underwater murmur; diving with C brings it in, and the birds go quiet. |
| In and out (`sound-system.test.ts`, e2e) | Getting in plays the door opening, then shutting, then the engine starting; getting out, the engine off, then the door opening and shutting. A motorcycle plays only its engine, and a bicycle nothing. A piston airplane on the ground plays its start-up getting in and its shutdown getting out, the Beaver's deeper than the Cessna's; one in the air, a jet or the glider, nothing. In the browser, getting into the Maluch ends on its engine starting, and out on its door shutting. |
| Passing traffic (`sound.test.ts`, `remote-sound.test.ts`) | The nearest car's engine is heard within 60 m and silent past it, from traffic or another player alike; from 60 m in, each quarter meter nearer is louder by at most a tenth. The car heard stays heard against one at 90% of its distance and gives way to one at 65%. |
| Fire (`sound.test.ts`, e2e) | A fire 5 m off roars at over 0.3, a third as hot at under half that, quieter at 40 m and silent past 90 m, placed where it burns; no fire, or paused, silence. In the browser, a burning car 6 m off roars, and 300 m off it's silent. |
| Impacts (`sound-system.test.ts`, e2e) | A hit on metal clanks and on flesh thuds; of six world hits two ricochet. Ten at once play one. Hurt twice in 0.3 s grunts once, and again a second later; a hard landing thuds. In the browser, a pistol shot at a car plays the shot then the clank, and dropped 15 m onto the road you land with a thud and grunt. |
| Aircraft | The Beaver's engine loop plays slower than the Cessna's, and the Cub's faster. At low throttle the Beaver plays its radial and no taxi loop, the Cessna its taxi and no radial. The MD 500 is silent with its rotor still; at speed it buzzes near 41 Hz and plays its turbine loop, faster as the rotor spools up. |
| Airplanes | The Cessna's propeller pitch and the Iskra's jet whine both rise with throttle. The Cessna plays only the piston loop, the C-130 only the turboprop loop and the Iskra only the jet loop, each faster and louder with the throttle and played at 0.5–1.6 times its recorded speed. At full throttle the Cessna's loop plays at 2700 ÷ 2250. Piston airplanes (`sound.test.ts`): at idle the Cessna, Cub and gyrocopter play the taxi loop and not the cruise, flat out the cruise and not the taxi, and partway through the crossfade both, their shares' squares summing to one; the taxi plays at the engine's RPM over 900 (or 1.6 at most). The cabin is silent at idle and plays flat out at under half the cruise's gain, except in the gyrocopter. Starting up, every loop is silent until it catches and at full strength once it's up. The C-130's four engines start at four different points in the loop and run at four different speeds within 3% of each other, two on each side, balanced. A pattern airplane's loop rate follows its Doppler shift. |
| Rain | With no rain, or at zero gain, the model is silent. Its loudness swings from moment to moment: 0.1 s windows vary by more than 12% over 12 s, where a steady hiss barely varies. Over 1 s windows, a storm's wind swings it more than calm air. Light rain is quieter and spikier (higher kurtosis) than heavy rain, and spiky enough to hear single drops. Drops are clicks, not bloops: in light rain, each of the 20 loudest sinks back into the wash within 4 ms. The left and right ears are only loosely related (correlation under 0.3). Under a roof the rain sounds darker: its RMS frequency is under 60% of the open-air rain's. It never clips and never goes non-finite, and the same seed gives the same rain. A closed vehicle in first person is under a roof; a bike, or the chase camera, isn't. |
| Rain without garbage (`rain-dsp.test.ts`) | The rain model's slow wanderers draw from one random source made once, not a new one each sample (it made about 144,000 a second on the audio thread). |
| Sirens | The police cruiser has a V8. The wail starts at 700 Hz, peaks at 1600 Hz after 2 s, is back at 700 Hz after 4 s, and never leaves that range. Your siren sounds only while it's on and you're in the car. In town, only the two nearest sirens within 400 m play, nearest first and louder, each at its Doppler factor; one at 400 m is silent. Paused or muted, every siren is silent. |
| Crashes | A light knock crunches metal over a thud, with no glass or debris. Debris joins above 8 m/s, a little after the hit, and glass above 12 m/s. Above 18 m/s, a second crunch is added. Harder hits are louder and thud heavier, and no layer is ever louder than full. |
| Crashes heard (`crash-sounds.test.ts`, `sound-system.test.ts`) | Two parked cars run together at 10 m/s make one crash between them; your car into a parked one makes none (your own thump plays); an aircraft that crashes makes one where it lies; a tank flattening a car makes one. Pushed into each other every step for 0.2 s, two cars crash once. A crash 20 m off plays its crunch louder than one 150 m off, and one 300 m off is silent. |
| Even within a set (`samples.test.ts`, e2e) | Of three tones, the loudest and the middle one end up equally loud and the quietest comes up by at most 12 dB. Every set's variants, with their gains, are within half a dB of the set's median (or moved the full 12 dB). In the browser, each recording decodes at its gain: its energy is the plain decoded MP3's times the gain, within 5%. |
| Voice limit (`sound-system.test.ts`) | Forty recordings started at once leave 32 playing, the first eight stopped. A recording that ends lets go of its nodes. |
| Voices | Bearded people have lower voices, people with long hair or a ponytail higher ones, and children the highest. Shorter people are a little higher. A person's cry matches their register and pitch. Every animal and monster call is a listed recording at a sensible level and pitch. The howl carries more than twice as far as a coyote's attack. Fawns are higher than does and small slimes higher than big ones. Runners use zombie groans. |
| Who cries out | A herd of deer that takes fright snorts once, from a doe or buck. A coyote's bite and a lion's pounce each make an attack call. A knocked-over deer and a defeated coyote each cry out once, where they are. A pedestrian who jumps out of a car's way yelps once. A person who's hit cries out, and so does their dog, with the person's id, look and age. Clearing the town clears the cries. |
| Honking | A cautious driver blocked by the player honks once after 2 s and not again within 4 s. A bold driver honks after 1 s. A driver blocked by another NPC car doesn't honk. |
| Distance | A town sound 120 m away is silent, and an airplane 600 m away. A blast's synthesized rumble and roar, and another car's crash thud, are placed where they happen like their recordings (`tests/unit/sound-routing.test.ts`); your own crash stays in your head. |
| Direction | Facing north, a sound to the east is to your right, one to the north is ahead, one to the south is behind, and one overhead is above. Looking up turns a sound ahead into one below you. |
| Doppler | A still source and listener keep their pitch. A car coming at 15 m/s is about 4.6% higher, and one going away is lower. A source passing sideways isn't shifted. Your own approach raises the pitch. The shift stays within half to double. |
| Echo | `tests/unit/sound-routing.test.ts` builds the whole sound graph and shows that rain, wind, the ambience and your own engine, loops and cockpit tones never reach the reverb, while shots, crashes, sirens, traffic, pattern airplanes and another player's jet pack do; all of them pass through the under-water muffle. Open ground has almost no echo. Buildings all around give mostly street echo, and hillsides rising above you mostly canyon echo. Under water there's no echo. The surroundings check finds buildings and hills in a test world. The impulse responses are stereo with different left and right channels, decay to below −60 dB by their length, and the canyon's is longer than the street's. The same seed gives the same response. |
| Recorded idle | The speedboat plays its recorded V8 idle at idle, near its recorded speed, standing in for the modeled engine at more than 2.5 times its gain; off idle it fades out and plays faster (always under 1.6 times as recorded), and flat out the modeled engine plays alone. No other engine plays it. |
| Recorded sounds | Every file in the sample list has its master in `sound-masters/`, a mono 16-bit WAV under 2 s (a dinosaur's call under 3.5 s, thunder under 7.5 s) at its listed rate, and nothing else is there. An airplane's start-up and shutdown are under 5 s. No one-shot or song runs on more than 20 ms past the last 10 ms that rises above −60 dB of its peak. Each engine loop's master is 1.5–6 s and its wrap from end to start is no bigger than an ordinary step. Each ships as an MP3 in `public/audio/`, with its length and lead-in in the manifest, beside a reference chirp for each rate, and nothing else. The MP3s total under 5 MiB and the masters under 22 MiB. Every source pack is credited. Picks never repeat the last variant and cover every variant. Pavement takes hard steps, and dirt, grass, sand and mud take soft ones. |
| Start delay (`encoded.test.ts`) | The chirp, shifted by 1105 or 576 samples at 22.05 or 32 kHz (or 2406 at 48 kHz) under a little noise, is found within half a sample; undelayed, at zero. A 22.05 kHz sound of one second, decoded at 48 kHz with Chromium's delay, is cut from sample 2405 for 48,000 samples; a loop also skips its 2048-sample lead-in. |
| Decoded as played (e2e) | In Chromium and Firefox, each of the 115 recordings decoded through the game's loader stays at its own rate, starts in step with its master (within 2 samples at 48 kHz, or, for a ringing tone, matching as well in step as a cycle off), is as long within 2 samples, and each loop wraps without a jump bigger than two ordinary steps. (Checked once by hand in WebKit too: its 576-sample delay was measured, and all 115 line up.) |
| In the browser (e2e) | After pressing Play, the audio context is running, the modeled engine is loaded, and every recording and engine loop has loaded. Driving the Maluch raises the engine pitch above idle, and **H** sounds the horn. Firing the pistol plays a recorded pistol shot. Downtown, where you start, has street echo. Coasting on the BMX ticks the freewheel, and **H** rings the recorded bell. Sitting in the Cessna plays its start-up, and with the throttle open its piston loop plays. In a police cruiser, the V8 idles at its firing rate, and **L** switches the siren on and off. |
