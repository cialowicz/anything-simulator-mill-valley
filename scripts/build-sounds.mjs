// Builds the recorded sounds' masters in sound-masters/ from CC0 source recordings (credited in
// public/ASSET_CREDITS.md), then encodes them to the MP3s the game ships in public/audio/ (with
// scripts/encode-sounds.mjs). Each sound is cut at its onset, faded out, leveled to -1 dBFS
// and saved as a mono 16-bit WAV. Decoding uses macOS's afconvert.
//
//   node scripts/build-sounds.mjs <sources> [names…]
//
// <sources> holds the packs, extracted as they come from OpenGameArt:
//   Prepared SFX Library/      The Free Firearm Sound Library, "Prepared SFX Library.7z"
//   wood_impact/               Independent.nu, 35 wooden cracks/hits/destructions
//   qubodupPunch/              qubodup, Punch
//   qubodupImpact/             qubodup, Impact
//   metal_interactions/        qubodup, Metal Interactions
//
// and these folders of single recordings, each named after its source in its file name:
// fs<id>_… or fs-<id>-… is https://freesound.org/s/<id>/ (the preview MP3 is enough), bsb<id>…
// or bsb-<id>-… is https://bigsoundbank.com/detail-<id>.html, oga-<author>/ is that
// OpenGameArt pack, and nri-… is from the National Park Service sound gallery.
//   cessna/ turboprop/ jet/        airplane engines, cut into loops; cessna/ also holds the
//                                  piston airplanes' taxi, radial, cabin, start-up and shutdown
//   helicopter/                    a turbine helicopter, cut into a loop
//   military/                      the Humvee's diesel, the tank's turbine, its cannon, shells
//                                  bursting, the Apache's chain gun, the Vulcan, rocket launches
//                                  and explosions
//   helicopter/                    also the Huey's rotor, the Apache's loop
//   crash/ glass/ debris/          crashes
//   bicycle/                       bike bells
//   v8/                            a big-cammed V8 idling, from Pixabay (karlosdearma-…), as downloaded
//   dino/                          dinosaur calls, from Pixabay (<uploader>-…), as downloaded
//   pixabay/                       guns, footsteps and a horse, from Pixabay (<uploader>-…), as downloaded
//   human-voice/ dog/ deer/ coyote/ cougar/ zombie/ monster-roar/ slime/   voices
//   ambience/                      birds, crickets, distant traffic and surf, looped
//   water/                         splashes, swim strokes, and under water
//   car/                           doors, and engines starting and stopping
//   fire/                          a vehicle burning
//   impact/                        ricochets, and a body landing hard
//   horse/                         a horse trotting, whinnying and snorting
//   pixabay/                       also winter's footsteps in snow (dragon-studio-…, audiopapkin-…)
//   radio/                         radio chatter (specs/10-sound.md#the-radio): pushkin's radio
//                                  chatter and cs2975871's weather radio, over freesound_community's
//                                  FM static from Pixabay (in pixabay/)
//   winter/                        winter's sounds (specs/48-seasons.md#sound): footsteps in snow,
//                                  on ice and in snowshoes, skis, skates, ice cracking, the plow,
//                                  sleigh bells, Santa, presents, a crowd, and rolling on snow
//   autumn/                        autumn's and Halloween's (specs/52-autumn.md#sound) from Freesound
//                                  (fs<id>_…, the HQ preview), and the user's ElevenLabs clip
//                                  (elevenlabs-trick-or-treat.wav); its Pixabay ones are in pixabay/
//   storm/                         the island storm's thunder (specs/45-mesozoic-mountain.md#thunder),
//                                  from Pixabay (<uploader>-…), as downloaded
//
// Name some sounds after <sources> to rebuild only the ones that start with those names.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readWav, trimTail, writeWav } from './wav.mjs';
import { bestLength, levelPeak, splice } from './loops.mjs';

const guns = 'Prepared SFX Library';
const gun = 32000;
const other = 22050;

/** Each output: its source, where to start looking for the onset (s), how long to keep (s), and its rate. */
const sounds = [
  // The guns in hand, from Pixabay (chosen by ear): a 9 mm pistol, an M1 Garand, a pump shotgun
  // (two of its shots), an AR-15 (its burst's last shot, the one with a clean tail); each with a
// touch of pitch between variants.
  { out: 'pistol-1', src: 'pixabay/freesound_community-9mm-pistol-shot-6349.mp3', at: 0.1, length: 0.9, rate: gun },
  { out: 'pistol-2', src: 'pixabay/freesound_community-9mm-pistol-shot-6349.mp3', at: 0.1, length: 0.9, rate: gun, pitch: 0.95 },
  { out: 'pistol-3', src: 'pixabay/freesound_community-9mm-pistol-shot-6349.mp3', at: 0.1, length: 0.9, rate: gun, pitch: 1.05 },
  { out: 'shotgun-1', src: 'pixabay/freesound_community-shotgun-shooting-things-105837.mp3', at: 0.7, length: 1.3, rate: gun },
  { out: 'shotgun-2', src: 'pixabay/freesound_community-shotgun-shooting-things-105837.mp3', at: 3.03, length: 1.3, rate: gun },
  { out: 'rifle-1', src: 'pixabay/freesound_community-m1-garand-rifle-80192.mp3', at: 0, length: 1.5, rate: gun },
  { out: 'rifle-2', src: 'pixabay/freesound_community-m1-garand-rifle-80192.mp3', at: 0, length: 1.5, rate: gun, pitch: 0.95 },
  { out: 'guns-1', src: 'pixabay/freesound_community-ar15-real-recording-99253.mp3', at: 0.34, length: 0.35, rate: gun },
  { out: 'guns-2', src: 'pixabay/freesound_community-ar15-real-recording-99253.mp3', at: 0.34, length: 0.35, rate: gun, pitch: 0.95 },
  // A magazine changed, and a shotgun's pump worked.
  { out: 'reload-1', src: 'pixabay/dragon-studio-gun-reload-2-511308.mp3', at: 0.12, length: 1.35, rate: gun },
  { out: 'pump-1', src: 'pixabay/freesound_community-realistic-shotgun-cocking-sound-38640.mp3', at: 0.12, length: 0.65, rate: gun },
  // A rocket's burst: a US Marine Corps disposal blast, and a US government video's explosion.
  { out: 'boom-1', src: 'military/fs855893_blast_usmc_eod.mp3', at: 0, length: 1.3, rate: other },
  { out: 'boom-2', src: 'military/fs182429_explosion_usgov.mp3', at: 0, length: 1.3, rate: other },
  // A vehicle blowing up: a windswept explosion from a US government video, and a blast with debris raining down.
  { out: 'blast-1', src: 'military/fs182797_windy_explosion_usgov.mp3', at: 0.4, length: 1.95, rate: other },
  { out: 'blast-2', src: 'military/fs560510_explosion_debris_x3.mp3', at: 7.9, length: 1.95, rate: other },
  // A rocket or missile leaving its rail: an M142 HIMARS rocket (US Army), and an AGM-114 Hellfire.
  { out: 'launch-1', src: 'military/fs854476_m142_himars_launch8.mp3', at: 0, length: 1.9, rate: other },
  { out: 'launch-2', src: 'military/fs162368_agm114_hellfire_launch.mp3', at: 0, length: 1.9, rate: other },
  // The F-16's Vulcan stopping: the last of an M61A2's burst on an F-35, and its echo dying away.
  { out: 'vulcan-tail-1', src: 'military/fs611449_m61a2_f35.mp3', at: 2.8, length: 1.6, rate: other },
  // Military (specs/39-military-vehicles.md). The Humvee's machine gun: a full-power 7.62 mm
  // rifle report with its long outdoor tail, pitched down a touch; fired every 0.075 s the tails
  // run together into a roar.
  { out: 'lmg-1', src: `${guns}/Mosin Nagant/M_26P.wav`, at: 1.0, length: 0.65, rate: gun, pitch: 0.9 },
  { out: 'lmg-2', src: `${guns}/Mosin Nagant/M_21P.wav`, at: 0.95, length: 0.55, rate: gun, pitch: 0.9 },
  // The Apache's chain gun: the last round of a Marine LAV-25's 25 mm burst, with its tail.
  { out: 'chaingun-1', src: 'military/fs854186_autocannon_burst.mp3', at: 0.53, length: 0.7, rate: gun },
  // The tank's 120 mm cannon: a mixed tank shot, and a US Army cannon.
  { out: 'cannon-1', src: 'military/fs127845_tank_fire_mixed.mp3', at: 0, length: 1.6, rate: other },
  { out: 'cannon-2', src: 'military/fs187767_cannon_shot.mp3', at: 0, length: 1.6, rate: other },
  // A shell bursting: unfa's tank explosion, and a US Army artillery boom.
  { out: 'shell-boom-1', src: 'military/fs231765_tank_explosion.mp3', at: 0, length: 1.8, rate: other },
  { out: 'shell-boom-2', src: 'military/fs182822_artillery_shots.mp3', at: 7.1, length: 1.8, rate: other },
  { out: 'bat-hit-1', src: 'wood_impact/impactwood14.mp3.flac', at: 0, length: 0.5, rate: other },
  { out: 'bat-hit-2', src: 'wood_impact/impactwood11.mp3.flac', at: 0, length: 0.5, rate: other },
  { out: 'bat-hit-3', src: 'wood_impact/impactwood23.mp3.flac', at: 0, length: 0.5, rate: other },
  { out: 'thud-1', src: 'qubodupPunch/qubodupPunch01.flac', at: 0, length: 0.4, rate: other },
  { out: 'thud-2', src: 'qubodupPunch/qubodupPunch03.flac', at: 0, length: 0.4, rate: other },
  { out: 'thud-3', src: 'qubodupPunch/qubodupPunch04.flac', at: 0, length: 0.4, rate: other },
  { out: 'clank-1', src: 'metal_interactions/metal_interaction1.wav', at: 0, length: 0.5, rate: other },
  { out: 'clank-2', src: 'metal_interactions/metal_interaction2.wav', at: 0, length: 0.5, rate: other },
  { out: 'clank-3', src: 'qubodupImpact/qubodupImpactMetal.flac', at: 0, length: 0.5, rate: other },
  // Crashes: the crunch, breaking glass and falling debris.
  { out: 'crash-1', src: 'crash/fs346299_car_crash_real_ext.mp3', at: 2.4, length: 1.6, rate: other },
  { out: 'crash-2', src: 'crash/fs40158_loud_metal_crash.mp3', at: 0.45, length: 1.6, rate: other },
  { out: 'crash-3', src: 'crash/fs386798_metal_collision.mp3', at: 0, length: 1.0, rate: other },
  { out: 'crash-4', src: 'crash/fs237375_car_crash_layered.mp3', at: 0, length: 1.6, rate: other },
  { out: 'crash-5', src: 'crash/fs602896_dumpster_booms.mp3', at: 4.1, length: 1.4, rate: other },
  { out: 'glass-1', src: 'glass/fs758207_glass_panel_shatter.mp3', at: 0, length: 1.0, rate: other },
  { out: 'glass-2', src: 'glass/fs221528_glass_pane_break.mp3', at: 0.25, length: 0.8, rate: other },
  { out: 'debris-1', src: 'debris/fs703248_debris_fall_crash.mp3', at: 0, length: 1.6, rate: other },
  { out: 'debris-2', src: 'debris/fs587443_scrap_metal_dropping.mp3', at: 0, length: 1.3, rate: other },
  { out: 'bell-1', src: 'bicycle/bsb0275_bell_bike_2.wav', at: 0, length: 0.9, rate: other },
  { out: 'bell-2', src: 'bicycle/bsb1102_bell_bike_5.wav', at: 0, length: 1.2, rate: other },
  // Airplane engines, cut into seamless loops.
  { out: 'loop-piston', src: 'cessna/fs737571_cessna172s_cruise_loop.mp3', at: 0.03, length: 3.65, rate: other, loop: true },
  // The piston airplanes at low throttle (specs/10-sound.md#your-vehicle): Cheeseheadburger's
  // Cessna taxiing with its prop wash, at about 900 RPM (its steadiest stretch, where it best
  // meets itself), and Fight2FlyPhoto's Focke-Wulf 190 taxiing, its BMW radial the Beaver's.
  { out: 'loop-piston-taxi', src: 'cessna/fs141522_cessna_taxi_prop_wash.mp3', at: 46, length: 3.066, rate: other, loop: true },
  { out: 'loop-radial', src: 'cessna/fs143556_fw190_taxiing.mp3', at: 10, length: 3.391, rate: other, loop: true },
  // Daveshu88's Cessna 414 cabin in flight, its twin engines droning at 117 Hz: 3.885 s from
  // 13 s in, where it meets itself best.
  { out: 'loop-cabin', src: 'cessna/fs325845_cessna414_cabin_in_flight.mp3', at: 13, length: 3.885, rate: other, loop: true },
  // Cheeseheadburger's Cessna starting (the starter cranking, the engine catching and settling
  // to idle) and shut down from idle, the propeller winding to a stop.
  { out: 'prop-start-1', src: 'cessna/fs141519_cessna_start_stop.mp3', at: 0.3, length: 4.5, rate: other },
  { out: 'prop-stop-1', src: 'cessna/fs141519_cessna_start_stop.mp3', at: 24.6, length: 4.5, rate: other },
  { out: 'loop-turboprop', src: 'turboprop/fs476932_dash8q400_exterior_takeoff.mp3', at: 180, length: 3.2, rate: other, loop: true },
  { out: 'loop-jet', src: 'jet/fs205581_jet_turbine_test.mp3', at: 13.5, length: 3, rate: other, loop: true },
  // A Bell 206 JetRanger running at full rotor speed: the MD 500's Allison 250 turbine family.
  // 3.81 s is 50 passes of its two blades (13.1 Hz), so the loop's rhythm meets itself.
  { out: 'loop-heli', src: 'helicopter/fs425480_bell206_turbine_full_power.mp3', at: 380, length: 3.81, rate: other, loop: true },
  // The Apache: a UH-1 Huey hovering overhead, its two blades slapping at 10.64 Hz; 1.974 s is
  // 21 slaps, so the beat meets itself.
  { out: 'loop-rotor', src: 'helicopter/fs156906_uh1_huey_flyby_landing.mp3', at: 76, length: 1.974, rate: other, loop: true },
  // The F-16's Vulcan firing: the steady middle of an M61A2's 6,000-rounds-a-minute burst.
  { out: 'loop-vulcan', src: 'military/fs611449_m61a2_f35.mp3', at: 0.9, length: 1.6, rate: gun, loop: true },
  // A dually pickup's V8 diesel idling at 640 RPM, the Humvee's 6.5 L V8 diesel: 1.876 s is
  // ten turns of its 187.6 ms cycle, so its clatter meets itself.
  { out: 'loop-diesel', src: 'military/fs565598_dually_diesel_idle.mp3', at: 20, length: 1.876, rate: other, loop: true },
  // A big-cammed V8 (a Dodge Charger's, karlosdearma on Pixabay) loping at a 720 RPM idle, the
  // speedboat's at idle: 2.0 s is twelve turns of its 166.7 ms cycle.
  { out: 'loop-v8-idle', src: 'v8/karlosdearma-motor-v8-dodge-charger-243223.mp3', at: 6.5, length: 2.0, rate: other, loop: true },
  // The dirt bike running steadily, firing about 63 times a second.
  { out: 'loop-dirt-bike', src: 'pixabay/orationstudios-engine-start-rev-run-and-stop-127918.mp3', at: 17.0, length: 3.0, rate: other, loop: true },
  // An M1 Abrams idling, from a US Army video: the gas turbine's whine.
  { out: 'loop-turbine', src: 'military/fs169743_m1_abrams_engine_and_shot.mp3', at: 0.05, length: 1.8, rate: other, loop: true },
  // Townspeople: hit, and startled by a vehicle.
  { out: 'hurt-low-1', src: 'human-voice/fs-719053-oof-original.mp3', at: 0, length: 0.4, rate: other },
  { out: 'hurt-low-2', src: 'human-voice/oga-arcadeparty-male/humanYell4.wav', at: 0, length: 0.5, rate: other },
  { out: 'hurt-low-3', src: 'human-voice/bsb-2361-man-cry-of-pain.wav', at: 0, length: 0.6, rate: other },
  { out: 'hurt-high-1', src: 'human-voice/oga-cicifyre-female/type2-damaged1.wav', at: 0, length: 0.5, rate: other },
  { out: 'hurt-high-2', src: 'human-voice/oga-cicifyre-female/type3-damaged1.wav', at: 0, length: 0.45, rate: other },
  { out: 'hurt-high-3', src: 'human-voice/oga-cicifyre-female/type3-damaged2.wav', at: 0, length: 0.4, rate: other },
  { out: 'startled-low-1', src: 'human-voice/oga-arcadeparty-male/humanYell1.wav', at: 0, length: 0.45, rate: other },
  { out: 'startled-low-2', src: 'human-voice/oga-arcadeparty-male/humanYell5.wav', at: 0, length: 0.45, rate: other },
  { out: 'startled-low-3', src: 'human-voice/oga-arcadeparty-male/humanYell3.wav', at: 0, length: 0.3, rate: other },
  { out: 'startled-high-1', src: 'human-voice/bsb-3534-female-surprise-exclamation.wav', at: 0.7, length: 0.9, rate: other },
  { out: 'startled-high-2', src: 'human-voice/bsb-3534-female-surprise-exclamation.wav', at: 0, length: 0.4, rate: other },
  { out: 'startled-high-3', src: 'human-voice/oga-cicifyre-female/type1-damaged1.wav', at: 0, length: 0.3, rate: other },
  // Dogs.
  { out: 'bark-1', src: 'dog/bsb-0916-big-dog-barking.wav', at: 3.75, length: 0.75, rate: other },
  { out: 'bark-2', src: 'dog/bsb-0916-big-dog-barking.wav', at: 15.6, length: 0.75, rate: other },
  { out: 'bark-3', src: 'dog/bsb-2954-sled-dog-2.wav', at: 0, length: 0.65, rate: other },
  { out: 'bark-4', src: 'dog/fs-277058-single-dog-bark.mp3', at: 0, length: 0.39, rate: other },
  { out: 'yelp-1', src: 'dog/fs-827539-dog-long-greeting-yelp.mp3', at: 0.5, length: 0.6, rate: other },
  { out: 'yelp-2', src: 'dog/fs-827539-dog-long-greeting-yelp.mp3', at: 1.85, length: 0.35, rate: other },
  // Wild animals.
  { out: 'deer-1', src: 'deer/fs-351113-deer-meewing-01.mp3', at: 4.45, length: 0.7, rate: other },
  { out: 'deer-2', src: 'deer/fs-351113-deer-meewing-01.mp3', at: 10.9, length: 0.55, rate: other },
  { out: 'deer-3', src: 'deer/fs-351113-deer-meewing-01.mp3', at: 1.7, length: 0.4, rate: other },
  { out: 'deer-4', src: 'deer/fs-351113-deer-meewing-01.mp3', at: 7.55, length: 0.5, rate: other },
  { out: 'coyote-1', src: 'coyote/nri-CoyotesChaseGRSA.mp3', at: 3.0, length: 0.95, rate: other },
  { out: 'coyote-2', src: 'coyote/nri-CoyotesChaseGRSA.mp3', at: 0.85, length: 1.0, rate: other },
  { out: 'howl-1', src: 'coyote/fs-256533-coyote-barks-and-howls.mp3', at: 12.8, length: 1.9, rate: other },
  { out: 'howl-2', src: 'coyote/fs-256533-coyote-barks-and-howls.mp3', at: 16.6, length: 1.9, rate: other },
  { out: 'howl-3', src: 'coyote/nri-CoyotesChaseGRSA.mp3', at: 4.15, length: 1.5, rate: other },
  { out: 'lion-1', src: 'cougar/fs-263115-tiger-roar.mp3', at: 0, length: 1.4, rate: other },
  { out: 'lion-2', src: 'cougar/bsb-1881-cat-roar-1.wav', at: 0, length: 1.2, rate: other, pitch: 0.7 },
  { out: 'lion-3', src: 'cougar/bsb-1882-cat-roar-2.wav', at: 0, length: 1.2, rate: other, pitch: 0.7 },
  // Monsters.
  { out: 'zombie-1', src: 'zombie/oga-artisticdude/zombie-16.wav', at: 0, length: 1.45, rate: other },
  { out: 'zombie-2', src: 'zombie/oga-artisticdude/zombie-17.wav', at: 0, length: 1.6, rate: other },
  { out: 'zombie-3', src: 'zombie/oga-artisticdude/zombie-21.wav', at: 0, length: 1.1, rate: other },
  { out: 'zombie-4', src: 'zombie/oga-emopreben/ZombieMoans - Track 5 - ZombieMoan1.wav', at: 0, length: 1.6, rate: other },
  { out: 'zombie-5', src: 'zombie/oga-emopreben/ZombieMoans - Track 7 - ZombieMoan3.wav', at: 0, length: 1.5, rate: other },
  { out: 'brute-1', src: 'monster-roar/oga-trazzz123-monster_roar.wav', at: 0, length: 1.8, rate: other },
  { out: 'brute-2', src: 'monster-roar/oga-trazzz123-monster_roar.wav', at: 2.6, length: 1.8, rate: other },
  { out: 'brute-3', src: 'monster-roar/fs-132874-monster-short-roar.mp3', at: 0, length: 1.0, rate: other },
  { out: 'slime-1', src: 'slime/fs-751338-slime-attack-1.mp3', at: 0, length: 0.44, rate: other },
  { out: 'slime-2', src: 'slime/fs-751341-slime-jump-1.mp3', at: 0, length: 0.44, rate: other },
  { out: 'slime-3', src: 'slime/oga-ezduzziteh/oga-ezduzziteh-squish_01_0.mp3', at: 0, length: 0.45, rate: other },
  { out: 'slime-4', src: 'slime/oga-ezduzziteh/oga-ezduzziteh-squish_03.mp3', at: 0, length: 0.46, rate: other },
  // Mesozoic Mountain's dinosaurs: three of the T. rex's roars out of a run of fifteen, its
  // prowling growl, the plant eaters' long low call, raptors' snarl and screech, and a
  // pteranodon's two high cries.
  { out: 'dino-roar-1', src: 'dino/febixaj5-edited-dinosaur-roars-15-566149.mp3', at: 0, length: 2.6, rate: other },
  { out: 'dino-roar-2', src: 'dino/febixaj5-edited-dinosaur-roars-15-566149.mp3', at: 45.8, length: 2.6, rate: other },
  { out: 'dino-roar-3', src: 'dino/febixaj5-edited-dinosaur-roars-15-566149.mp3', at: 11.6, length: 2.6, rate: other },
  { out: 'dino-growl-1', src: 'dino/dragon-studio-dinosaur-growl-487679.mp3', at: 0, length: 2.7, rate: other },
  { out: 'dino-bellow-1', src: 'dino/freesound_community-dinosaur-1-86566.mp3', at: 0, length: 3.2, rate: other },
  { out: 'dino-snarl-1', src: 'dino/freesound_community-dinosaur-2-86565.mp3', at: 0.15, length: 1.7, rate: other },
  { out: 'dino-screech-1', src: 'dino/gsmsea-dinosaur-roar-or-scream-2-431297.mp3', at: 0, length: 2.2, rate: other },
  { out: 'dino-shriek-1', src: 'dino/freesound_community-dinosaur-99810.mp3', at: 0.4, length: 1.35, rate: other },
  { out: 'dino-shriek-2', src: 'dino/freesound_community-dinosaur-99810.mp3', at: 1.9, length: 0.95, rate: other },
  // The parasaurs' trumpeting call through their crests: slugzilla's grazer call (Freesound
  // 157818, CC0, the HQ preview), its fourth and shortest call.
  { out: 'dino-honk-1', src: 'dino/fs157818_grazer_call.mp3', at: 9.85, length: 1.95, rate: other },
  // The T. rex's footfalls: the two stomps in dragon-studio's colossal footsteps, driven hard so
  // they stay loud and carry on small speakers.
  { out: 'dino-step-1', src: 'dino/dragon-studio-colossal-footsteps-467495.mp3', at: 0, length: 1.05, rate: other, drive: 2 },
  { out: 'dino-step-2', src: 'dino/dragon-studio-colossal-footsteps-467495.mp3', at: 1.1, length: 1.2, rate: other, drive: 2 },
  // The island storm's thunder (specs/45-mesozoic-mountain.md#thunder), by how far off the strike:
  // a big close clap (u_q2hb2391vb) and a crack out of soundreality's thunder in rain; a
  // middling strike (universfield) and another of soundreality's, its rain hiss taken down; and
  // three of dragon-studio's long, dry, distant rolls.
  { out: 'thunder-near-1', src: 'storm/u_q2hb2391vb-thunder-clap-521194.mp3', at: 0.3, length: 6.4, rate: other },
  { out: 'thunder-near-2', src: 'storm/soundreality-thunder-sound-375727.mp3', at: 10.3, length: 4.6, rate: other, lowpass: 5000 },
  { out: 'thunder-mid-1', src: 'storm/universfield-thunder-strike-124463.mp3', at: 0.1, length: 7, rate: other },
  { out: 'thunder-mid-2', src: 'storm/soundreality-thunder-sound-375727.mp3', at: 34.3, length: 6, rate: other, lowpass: 2500 },
  { out: 'thunder-far-1', src: 'storm/dragon-studio-dry-thunder-364468.mp3', at: 1.5, length: 6.5, rate: other },
  { out: 'thunder-far-2', src: 'storm/dragon-studio-dry-thunder-364468.mp3', at: 35.5, length: 6.5, rate: other },
  { out: 'thunder-far-3', src: 'storm/dragon-studio-dry-thunder-364468.mp3', at: 121.5, length: 6.5, rate: other },
  // Ambience on foot (specs/10-sound.md#ambience), each a steady stretch looped: birds in spring
  // (BurghRecords), crickets off a back porch (hdfreema), distant late-night traffic in a city
  // (janbezouska), and ocean waves (Noted451).
  { out: 'loop-amb-birds', src: 'ambience/fs463903_birds_in_spring.mp3', at: 68, length: 12, rate: other, loop: true },
  { out: 'loop-amb-crickets', src: 'ambience/fs333221_night_crickets_back_porch.mp3', at: 181, length: 6, rate: other, loop: true },
  { out: 'loop-amb-town', src: 'ambience/fs330427_la_late_night_distant_traffic.mp3', at: 113, length: 10, rate: other, loop: true },
  { out: 'loop-amb-surf', src: 'ambience/fs531015_ocean_waves.mp3', at: 39, length: 12, rate: other, loop: true },
  // The water (specs/10-sound.md#ambience, specs/20-water.md): splashing in (qubodup's splash,
  // and two takes of Nox_Sound's jump into water), swim strokes from a length of a pool
  // (tbsounddesigns), and under water, Fission9's underwater ambience, looped.
  { out: 'splash-1', src: 'water/fs212143_splash_by_blaukreuz.mp3', at: 0, length: 1.5, rate: other },
  { out: 'splash-2', src: 'water/fs585744_foley_natural_water_jump.mp3', at: 0.15, length: 1.5, rate: other },
  { out: 'splash-3', src: 'water/fs585744_foley_natural_water_jump.mp3', at: 9.9, length: 1.6, rate: other },
  ...[3.472, 4.36, 7.283, 14.811].map((t, i) => ({ out: `stroke-${i + 1}`, src: 'water/fs530158_pool_swimming_r_l.mp3', at: t - 0.03, length: 0.5, rate: other })),
  { out: 'loop-amb-underwater', src: 'water/fs504641_underwater_ambience.mp3', at: 32, length: 8, rate: other, loop: true },
  // Getting in and out of a car (specs/10-sound.md#your-vehicle): its door's handle (RutgerMuller)
  // and slam (monotraum, ninebilly), the engine cranking and catching (RutgerMuller, snakebarney),
  // and switched off (Caitlin_100).
  { out: 'door-open-1', src: 'car/fs50697_car_door_handle.mp3', at: 0, length: 0.6, rate: other },
  { out: 'door-close-1', src: 'car/fs208695_car_door_close.mp3', at: 0, length: 0.45, rate: other },
  { out: 'door-close-2', src: 'car/fs173009_car_door_close.mp3', at: 0.3, length: 0.45, rate: other },
  { out: 'engine-start-1', src: 'car/fs50898_car_ignition_engine_starting.mp3', at: 0, length: 1.6, rate: other },
  { out: 'engine-start-2', src: 'car/fs138099_car_start.mp3', at: 0.3, length: 1.6, rate: other },
  { out: 'engine-off-1', src: 'car/fs384412_turning_off_engine.mp3', at: 0, length: 1.1, rate: other },
  // A dirt bike (Pixabay, orationstudios): kicked into life, and winding down.
  { out: 'bike-start-1', src: 'pixabay/orationstudios-engine-start-rev-run-and-stop-127918.mp3', at: 0.5, length: 1.95, rate: other },
  { out: 'bike-stop-1', src: 'pixabay/orationstudios-engine-start-rev-run-and-stop-127918.mp3', at: 61.0, length: 1.95, rate: other },
  // A vehicle burning (florianreichelt's car on fire), looped, played where the nearest fire is.
  { out: 'loop-fire', src: 'fire/fs563765_fire_auto_car_on_fire.mp3', at: 11, length: 6, rate: other, loop: true },
  // Bullets striking (specs/10-sound.md#impacts): ricochets (aust_paul, cedarstudios), and a body
  // landing hard (leonelmail).
  { out: 'ricochet-1', src: 'impact/fs30932_bullet_ricochet.mp3', at: 0, length: 0.42, rate: other },
  { out: 'ricochet-2', src: 'impact/fs30932_bullet_ricochet.mp3', at: 0.96, length: 0.42, rate: other },
  { out: 'ricochet-3', src: 'impact/fs30932_bullet_ricochet.mp3', at: 1.6, length: 0.42, rate: other },
  { out: 'ricochet-4', src: 'impact/fs148840_ricochet.mp3', at: 0, length: 0.38, rate: other },
  { out: 'ricochet-5', src: 'impact/fs148827_22_ricochet.mp3', at: 1.83, length: 0.42, rate: other },
  { out: 'ricochet-6', src: 'impact/fs148827_22_ricochet.mp3', at: 3.92, length: 0.42, rate: other },
  { out: 'land-1', src: 'impact/fs504626_body_fall_v_hvy_dirt.mp3', at: 0.38, length: 0.6, rate: other },
  // Footsteps, from Pixabay (chosen by ear): running on a hard floor for pavement, and walking
  // on gravel for dirt, grass and sand (its six strongest crunches); each cut before the next lands.
  ...[0.1, 0.663, 1.512, 1.816, 2.415, 2.729].map((t, i) => ({ out: `step-hard-${i + 1}`, src: 'pixabay/thumblegray-running-on-the-floor-359909.mp3', at: t - 0.03, length: 0.26, rate: other })),
  ...[5.52, 7.66, 8.24, 9.44, 10.84, 15.02].map((t, i) => ({ out: `step-soft-${i + 1}`, src: 'pixabay/blendertimer-person-walking-on-gravel-loop-528372.mp3', at: t - 0.03, length: 0.35, rate: other })),
  // A horse: single hoofbeats for a walk or trot, the cleanest of a trot on a rural road (Oscar
  // de Ávila) and of a clip-clop downhill (swiftoid), all CC0 (the gallop's own beats carried its
  // breathing with them); and from Pixabay
  // (chosen by ear) whole gallop strides (three beats, near together) for a gallop.
  ...[38.09, 47.02, 49.9, 51.04].map((t, i) => ({ out: `hoof-${i + 1}`, src: 'horse/fs139325_trotting_horse_rural_road.mp3', at: t - 0.02, length: 0.15, rate: other })),
  ...[6.5, 9.89].map((t, i) => ({ out: `hoof-${i + 5}`, src: 'horse/fs182504_horse_clip_clopping_downhill.mp3', at: t - 0.02, length: 0.15, rate: other })),
  ...[4.939, 5.742, 6.55, 7.368].map((t, i) => ({ out: `gallop-${i + 1}`, src: 'pixabay/tanweraman-horse-running-hq-247600.mp3', at: t - 0.03, length: 0.75, rate: other })),
  // Now and then while you ride, the horse whinnies (foxen10, shadoWisp) or snorts (bruno.auzet,
  // o_ciz), all CC0.
  { out: 'whinny-1', src: 'horse/fs149024_horse_whinny.mp3', at: 3.55, length: 1.95, rate: other },
  { out: 'whinny-2', src: 'horse/fs269571_horse_neigh_shortened.mp3', at: 0, length: 1.45, rate: other },
  { out: 'snort-1', src: 'horse/fs538697_horse_snort.mp3', at: 0.15, length: 0.6, rate: other },
  { out: 'snort-2', src: 'horse/fs538697_horse_snort.mp3', at: 5.1, length: 0.55, rate: other },
  { out: 'snort-3', src: 'horse/fs538697_horse_snort.mp3', at: 7.8, length: 0.7, rate: other },
  { out: 'snort-4', src: 'horse/fs475483_horse_snort_3.mp3', at: 0, length: 0.45, rate: other },
  // Winter (specs/48-seasons.md#sound), all CC0 from Freesound, loaded only in winter. Footsteps:
  // in powder, xkeril's clean walk on snow; on packed snow, mshahen's hard crunchy snow; on ice,
  // Oscar de Ávila's steps on the ice; in snowshoes, bruno.auzet's. Each its strongest separate
  // steps, cut before the next lands.
  // Walking in powder, running in snow and on packed snow: Pixabay recordings the user picked by ear
  // (dragon-studio's footsteps in the snow and fast footsteps on snow, audiopapkin's running on snow).
  ...[3.75, 5.53, 6.09, 8.4, 9.2, 9.99].map((t, i) => ({ out: `step-snow-${i + 1}`, src: 'pixabay/dragon-studio-footsteps-in-the-snow-499652.mp3', at: t - 0.03, length: 0.4, rate: other })),
  ...[2.13, 4.79, 5.16, 11.94, 12.33, 16.5].map((t, i) => ({ out: `step-snow-run-${i + 1}`, src: 'pixabay/audiopapkin-running-on-snow-295851.mp3', at: t - 0.03, length: 0.32, rate: other })),
  ...[1.59, 2.58, 3.59, 4.58, 5.58, 7.59].map((t, i) => ({ out: `step-packed-${i + 1}`, src: 'pixabay/dragon-studio-fast-footsteps-on-snow-335509.mp3', at: t - 0.03, length: 0.35, rate: other })),
  ...[5.98, 7.77, 8.67, 17.83].map((t, i) => ({ out: `step-ice-${i + 1}`, src: 'pixabay/irhouen-ice-and-mud-619090.mp3', at: t - 0.03, length: 0.3, rate: other })),
  ...[0.16, 1.56, 19.0, 42.68].map((t, i) => ({ out: `snowshoe-${i + 1}`, src: 'winter/fs558554_snowshoes_steps.mp3', at: t - 0.03, length: 0.45, rate: other })),
  // Skis: three carved turns from Lydmakeren's point-of-view run down a groomed slope, and its
  // steady running between turns, looped.
  ...[109.9, 122.0, 185.6].map((t, i) => ({ out: `ski-turn-${i + 1}`, src: 'winter/fs567839_alpine_ski_pov.mp3', at: t, length: 1.2, rate: other })),
  { out: 'loop-ski-glide', src: 'winter/fs567839_alpine_ski_pov.mp3', at: 165.2, length: 3, rate: other, loop: true },
  // Skates: Rehanjo's strides (pushes), a skid from splodge123's solo skating and one of TRP's ice
  // scrapes (stops), and a long edge of splodge123's, looped (gliding).
  ...[0.05, 1.55, 3.2, 4.7].map((t, i) => ({ out: `skate-push-${i + 1}`, src: 'winter/fs593623_skates_on_ice.mp3', at: t, length: 0.6, rate: other })),
  { out: 'skate-stop-1', src: 'winter/fs249833_skate_fx.mp3', at: 30.15, length: 1.0, rate: other },
  { out: 'skate-stop-2', src: 'winter/fs570990_ice_scrapes_skating_foley.mp3', at: 1.45, length: 1.0, rate: other },
  { out: 'loop-skate-glide', src: 'pixabay/vadim_makes_sound-ice-skating-on-frozen-lake-loop-632005.mp3', at: 4.6, length: 3.0, rate: other, loop: true },
  // Thin ice breaking (timbreknight, ecfike, j_p_higgins), and a frozen lake's low booms as it
  // freezes (toban), the warning under your weight.
  // Ice cracking and shattering, and steps on an icy crust (Pixabay: mollyroselee, dragon-studio, irhouen).
  { out: 'ice-crack-1', src: 'pixabay/mollyroselee-sound-of-ice-cracking-426894.mp3', at: 0, length: 1.5, rate: other },
  { out: 'ice-crack-2', src: 'pixabay/mollyroselee-sound-of-ice-cracking-426894.mp3', at: 1.9, length: 1.3, rate: other },
  { out: 'ice-crack-3', src: 'pixabay/mollyroselee-sound-of-ice-cracking-426894.mp3', at: 3.2, length: 1.5, rate: other },
  { out: 'ice-break-1', src: 'pixabay/dragon-studio-shattering-ice-454251.mp3', at: 0, length: 1.95, rate: other },
  ...[25.94, 85.35, 118.85].map((t, i) => ({ out: `ice-creak-${i + 1}`, src: 'winter/fs613571_frozen_lake_freezing_again.mp3', at: t - 0.03, length: 1.9, rate: other })),
  // The plow: a heavy metal object hitting the ground (Tim_Verberne) for the blade on a curb, and
  // a grader scraping snow off a street (SoundsLikeYukon), at its nearest, looped.
  ...[3.38, 6.14].map((t, i) => ({ out: `plow-clunk-${i + 1}`, src: 'winter/fs537752_metal_object_dropping.mp3', at: t, length: 0.8, rate: other })),
  { out: 'loop-plow-scrape', src: 'pixabay/freesound_community-snowplow-56786.mp3', at: 70, length: 3, rate: other, loop: true },
  // Rolling on packed snow: a small wagon pulled along a snowy trail (SoundsLikeYukon), looped.
  // A car on frosted snow (Robinhood76, CC BY-NC 4.0): its crunchiest stretch, least engine.
  { out: 'loop-tires-snow', src: 'winter/fs245080_car_driving_frosted_snow.mp3', at: 4.2, length: 3, rate: other, loop: true },
  // The carolers' songs, played through: easing in and out over `fade` s.
  { out: 'song-carol-1', src: 'winter/fs835761_we_wish_you_a_merry_christmas.mp3', at: 0, length: 27.7, rate: other, fade: 1 },
  { out: 'song-carol-2', src: 'winter/fs32366_salvation_army_carol.mp3', at: 19.5, length: 37, rate: other, fade: 1.5 },
  // Sleigh bells: Zott820's shakes (the reindeer starting and stopping), and RedHatCreator's at
  // 120 bpm, looped over six beats (running).
  // Low jingle bells (Pixabay, irhouen): shaken, and jingling as the reindeer trot.
  ...[0.19, 2.76, 5.07].map((t, i) => ({ out: `bells-shake-${i + 1}`, src: 'pixabay/irhouen-low-jingle-bells-189728.mp3', at: t - 0.03, length: 1.4, rate: other })),
  { out: 'loop-bells-trot', src: 'pixabay/irhouen-low-jingle-bells-189728.mp3', at: 20, length: 3, rate: other, loop: true },
  // The reindeer (Pixabay): dragon-studio's deer snort, at three pitches, and freesound_community's deer mewing.
  ...[1, 0.92, 1.08].map((pitch, i) => ({ out: `reindeer-${i + 1}`, src: 'pixabay/dragon-studio-deer-snort-472365.mp3', at: 0.3, length: 0.9, rate: other, pitch })),
  ...[2.91, 5.33, 7.59, 9.37].map((t, i) => ({ out: `reindeer-${i + 4}`, src: 'pixabay/freesound_community-deer-meewing-01-31634.mp3', at: t - 0.03, length: 0.9, rate: other })),
  { out: 'loop-bells-run', src: 'winter/fs565416_sleighbells_120bpm.mp3', at: 5, length: 3, rate: other, loop: true },
  // Santa's "ho ho ho" (Cloud-10, metaepitome, sovy), each without its "Merry Christmas".
  { out: 'santa-laugh-1', src: 'winter/fs536245_ho_ho_ho_merry_christmas.mp3', at: 1.2, length: 1.75, rate: other },
  { out: 'santa-laugh-2', src: 'winter/fs331333_santa_ho_ho_ho.mp3', at: 2.0, length: 1.95, rate: other },
  { out: 'santa-laugh-3', src: 'winter/fs172302_ho_ho_hooo.mp3', at: 0.05, length: 1.3, rate: other },
  // Presents: Nakhas's tiny whooshes (dropped) and Elements-Library's hard impacts on snow (landing).
  ...[0.1, 1.1, 2.1].map((t, i) => ({ out: `present-drop-${i + 1}`, src: 'winter/fs569258_whoosh_tiny.mp3', at: t, length: 0.5, rate: other })),
  ...[3.42, 10.3, 17.95, 19.66].map((t, i) => ({ out: `present-land-${i + 1}`, src: 'winter/fs683789_hard_impact_on_snow.mp3', at: t, length: 0.4, rate: other })),
  // Around the trees: a small crowd cheering (Nox_Sound) when one lights, and an outdoor
  // festival crowd's calm murmur (kyles), looped.
  { out: 'crowd-cheer-1', src: 'winter/fs752709_crowd_small_applause_cheer.mp3', at: 0, length: 1.95, rate: other },
  { out: 'loop-amb-crowd-murmur', src: 'winter/fs405308_outdoor_festival_crowd.mp3', at: 1, length: 10, rate: other, loop: true },
  // Autumn (specs/52-autumn.md#sound), picked by ear by the user; loaded only in autumn. Footsteps
  // in leaves: the strongest separate crunches of freesound_community's leaves (Pixabay) and
  // Diim_1's shuffling autumn leaves (CC0), and running strides through leaves (Pixabay).
  ...[
    [0.4, 0.4],
    [0.98, 0.4],
    [1.75, 0.4],
    [2.42, 0.33],
    [3.03, 0.4],
  ].map(([t, length], i) => ({ out: `step-leaves-${i + 1}`, src: 'pixabay/freesound_community-leaves-14478.mp3', at: t - 0.03, length, rate: other })),
  { out: 'step-leaves-6', src: 'autumn/fs867127_shuffling_autumn_leaves.mp3', at: 0, length: 0.4, rate: other },
  ...[0.67, 1.4, 2.17, 2.92].map((t, i) => ({ out: `step-leaves-run-${i + 1}`, src: 'pixabay/freesound_community-walking-through-leaves-44621.mp3', at: t - 0.03, length: 0.4, rate: other })),
  // Bursting a leaf pile (j1987, CC0), the whole hit.
  { out: 'leaf-pile-1', src: 'autumn/fs106130_leafpilehit.mp3', at: 0.1, length: 1.1, rate: other },
  // dragon-studio's wind blowing (Pixabay), looped, for autumn's wind and Diablo gusts.
  { out: 'loop-amb-wind-autumn', src: 'pixabay/dragon-studio-wind-blowing-sfx-01-423673.mp3', at: 2.5, length: 12, rate: other, loop: true },
  // Crows' caws from the trees by day (Pixabay), and an owl's hoots in the woods at night (lazychillzone, Pixabay).
  ...[0.7, 1.35, 2.0, 2.75].map((t, i) => ({ out: `crow-${i + 1}`, src: 'pixabay/u_a4gfvwagf1-crow-sound-effect-hd-336784.mp3', at: t - 0.03, length: 0.6, rate: other })),
  { out: 'owl-1', src: 'pixabay/lazychillzone-owl-hooting-223549.mp3', at: 0.1, length: 3.4, rate: other },
  // A mountain bike, in every season: L.Finck's bike rolling (CC0) layered with
  // freesound_community's bicycle moving forward (Pixabay), looped; a wheel spinning freely, its
  // pawls ticking about 58 times a second (Pixabay), looped; and Garuda1982's braking on a dirt
  // road (CC0), three skids.
  { out: 'loop-mtb-roll', src: 'autumn/fs636542_bike_02.mp3', at: 5, length: 5, rate: other, loop: true, layer: { src: 'pixabay/freesound_community-bicycle-forward-movement-31186.mp3', at: 10 } },
  { out: 'loop-mtb-freewheel', src: 'pixabay/freesound_community-bicycle-wheel-spinning-49716.mp3', at: 8, length: 3, rate: other, loop: true },
  ...[
    [3.8, 1.2],
    [5.0, 1.1],
    [11.75, 1.75],
  ].map(([at, length], i) => ({ out: `mtb-skid-${i + 1}`, src: 'autumn/fs524276_bicycle_braking_on_dirt.mp3', at, length, rate: other })),
  // Halloween (Pixabay unless noted), loaded the first time a Halloween scene is near: a knock
  // (universfield), a two-tone doorbell, the haunted house's creaking door (universfield), a house
  // door opening (dragon-studio), children calling "trick or treat!" (made by the user with
  // ElevenLabs), kids giggling (virtual_vibes), a witch's laugh (universfield), a ghostly wail and
  // its echoes (jusatti890), and the Haunted Organ's last chord (Soughtaftersounds, CC BY 3.0).
  { out: 'knock-1', src: 'pixabay/universfield-intense-door-knocking-637240.mp3', at: 0, length: 1.9, rate: other },
  { out: 'doorbell-1', src: 'pixabay/u_rbsjsi42wd-doorbell-223669.mp3', at: 0, length: 3, rate: other },
  { out: 'door-creak-1', src: 'pixabay/universfield-creaking-door-03-487855.mp3', at: 0, length: 1.5, rate: other },
  { out: 'house-door-open-1', src: 'pixabay/dragon-studio-opening-door-450444.mp3', at: 0, length: 1.6, rate: other },
  { out: 'trick-or-treat-1', src: 'autumn/elevenlabs-trick-or-treat.wav', at: 0, length: 1.2, rate: other },
  ...[
    [0.98, 0.95],
    [1.98, 0.95],
    [3.02, 1.4],
    [4.88, 0.6],
  ].map(([at, length], i) => ({ out: `kids-laugh-${i + 1}`, src: 'pixabay/virtual_vibes-children-giggling-kids-laughing-hd-378111.mp3', at, length, rate: other })),
  { out: 'witch-laugh-1', src: 'pixabay/universfield-evil-witch-laugh-140135.mp3', at: 0, length: 2.5, rate: other },
  { out: 'ghost-scream-1', src: 'pixabay/jusatti890-scream-horror-sfx-490916.mp3', at: 2.2, length: 4.8, rate: other },
  { out: 'organ-short-1', src: 'autumn/fs145421_haunted_organ_1.mp3', at: 6.4, length: 1.95, rate: other },
  // A pumpkin smashing: universfield's slime impact (Pixabay), which also joins the slime set.
  { out: 'smash-1', src: 'pixabay/universfield-slime-impact-352473.mp3', at: 0, length: 1.25, rate: other },
  { out: 'slime-5', src: 'pixabay/universfield-slime-impact-352473.mp3', at: 0, length: 1.25, rate: other },
  // Kids playing at a school (rui_aires, CC0), looped, around the trick-or-treaters; and the
  // opening of Bach's Toccata and Fugue in D minor (gregorquendel, Pixabay) in the haunted
  // house, from its first note, easing out after its second phrase.
  { out: 'loop-amb-kids-playing', src: 'autumn/fs417551_kids_playing_school.mp3', at: 40, length: 12, rate: other, loop: true },
  { out: 'song-organ-1', src: 'pixabay/gregorquendel-bach-toccata-and-fugue-in-d-minor-bwv-565-250589.mp3', at: 0.9, length: 15, rate: other, fade: 1.2, fadeIn: 0.005 },
  // A call on the radio (specs/10-sound.md#the-radio): a stretch of chatter (pushkin, CC0) or a
  // weather radio (cs2975871, CC BY-NC 4.0), squeezed through a walkie-talkie's band over FM
  // static (Pixabay), which also makes the squelch as the key goes down and up.
  ...[
    ['radio/fs100416_radio_chatter.mp3', 0.6, 2.2, 0.4],
    ['radio/fs100416_radio_chatter.mp3', 3.0, 2.3, 2.0],
    ['radio/fs100416_radio_chatter.mp3', 5.6, 2.1, 3.6],
    ['radio/fs514187_weather_radio.mp3', 10.9, 2.3, 1.2],
    ['radio/fs514187_weather_radio.mp3', 17.0, 2.2, 2.8],
  ].map(([src, at, length, hiss], i) => ({ out: `radio-${i + 1}`, src, at, length, rate: other, radio: { src: 'pixabay/freesound_community-fm-radio-static-82334.mp3', at: hiss } })),
];

/**
 * Cuts a sound from just before its onset, fades it in and out, and levels its peak to -1 dBFS.
 * With `drive`, it's saturated (tanh) that hard first: louder for its peak, and fuller.
 */
export function cut(x, rate, at, length, fade, drive, easeIn) {
  const from = Math.min(x.length - 1, Math.round(at * rate));
  const window = x.subarray(from, Math.min(x.length, from + rate));
  const peak = window.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  if (peak === 0) throw new Error('silent source');
  const onset = from + window.findIndex((v) => Math.abs(v) > 0.08 * peak);
  const start = Math.max(0, onset - Math.round(0.002 * rate));
  const out = x.slice(start, Math.min(x.length, start + Math.round(length * rate)));
  // A song eases in and out over `fade` s (in over `easeIn`, if given); a one-shot fades over its last 40%.
  const fadeIn = Math.round((easeIn ?? fade ?? 0.001) * rate);
  const fadeOut = Math.round(fade ? fade * rate : out.length * 0.4);
  for (let i = 0; i < out.length; i++) {
    if (i < fadeIn) out[i] *= i / fadeIn;
    const left = out.length - i;
    if (left < fadeOut) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * left) / fadeOut);
  }
  if (drive) {
    const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh((drive * out[i]) / peak);
  }
  const level = 10 ** (-1 / 20) / out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  for (let i = 0; i < out.length; i++) out[i] *= level;
  return out;
}

/** A biquad (RBJ's cookbook) run over `x` in place. */
function biquad(x, rate, type, frequency, q = Math.SQRT1_2) {
  const w = (2 * Math.PI * frequency) / rate,
    c = Math.cos(w),
    alpha = Math.sin(w) / (2 * q),
    a0 = 1 + alpha;
  const [b0, b1, b2] = (type === 'lowpass' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -(1 + c), (1 + c) / 2]).map((v) => v / a0);
  const a1 = (-2 * c) / a0,
    a2 = (1 - alpha) / a0;
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x[i], y1, y];
    x[i] = y;
  }
  return x;
}

const rms = (x) => Math.sqrt(x.reduce((t, v) => t + v * v, 0) / x.length) || 1;

/**
 * A call on the radio: `length` s of a voice from `at`, under a bed of `hiss` (static, from
 * `hissAt`), with a burst of static as the key goes down and another as it's let go. All of it
 * through a walkie-talkie's band (350 Hz–2.4 kHz), a touch overdriven, leveled to -1 dBFS.
 */
export function radioCall(voice, hiss, rate, at, length, hissAt) {
  const open = Math.round(0.06 * rate),
    talk = Math.round(length * rate),
    close = Math.round(0.16 * rate);
  const v = voice.slice(Math.round(at * rate), Math.round(at * rate) + talk);
  const h = hiss.slice(Math.round(hissAt * rate), Math.round(hissAt * rate) + open + talk + close);
  if (v.length < talk || h.length < open + talk + close) throw new Error('source too short for this call');
  const vl = 0.3 / rms(v),
    hl = 1 / rms(h);
  const out = new Float32Array(open + talk + close);
  const ease = Math.round(0.03 * rate);
  for (let i = 0; i < out.length; i++) {
    const t = i - open;
    let voiceGain = 0,
      hissGain = 0.07;
    if (i < open) hissGain = 0.45 * (1 - (i / open) * 0.4);
    else if (t < talk) voiceGain = vl * Math.min(1, t / ease, (talk - t) / ease);
    else hissGain = 0.4 * (1 - (t - talk) / close) ** 1.5;
    out[i] = (voiceGain ? v[t] * voiceGain : 0) + h[i] * hl * hissGain;
  }
  for (const [type, f] of [
    ['highpass', 350],
    ['highpass', 350],
    ['lowpass', 2400],
    ['lowpass', 2400],
  ])
    biquad(out, rate, type, f);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 2.2);
  // No click at either end.
  const edge = Math.round(0.003 * rate);
  for (let i = 0; i < edge; i++) {
    out[i] *= i / edge;
    out[out.length - 1 - i] *= i / edge;
  }
  const level = 10 ** (-1 / 20) / out.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  for (let i = 0; i < out.length; i++) out[i] *= level;
  return out;
}

/**
 * Cuts a seamless loop of `length` s from `at`, or up to `slack` s shorter, where its end lines
 * up best with its start (scripts/loops.mjs): the stretch just after the end is crossfaded into
 * the start, so the last sample leads straight back into the first. Leveled to -1 dBFS.
 */
export function loop(x, rate, at, length, fade = 0.12, slack = 0.05) {
  const from = Math.round(at * rate),
    f = Math.round(fade * rate);
  if (from + Math.round(length * rate) + f > x.length) throw new Error('source too short for this loop');
  const n = bestLength(x, from, Math.round(length * rate), Math.round(slack * rate), f).length;
  const out = splice(x, from, n, f);
  // Block DC and rumble below about 30 Hz.
  const k = Math.exp((-2 * Math.PI * 30) / rate);
  let lastIn = 0,
    lastOut = 0;
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < n; i++) {
      const y = out[i] - lastIn + k * lastOut;
      lastIn = out[i];
      lastOut = y;
      // The first pass only settles the filter, so the loop's start matches its end.
      if (pass === 1) out[i] = y;
    }
  return levelPeak(out);
}

const [sources, ...only] = process.argv.slice(2);
if (!sources) {
  console.error('Usage: node scripts/build-sounds.mjs <sources> [names…]');
  process.exit(1);
}
// Names given: only the outputs that start with one of them.
const wanted = sounds.filter((s) => !only.length || only.some((name) => s.out.startsWith(name)));
const work = mkdtempSync(join(tmpdir(), 'sounds-'));
try {
  let total = 0;
  for (const s of wanted) {
    const decoded = join(work, `${s.out}.wav`);
    // Decoding at a higher rate than it plays lowers the pitch.
    execFileSync('afconvert', ['-f', 'WAVE', '-d', `LEF32@${Math.round(s.rate / (s.pitch ?? 1))}`, join(sources, s.src), decoded]);
    const { samples, rate } = readWav(readFileSync(decoded));
    let sound;
    if (s.radio) {
      const static_ = join(work, `${s.out}-hiss.wav`);
      execFileSync('afconvert', ['-f', 'WAVE', '-d', `LEF32@${s.rate}`, '-c', '1', join(sources, s.radio.src), static_]);
      sound = radioCall(samples, readWav(readFileSync(static_)).samples, rate, s.at, s.length, s.radio.at);
    } else if (s.loop) {
      sound = loop(samples, rate, s.at, s.length);
      // A second recording looped alongside, as loud by RMS, the pair leveled again.
      if (s.layer) {
        const other_ = join(work, `${s.out}-layer.wav`);
        execFileSync('afconvert', ['-f', 'WAVE', '-d', `LEF32@${s.rate}`, '-c', '1', join(sources, s.layer.src), other_]);
        const layer = loop(readWav(readFileSync(other_)).samples, rate, s.layer.at, sound.length / rate, 0.12, 0);
        const k = rms(sound) / rms(layer);
        for (let i = 0; i < sound.length; i++) sound[i] += layer[i] * k;
        const level = 10 ** (-1 / 20) / sound.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        for (let i = 0; i < sound.length; i++) sound[i] *= level;
      }
    } else {
      // Its highs taken down first (a rain hiss under thunder), twice over for a steeper slope.
      if (s.lowpass) for (let pass = 0; pass < 2; pass++) biquad(samples, rate, 'lowpass', s.lowpass);
      sound = cut(samples, rate, s.at, s.length, s.fade, s.drive, s.fadeIn);
    }
    // A one-shot or song ends where it falls silent, not after (a loop must keep its length).
    if (!s.loop) sound = trimTail(sound, s.rate);
    const wav = writeWav(sound, s.rate);
    writeFileSync(new URL(`../sound-masters/${s.out}.wav`, import.meta.url), wav);
    total += wav.length;
    console.log(`${s.out}.wav  ${(wav.length / 1024).toFixed(0)} KB`);
  }
  console.log(`${wanted.length} sounds, ${(total / 1024).toFixed(0)} KB`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
// And the MP3s the game plays, from those masters.
execFileSync(process.execPath, [new URL('./encode-sounds.mjs', import.meta.url).pathname, ...wanted.map((s) => s.out)], { stdio: 'inherit' });
