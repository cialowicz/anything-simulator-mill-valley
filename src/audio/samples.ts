// The recorded sounds: short, sharp sounds that synthesis struggles to make real. Each is a set
// of variants in public/audio/, MP3s encoded from lossless masters in sound-masters/, which
// scripts/build-sounds.mjs cuts from CC0 recordings (see encoded.ts for how they're decoded).
import type { Surface } from '../physics/world';

/**
 * A sound and its variants: their rate and files, and how loud it plays (specs/10-sound.md#loudness):
 * its loudness in LUFS, as `scripts/loudness.mjs` measures it, at full level and before distance,
 * the vehicle you're in and the volume. Each recording is brought to it as it's decoded, whatever
 * its own loudness, so the variants of a set sound alike and a new recording plays as loud as the
 * one it replaces. The levels a sound is played at are on top of this.
 */
export interface SoundSet {
  rate: number;
  files: string[];
  loudness: number;
}

/** A recording that loops, with the loudness it plays at, as for a `SoundSet`. */
export interface LoopSound {
  rate: number;
  file: string;
  loudness: number;
}

const variants = (name: string, count: number) => Array.from({ length: count }, (_, i) => `${name}-${i + 1}.mp3`);
const gun = 32000;
const other = 22050;

export const samples = {
  pistol: { rate: gun, files: variants('pistol', 3), loudness: -11.6 },
  shotgun: { rate: gun, files: variants('shotgun', 2), loudness: -12.3 },
  rifle: { rate: gun, files: variants('rifle', 2), loudness: -11.2 },
  guns: { rate: gun, files: variants('guns', 2), loudness: -17.6 },
  /** A magazine changed. */
  reload: { rate: gun, files: variants('reload', 1), loudness: -15.4 },
  /** A shotgun's pump worked, after a shot or to reload. */
  pump: { rate: gun, files: variants('pump', 1), loudness: -15.7 },
  /** A rocket's burst. */
  boom: { rate: other, files: variants('boom', 2), loudness: -9.8 },
  /** A call on the radio: squelch, chatter too fuzzy to make out, squelch (specs/10-sound.md#the-radio). */
  radio: { rate: other, files: variants('radio', 5), loudness: -5.9 },
  // The cockpit's spoken warnings (specs/05-flight.md#cockpit-warnings), the user's recordings.
  calloutStall: { rate: other, files: variants('callout-stall', 1), loudness: -14 },
  calloutGearUp: { rate: other, files: variants('callout-gear-up', 1), loudness: -14 },
  calloutOverspeed: { rate: other, files: variants('callout-overspeed', 1), loudness: -14 },
  calloutFlaps: { rate: other, files: variants('callout-flaps', 1), loudness: -14 },
  calloutPullUp: { rate: other, files: variants('callout-pull-up', 1), loudness: -14 },
  /** A vehicle blowing up: a big blast with a rolling tail. */
  blast: { rate: other, files: variants('blast', 2), loudness: -11.4 },
  /** A rocket or missile leaving its rail. */
  launch: { rate: other, files: variants('launch', 2), loudness: -10.7 },
  /** The F-16's Vulcan stopping: the end of its burst and its echo. */
  vulcanTail: { rate: other, files: variants('vulcan-tail', 1), loudness: -9.8 },
  // Military (specs/39-military-vehicles.md): the Humvee's machine gun, the Apache's chain gun,
  // the tank's cannon and its shell bursting.
  lmg: { rate: gun, files: variants('lmg', 2), loudness: -22.5 },
  chaingun: { rate: gun, files: variants('chaingun', 1), loudness: -15.6 },
  cannon: { rate: other, files: variants('cannon', 2), loudness: -11.3 },
  shellBoom: { rate: other, files: variants('shell-boom', 2), loudness: -17.8 },
  batHit: { rate: other, files: variants('bat-hit', 3), loudness: -11 },
  thud: { rate: other, files: variants('thud', 3), loudness: -20.7 },
  crash: { rate: other, files: variants('crash', 5), loudness: -11.9 },
  /** Lighter metal knocks, for poles knocked over. */
  clank: { rate: other, files: variants('clank', 3), loudness: -18.5 },
  bell: { rate: other, files: variants('bell', 2), loudness: -11 },
  stepHard: { rate: other, files: variants('step-hard', 6), loudness: -24.2 },
  stepSoft: { rate: other, files: variants('step-soft', 6), loudness: -26 },
  /** Getting in and out of a vehicle (specs/10-sound.md#your-vehicle). */
  doorOpen: { rate: other, files: variants('door-open', 1), loudness: -21.6 },
  doorClose: { rate: other, files: variants('door-close', 2), loudness: -20.1 },
  engineStart: { rate: other, files: variants('engine-start', 2), loudness: -17 },
  engineOff: { rate: other, files: variants('engine-off', 1), loudness: -17.9 },
  /** A piston airplane's starter cranking it into life, and its engine shut down: a Cessna's (specs/10-sound.md#your-vehicle). */
  propStart: { rate: other, files: variants('prop-start', 1), loudness: -12.2 },
  propStop: { rate: other, files: variants('prop-stop', 1), loudness: -12.2 },
  /** A single kicked into life, and winding down: the dirt bike's and the snowmobile's. */
  bikeStart: { rate: other, files: variants('bike-start', 1), loudness: -14.9 },
  bikeStop: { rate: other, files: variants('bike-stop', 1), loudness: -10.4 },
  /** A bullet glancing off the world, and a body landing hard (specs/10-sound.md#impacts). */
  ricochet: { rate: other, files: variants('ricochet', 6), loudness: -21.9 },
  land: { rate: other, files: variants('land', 1), loudness: -20 },
  /** Going into the water, and a swim stroke (specs/20-water.md). */
  splash: { rate: other, files: variants('splash', 3), loudness: -16.9 },
  stroke: { rate: other, files: variants('stroke', 4), loudness: -23 },
  /** A single hoofbeat, at a walk or trot (specs/44-horses.md#riding). */
  hoof: { rate: other, files: variants('hoof', 6), loudness: -24 },
  /** The horse you ride, now and then. */
  whinny: { rate: other, files: variants('whinny', 2), loudness: -12.8 },
  snort: { rate: other, files: variants('snort', 4), loudness: -16 },
  /** A whole gallop stride: three beats, near together. */
  gallop: { rate: other, files: variants('gallop', 4), loudness: -21.8 },
  glass: { rate: other, files: variants('glass', 2), loudness: -18.2 },
  debris: { rate: other, files: variants('debris', 2), loudness: -11.9 },
  hurtLow: { rate: other, files: variants('hurt-low', 3), loudness: -16.4 },
  hurtHigh: { rate: other, files: variants('hurt-high', 3), loudness: -16.4 },
  startledLow: { rate: other, files: variants('startled-low', 3), loudness: -16.9 },
  startledHigh: { rate: other, files: variants('startled-high', 3), loudness: -13.9 },
  bark: { rate: other, files: variants('bark', 4), loudness: -16.9 },
  yelp: { rate: other, files: variants('yelp', 2), loudness: -12.7 },
  deer: { rate: other, files: variants('deer', 4), loudness: -13 },
  coyote: { rate: other, files: variants('coyote', 2), loudness: -10.8 },
  howl: { rate: other, files: variants('howl', 3), loudness: -13.7 },
  lion: { rate: other, files: variants('lion', 3), loudness: -12.9 },
  zombie: { rate: other, files: variants('zombie', 5), loudness: -15.9 },
  brute: { rate: other, files: variants('brute', 3), loudness: -15.1 },
  /** A slime's squelch; the fifth, a slime impact, is also autumn's pumpkin smash (specs/52-autumn.md#sound). */
  slime: { rate: other, files: variants('slime', 5), loudness: -21.3 },
  /** A bicycle's tires skidding on dirt, in every season (specs/52-autumn.md#sound). */
  mtbSkid: { rate: other, files: variants('mtb-skid', 3), loudness: -14.5 },
  // Mesozoic Mountain's dinosaurs (specs/45-mesozoic-mountain.md#dinosaurs).
  dinoRoar: { rate: other, files: variants('dino-roar', 3), loudness: -10 },
  dinoGrowl: { rate: other, files: variants('dino-growl', 1), loudness: -7.6 },
  dinoBellow: { rate: other, files: variants('dino-bellow', 1), loudness: -10 },
  dinoSnarl: { rate: other, files: variants('dino-snarl', 1), loudness: -17.1 },
  dinoScreech: { rate: other, files: variants('dino-screech', 1), loudness: -10.5 },
  dinoShriek: { rate: other, files: variants('dino-shriek', 2), loudness: -11.6 },
  /** A parasaur's trumpeting call through its crest. */
  dinoHonk: { rate: other, files: variants('dino-honk', 1), loudness: -10 },
  /** A T. rex's stomp (specs/45-mesozoic-mountain.md#footfalls). */
  dinoStep: { rate: other, files: variants('dino-step', 2), loudness: -5.5 },
} satisfies Record<string, SoundSet>;

export type SampleName = keyof typeof samples;

/** Recorded airplane engines that loop seamlessly, played faster or slower with the throttle. */
export const loops = {
  /** A Cessna 172S cruising at `pistonLoopRpm`: every piston airplane at flight power, and those in the pattern. */
  piston: { rate: other, file: 'loop-piston.mp3', loudness: -12 },
  /** A Cessna taxiing and idling with its prop wash, at `pistonTaxiRpm`: the Cessna, Cub and gyrocopter at low throttle. */
  taxi: { rate: other, file: 'loop-piston-taxi.mp3', loudness: -12.9 },
  /** A Focke-Wulf 190's BMW radial taxiing: the Beaver at low throttle. */
  radial: { rate: other, file: 'loop-radial.mp3', loudness: -16.7 },
  /** A Cessna 414's cabin in flight, under the cruise where there's a closed cabin. */
  cabin: { rate: other, file: 'loop-cabin.mp3', loudness: -9.1 },
  turboprop: { rate: other, file: 'loop-turboprop.mp3', loudness: -8.7 },
  jet: { rate: other, file: 'loop-jet.mp3', loudness: -8.6 },
  heli: { rate: other, file: 'loop-heli.mp3', loudness: -15.9 },
  /** The Apache: a Huey's two big blades slapping. */
  rotor: { rate: other, file: 'loop-rotor.mp3', loudness: -17.3 },
  /** The F-16's M61 Vulcan firing, played as recorded while the click is held. */
  vulcan: { rate: gun, file: 'loop-vulcan.mp3', loudness: -10.3 },
  /** The Humvee's V8 diesel idling at `dieselLoopRpm`. */
  diesel: { rate: other, file: 'loop-diesel.mp3', loudness: -14.5 },
  /** A big-cammed V8 loping at `v8IdleRpm`, the speedboat's idle. */
  v8idle: { rate: other, file: 'loop-v8-idle.mp3', loudness: -13 },
  /** A dirt bike's single running (the dirt bike's and the snowmobile's), sped up with the revs. */
  dirtBike: { rate: other, file: 'loop-dirt-bike.mp3', loudness: -12.7 },
  /** The tank's gas turbine idling. */
  turbine: { rate: other, file: 'loop-turbine.mp3', loudness: -11.7 },
  /**
   * A bicycle's knobby tires rolling, sped up with speed, and its wheel freewheeling, its pawls
   * ticking `freewheelLoopTicks` times a second as recorded (specs/52-autumn.md#sound).
   */
  mtbRoll: { rate: other, file: 'loop-mtb-roll.mp3', loudness: -20.1 },
  mtbFreewheel: { rate: other, file: 'loop-mtb-freewheel.mp3', loudness: -16.4 },
} satisfies Record<string, LoopSound>;

export type LoopName = keyof typeof loops;

/** The ambience's loops (specs/10-sound.md#ambience), each played twice, apart, for width. */
export const ambience = {
  birds: { rate: other, file: 'loop-amb-birds.mp3', loudness: -10.8 },
  crickets: { rate: other, file: 'loop-amb-crickets.mp3', loudness: -13.2 },
  town: { rate: other, file: 'loop-amb-town.mp3', loudness: -14.8 },
  surf: { rate: other, file: 'loop-amb-surf.mp3', loudness: -15.5 },
  underwater: { rate: other, file: 'loop-amb-underwater.mp3', loudness: -16.5 },
} satisfies Record<string, LoopSound>;

export type AmbienceName = keyof typeof ambience;

/** A fire burning (a vehicle, or burning ground), looped and played where the nearest one is. */
export const fireLoop = { rate: other, file: 'loop-fire.mp3', loudness: -16.5 } satisfies LoopSound;

// Winter's recorded sounds (specs/48-seasons.md#sound), loaded only in winter and released in
// summer, so they're kept apart from the sets above.

/** Winter's one-shots, sets of variants like `samples`. */
export const winterSamples = {
  /** Footsteps in powder, running in snow, on packed snow, on ice, and in snowshoes. */
  stepSnow: { rate: other, files: variants('step-snow', 6), loudness: -18.9 },
  stepSnowRun: { rate: other, files: variants('step-snow-run', 6), loudness: -16.7 },
  stepPacked: { rate: other, files: variants('step-packed', 6), loudness: -19.5 },
  stepIce: { rate: other, files: variants('step-ice', 4), loudness: -18.3 },
  snowshoe: { rate: other, files: variants('snowshoe', 4), loudness: -25 },
  /** A carved ski turn. */
  skiTurn: { rate: other, files: variants('ski-turn', 3), loudness: -13.2 },
  /** A skate's stride, and a skid to a stop. */
  skatePush: { rate: other, files: variants('skate-push', 4), loudness: -15.2 },
  skateStop: { rate: other, files: variants('skate-stop', 2), loudness: -13.2 },
  /** Thin ice breaking, and a frozen lake's low boom under your weight. */
  iceCrack: { rate: other, files: variants('ice-crack', 3), loudness: -22.9 },
  /** Ice shattering as something goes through it. */
  iceBreak: { rate: other, files: variants('ice-break', 1), loudness: -14.6 },
  iceCreak: { rate: other, files: variants('ice-creak', 3), loudness: -12.8 },
  /** The plow's blade hitting a curb. */
  plowClunk: { rate: other, files: variants('plow-clunk', 2), loudness: -17.2 },
  /** Sleigh bells shaken as the reindeer start and stop. */
  bellsShake: { rate: other, files: variants('bells-shake', 3), loudness: -15.9 },
  /** A reindeer snorting or mewing. */
  reindeer: { rate: other, files: variants('reindeer', 7), loudness: -13.1 },
  /** Santa's "ho ho ho". */
  santaLaugh: { rate: other, files: variants('santa-laugh', 3), loudness: -14.7 },
  /** A present dropped (a small whoosh) and landing in the snow. */
  presentDrop: { rate: other, files: variants('present-drop', 3), loudness: -20.3 },
  presentLand: { rate: other, files: variants('present-land', 4), loudness: -18.8 },
  /** A small crowd cheering as a tree lights. */
  crowdCheer: { rate: other, files: variants('crowd-cheer', 1), loudness: -15 },
} satisfies Record<string, SoundSet>;

export type WinterSampleName = keyof typeof winterSamples;

/** Winter's seamless loops, like `loops`: played faster or slower with speed or pace. */
export const winterLoops = {
  /** Rolling over packed snow. */
  tiresSnow: { rate: other, file: 'loop-tires-snow.mp3', loudness: -17.6 },
  /** The plow's blade scraping the road. */
  plowScrape: { rate: other, file: 'loop-plow-scrape.mp3', loudness: -13.2 },
  /** Skis running over the snow, and a skate's blade gliding. */
  skiGlide: { rate: other, file: 'loop-ski-glide.mp3', loudness: -15.4 },
  skateGlide: { rate: other, file: 'loop-skate-glide.mp3', loudness: -15.4 },
  /** Sleigh bells while the reindeer run: six beats at 120 a minute. */
  bellsRun: { rate: other, file: 'loop-bells-run.mp3', loudness: -12.8 },
  /** Collar bells jingling as reindeer trot after you. */
  bellsTrot: { rate: other, file: 'loop-bells-trot.mp3', loudness: -17.7 },
} satisfies Record<string, LoopSound>;

export type WinterLoopName = keyof typeof winterLoops;

/** Winter's ambience loops, like `ambience`. */
export const winterAmbience = {
  /** A crowd's murmur around the trees at dusk. */
  crowdMurmur: { rate: other, file: 'loop-amb-crowd-murmur.mp3', loudness: -13.5 },
} satisfies Record<string, LoopSound>;

export type WinterAmbienceName = keyof typeof winterAmbience;

/**
 * Winter's songs: played through, never looped, by the carolers at Mill Valley's tree. "We wish
 * you a merry Christmas" (moises.valencia, CC BY-NC 4.0) and a Salvation Army band's carol
 * (Walter_Odington, CC0). Loaded when first wanted, not with the rest of winter.
 */
export const winterSongs = {
  carols: { rate: other, files: variants('song-carol', 2), loudness: -12.4 },
} satisfies Record<string, SoundSet>;

// Autumn's recorded sounds (specs/52-autumn.md#sound), loaded only in autumn and released when it
// ends; Halloween's, loaded the first time a Halloween scene is near, and released with autumn's.

/** Autumn's one-shots: footsteps in leaves (walking and running), a leaf pile bursting, crows and an owl. */
export const autumnSamples = {
  stepLeaves: { rate: other, files: variants('step-leaves', 6), loudness: -15.2 },
  stepLeavesRun: { rate: other, files: variants('step-leaves-run', 4), loudness: -17.6 },
  leafPile: { rate: other, files: variants('leaf-pile', 1), loudness: -14.1 },
  crow: { rate: other, files: variants('crow', 4), loudness: -15.9 },
  owl: { rate: other, files: variants('owl', 1), loudness: -8.8 },
} satisfies Record<string, SoundSet>;

export type AutumnSampleName = keyof typeof autumnSamples;

/** Autumn's ambience: its wind, swelling with the wind and the Diablo's gusts. */
export const autumnAmbience = {
  windAutumn: { rate: other, file: 'loop-amb-wind-autumn.mp3', loudness: -17.2 },
} satisfies Record<string, LoopSound>;

export type AutumnAmbienceName = keyof typeof autumnAmbience;

/** Halloween's one-shots, named as `SoundSystem.halloweenCue` plays them. */
export const halloweenSamples = {
  knock: { rate: other, files: variants('knock', 1), loudness: -15.3 },
  doorbell: { rate: other, files: variants('doorbell', 1), loudness: -12.3 },
  doorCreak: { rate: other, files: variants('door-creak', 1), loudness: -16.8 },
  /** A house's door opening (a car's is `doorOpen`). */
  houseDoorOpen: { rate: other, files: variants('house-door-open', 1), loudness: -20.5 },
  trickOrTreat: { rate: other, files: variants('trick-or-treat', 1), loudness: -12.4 },
  kidsLaugh: { rate: other, files: variants('kids-laugh', 4), loudness: -13.5 },
  witchLaugh: { rate: other, files: variants('witch-laugh', 1), loudness: -13 },
  ghostScream: { rate: other, files: variants('ghost-scream', 1), loudness: -12.9 },
  organShort: { rate: other, files: variants('organ-short', 1), loudness: -12.4 },
  /** A pumpkin smashing. */
  smash: { rate: other, files: variants('smash', 1), loudness: -18.2 },
} satisfies Record<string, SoundSet>;

export type HalloweenSampleName = keyof typeof halloweenSamples;

/** Kids playing, around the trick-or-treaters near you. */
export const halloweenAmbience = {
  kidsPlaying: { rate: other, file: 'loop-amb-kids-playing.mp3', loudness: -11.8 },
} satisfies Record<string, LoopSound>;

export type HalloweenAmbienceName = keyof typeof halloweenAmbience;

/** The haunted house's organ: the opening of Bach's Toccata and Fugue in D minor, played through once as you go in. */
export const halloweenSongs = {
  organ: { rate: other, files: variants('song-organ', 1), loudness: -11.9 },
} satisfies Record<string, SoundSet>;

/**
 * The island storm's thunder (specs/45-mesozoic-mountain.md#thunder), by how far off the strike:
 * a close clap, a middling strike and a long distant roll. Loaded the first time the storm or the
 * island is near, not with the rest, so a day in town decodes none of it.
 */
export const stormSamples = {
  thunderNear: { rate: other, files: variants('thunder-near', 2), loudness: -6 },
  thunderMid: { rate: other, files: variants('thunder-mid', 2), loudness: -7.3 },
  thunderFar: { rate: other, files: variants('thunder-far', 3), loudness: -4.3 },
} satisfies Record<string, SoundSet>;

export type StormSampleName = keyof typeof stormSamples;

/** The loudness (LUFS) each recording plays at, by file: its sound's. */
const playsAt = new Map<string, number>([
  ...[samples, winterSamples, autumnSamples, halloweenSamples, stormSamples, winterSongs, halloweenSongs].flatMap((bank) => Object.values(bank).flatMap((s: SoundSet) => s.files.map((f) => [f, s.loudness] as const))),
  ...[loops, ambience, winterLoops, winterAmbience, autumnAmbience, halloweenAmbience, { fire: fireLoop }].flatMap((bank) => Object.values(bank).map((l: LoopSound) => [l.file, l.loudness] as const)),
]);

/** The loudness (LUFS) a recording plays at: its sound's; none for a file that isn't one. */
export const loudnessOf = (file: string) => playsAt.get(file);

/** The source packs, as credited in ASSET_CREDITS.md. */
export const sampleCredits = [
  'The Free Firearm Sound Library',
  'Independent.nu',
  'qubodup',
  'BigSoundBank',
  'National Park Service',
  'artisticdude',
  'EmoPreben',
  'trazzz123',
  'ecfike',
  'ezduzziteh',
  'ArcadeParty',
  'cicifyre',
  'unfa',
  'kwahmah_02',
  'msantoro11',
  'dkaufman',
  'lauramellis',
  'slugzilla',
  'TheRandomSoundByte2637',
  'Cheeseheadburger',
  'Fight2FlyPhoto',
  'Daveshu88',
  'mycompasstv',
  'PauliusI',
  'moxobna',
  'RichieMcMullen',
  'squareal',
  'buzzatsea',
  'LukaCafuka',
  'xkeril',
  'SamsterBirdies',
  'C-V',
  'GaryQ',
  'unfa',
  'Rmutt',
  'Seidhepriest',
  'Nox_Sound',
  'karlosdearma',
  'febixaj5',
  'dragon-studio',
  'gsmsea',
  'freesound_community',
  'pushkin',
  'cs2975871',
  'thumblegray',
  'blendertimer',
  'tanweraman',
  'u_q2hb2391vb',
  'soundreality',
  'BurghRecords',
  'hdfreema',
  'janbezouska',
  'Noted451',
  'tbsounddesigns',
  'Fission9',
  'RutgerMuller',
  'monotraum',
  'ninebilly',
  'snakebarney',
  'Caitlin_100',
  'florianreichelt',
  'aust_paul',
  'cedarstudios',
  'leonelmail',
  'Oscar de Ávila',
  'swiftoid',
  'foxen10',
  'shadoWisp',
  'bruno.auzet',
  'o_ciz',
  // Winter's.
  'Lydmakeren',
  'Rehanjo',
  'splodge123',
  'TRP',
  'toban',
  'Tim_Verberne',
  'RedHatCreator',
  'Cloud-10',
  'metaepitome',
  'sovy',
  'Nakhas',
  'Elements-Library',
  'kyles',
  'Robinhood76',
  'moises.valencia',
  'Walter_Odington',
  'dragon-studio',
  'audiopapkin',
  'irhouen',
  'mollyroselee',
  'vadim_makes_sound',
  'orationstudios',
  // Autumn's, Halloween's and the bicycles' (with dragon-studio's and freesound_community's, above).
  'Diim_1',
  'j1987',
  'u_a4gfvwagf1',
  'lazychillzone',
  'L.Finck',
  'Garuda1982',
  'universfield',
  'u_rbsjsi42wd',
  'ElevenLabs',
  'rui_aires',
  'virtual_vibes',
  'jusatti890',
  'gregorquendel',
  'Soughtaftersounds',
];

/** Every recorded set: winter's load only in winter, autumn's and Halloween's only in autumn (sound.ts `setSeason`). */
export type AnySampleName = SampleName | WinterSampleName | AutumnSampleName | HalloweenSampleName | StormSampleName;
const allSamples: Record<AnySampleName, { rate: number; files: string[] }> = { ...samples, ...winterSamples, ...autumnSamples, ...halloweenSamples, ...stormSamples };

/** Which footsteps a surface takes; none in water. */
export function stepsOn(surface: Surface): SampleName | null {
  if (surface === 'water') return null;
  return surface === 'pavement' ? 'stepHard' : 'stepSoft';
}

/** A playback rate up to 6% either way, so repeats don't sound mechanical. */
// eslint-disable-next-line no-restricted-properties -- your own sounds, heard only here; others' pass a choice (see chosen)
export const pitchFor = (random: () => number = Math.random) => 1 + (random() * 2 - 1) * 0.06;

/**
 * The variant and pitch for a sound whose `choice` (0–1) comes from its object's key and the
 * sound's count (src/net/objects.ts hash01): the same recording at the same pitch on every
 * device (docs/object-model-design.md).
 */
export function chosen(name: AnySampleName, choice: number) {
  const count = allSamples[name].files.length;
  const variant = Math.min(count - 1, Math.floor(choice * count));
  // The pitch from the rest of the choice, apart from the variant.
  const rest = choice * count - variant;
  return { variant, pitch: pitchFor(() => rest) };
}

/** Picks variants at random, never the same one twice in a row. */
export class Picker {
  private readonly last = new Map<AnySampleName, number>();
  // eslint-disable-next-line no-restricted-properties -- your own sounds, heard only here; others' pass a choice (see chosen)
  constructor(private readonly random: () => number = Math.random) {}

  pick(name: AnySampleName) {
    const count = allSamples[name].files.length;
    const last = this.last.get(name) ?? -1;
    let v = Math.floor(this.random() * (count > 1 && last >= 0 ? count - 1 : count));
    // Skip over the last one.
    if (count > 1 && last >= 0 && v >= last) v++;
    this.last.set(name, v);
    return v;
  }
}
