// The game's sound with Web Audio. Engines, tires, wind, propeller and jet, horns and passing
// traffic are synthesized live, following the targets from mix.ts so the logic stays testable.
// Gunshots, bursts, bat hits, crashes and footsteps are CC0 recordings (samples.ts), with
// synthesized stand-ins until they load.
import type { Callout } from '../gameplay/cockpit-warnings';
import { radioVoices } from './radio';
import { Leveler } from './radio-stream';
import { hash01, seeded } from '../net/objects';
import { spoolReached, spoolVoice, windDown, type Spool, type Starter } from './starters';
import { type Horn, hornGain, horns, type SirenKind, sirens } from './horns';
import { type AircraftLoop, aircraftLoopNames, type EngineLoop, engineLoopNames, mixFor, thrusterVoice, winterMix, unmuffled, airCutoff, airFloor, attenuate, recordedTwins, turboprops, type EngineProfile, type EngineVoice, type Mix, type SoundState } from './mix';
import {
  Picker,
  ambience,
  autumnAmbience,
  autumnSamples,
  fireLoop,
  halloweenAmbience,
  halloweenSamples,
  halloweenSongs,
  loops,
  loudnessOf,
  chosen,
  pitchFor,
  samples,
  stepsOn,
  stormSamples,
  winterAmbience,
  winterLoops,
  winterSamples,
  winterSongs,
  type AmbienceName,
  type AnySampleName,
  type AutumnAmbienceName,
  type AutumnSampleName,
  type HalloweenAmbienceName,
  type HalloweenSampleName,
  type LoopName,
  type SampleName,
  type WinterAmbienceName,
  type WinterLoopName,
  type WinterSampleName,
} from './samples';
import type { Season } from '../gameplay/seasons';
import { doppler, impulse, toListener, type Heard, type Vec } from './spatial';
import { crashLayers, dinoVoice, fallbackVoice, monsterCall, stompMix, thunderMix, type Voice } from './events';
import { shotHeard } from './remote-sound';
import { calibrationFile, encoded, gainOf, measureDelay, trimRange } from './encoded';
import type { FxWeapon } from '../net/outbox';
import type { Snow, Surface } from '../physics/world';
import type { MonsterKind } from '../gameplay/monsters';
import type { HitMark } from '../gameplay/weapons';
import type { DinoCall } from '../gameplay/dinosaurs';
import type { DinoSpecies } from '../world/models/dinosaurs';
import engineWorklet from './engine-worklet.ts?worker&url';
import rainWorklet from './rain-worklet.ts?worker&url';

const smooth = 0.06;
/** The haunted house's organ: its level, and how far off it fades to nothing (m), as the house's other cues. */
const organRules = { level: 0.45, range: 75 };

/**
 * Where a sound goes when it isn't out in the world at a place (specs/10-sound.md#cabin): `own`,
 * your own vehicle, muffled by its body as its engine is; `cockpit`, at your ear or in the cabin
 * with you (the radio, an instrument's tone), muffled by nothing. Null is yours but out in the
 * world: your shots, your footsteps, echoing and muffled as the world's sounds are.
 */
type Bus = 'own' | 'cockpit';

/** How loud each of Halloween's recordings plays, before distance (specs/52-autumn.md#sound). */
const halloweenLevels: Record<HalloweenSampleName, number> = {
  knock: 0.5,
  doorbell: 0.4,
  doorCreak: 0.45,
  houseDoorOpen: 0.4,
  trickOrTreat: 0.45,
  kidsLaugh: 0.35,
  witchLaugh: 0.5,
  ghostScream: 0.5,
  organShort: 0.45,
  smash: 0.5,
};
/** How many recordings play at once, at most: one more cuts off the oldest. */
export const voiceLimit = 32;
/** How far another vehicle's crash carries, m. */
const crashRange = 250;

/** A head-related panner: positions come from toListener(), and our own fade does the distance. */
function headPanner(ctx: AudioContext) {
  const panner = ctx.createPanner();
  panner.panningModel = 'HRTF';
  panner.distanceModel = 'inverse';
  panner.rolloffFactor = 0;
  return panner;
}

/** A low-pass for the air between a sound and the listener (see airCutoff), without a resonant peak. */
function airFilter(ctx: AudioContext, cutoff: number) {
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  f.Q.value = Math.SQRT1_2;
  return f;
}

/** Still: no velocity. */
const still: Vec = { x: 0, y: 0, z: 0 };

/**
 * A rocket's burners (specs/10-sound.md#your-vehicle): the recorded fire's roar and the recorded
 * jet's rush through one low-pass (`tone`), each attached once its recording loads, and a
 * fluttering rumble of low noise under them.
 */
interface ThrusterVoice {
  tone: BiquadFilterNode;
  roar: { gain: GainNode; src: AudioBufferSourceNode | null };
  rush: { gain: GainNode; src: AudioBufferSourceNode | null };
  rumble: GainNode;
  /** The rumble's low-passes. */
  low: BiquadFilterNode[];
}

/** The rumble's noise is quiet once low-passed: this brings it up to the level the mix asks for. */
const rumbleLevel = 1.5;

function thrusterGraph(ctx: AudioContext, out: AudioNode, noise: AudioBuffer): ThrusterVoice {
  const tone = airFilter(ctx, 1200);
  tone.connect(out);
  const layer = () => {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(tone);
    return { gain, src: null };
  };
  // Noise below 140 Hz, twice low-passed, its level fluttering at two unrelated rates as a flame does.
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const low = airFilter(ctx, 140);
  const lower = airFilter(ctx, 140);
  const flutter = ctx.createGain();
  flutter.gain.value = 1;
  for (const [rate, depth] of [
    [5.3, 0.18],
    [8.9, 0.12],
  ]) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rate;
    const amount = ctx.createGain();
    amount.gain.value = depth;
    lfo.connect(amount).connect(flutter.gain);
    lfo.start();
  }
  const rumble = ctx.createGain();
  rumble.gain.value = 0;
  src.connect(low).connect(lower).connect(flutter).connect(rumble).connect(out);
  src.start();
  return { tone, roar: layer(), rush: layer(), rumble, low: [low, lower] };
}

/** Starts `buffer` looping into a thruster's layer, from `offset` of the way in. */
function attachLayer(ctx: AudioContext, layer: ThrusterVoice['roar'], buffer: AudioBuffer, offset: number) {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.connect(layer.gain);
  src.start(0, offset * buffer.duration);
  layer.src = src;
}

function placePanner(panner: PannerNode, p: Vec, t: number, glide = smooth) {
  if (panner.positionX) {
    panner.positionX.setTargetAtTime(p.x, t, glide);
    panner.positionY.setTargetAtTime(p.y, t, glide);
    panner.positionZ.setTargetAtTime(p.z, t, glide);
  } else panner.setPosition(p.x, p.y, p.z);
}

/** A siren: a bright tone whose pitch an LFO sweeps up and down, through a horn-like filter. `tune` makes it another kind's. */
function sirenVoice(ctx: AudioContext, out: AudioNode, lead: number) {
  const tone = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const depth = ctx.createGain();
  lfo.connect(depth).connect(tone.frequency);
  const horn = ctx.createBiquadFilter();
  horn.type = 'bandpass';
  horn.Q.value = 0.7;
  const top = ctx.createBiquadFilter();
  top.type = 'lowpass';
  let kind: SirenKind | null = null;
  const tune = (to: SirenKind) => {
    if (to === kind) return;
    kind = to;
    const s = sirens[to];
    tone.type = s.wave;
    tone.frequency.value = (s.low + s.high) / 2;
    lfo.frequency.value = 1 / s.period;
    depth.gain.value = (s.high - s.low) / 2;
    horn.frequency.value = s.band;
    top.frequency.value = s.top;
  };
  tune('police');
  const gain = ctx.createGain();
  gain.gain.value = 0;
  tone.connect(horn).connect(top).connect(gain).connect(out);
  tone.start();
  // Sirens a little out of step with each other, so two don't wail in unison.
  lfo.start(ctx.currentTime + lead);
  return { tone, gain, tune };
}

/** An engine sound that follows an EngineVoice. */
interface EngineSound {
  set(v: EngineVoice, t: number): void;
  stop(): void;
}

/** The fallback engine: a sawtooth and a square an octave down, through a filter that opens with the gas. */
function oscillatorEngine(ctx: AudioContext, out: AudioNode): EngineSound {
  const a = ctx.createOscillator();
  a.type = 'sawtooth';
  const b = ctx.createOscillator();
  b.type = 'square';
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 600;
  filter.Q.value = 2;
  const half = ctx.createGain();
  half.gain.value = 0.6;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  a.connect(filter);
  b.connect(half).connect(filter);
  filter.connect(gain).connect(out);
  a.start();
  b.start();
  return {
    set(v, t) {
      a.frequency.setTargetAtTime(v.freq, t, smooth);
      b.frequency.setTargetAtTime(v.freq / 2, t, smooth);
      filter.frequency.setTargetAtTime(v.brightness, t, smooth);
      gain.gain.setTargetAtTime(v.gain, t, smooth);
    },
    stop() {
      a.stop();
      b.stop();
      gain.disconnect();
    },
  };
}

/** The modeled engine, running engine-dsp.ts in an AudioWorklet. */
function modeledEngine(ctx: AudioContext, out: AudioNode, seed: number): EngineSound {
  const node = new AudioWorkletNode(ctx, 'engine', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { seed } });
  node.connect(out);
  const param = (name: string) => node.parameters.get(name)!;
  let profile: EngineProfile | null = null;
  return {
    set(v, t) {
      // Keep the last engine while a voice fades out, so it doesn't cut off.
      if (v.profile.cylinders > 0 && v.profile !== profile) {
        profile = v.profile;
        node.port.postMessage(profile);
      }
      param('rpm').setTargetAtTime(v.rpm, t, smooth);
      param('load').setTargetAtTime(v.load, t, smooth);
      param('gain').setTargetAtTime(v.gain, t, smooth);
    },
    stop() {
      node.disconnect();
    },
  };
}

export class SoundSystem {
  private ctx: AudioContext | null = null;
  /** Sounds out in the world, which echo off the streets and hills. */
  private master!: GainNode;
  /**
   * The volume, under-water muffle and limiter: the way out for everything, and the way in for
   * what neither echoes nor comes through a vehicle's body (rain, the ambience with its own muffle,
   * the radio and the cockpit's tones).
   */
  private out!: GainNode;
  /** Your own vehicle: its engine and exhaust, its airplane loops, the wind past it, its turret's motor. */
  private own!: GainNode;
  /**
   * The body of the vehicle you sit in (specs/10-sound.md#cabin): what the world's sounds, echoes
   * and all, come through, and what your own vehicle's do. Open, a low-pass at 20 kHz and all of it.
   */
  private worldBody!: { tone: BiquadFilterNode; level: GainNode };
  private ownBody!: { tone: BiquadFilterNode; level: GainNode };
  private noise!: AudioBuffer;
  private engine!: EngineSound;
  /** 'modeled' once the AudioWorklet engine is running, 'simple' for the oscillator fallback. */
  private engineModel: 'none' | 'simple' | 'modeled' = 'none';
  private squeal!: GainNode;
  /** The modeled tires, once their worklet loads (specs/10-sound.md#tires). */
  private tires: AudioWorkletNode | null = null;
  private crunch!: GainNode;
  private wind!: GainNode;
  private rustle!: GainNode;
  /** A boat: water hissing past the hull (its band moves with speed), the hull slapping, sails flapping. */
  private wash!: { filter: BiquadFilterNode; gain: GainNode };
  private slap!: GainNode;
  private luff!: GainNode;
  private prop!: { osc: OscillatorNode; gain: GainNode };
  private jet!: { osc: OscillatorNode; roar: GainNode; gain: GainNode };
  /** A turret's motor whirring as it turns. */
  private turretMotor!: { osc: OscillatorNode; gain: GainNode };
  /** The F-16's Vulcan buzzing, and its seeker's tone. */
  private vulcan!: { osc: OscillatorNode; gain: GainNode; roar: GainNode };
  /** The Vulcan was firing last update, so letting go plays the end of its burst. */
  private vulcanFiring = false;
  private seekerTone!: { osc: OscillatorNode; gain: GainNode };
  /** The hang glider's variometer: a sine tone, gated on and off by a square wave at the beep rate. */
  private varioTone!: { osc: OscillatorNode; gate: OscillatorNode; gain: GainNode };
  private traffic!: { engine: EngineSound; panner: PannerNode; air: BiquadFilterNode };
  /** The recordings of passing engines, once loaded: a truck's diesel, a tank's turbine. */
  private trafficLoops: Partial<Record<EngineLoop, { src: AudioBufferSourceNode; gain: GainNode }>> = {};
  private aircraft!: { osc: OscillatorNode; gain: GainNode; panner: PannerNode; air: BiquadFilterNode };
  /** Recorded airplane engines once they load: each loop's sources and loudness. */
  private engineLoops: Partial<Record<LoopName, { sources: { src: AudioBufferSourceNode; detune: number }[]; gain: GainNode; low: BiquadFilterNode; high: BiquadFilterNode }>> = {};
  /** The fire's loop, once loaded, placed where the nearest fire burns. */
  private fire: { gain: GainNode; panner: PannerNode; air: BiquadFilterNode } | null = null;
  /** Your jet pack's or armor's burners. */
  private thruster: ThrusterVoice | null = null;
  /** Another player's, placed where they fly. */
  private otherThruster: (ThrusterVoice & { panner: PannerNode; air: BiquadFilterNode }) | null = null;
  /** Steelsuit was flying, and boosting, at the last `burners`: lighting them whumps. */
  private lit = { flying: false, boost: false };
  /** The ambience's loops, once loaded, each a gain over two copies panned apart. */
  private ambienceLoops: Partial<Record<AmbienceName, GainNode>> = {};
  /** The ambience's low-pass: a vehicle's body, and the air between you and the ground. */
  private ambienceTone?: BiquadFilterNode;
  /** The pattern airplanes' recorded engine, placed where the nearest one is. */
  private aircraftLoops: Partial<Record<AircraftLoop, { src: AudioBufferSourceNode; low: BiquadFilterNode; gain: GainNode }>> = {};
  private freewheel!: { src: AudioBufferSourceNode; gain: GainNode };
  private siren!: ReturnType<typeof sirenVoice>;
  private sirens!: { tone: OscillatorNode; gain: GainNode; tune(kind: SirenKind): void; panner: PannerNode; air: BiquadFilterNode }[];
  private chain!: GainNode;
  private echoes!: { street: GainNode; canyon: GainNode };
  /** The echoes themselves, for a sound that sends its own share to one (a T. rex's stomp). */
  private readonly reverbs: Partial<Record<'street' | 'canyon', ConvolverNode>> = {};
  private echoLevels = { street: 0, canyon: 0 };
  /** Where the listener is and faces, for placing sounds. */
  private eye: Vec = { x: 0, y: 0, z: 0 };
  /** How the listener moves (m/s), for Doppler. */
  private hearing: Vec = still;
  private forward: Vec = { x: 0, y: 0, z: -1 };
  private hornUntil = 0;
  /** The notes your horn last sounded, Hz (none from a bell). */
  private hornNotes: readonly number[] = [];
  private muffle!: BiquadFilterNode;
  /** The fallback rain: a filtered hiss, until (or unless) the rain model loads. */
  private rainVoice!: GainNode;
  private rainModel: AudioWorkletNode | null = null;
  /** The rain last asked for, for tests: how hard, and whether it's on a roof. */
  private rainLevel = { rain: 0, roof: false };
  private readonly recordings = new Map<AnySampleName, AudioBuffer[]>();
  /**
   * Winter's recordings (specs/48-seasons.md#sound): the season they're wanted for, its loops and
   * ambience once loaded (each a looping source and its gain), and the carolers' next note.
   */
  private season: Season = 'summer';
  private winterLoading: Promise<void> | null = null;
  private winterVoices: Partial<Record<WinterLoopName | WinterAmbienceName, { sources: AudioBufferSourceNode[]; gain: GainNode }>> = {};
  /**
   * Autumn's recordings and Halloween's (specs/52-autumn.md#sound): whether each bank is wanted,
   * their loading, their ambience loops once loaded, the haunted house's organ and the one playing,
   * and how many trick-or-treaters are near. `autumnRound` counts autumns, so a load that finishes
   * after autumn has ended (or ended and come back) is dropped.
   */
  private autumnActive = false;
  private halloweenActive = false;
  /**
   * The island's recordings, loaded the first time they're wanted (specs/45-mesozoic-mountain.md#thunder):
   * the storm's thunder, and the reindeer's grunts the plant eaters borrow outside winter. Loading
   * now, and how many loads have come back short (it stops trying after a few).
   */
  private parkLoading: Promise<void> | null = null;
  private parkFailed = 0;
  /** The thunder alone, for a thunderstorm in town (specs/20-water.md#thunderstorms): loading now, and loads come back short. */
  private thunderLoading: Promise<void> | null = null;
  private thunderFailed = 0;
  private cheerLoading: Promise<void> | null = null;
  private cheerFailed = 0;
  private autumnLoading: Promise<void> | null = null;
  private halloweenLoading: Promise<void> | null = null;
  private autumnRound = 0;
  private autumnVoices: Partial<Record<AutumnAmbienceName | HalloweenAmbienceName, { sources: AudioBufferSourceNode[]; gain: GainNode }>> = {};
  private organSong: AudioBuffer | null = null;
  /** The organ playing, and where (it fades with distance, and follows you as you move about the house). */
  private organPlaying: { src: AudioBufferSourceNode; nodes: AudioNode[]; placed?: { at: Heard; gain: GainNode; panner: PannerNode; air: BiquadFilterNode } } | null = null;
  private kidsNear = 0;
  /** The synthesized wind, standing in until autumn's recorded wind loads. */
  private autumnWindVoice: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  /** A bicycle's recorded skid: whether its tires are sliding now, and when the last skid started. */
  private bikeSkidding = false;
  private lastBikeSkid = -Infinity;
  private carolNext = { at: -1, note: 0 };
  /**
   * The carolers' songs, loaded the first time they're heard; the one being sung (placed where
   * they stand, till when), and until when the handbells play between songs.
   */
  private songs: AudioBuffer[] | null = null;
  private songsLoading: Promise<void> | null = null;
  private singing: { src: AudioBufferSourceNode; gain: GainNode; panner: PannerNode; air: BiquadFilterNode; ends: number; index: number } | null = null;
  private bellsUntil = -1;
  private readonly picker = new Picker();
  /** The last recording played, for tests. */
  private lastSample: AnySampleName | null = null;
  /** Radio chatter: the call playing, and whose calls, newest last (for tests). */
  private radioPlaying: AudioBufferSourceNode | null = null;
  private radios: string[] = [];
  volume = 0.7;
  muted = false;
  /** The car radio's volume, on top of it, and its way into the mix once it's been turned on. */
  radioVolume = 0.7;
  private carRadio: { level: GainNode; duck: GainNode; meter: AnalyserNode; heard: Float32Array<ArrayBuffer>; at: number } | null = null;
  private readonly leveler = new Leveler();
  /** The latest targets, for tests and debugging. */
  last: Mix | null = null;

  /** Creates or resumes the audio context; call from a click. */
  start() {
    if (typeof AudioContext === 'undefined') return;
    // iOS gives a page an "ambient" session that the ring/silent switch silences, so a game
    // could start mute with no hint why: ask to play as media does (Safari 16.4+).
    const session = (globalThis.navigator as { audioSession?: { type: string } } | undefined)?.audioSession;
    if (session && session.type !== 'playback') {
      try {
        session.type = 'playback';
      } catch {
        // Refused: the switch decides, as before.
      }
    }
    if (!this.ctx) this.build(new AudioContext());
    void this.ctx!.resume();
  }

  /**
   * The tab hidden or shown. Hidden, the sound stops at once: the fade to silence runs in the
   * frame loop, and a hidden tab gets no frames.
   */
  hidden(hidden: boolean) {
    if (!this.ctx) return;
    void (hidden ? this.ctx.suspend() : this.ctx.resume());
  }

  get state() {
    return {
      context: this.ctx?.state ?? 'none',
      engineFreq: this.last?.engine.freq ?? 0,
      engineGain: this.last?.engine.gain ?? 0,
      rustle: this.last?.rustle ?? 0,
      tires: { modeled: this.tires !== null, road: this.last?.tires.road ?? 0, squeal: this.last?.squeal ?? 0 },
      engine: this.engineModel,
      samples: this.recordings.size,
      loops: Object.keys(this.engineLoops).length,
      freewheel: this.last?.freewheel.gain ?? 0,
      siren: (this.last?.siren ?? 0) > 0,
      sirenKind: this.last?.sirenKind ?? 'police',
      turbine: this.spooling ? (this.spooling.upSince === null ? 'down' : 'up') : null,
      hornNotes: this.hornNotes,
      turret: this.last?.turret.gain ?? 0,
      vulcan: this.last?.vulcan.gain ?? 0,
      planeLoop: this.last ? (Object.keys(this.last.loops) as LoopName[]).find((k) => this.last!.loops[k].gain > 0) ?? null : null,
      planeLoops: this.last ? (Object.keys(this.last.loops) as LoopName[]).filter((k) => this.last!.loops[k].gain > 0) : [],
      lastSample: this.lastSample,
      radios: [...this.radios],
      recent: [...this.recent],
      horn: this.ctx ? this.ctx.currentTime < this.hornUntil : false,
      /** The stall horn's and clacker's levels (specs/05-flight.md#cockpit-warnings). */
      tones: { stallHorn: this.tones?.horn.gain.value ?? 0, clacker: this.tones?.clacker.gain.value ?? 0 },
      echo: this.echoLevels,
      rain: { model: this.rainModel ? 'modeled' : this.ctx ? 'simple' : 'none', ...this.rainLevel },
      fire: { loaded: this.fire !== null, gain: this.last?.fire.gain ?? 0 },
      burners: {
        loaded: Boolean(this.thruster?.roar.src && this.thruster.rush.src),
        gain: this.last ? this.last.thruster.roar.gain + this.last.thruster.rush.gain + this.last.thruster.rumble : 0,
        cutoff: this.last?.thruster.cutoff ?? 0,
        roar: this.last?.thruster.roar.gain ?? 0,
      },
      ambience: { loaded: Object.keys(this.ambienceLoops).length, ...(this.last?.ambience ?? { birds: 0, crickets: 0, town: 0, surf: 0, underwater: 0 }), cutoff: this.last?.ambienceCutoff ?? 20000 },
      body: { world: this.last?.world ?? unmuffled, own: this.last?.own ?? unmuffled },
    };
  }

  private build(ctx: AudioContext) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    // Gentle compression evens out stacked sounds (specs/10-sound.md#recorded-sounds)...
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.ratio.value = 6;
    // ...but isn't a wall: a few explosions at once still went past full scale. A hard limiter,
    // the very last step, holds them just under it.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1;
    limiter.ratio.value = 20;
    limiter.knee.value = 0;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.1;
    // Under water everything sounds muffled, echoes too.
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 20000;
    this.out.connect(this.muffle).connect(compressor).connect(limiter).connect(ctx.destination);
    const body = () => {
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = 20000;
      tone.Q.value = Math.SQRT1_2;
      const level = ctx.createGain();
      level.gain.value = 1;
      tone.connect(level).connect(this.out);
      return { tone, level };
    };
    this.worldBody = body();
    this.ownBody = body();
    this.master = ctx.createGain();
    this.master.connect(this.worldBody.tone);
    this.own = ctx.createGain();
    this.own.connect(this.ownBody.tone);
    // Echoes of the world's sounds: a street's and a canyon's, with responses made in code, heard
    // through the body as the sounds are. Rain, wind and your own cabin don't echo: it only smeared them.
    const echo = (kind: 'street' | 'canyon') => {
      const [left, right] = impulse(kind, ctx.sampleRate);
      const response = ctx.createBuffer(2, left.length, ctx.sampleRate);
      response.copyToChannel(left, 0);
      response.copyToChannel(right, 1);
      const convolver = ctx.createConvolver();
      convolver.buffer = response;
      this.reverbs[kind] = convolver;
      const send = ctx.createGain();
      send.gain.value = this.echoLevels[kind];
      this.master.connect(send).connect(convolver).connect(this.worldBody.tone);
      return send;
    };
    this.echoes = { street: echo('street'), canyon: echo('canyon') };

    const n = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < n; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = seed / 2147483648 - 1;
    }
    const noiseSource = () => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      src.start();
      return src;
    };
    const voiceTo = (out: AudioNode, input: AudioNode, ...chain: AudioNode[]) => {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      let node = input;
      for (const c of chain) node = node.connect(c) as AudioNode;
      node.connect(gain).connect(out);
      return gain;
    };
    const voice = (input: AudioNode, ...chain: AudioNode[]) => voiceTo(this.master, input, ...chain);
    // Your own vehicle: no echo, and muffled by its body.
    const yours = (input: AudioNode, ...chain: AudioNode[]) => voiceTo(this.own, input, ...chain);
    // At your ear, and the weather: no echo, and not muffled.
    const dry = (input: AudioNode, ...chain: AudioNode[]) => voiceTo(this.out, input, ...chain);
    const filter = (type: BiquadFilterType, frequency: number, q = 1) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = q;
      return f;
    };

    // Engines start as oscillators, and switch to the model once its worklet loads.
    this.engine = oscillatorEngine(ctx, this.own);
    const trafficPanner = headPanner(ctx);
    const trafficAir = airFilter(ctx, 20000);
    trafficPanner.connect(trafficAir).connect(this.master);
    this.traffic = { engine: oscillatorEngine(ctx, trafficPanner), panner: trafficPanner, air: trafficAir };
    this.engineModel = 'simple';
    void this.loadEngines(ctx);
    void this.loadSamples(ctx);
    void this.loadLoops(ctx);
    void this.loadAmbience(ctx);
    void this.loadFire(ctx);
    void this.loadRain(ctx);
    if (this.season === 'winter') this.winterLoading = this.loadWinter(ctx);
    if (this.season === 'autumn') this.autumnLoading = this.loadAutumn(ctx);
    // Halloween asked for before the sound started.
    if (this.season === 'autumn' && this.halloweenActive) this.halloweenLoading = this.loadHalloweenBank(ctx);

    this.squeal = voice(noiseSource(), filter('bandpass', 1500, 9));
    this.crunch = voice(noiseSource(), filter('lowpass', 700, 0.7));
    this.wind = yours(noiseSource(), filter('lowpass', 420, 0.5));
    // Leaves: bright hiss, crackling as slow noise swings its loudness.
    const crackle = ctx.createGain();
    crackle.gain.value = 0.7;
    const swing = ctx.createGain();
    swing.gain.value = 2.5;
    noiseSource().connect(filter('lowpass', 14, 0.7)).connect(swing).connect(crackle.gain);
    this.rustle = voice(noiseSource(), filter('highpass', 1200, 0.5), filter('bandpass', 3400, 0.6), crackle);
    this.rainVoice = dry(noiseSource(), filter('highpass', 1800, 0.4));
    // Boats (specs/40-watercraft.md#sounds). The wash: noise through a band that brightens
    // with speed. The slap: low thumps, as slow noise swings a deep rumble's loudness. The
    // luff: canvas flapping, a band of noise beaten by a fast flutter.
    const washBand = filter('bandpass', 400, 0.9);
    this.wash = { filter: washBand, gain: voice(noiseSource(), filter('highpass', 120, 0.5), washBand) };
    const thump = ctx.createGain();
    thump.gain.value = 0.5;
    const thumps = ctx.createGain();
    thumps.gain.value = 3;
    noiseSource().connect(filter('lowpass', 4, 0.7)).connect(thumps).connect(thump.gain);
    this.slap = voice(noiseSource(), filter('lowpass', 240, 0.9), thump);
    const flap = ctx.createGain();
    flap.gain.value = 0.5;
    const flutter = ctx.createOscillator();
    flutter.type = 'triangle';
    flutter.frequency.value = 7.5;
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    flutter.connect(depth).connect(flap.gain);
    flutter.start();
    this.luff = voice(noiseSource(), filter('bandpass', 650, 0.7), flap);

    // A bicycle's freewheel: one pawl click per 1/60 s, looped and sped up with the wheel.
    const click = ctx.createBuffer(1, Math.round(ctx.sampleRate / 60), ctx.sampleRate);
    const tick = click.getChannelData(0);
    for (let i = 0; i < Math.min(tick.length, ctx.sampleRate * 0.002); i++) tick[i] = data[i] * Math.exp(-i / (ctx.sampleRate * 0.0004));
    const clicks = ctx.createBufferSource();
    clicks.buffer = click;
    clicks.loop = true;
    clicks.start();
    this.freewheel = { src: clicks, gain: voice(clicks, filter('highpass', 1500, 0.7), filter('peaking', 3800, 2)) };
    // The chain: a soft metallic whir over the sprockets.
    this.chain = voice(noiseSource(), filter('bandpass', 2600, 1.6), filter('lowpass', 5000, 0.7));

    const prop = ctx.createOscillator();
    prop.type = 'sawtooth';
    this.prop = { osc: prop, gain: yours(prop, filter('lowpass', 900, 1.5)) };
    prop.start();

    const whine = ctx.createOscillator();
    whine.type = 'sine';
    this.jet = { osc: whine, gain: yours(whine), roar: yours(noiseSource(), filter('bandpass', 700, 0.8)) };
    whine.start();
    this.thruster = thrusterGraph(ctx, this.own, this.noise);
    {
      const panner = headPanner(ctx);
      const air = airFilter(ctx, 20000);
      panner.connect(air).connect(this.master);
      this.otherThruster = { ...thrusterGraph(ctx, panner, this.noise), panner, air };
    }

    // A turret's motor: a buzzing saw, its upper harmonics singing through a resonant filter.
    const motor = ctx.createOscillator();
    motor.type = 'sawtooth';
    this.turretMotor = { osc: motor, gain: yours(motor, filter('lowpass', 1400, 4)) };
    motor.start();

    // The Vulcan: a 100 Hz saw, its rounds, over a roar of noise; the seeker: a soft square tone.
    const buzz = ctx.createOscillator();
    buzz.type = 'sawtooth';
    this.vulcan = { osc: buzz, gain: voice(buzz, filter('lowpass', 2200, 1.2)), roar: voice(noiseSource(), filter('bandpass', 900, 0.7)) };
    buzz.start();
    const tone = ctx.createOscillator();
    tone.type = 'square';
    this.seekerTone = { osc: tone, gain: dry(tone, filter('lowpass', 2500, 0.7)) };
    tone.start();
    // The variometer: a sine through a gate swung between 0 and 1 by a square wave.
    const beep = ctx.createOscillator();
    beep.type = 'sine';
    const gate = ctx.createGain();
    gate.gain.value = 0.5;
    const pulse = ctx.createOscillator();
    pulse.type = 'square';
    const half = ctx.createGain();
    half.gain.value = 0.5;
    pulse.connect(half).connect(gate.gain);
    this.varioTone = { osc: beep, gate: pulse, gain: dry(beep, gate) };
    beep.start();
    pulse.start();

    // NPC airplanes in the pattern: a propeller drone, placed where the airplane is.
    const drone = ctx.createOscillator();
    drone.type = 'sawtooth';
    const dronePanner = headPanner(ctx);
    const droneAir = airFilter(ctx, 20000);
    dronePanner.connect(droneAir).connect(this.master);
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0;
    drone.connect(filter('lowpass', 700, 1.2)).connect(droneGain).connect(dronePanner);
    drone.start();
    this.aircraft = { osc: drone, gain: droneGain, panner: dronePanner, air: droneAir };

    // Sirens: your cruiser's, and the two nearest in town, placed where they are.
    this.siren = sirenVoice(ctx, this.master, 0);
    this.sirens = [1.3, 2.7].map((lead) => {
      const panner = headPanner(ctx);
      const air = airFilter(ctx, 20000);
      panner.connect(air).connect(this.master);
      return { ...sirenVoice(ctx, panner, lead), panner, air };
    });
  }

  /** Where the listener is and which way it faces; call every frame before placing sounds. */
  listen(eye: Vec, forward: Vec, velocity: Vec = still) {
    this.eye = { x: eye.x, y: eye.y, z: eye.z };
    this.forward = { x: forward.x, y: forward.y, z: forward.z };
    this.hearing = { x: velocity.x, y: velocity.y, z: velocity.z };
    // The organ goes on for minutes: it follows you about the house, and fades as you leave.
    const organ = this.organPlaying?.placed;
    if (organ && this.ctx) {
      const t = this.ctx.currentTime;
      this.place(organ.panner, organ.air, organ.at, t);
      organ.gain.gain.setTargetAtTime(organRules.level * attenuate(this.distanceTo(organ.at), organRules.range), t, smooth);
    }
  }

  /**
   * The nearest other player's jet pack or Steelsuit's armor, `burn` 0–1, roaring where they fly
   * (fading by 150 m, shifting as they pass), or none; call every frame.
   */
  thrusterAt(at: Heard | null, burn: number) {
    const ctx = this.ctx,
      jet = this.otherThruster;
    if (!ctx || !jet) return;
    const t = ctx.currentTime;
    const near = at ? attenuate(this.distanceTo(at), 150) : 0;
    const shift = at ? this.shift(at) : 1;
    this.drive(jet, thrusterVoice(near > 0 ? burn : 0), near, shift, t);
    if (at) this.place(jet.panner, jet.air, at, t);
  }

  /** Moves a thruster's layers toward `m`, at `level` and played `shift` faster. */
  private drive(voice: ThrusterVoice, m: Mix['thruster'], level: number, shift: number, t: number) {
    const set = (p: AudioParam, v: number) => p.setTargetAtTime(v, t, smooth);
    set(voice.tone.frequency, m.cutoff);
    set(voice.roar.gain.gain, m.roar.gain * level);
    set(voice.rush.gain.gain, m.rush.gain * level);
    set(voice.rumble.gain, m.rumble * level * rumbleLevel);
    for (const f of voice.low) set(f.frequency, m.rumbleTop ?? 140);
    if (voice.roar.src) set(voice.roar.src.playbackRate, m.roar.rate * shift);
    if (voice.rush.src) set(voice.rush.src.playbackRate, m.rush.rate * shift);
  }

  /**
   * Steelsuit's burners (specs/37-superheroes.md#flying): taking off, and kicking into a boost,
   * light them with a deep whump; call every frame.
   */
  burners(flying: boolean, boost: boolean) {
    const was = this.lit;
    this.lit = { flying, boost: flying && boost };
    if (!this.ctx) return;
    if (flying && !was.flying) this.ignite(0.55);
    else if (flying && boost && !was.boost) this.ignite(0.8);
  }

  /** A rocket lighting: the recorded launch slowed right down, or a low thump and a roar of noise. */
  private ignite(level: number) {
    if (this.play('launch', level, 'own', 0.6)) return;
    this.tone(55, level * 0.6, 0.3);
    this.burst(level * 0.4, 400, 0.4);
  }

  /** The pitch factor for a sound at `p` as the listener hears it: its Doppler shift (1 for your own). */
  private shift(p: Heard | Bus | null) {
    return p && typeof p === 'object' ? doppler(this.eye, this.hearing, p, p.v ?? still) : 1;
  }

  /** A voice that stays (an engine, a siren, a fire): placed where it is, its highs soaked up by the air between. */
  private place(panner: PannerNode, air: BiquadFilterNode, at: Vec, t: number) {
    placePanner(panner, toListener(this.eye, this.forward, at), t);
    air.frequency.setTargetAtTime(airCutoff(this.distanceTo(at)), t, smooth);
  }

  /** How much street and canyon echo to send (0–1 each). */
  echo(levels: { street: number; canyon: number }) {
    // Kept even before the audio starts, so the first sounds already echo.
    this.echoLevels = levels;
    const ctx = this.ctx;
    if (!ctx) return;
    this.echoes.street.gain.setTargetAtTime(levels.street, ctx.currentTime, 0.5);
    this.echoes.canyon.gain.setTargetAtTime(levels.canyon, ctx.currentTime, 0.5);
  }

  /**
   * The output for a sound at a world position; straight to the world's mix when it's the
   * player's own out in the world, or to the bus it's on (see `Bus`).
   */
  private at(position: Vec | Bus | null): AudioNode {
    const ctx = this.ctx!;
    if (position === 'own') return this.own;
    if (position === 'cockpit') return this.out;
    if (!position) return this.master;
    const panner = headPanner(ctx);
    placePanner(panner, toListener(this.eye, this.forward, position), ctx.currentTime, 0);
    panner.connect(this.master);
    // Far off, the air has taken its highs.
    const cutoff = airCutoff(this.distanceTo(position));
    if (cutoff >= airFloor) return panner;
    const air = airFilter(ctx, cutoff);
    air.connect(panner);
    this.chains.set(air, [panner]);
    return air;
  }

  /** Nodes that go with a one-shot's output, let go with it. */
  private readonly chains = new WeakMap<AudioNode, AudioNode[]>();

  /** Disconnects a finished one-shot's nodes (never a bus it went out on). */
  private release(...nodes: AudioNode[]) {
    for (const n of nodes)
      if (n !== this.master && n !== this.own && n !== this.out) {
        n.disconnect();
        for (const c of this.chains.get(n) ?? []) c.disconnect();
      }
  }

  /** The distance from the listener to a world position. */
  private distanceTo(p: Vec) {
    return Math.hypot(p.x - this.eye.x, p.y - this.eye.y, p.z - this.eye.z);
  }

  /** Loads the rain model; until it runs, or if it can't, the hiss stands in. */
  private async loadRain(ctx: AudioContext) {
    try {
      await ctx.audioWorklet.addModule(rainWorklet);
      const node = new AudioWorkletNode(ctx, 'rain', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { seed: 7 } });
      node.connect(this.out);
      this.rainVoice.gain.cancelScheduledValues(ctx.currentTime);
      this.rainVoice.gain.setValueAtTime(0, ctx.currentTime);
      this.rainModel = node;
    } catch (e) {
      console.warn('Rain model unavailable; using a simple rain hiss.', e);
    }
  }

  /** This browser's MP3 start delay (s) by sample rate, measured once on the reference chirp. */
  private delays = new Map<number, Promise<number>>();
  /**
   * A decoder for each sample rate: decoded at the context's rate (48 kHz, say) a sound takes
   * twice the memory it does at its own, and playback resamples it just as well.
   */
  private decoders = new Map<number, BaseAudioContext>();

  private decoder(ctx: AudioContext, rate: number): BaseAudioContext {
    let d = this.decoders.get(rate);
    if (!d) {
      d = typeof OfflineAudioContext === 'undefined' ? ctx : new OfflineAudioContext(1, 1, rate);
      this.decoders.set(rate, d);
    }
    return d;
  }

  private codecDelay(ctx: AudioContext, rate: number) {
    let delay = this.delays.get(rate);
    if (!delay) {
      delay = (async () => {
        try {
          const response = await fetch(`${import.meta.env.BASE_URL}audio/${calibrationFile(rate)}`);
          if (!response.ok) throw new Error(`${calibrationFile(rate)}: ${response.status}`);
          const buffer = await this.decoder(ctx, rate).decodeAudioData(await response.arrayBuffer());
          return measureDelay(buffer.getChannelData(0), buffer.sampleRate);
        } catch (e) {
          // As Chromium and Firefox leave it.
          console.warn('Could not measure the MP3 start delay; assuming 1105 samples.', e);
          return 1105 / rate;
        }
      })();
      this.delays.set(rate, delay);
    }
    return delay;
  }

  /** Fetches and decodes a recording, cut to just the sound (see encoded.ts). */
  async decode(ctx: AudioContext, file: string, rate: number) {
    const response = await fetch(`${import.meta.env.BASE_URL}audio/${file}`);
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    const [decoded, delay] = await Promise.all([this.decoder(ctx, rate).decodeAudioData(await response.arrayBuffer()), this.codecDelay(ctx, rate)]);
    const sound = encoded[file];
    if (!sound) return decoded;
    const { start, length } = trimRange(sound, rate, decoded.sampleRate, delay);
    const n = Math.max(1, Math.min(length, decoded.length - start));
    const out = ctx.createBuffer(1, n, decoded.sampleRate);
    const cut = decoded.getChannelData(0).subarray(start, start + n);
    // At its sound's loudness, whatever its own (specs/10-sound.md#loudness).
    const gain = gainOf(file, loudnessOf(file));
    out.copyToChannel(gain === 1 ? cut : cut.map((v) => v * gain), 0);
    return out;
  }

  /**
   * Loads the island's recordings (the storm's thunder, the plant eaters' borrowed grunts) the first
   * time the storm or the island is near; again if a season's end let the grunts go. Cheap to call
   * every frame.
   */
  loadPark() {
    const ctx = this.ctx;
    if (!ctx || this.parkLoading || this.parkFailed >= 3) return;
    const has = () => (Object.keys(stormSamples) as (keyof typeof stormSamples)[]).every((n) => this.recordings.has(n)) && this.recordings.has('reindeer');
    if (has()) return;
    this.parkLoading = Promise.all([
      this.loadSets(ctx, stormSamples, () => true),
      this.recordings.has('reindeer') ? Promise.resolve() : this.loadSets(ctx, { reindeer: winterSamples.reindeer }, () => true),
    ]).then(() => {
      if (!has()) this.parkFailed++;
      this.parkLoading = null;
    });
  }

  /** Loads the crowd's cheer alone, for the Dipsea on a summer morning (specs/60-dipsea.md#the-start). Cheap to call often. */
  loadCheer() {
    const ctx = this.ctx;
    if (!ctx || this.cheerLoading || this.recordings.has('crowdCheer') || this.cheerFailed >= 3) return;
    this.cheerLoading = this.loadSets(ctx, { crowdCheer: winterSamples.crowdCheer }, () => true).then(() => {
      if (!this.recordings.has('crowdCheer')) this.cheerFailed++;
      this.cheerLoading = null;
    });
  }

  /**
   * Loads the thunder alone, the first time a thunderstorm comes to town (specs/20-water.md#thunderstorms),
   * without the island's grunts. Cheap to call every frame.
   */
  loadThunder() {
    const ctx = this.ctx;
    if (!ctx || this.thunderLoading || this.parkLoading || this.thunderFailed >= 3) return;
    const has = () => (Object.keys(stormSamples) as (keyof typeof stormSamples)[]).every((n) => this.recordings.has(n));
    if (has()) return;
    this.thunderLoading = this.loadSets(ctx, stormSamples, () => true).then(() => {
      if (!has()) this.thunderFailed++;
      this.thunderLoading = null;
    });
  }

  /** Settles once the island's recordings, if asked for, are in (for tests). */
  get parkReady(): Promise<void> {
    return this.parkLoading ?? Promise.resolve();
  }

  /** Whether winter's recordings are in (for tests and the debug panel). */
  get winterLoaded() {
    return Object.keys(winterSamples).some((n) => this.recordings.has(n as WinterSampleName)) || Object.keys(this.winterVoices).length > 0;
  }

  /** Whether autumn's seasonal bank is wanted, loading or loaded (specs/52-autumn.md#sound). */
  get autumnLoaded() {
    return this.autumnActive;
  }

  /** Whether Halloween's lazy-loaded bank is wanted, loading or loaded (only while autumn lasts). */
  get halloweenLoaded() {
    return this.halloweenActive;
  }

  /**
   * Loads Halloween's recordings the first time a Halloween scene is near in autumn (later calls
   * do nothing); they're let go when autumn ends.
   */
  loadHalloween() {
    if (this.season !== 'autumn' || this.halloweenActive) return;
    this.halloweenActive = true;
    this.halloweenLoading = this.ctx ? this.loadHalloweenBank(this.ctx) : null;
  }

  /** Settles once Halloween's recordings, if asked for, are in (for tests). */
  get halloweenReady(): Promise<void> {
    return this.halloweenLoading ?? Promise.resolve();
  }

  /**
   * The season: winter's and autumn's banks load only in their season and are released when it
   * leaves, so summer decodes exactly what it always has (specs/48-seasons.md, specs/52-autumn.md).
   */
  setSeason(season: Season): Promise<void> {
    if (season === this.season) return this.winterLoading ?? Promise.resolve();
    this.season = season;
    // Release winter bank whenever leaving winter.
    if (season !== 'winter') {
      this.winterLoading = null;
      this.stopSinging();
      this.songs = null;
      this.bellsUntil = -1;
      for (const name of Object.keys(winterSamples) as WinterSampleName[]) this.recordings.delete(name);
      for (const voice of Object.values(this.winterVoices)) {
        for (const src of voice.sources) {
          src.stop();
          src.disconnect();
        }
        voice.gain.disconnect();
      }
      this.winterVoices = {};
    }
    // Release autumn's and Halloween's banks whenever leaving autumn.
    if (season !== 'autumn') this.releaseAutumn();
    if (season === 'winter') {
      this.winterLoading = this.ctx ? this.loadWinter(this.ctx) : null;
      return this.winterLoading ?? Promise.resolve();
    }
    if (season === 'autumn') {
      this.autumnActive = true;
      this.autumnLoading = this.ctx ? this.loadAutumn(this.ctx) : null;
      return this.autumnLoading ?? Promise.resolve();
    }
    return Promise.resolve();
  }

  /** Lets go of autumn's and Halloween's recordings and stops their voices. */
  private releaseAutumn() {
    this.autumnRound++;
    this.autumnActive = false;
    this.halloweenActive = false;
    this.autumnLoading = null;
    this.halloweenLoading = null;
    for (const name of [...Object.keys(autumnSamples), ...Object.keys(halloweenSamples)] as (AutumnSampleName | HalloweenSampleName)[]) this.recordings.delete(name);
    for (const voice of Object.values(this.autumnVoices)) {
      for (const src of voice.sources) {
        src.stop();
        src.disconnect();
      }
      voice.gain.disconnect();
    }
    this.autumnVoices = {};
    this.stopOrgan();
    this.organSong = null;
    this.kidsNear = 0;
    if (this.autumnWindVoice) {
      this.autumnWindVoice.src.stop();
      this.autumnWindVoice.src.disconnect();
      this.autumnWindVoice.gain.disconnect();
      this.autumnWindVoice = null;
    }
  }

  /**
   * A looping recording started silent, for a seasonal bank. Ambience (`wide`) plays twice, from
   * points apart and panned apart, as the summer ambience does.
   */
  private seasonalLoop(ctx: AudioContext, buffer: AudioBuffer, wide: boolean) {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(wide ? (this.ambienceTone ?? this.out) : this.master);
    const sources = (wide ? [[0, -0.6], [0.47, 0.6]] : [[0, 0]]).map(([offset, side]) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const pan = ctx.createStereoPanner();
      pan.pan.value = side;
      src.connect(pan).connect(gain);
      src.start(0, offset * buffer.duration);
      return src;
    });
    return { sources, gain };
  }

  /** Decodes some seasonal sets into `recordings`, keeping them only while `still()`; a set that fails stays synthesized. */
  private async loadSets<N extends AnySampleName>(ctx: AudioContext, bank: Record<N, { rate: number; files: string[] }>, still: () => boolean) {
    await Promise.all(
      (Object.keys(bank) as N[]).map(async (name) => {
        try {
          const buffers = await Promise.all(bank[name].files.map((file) => this.decode(ctx, file, bank[name].rate)));
          if (still()) this.recordings.set(name, buffers);
        } catch (e) {
          console.warn(`Recorded ${name} sound unavailable; using a synthesized one.`, e);
        }
      }),
    );
  }

  /** Decodes some of autumn's or Halloween's ambience and starts it, silent until wanted. */
  private async loadAutumnLoops<N extends AutumnAmbienceName | HalloweenAmbienceName>(ctx: AudioContext, bank: Record<N, { rate: number; file: string }>, still: () => boolean) {
    await Promise.all(
      (Object.keys(bank) as N[]).map(async (name) => {
        try {
          const buffer = await this.decode(ctx, bank[name].file, bank[name].rate);
          if (!still() || this.autumnVoices[name]) return;
          this.autumnVoices[name] = this.seasonalLoop(ctx, buffer, true);
        } catch (e) {
          console.warn(`Autumn ${name} sound unavailable.`, e);
        }
      }),
    );
  }

  /** Decodes Halloween's sets, its kids playing and the organ; released when autumn ends. */
  private async loadHalloweenBank(ctx: AudioContext) {
    const round = this.autumnRound;
    const still = () => this.season === 'autumn' && this.autumnRound === round;
    await Promise.all([
      this.loadSets(ctx, halloweenSamples, still),
      this.loadAutumnLoops(ctx, halloweenAmbience, still),
      (async () => {
        try {
          const [organ] = await Promise.all(halloweenSongs.organ.files.map((f) => this.decode(ctx, f, halloweenSongs.organ.rate)));
          if (still()) this.organSong = organ;
        } catch (e) {
          console.warn('The organ is unavailable; its short chord plays instead.', e);
        }
      })(),
    ]);
  }

  /**
   * Decodes autumn's sets and its wind, released when autumn ends; until the wind loads, a band of
   * noise stands in for it.
   */
  private async loadAutumn(ctx: AudioContext) {
    this.autumnActive = true;
    this.autumnWind(ctx);
    const round = this.autumnRound;
    const still = () => this.season === 'autumn' && this.autumnRound === round;
    await Promise.all([this.loadSets(ctx, autumnSamples, still), this.loadAutumnLoops(ctx, autumnAmbience, still)]);
  }

  /** The synthesized stand-in for autumn's wind. */
  private autumnWind(ctx: AudioContext) {
    if (this.autumnWindVoice || !this.noise || !this.out) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.out);
    src.start();
    this.autumnWindVoice = { src, gain, filter };
  }

  /** Swells autumn wind and Diablo gusts (0 outside autumn): the recording once loaded, noise until then. */
  setAutumnWind(level: number, gust = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const target = this.season === 'autumn' ? Math.max(0, Math.min(1, level + gust * 0.6)) : 0;
    const recorded = this.autumnVoices.windAutumn;
    if (recorded) {
      recorded.gain.gain.setTargetAtTime(target * 0.3, t, 0.5);
      // Gusts blow it a little faster and higher.
      for (const src of recorded.sources) src.playbackRate.setTargetAtTime(1 + 0.12 * gust, t, 0.8);
    }
    const v = this.autumnWindVoice;
    if (!v) return;
    v.gain.gain.setTargetAtTime(recorded ? 0 : target * 0.14, t, 0.35);
    v.filter.frequency.setTargetAtTime(380 + target * 520 + gust * 280, t, 0.3);
  }

  /** The kids playing, faded in by how many trick-or-treaters are near you (0 out of autumn). */
  setKidsNear(count: number) {
    this.kidsNear = this.season === 'autumn' ? Math.max(0, count) : 0;
    const voice = this.autumnVoices.kidsPlaying;
    if (!voice || !this.ctx) return;
    // A few kids are heard; a crowd of them no louder than this.
    voice.gain.gain.setTargetAtTime(0.32 * Math.min(1, this.kidsNear / 8) ** 0.7, this.ctx.currentTime, 0.8);
  }

  /**
   * The haunted house's organ, from the start, where it plays: the opening of Bach's Toccata and
   * Fugue once Halloween's recordings are in (false until then, the short chord playing instead).
   */
  organ(at: Heard | null = null) {
    const ctx = this.ctx;
    if (!ctx) return false;
    const buffer = this.organSong;
    if (!buffer) {
      this.halloweenCue('organShort', at);
      return false;
    }
    this.stopOrgan();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    let playing: NonNullable<typeof this.organPlaying>;
    if (at) {
      // Placed where it plays, as a voice that stays: as loud as it is near, and moving as you do.
      gain.gain.value = organRules.level * attenuate(this.distanceTo(at), organRules.range);
      const panner = headPanner(ctx);
      const air = airFilter(ctx, airCutoff(this.distanceTo(at)));
      placePanner(panner, toListener(this.eye, this.forward, at), ctx.currentTime, 0);
      src.connect(gain).connect(air).connect(panner).connect(this.master);
      playing = { src, nodes: [src, gain, air, panner], placed: { at, gain, panner, air } };
    } else {
      gain.gain.value = organRules.level;
      src.connect(gain).connect(this.master);
      playing = { src, nodes: [src, gain] };
    }
    src.start();
    this.organPlaying = playing;
    src.onended = () => {
      if (this.organPlaying !== playing) return;
      this.release(...playing.nodes);
      this.organPlaying = null;
    };
    return true;
  }

  private stopOrgan() {
    const playing = this.organPlaying;
    if (!playing) return;
    this.organPlaying = null;
    playing.src.stop();
    this.release(...playing.nodes);
  }

  /** A leaf pile bursting. */
  leafPile(at: Heard | null = null) {
    if (!this.ctx) return;
    const level = at ? attenuate(this.distanceTo(at), 55) : 1;
    if (level <= 0) return;
    if (!this.play('leafPile', 0.5 * level, at)) this.leafCrunch(0.28 * level, 0.32, at);
  }

  /** Daytime crow caw from nearby trees in autumn. */
  crow(at: Heard | null = null) {
    const ctx = this.ctx;
    if (!ctx) return;
    const level = at ? attenuate(this.distanceTo(at), 110) : 1;
    if (level <= 0) return;
    if (this.play('crow', 0.45 * level, at)) return;
    const out = this.at(at);
    const now = ctx.currentTime;
    for (let k = 0; k < 2; k++) {
      const t = now + k * 0.34;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(760, t);
      osc.frequency.exponentialRampToValueAtTime(510, t + 0.22);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1350;
      bp.Q.value = 2.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.08 * level, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      osc.connect(bp).connect(g).connect(out);
      osc.start(t);
      osc.stop(t + 0.26);
      if (k === 1) osc.onended = () => this.release(bp, out);
    }
  }

  /** Nighttime owl hoot in the woods in autumn. */
  owl(at: Heard | null = null) {
    const ctx = this.ctx;
    if (!ctx) return;
    const level = at ? attenuate(this.distanceTo(at), 130) : 1;
    if (level <= 0) return;
    if (this.play('owl', 0.4 * level, at)) return;
    const out = this.at(at);
    const now = ctx.currentTime;
    const notes: [number, number, number][] = [
      [0, 0.26, 370],
      [0.42, 0.16, 355],
      [0.64, 0.45, 330],
    ];
    notes.forEach(([off, dur, freq], idx) => {
      const t = now + off;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.linearRampToValueAtTime(freq * 0.94, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.07 * level, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + dur + 0.02);
      if (idx === notes.length - 1) osc.onended = () => this.release(g, out);
    });
  }

  /**
   * A Halloween one-shot, `delay` s from now: its recording once Halloween's are in, synthesized
   * (at once) until then.
   */
  halloweenCue(kind: HalloweenSampleName, at: Heard | null = null, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const level = at ? attenuate(this.distanceTo(at), 75) : 1;
    if (level <= 0) return;
    if (this.play(kind, halloweenLevels[kind] * level, at, 1, delay)) return;
    const now = ctx.currentTime;
    if (kind === 'knock') {
      for (let k = 0; k < 3; k++) this.burst(0.18 * level, 320, 0.05, 'bandpass', at, k * 0.14);
      return;
    }
    if (kind === 'doorbell') {
      const out = this.at(at);
      [659.25, 523.25].forEach((freq, i) => {
        const t = now + i * 0.26;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.12 * level, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
        osc.connect(g).connect(out);
        osc.start(t);
        osc.stop(t + 0.58);
        osc.onended = () => (i === 1 ? this.release(osc, g, out) : this.release(osc, g));
      });
      return;
    }
    if (kind === 'organShort') {
      const out = this.at(at);
      for (const freq of [146.83, 220, 293.66, 349.23]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = freq;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1100;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, now);
        g.gain.linearRampToValueAtTime(0.04 * level, now + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
        osc.connect(lp).connect(g).connect(out);
        osc.start(now);
        osc.stop(now + 1.45);
        osc.onended = () => (freq === 349.23 ? this.release(osc, lp, g, out) : this.release(osc, lp, g));
      }
      return;
    }
    if (kind === 'smash') {
      if (!this.play('slime', 0.35 * level, at)) this.burst(0.24 * level, 420, 0.18, 'lowpass', at);
      return;
    }
    if (kind === 'doorCreak' || kind === 'ghostScream' || kind === 'witchLaugh') {
      const out = this.at(at);
      const osc = ctx.createOscillator();
      osc.type = kind === 'ghostScream' ? 'sine' : 'sawtooth';
      const f0 = kind === 'doorCreak' ? 280 : kind === 'ghostScream' ? 680 : 520;
      const f1 = kind === 'doorCreak' ? 420 : kind === 'ghostScream' ? 320 : 280;
      const dur = kind === 'ghostScream' ? 1.1 : 0.65;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + dur);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = kind === 'doorCreak' ? 900 : 1200;
      bp.Q.value = 3;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(0.08 * level, now + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(bp).connect(g).connect(out);
      osc.start(now);
      osc.stop(now + dur + 0.03);
      osc.onended = () => this.release(osc, bp, g, out);
      return;
    }
    // houseDoorOpen, trickOrTreat, kidsLaugh: light cheerful chime/crackle cue.
    this.burst(0.1 * level, kind === 'houseDoorOpen' ? 500 : 1600, 0.16, 'bandpass', at);
  }

  private leafCrunch(gainLevel: number, duration: number, at: Heard | null) {
    const grains = duration > 0.15 ? 4 : 2;
    for (let i = 0; i < grains; i++) {
      this.burst(gainLevel * (1 - i * 0.15), 2600 + i * 450, Math.min(0.09, duration / grains), 'bandpass', at, i * (duration / (grains * 1.4)));
    }
  }

  /** Decodes winter's sets, loops and ambience; anything that fails stays synthesized or silent. */
  private async loadWinter(ctx: AudioContext) {
    const still = () => this.season === 'winter';
    const loopOf = async (name: WinterLoopName | WinterAmbienceName, file: string, rate: number, wide: boolean) => {
      try {
        const buffer = await this.decode(ctx, file, rate);
        if (!still() || this.winterVoices[name]) return;
        this.winterVoices[name] = this.seasonalLoop(ctx, buffer, wide);
      } catch (e) {
        console.warn(`Winter ${name} sound unavailable.`, e);
      }
    };
    await Promise.all([
      this.loadSets(ctx, winterSamples, still),
      ...(Object.keys(winterLoops) as WinterLoopName[]).map((name) => loopOf(name, winterLoops[name].file, winterLoops[name].rate, false)),
      ...(Object.keys(winterAmbience) as WinterAmbienceName[]).map((name) => loopOf(name, winterAmbience[name].file, winterAmbience[name].rate, true)),
    ]);
  }

  /** Plays one of winter's recordings (a ski turn, a skate's push, Santa's laugh…), if loaded. */
  cue(name: WinterSampleName, level = 0.5, at: Heard | null = null) {
    if (!this.ctx) return false;
    const heard = at ? attenuate(this.distanceTo(at), 80) : 1;
    return heard > 0 && this.play(name, level * heard, at);
  }

  /**
   * Handbells by the carolers (specs/48-seasons.md#sound): "Jingle Bells" (Pierpont, 1857, in the
   * public domain), synthesized a note at a time while called each frame, with a rest between
   * choruses. Each note is a bell: a few inharmonic partials dying away.
   */
  carol(at: Heard): Promise<void> | undefined {
    const ctx = this.ctx;
    if (!ctx) return undefined;
    const level = attenuate(this.distanceTo(at), 70);
    const now = ctx.currentTime;
    // The songs load the first time the carolers are heard.
    if (!this.songs && !this.songsLoading && this.season === 'winter' && level > 0) {
      this.songsLoading = this.loadSongs(ctx);
      return this.songsLoading;
    }
    const sung = this.singing;
    if (sung) {
      this.place(sung.panner, sung.air, at, now);
      sung.gain.gain.setTargetAtTime(level * 0.5, now, smooth);
      if (now < sung.ends) return undefined;
      this.stopSinging();
      // A chorus of handbells between songs.
      this.bellsUntil = now + jingleBellsLength * carolBeat;
      this.carolNext = { at: now + 0.05, note: 0 };
      this.lastSong = sung.index;
    }
    if (this.songs?.length && now >= this.bellsUntil) {
      this.sing((this.lastSong + 1) % this.songs.length, at, level);
      return undefined;
    }
    if (this.carolNext.at < now - 1) this.carolNext = { at: now + 0.05, note: 0 };
    if (level <= 0) return undefined;
    // Schedule what falls due in the next half second.
    while (this.carolNext.at < now + 0.5) {
      const [midi, beats] = jingleBells[this.carolNext.note];
      if (midi > 0) {
        this.bell(midi, this.carolNext.at, level * 0.12, at);
        this.choir(midi, this.carolNext.at, beats * carolBeat, level, at);
      }
      this.carolNext.at += beats * carolBeat;
      this.carolNext.note = (this.carolNext.note + 1) % jingleBells.length;
    }
    return undefined;
  }

  private lastSong = -1;

  /** Decodes the carolers' songs; while winter lasts they're kept. */
  private async loadSongs(ctx: AudioContext) {
    try {
      const buffers = await Promise.all(winterSongs.carols.files.map((f) => this.decode(ctx, f, winterSongs.carols.rate)));
      if (this.season === 'winter') this.songs = buffers;
    } catch (e) {
      console.warn('Carols unavailable; the handbells play instead.', e);
    } finally {
      this.songsLoading = null;
    }
  }

  /** Starts song `index` where the carolers stand. */
  private sing(index: number, at: Heard, level: number) {
    const ctx = this.ctx!;
    const buffer = this.songs![index];
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = level * 0.5;
    const panner = headPanner(ctx);
    const air = airFilter(ctx, 20000);
    src.connect(gain).connect(panner).connect(air).connect(this.master);
    this.place(panner, air, at, ctx.currentTime);
    src.start();
    this.singing = { src, gain, panner, air, ends: ctx.currentTime + buffer.duration, index };
  }

  private stopSinging() {
    const s = this.singing;
    if (!s) return;
    s.src.stop();
    this.release(s.src, s.gain, s.panner, s.air);
    this.singing = null;
  }

  /**
   * The carolers singing a note of the bells' tune (specs/48-seasons.md#sound): the tune an octave
   * under the bells and a third under that, each part two sawtooth voices a little apart with a
   * shared vibrato, through an "oh" vowel's two formants, held for `length` s.
   */
  private choir(midi: number, t: number, length: number, level: number, at: Heard) {
    const ctx = this.ctx!;
    const out = this.at(at);
    const nodes: AudioNode[] = [];
    const tune = midi - 12;
    const parts = [tune, tune + (choirThird[tune % 12] ?? -3)];
    const end = t + length * 0.92;
    // The vowel: two formants, summed.
    const vowel = ctx.createGain();
    for (const [freq, q, loud] of choirFormants) {
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = freq;
      band.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = loud;
      vowel.connect(band).connect(g).connect(out);
      nodes.push(band, g);
    }
    nodes.push(vowel);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level * 0.05, t + 0.08);
    env.gain.setValueAtTime(level * 0.05, end);
    env.gain.exponentialRampToValueAtTime(0.0001, end + 0.15);
    env.connect(vowel);
    nodes.push(env);
    const vibrato = ctx.createOscillator();
    vibrato.type = 'sine';
    vibrato.frequency.value = 5.2;
    const depth = ctx.createGain();
    depth.gain.value = 1.6;
    vibrato.connect(depth);
    vibrato.start(t);
    vibrato.stop(end + 0.2);
    nodes.push(vibrato, depth);
    let left = 0;
    for (const part of parts)
      for (const cents of [-7, 7]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = 440 * 2 ** ((part - 69) / 12) * 2 ** (cents / 1200);
        depth.connect(osc.frequency);
        osc.connect(env);
        osc.start(t);
        osc.stop(end + 0.2);
        nodes.push(osc);
        left++;
        osc.onended = () => {
          if (--left === 0) this.release(...nodes, out);
        };
      }
  }

  private bell(midi: number, t: number, level: number, at: Heard) {
    const ctx = this.ctx!;
    const f = 440 * 2 ** ((midi - 69) / 12);
    const out = this.at(at);
    const nodes: AudioNode[] = [];
    let left = 0;
    for (const [ratio, loud, decay] of bellPartials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f * ratio;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(level * loud, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + decay + 0.05);
      nodes.push(osc, gain);
      left++;
      osc.onended = () => {
        if (--left === 0) this.release(...nodes, out);
      };
    }
  }

  /** Fetches and decodes every recording; a set that fails stays synthesized. */
  private async loadSamples(ctx: AudioContext) {
    await Promise.all(
      (Object.keys(samples) as SampleName[]).map(async (name) => {
        try {
          const buffers = await Promise.all(samples[name].files.map((file) => this.decode(ctx, file, samples[name].rate)));
          this.recordings.set(name, buffers);
        } catch (e) {
          console.warn(`Recorded ${name} sound unavailable; using a synthesized one.`, e);
        }
      }),
    );
  }

  /**
   * Fetches the ambience's loops and starts them, silent until wanted. Each plays twice, from
   * points apart in the loop and panned left and right, so a mono recording sounds wide.
   */
  private async loadAmbience(ctx: AudioContext) {
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 20000;
    tone.Q.value = 0.7;
    tone.connect(this.out);
    this.ambienceTone = tone;
    await Promise.all(
      (Object.keys(ambience) as AmbienceName[]).map(async (name) => {
        try {
          const buffer = await this.decode(ctx, ambience[name].file, ambience[name].rate);
          const gain = ctx.createGain();
          gain.gain.value = 0;
          gain.connect(tone);
          for (const [offset, side] of [
            [0, -0.6],
            [0.47, 0.6],
          ]) {
            const src = ctx.createBufferSource();
            src.buffer = buffer;
            src.loop = true;
            const pan = ctx.createStereoPanner();
            pan.pan.value = side;
            src.connect(pan).connect(gain);
            src.start(0, offset * buffer.duration);
          }
          this.ambienceLoops[name] = gain;
        } catch (e) {
          console.warn(`Ambience ${name} unavailable.`, e);
        }
      }),
    );
  }

  /** Fetches the fire's loop and starts it, silent until a fire is near. */
  private async loadFire(ctx: AudioContext) {
    try {
      const buffer = await this.decode(ctx, fireLoop.file, fireLoop.rate);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = headPanner(ctx);
      const air = airFilter(ctx, 20000);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(gain).connect(panner).connect(air).connect(this.master);
      src.start();
      this.fire = { gain, panner, air };
      // The burners' roar, yours and another player's, each from its own point in the loop.
      if (this.thruster) attachLayer(ctx, this.thruster.roar, buffer, 0.4);
      if (this.otherThruster) attachLayer(ctx, this.otherThruster.roar, buffer, 0.75);
    } catch (e) {
      console.warn('Fire sound unavailable.', e);
    }
  }

  /** Fetches and decodes the airplane engine loops and starts them, silent until wanted. */
  private async loadLoops(ctx: AudioContext) {
    await Promise.all(
      (Object.keys(loops) as LoopName[]).map(async (name) => {
        try {
          const buffer = await this.decode(ctx, loops[name].file, loops[name].rate);
          const gain = ctx.createGain();
          gain.gain.value = 0;
          // Filtered as the mix asks (a jet's whine low-passed until the throttle opens it up),
          // then your vehicle's, through its body; the cabin's drone was recorded inside one already.
          const high = ctx.createBiquadFilter();
          high.type = 'highpass';
          high.frequency.value = 10;
          high.Q.value = Math.SQRT1_2;
          const low = airFilter(ctx, 20000);
          gain.connect(high).connect(low).connect(name === 'cabin' ? this.out : this.own);
          // The C-130 runs four of them, each from its own point in the loop, a touch apart, across the wings.
          // The speedboat's twin V8s play their recorded idle once per engine, likewise.
          const engines = name === 'turboprop' ? turboprops : name === 'v8idle' ? recordedTwins : [{ detune: 1, offset: 0, pan: 0 }];
          const sources = engines.map((e) => {
            const src = ctx.createBufferSource();
            src.buffer = buffer;
            src.loop = true;
            const pan = ctx.createStereoPanner();
            pan.pan.value = e.pan;
            src.connect(pan).connect(gain);
            src.start(0, e.offset * buffer.duration);
            return { src, detune: e.detune };
          });
          this.engineLoops[name] = { sources, gain, low, high };
          // The burners' rush, yours and another player's.
          if (name === 'jet') {
            if (this.thruster) attachLayer(ctx, this.thruster.rush, buffer, 0.6);
            if (this.otherThruster) attachLayer(ctx, this.otherThruster.rush, buffer, 1 / 3);
          }
          // Heard from passing traffic too, where it is.
          const passing = engineLoopNames.find((n) => n === name);
          if (passing) {
            const src = ctx.createBufferSource();
            src.buffer = buffer;
            src.loop = true;
            const loud = ctx.createGain();
            loud.gain.value = 0;
            src.connect(loud).connect(this.traffic.panner);
            src.start(0, buffer.duration / 2);
            this.trafficLoops[passing] = { src, gain: loud };
          }
          // And from others' aircraft, where they fly (specs/10-sound.md#other-aircraft).
          const flying = aircraftLoopNames.find((n) => n === name);
          if (flying) {
            const src = ctx.createBufferSource();
            src.buffer = buffer;
            src.loop = true;
            const tone = airFilter(ctx, 20000);
            const loud = ctx.createGain();
            loud.gain.value = 0;
            src.connect(tone).connect(loud).connect(this.aircraft.panner);
            src.start(0, buffer.duration / 2);
            this.aircraftLoops[flying] = { src, low: tone, gain: loud };
          }
        } catch (e) {
          console.warn(`Recorded ${name} engine unavailable; using a synthesized one.`, e);
        }
      }),
    );
  }

  /**
   * Plays a variant of a recording, `delay` s from now; false if it isn't loaded, so the caller
   * can synthesize instead. With a `choice` (from the sounding thing's key: `chosen`), the
   * variant and pitch are the same on every device; without, picked here.
   */
  /** Plays a variant of `name`, each a touch off in pitch unless `exact` (a voice that must stay its own). */
  private play(name: AnySampleName, level: number, position: Heard | Bus | null = null, pitch = 1, delay = 0, choice?: number, exact = false) {
    const ctx = this.ctx;
    const buffers = this.recordings.get(name);
    if (!ctx || !buffers) return false;
    const src = ctx.createBufferSource();
    const pick = choice !== undefined ? chosen(name, choice) : { variant: this.picker.pick(name), pitch: pitchFor() };
    src.buffer = buffers[Math.min(pick.variant, buffers.length - 1)];
    src.playbackRate.value = pitch * (exact ? 1 : pick.pitch) * this.shift(position);
    const gain = ctx.createGain();
    gain.gain.value = level;
    const out = this.at(position);
    src.connect(gain).connect(out);
    src.start(ctx.currentTime + delay);
    // Over the limit, the oldest stops; each one lets go of its nodes as it ends.
    this.voices.push(src);
    if (this.voices.length > voiceLimit) this.voices.shift()!.stop();
    src.onended = () => {
      const i = this.voices.indexOf(src);
      if (i >= 0) this.voices.splice(i, 1);
      this.release(src, gain, out);
    };
    this.lastSample = name;
    this.recent.push(name);
    if (this.recent.length > 8) this.recent.shift();
    this.lastSource = src;
    this.lastGain = gain;
    return true;
  }

  /** The recording `play` started last, to cut short, and its loudness, to fade it first. */
  private lastSource: AudioBufferSourceNode | null = null;
  private lastGain: GainNode | null = null;

  private async loadEngines(ctx: AudioContext) {
    try {
      await ctx.audioWorklet.addModule(engineWorklet);
      const player = modeledEngine(ctx, this.own, 1);
      const traffic = modeledEngine(ctx, this.traffic.panner, 2);
      this.engine.stop();
      this.traffic.engine.stop();
      this.engine = player;
      this.traffic.engine = traffic;
      this.engineModel = 'modeled';
      // Your tires: their squeal out in the world, their drumming on the road up through the floor.
      const tires = new AudioWorkletNode(ctx, 'tires', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [1, 1] });
      tires.connect(this.master, 0);
      tires.connect(this.own, 1);
      this.tires = tires;
    } catch (e) {
      console.warn('Engine model unavailable; using simple engine sounds.', e);
    }
  }

  /**
   * A bicycle's recorded skid as its tires start to slide off pavement (`amount`, 0–1), and again
   * if a long slide outlasts it; none till it lets go.
   */
  private bikeSkid(amount: number, t: number) {
    // Started past 0.35, held till under 0.2.
    const sliding = amount > (this.bikeSkidding ? 0.2 : 0.35);
    const since = t - this.lastBikeSkid;
    if (sliding && since >= (this.bikeSkidding ? 1.3 : 0.3) && this.play('mtbSkid', 0.3 + 0.4 * Math.min(1, amount))) this.lastBikeSkid = t;
    this.bikeSkidding = sliding;
  }

  /** Moves every voice toward the targets for this moment. */
  update(state: SoundState) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const level = this.muted ? 0 : this.volume;
    this.out.gain.setTargetAtTime(state.paused ? 0 : level, t, 0.05);
    this.evenRadio(t);
    const m = mixFor({ ...state, volume: 1 });
    this.last = mixFor({ ...state, volume: this.muted ? 0 : this.volume });
    const set = (p: AudioParam, v: number) => p.setTargetAtTime(v, t, smooth);
    // A recording that's loaded stands in for its share of the modeled engine.
    // (The dirt bike's single, the snowmobile's too, has its own recording.)
    const standIn = m.engine.profile.name === 'single' ? this.engineLoops.dirtBike : this.engineLoops.v8idle;
    const stood = (m.engine.recorded ?? 0) > 0 && standIn ? m.engine.recorded! : 0;
    this.engine.set(stood ? { ...m.engine, gain: m.engine.gain * (1 - stood) } : m.engine, t);
    // The modeled tires stand in for the noise, once they load.
    set(this.squeal.gain, this.tires ? 0 : m.squeal);
    if (this.tires) for (const name of Object.keys(m.tires) as (keyof typeof m.tires)[]) set(this.tires.parameters.get(name)!, m.tires[name]);
    set(this.turretMotor.osc.frequency, m.turret.freq);
    set(this.turretMotor.gain.gain, m.turret.gain);
    // Once the recorded M61 loads, the synthesized buzz only fills in under it.
    const buzz = this.engineLoops.vulcan ? 0.3 : 1;
    set(this.vulcan.osc.frequency, m.vulcan.freq);
    set(this.vulcan.gain.gain, m.vulcan.gain * buzz);
    set(this.vulcan.roar.gain, m.vulcan.gain * 0.8 * buzz);
    const firing = m.vulcan.gain > 0;
    if (this.vulcanFiring && !firing && !this.muted) this.play('vulcanTail', 0.8, 'own');
    this.vulcanFiring = firing;
    set(this.seekerTone.osc.frequency, m.seeker.freq);
    set(this.seekerTone.gain.gain, m.seeker.gain);
    set(this.varioTone.osc.frequency, m.vario.freq);
    set(this.varioTone.gate.frequency, m.vario.rate);
    set(this.varioTone.gain.gain, m.vario.gain);
    // A bicycle's recordings, once loaded, stand in for its noise, clicks and crunch (specs/52-autumn.md#sound).
    const rolling = !!this.engineLoops.mtbRoll && m.loops.mtbRoll.gain > 0;
    set(this.crunch.gain, rolling ? 0 : m.crunch);
    this.bikeSkid(m.bikeSkid, t);
    set(this.wind.gain, m.wind);
    set(this.rustle.gain, m.rustle);
    set(this.wash.filter.frequency, m.wash.freq);
    set(this.wash.gain.gain, m.wash.gain);
    set(this.slap.gain, m.slap);
    set(this.luff.gain, m.luff);
    // Recorded airplane engines, once loaded, stand in for the synthesized prop and jet.
    let propGain = m.prop.gain,
      jetGain = m.jet.gain;
    for (const name of Object.keys(m.loops) as LoopName[]) {
      const loop = this.engineLoops[name],
        target = m.loops[name];
      if (!loop) continue;
      if (target.gain > 0 && name !== 'vulcan') {
        // The helicopters keep their synthesized blade buzz over the recordings' two blades.
        const heli = name === 'heli' || name === 'rotor';
        if (!heli) propGain = 0;
        if (name === 'jet' || heli) jetGain = 0;
      }
      set(loop.gain.gain, target.gain);
      set(loop.low.frequency, target.cutoff ?? 20000);
      set(loop.high.frequency, target.highpass ?? 10);
      for (const { src, detune } of loop.sources) set(src.playbackRate, target.rate * detune);
    }
    for (const name of Object.keys(this.ambienceLoops) as AmbienceName[]) set(this.ambienceLoops[name]!.gain, m.ambience[name]);
    // Winter's loops, once loaded; the sleigh's recorded bells take over from its ping.
    const w = winterMix({ ...state, volume: 1 });
    for (const name of Object.keys(this.winterVoices) as (WinterLoopName | WinterAmbienceName)[]) {
      const voice = this.winterVoices[name]!;
      const target = w[name] ?? { rate: 1, gain: 0 };
      set(voice.gain.gain, target.gain);
      for (const src of voice.sources) set(src.playbackRate, target.rate);
    }
    if (this.winterVoices.bellsRun && (w.bellsRun?.gain ?? 0) > 0) set(this.varioTone.gain.gain, 0);
    if (this.ambienceTone) set(this.ambienceTone.frequency, m.ambienceCutoff);
    // Through the body of the vehicle you sit in (specs/10-sound.md#cabin).
    set(this.worldBody.tone.frequency, m.world.cutoff);
    set(this.worldBody.level.gain, m.world.gain);
    set(this.ownBody.tone.frequency, m.own.cutoff);
    set(this.ownBody.level.gain, m.own.gain);
    if (this.fire) {
      set(this.fire.gain.gain, m.fire.gain);
      this.place(this.fire.panner, this.fire.air, m.fire.at, t);
    }
    set(this.prop.osc.frequency, m.prop.freq);
    set(this.prop.gain.gain, propGain);
    if (this.thruster) this.drive(this.thruster, m.thruster, 1, 1, t);
    set(this.jet.osc.frequency, m.jet.freq);
    set(this.jet.gain.gain, jetGain * 0.5);
    set(this.jet.roar.gain, jetGain * 1.4);
    set(this.freewheel.src.playbackRate, Math.max(0.05, m.freewheel.rate / 60));
    set(this.freewheel.gain.gain, this.engineLoops.mtbFreewheel && m.loops.mtbFreewheel.gain > 0 ? 0 : m.freewheel.gain);
    set(this.chain.gain, m.chain);
    const playing = m.traffic.recording;
    const passing = playing && this.trafficLoops[playing.loop] ? (m.traffic.recorded ?? 0) : 0;
    this.traffic.engine.set(passing ? { ...m.traffic, gain: m.traffic.gain * (1 - passing) } : m.traffic, t);
    for (const name of engineLoopNames) {
      const loop = this.trafficLoops[name];
      if (!loop) continue;
      set(loop.gain.gain, playing?.loop === name ? playing.gain : 0);
      if (playing?.loop === name) set(loop.src.playbackRate, playing.rate);
    }
    this.place(this.traffic.panner, this.traffic.air, m.traffic.at, t);
    set(this.aircraft.osc.frequency, m.aircraft.freq);
    set(this.aircraft.gain.gain, this.aircraftLoops[m.aircraft.loop] ? 0 : m.aircraft.gain);
    for (const name of aircraftLoopNames) {
      const voice = this.aircraftLoops[name];
      if (!voice) continue;
      const on = name === m.aircraft.loop;
      set(voice.gain.gain, on ? m.aircraft.loopGain : 0);
      if (!on) continue;
      set(voice.src.playbackRate, m.aircraft.rate);
      set(voice.low.frequency, m.aircraft.cutoff);
    }
    this.place(this.aircraft.panner, this.aircraft.air, m.aircraft.at, t);
    // A siren that's off keeps its tuning, so it fades out as itself.
    if (m.siren > 0) this.siren.tune(m.sirenKind);
    set(this.siren.gain.gain, m.siren);
    m.sirens.forEach((target, i) => {
      const voice = this.sirens[i];
      if (target.gain > 0) voice.tune(target.kind);
      set(voice.gain.gain, target.gain);
      // Doppler: shift the whole wail, in cents.
      set(voice.tone.detune, 1200 * Math.log2(target.rate));
      this.place(voice.panner, voice.air, target.at, t);
    });
  }

  /**
   * Rain on everything (0–1), whether the listener is under water, how gusty it is (0–1, see
   * rainWind) and whether the rain is drumming on a roof overhead.
   */
  /** The rain, and in winter the hail and the wind on its own (`howl`, 0–1), around you. */
  surroundings(rain: number, underwater: boolean, wind = 0, roof = false, winter: { hail: number; howl: number } = { hail: 0, howl: 0 }) {
    this.rainLevel = { rain: underwater ? 0 : Math.max(rain, winter.hail), roof };
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (this.rainModel) {
      const param = (name: string) => this.rainModel!.parameters.get(name)!;
      param('rain').setTargetAtTime(rain, t, 0.3);
      param('wind').setTargetAtTime(wind, t, 0.5);
      param('hail').setTargetAtTime(winter.hail, t, 0.3);
      param('howl').setTargetAtTime(winter.howl, t, 0.8);
      // Getting in or out, the roof closes over you or opens up in a moment.
      param('roof').setTargetAtTime(roof ? 1 : 0, t, 0.08);
      param('gain').setTargetAtTime(underwater ? 0 : 1, t, 0.05);
    } else this.rainVoice.gain.setTargetAtTime(underwater ? 0 : rain * 0.18, t, 0.3);
    this.muffle.frequency.setTargetAtTime(underwater ? 500 : 20000, t, 0.05);
  }

  /** A vehicle's horn (specs/10-sound.md#horns-and-sirens) at `position`, or the player's own when null. */
  private beep(duration: number, level: number, position: Heard | Bus | null, pitch = 1, horn: Horn = horns.car) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    const peak = 0.16 * level * hornGain(horn);
    // Air takes a moment to fill a trumpet, and to leave it.
    const [attack, fall] = horn.air ? [0.06, 0.14] : [0.02, 0.05];
    gain.gain.linearRampToValueAtTime(peak, t + attack);
    gain.gain.setValueAtTime(peak, t + duration);
    gain.gain.linearRampToValueAtTime(0, t + duration + fall);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = horn.cutoff;
    const thin = ctx.createBiquadFilter();
    thin.type = 'highpass';
    thin.frequency.value = horn.low;
    const out = this.at(position);
    tone.connect(thin).connect(gain).connect(out);
    pitch *= this.shift(position);
    horn.notes.forEach((note, i) => {
      const o = ctx.createOscillator();
      o.type = horn.wave;
      const f = note * pitch;
      if (horn.air) {
        o.frequency.setValueAtTime(f * 0.93, t);
        o.frequency.linearRampToValueAtTime(f, t + 0.09);
        o.frequency.setValueAtTime(f, t + duration);
        o.frequency.linearRampToValueAtTime(f * 0.95, t + duration + fall);
      } else o.frequency.value = f;
      o.connect(tone);
      o.start(t);
      o.stop(t + duration + fall + 0.05);
      if (i === horn.notes.length - 1) o.onended = () => this.release(tone, thin, gain, out);
    });
    if (horn.air) this.burst(peak * 0.25, 2600, 0.18, 'highpass', position);
    return gain;
  }

  /**
   * A call on the radio for `speaker` (specs/10-sound.md#the-radio): a recording of chatter,
   * pitched for them, at your ear, cutting short any call still playing.
   */
  radio(speaker: string) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.radioPlaying?.stop(ctx.currentTime + 0.02);
    this.radioPlaying = null;
    const rate = radioVoices[speaker] ?? 1;
    if (!this.play('radio', 0.35, 'cockpit', rate, 0, undefined, true)) return;
    this.radioPlaying = this.lastSource;
    this.duckRadio((this.lastSource?.buffer?.duration ?? 0) / rate);
    this.radios = [...this.radios.slice(-4), speaker];
  }

  /** Whether there's a mixer yet: it takes a click, tap or key. */
  get started() {
    return this.ctx !== null;
  }

  /**
   * Puts the car radio's element through the mix (specs/89-car-radio.md#sound), once: straight to
   * the way out, neither echoing nor muffled by the car. False with no mixer yet.
   */
  mixRadio(element: HTMLMediaElement) {
    const ctx = this.ctx;
    if (!ctx || this.carRadio) return ctx !== null;
    const source = ctx.createMediaElementSource(element);
    const level = ctx.createGain();
    const duck = ctx.createGain();
    level.gain.value = 0;
    source.connect(level).connect(duck).connect(this.out);
    // Measured as the ear weighs it (BS.1770's K weighting; a low-pass or high-pass Q is in dB here).
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 1682;
    shelf.gain.value = 4;
    const low = ctx.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = 38;
    low.Q.value = -6;
    const meter = ctx.createAnalyser();
    meter.fftSize = 4096;
    source.connect(shelf).connect(low).connect(meter);
    this.carRadio = { level, duck, meter, heard: new Float32Array(meter.fftSize), at: ctx.currentTime };
    return true;
  }

  /** Tuned to a station broadcast at `loudness` LUFS: its level starts right. */
  levelRadio(loudness: number) {
    this.leveler.start(loudness);
    if (this.carRadio) this.carRadio.level.gain.setValueAtTime(this.radioVolume * this.leveler.gain, this.ctx!.currentTime);
  }

  /** Every tenth of a second: hears how loud the station is, and evens it out. */
  private evenRadio(t: number) {
    const r = this.carRadio;
    if (!r || t - r.at < 0.1) return;
    r.meter.getFloatTimeDomainData(r.heard);
    let power = 0;
    for (const v of r.heard) power += v * v;
    this.leveler.hear(power / r.heard.length, Math.min(0.5, t - r.at));
    r.at = t;
    r.level.gain.setTargetAtTime(this.radioVolume * this.leveler.gain, t, 0.1);
  }

  /** The car radio 12 dB down for a call of `seconds`; another call keeps it down. */
  private duckRadio(seconds: number) {
    const gain = this.carRadio?.duck.gain;
    if (!gain) return;
    const t = this.ctx!.currentTime;
    gain.cancelScheduledValues(t);
    gain.setTargetAtTime(0.25, t, 0.03);
    gain.setTargetAtTime(1, t + seconds, 0.13);
  }

  /** The player's horn, or a bicycle's bell. */
  honk(bell = false, horn: Horn = horns.car) {
    if (!this.ctx) return;
    if (bell) {
      if (!this.play('bell', 0.35)) this.ring();
    }
    else this.beep(0.5, 1, 'own', 1, horn);
    this.hornUntil = this.ctx.currentTime + 0.5;
    this.hornNotes = bell ? [] : horn.notes;
  }

  /**
   * Retractable gear moving: a hydraulic whine that climbs as the legs swing for `seconds`, then
   * a thunk as they lock (specs/05-flight.md#retractable-gear).
   */
  gearMotor(seconds: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(140, t);
    o.frequency.linearRampToValueAtTime(190, t + seconds);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.3);
    g.gain.setValueAtTime(0.05, t + seconds - 0.2);
    g.gain.linearRampToValueAtTime(0, t + seconds);
    o.connect(tone).connect(g).connect(this.own);
    o.start(t);
    o.stop(t + seconds + 0.05);
    // Turned around mid-swing: the first whine fades out quickly rather than running on under this one.
    const last = this.gearWhine;
    if (last) {
      last.gain.gain.cancelScheduledValues(t);
      last.gain.gain.setTargetAtTime(0, t, 0.03);
      last.osc.stop(t + 0.15);
    }
    this.gearWhine = { osc: o, gain: g };
    o.onended = () => {
      if (this.gearWhine?.osc === o) this.gearWhine = undefined;
      this.release(o, tone, g);
    };
    this.gearLock?.stop();
    const lock = ctx.createConstantSource();
    lock.onended = () => {
      if (this.gearLock === lock) this.burst(0.45, 220, 0.18, 'lowpass', 'own');
      this.release(lock);
    };
    lock.start(t);
    lock.stop(t + seconds);
    this.gearLock = lock;
  }

  /** A turned-around gear stops its thunk. */
  private gearLock?: ConstantSourceNode;
  /** The gear's whine while it plays, cut short if the gear is turned around. */
  private gearWhine?: { osc: OscillatorNode; gain: GainNode };

  /**
   * Flaps moving under power for `seconds` (specs/05-flight.md#flaps): the Cessna's and the jets'
   * electric motor, a thin steady whine, or the C-130's hydraulics, lower; quieter than the gear's.
   */
  flapMotor(seconds: number, hydraulic: boolean) {
    const ctx = this.ctx;
    if (!ctx || seconds <= 0.05) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = hydraulic ? 'sawtooth' : 'triangle';
    o.frequency.setValueAtTime(hydraulic ? 120 : 420, t);
    o.frequency.linearRampToValueAtTime(hydraulic ? 150 : 440, t + seconds);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = hydraulic ? 700 : 1600;
    const g = ctx.createGain();
    const level = 0.025;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + Math.min(0.2, seconds / 3));
    g.gain.setValueAtTime(level, t + Math.max(0.2, seconds - 0.15));
    g.gain.linearRampToValueAtTime(0, t + seconds);
    o.connect(tone).connect(g).connect(this.own);
    o.start(t);
    o.stop(t + seconds + 0.05);
    // Set off somewhere else mid-travel: the first whine fades out rather than running on under this one.
    const last = this.flapWhine;
    if (last) {
      last.gain.gain.cancelScheduledValues(t);
      last.gain.gain.setTargetAtTime(0, t, 0.03);
      last.osc.stop(t + 0.15);
    }
    this.flapWhine = { osc: o, gain: g };
    o.onended = () => {
      if (this.flapWhine?.osc === o) this.flapWhine = undefined;
    };
  }

  /** The flaps' whine while it plays, cut short if they're sent somewhere else. */
  private flapWhine?: { osc: OscillatorNode; gain: GainNode };

  /**
   * A spoken cockpit warning (specs/05-flight.md#cockpit-warnings), in the cockpit only. The gear
   * call is a buzzer, then "gear up" twice back to back.
   */
  callout(c: Callout) {
    if (!this.ctx) return;
    const level = 0.8;
    if (c === 'gearUp') {
      this.buzzer(0.55);
      const words = this.recordings.get('calloutGearUp')?.[0]?.duration ?? 1;
      this.play('calloutGearUp', level, 'cockpit', 1, 0.6, undefined, true);
      this.play('calloutGearUp', level, 'cockpit', 1, 0.6 + words, undefined, true);
      return;
    }
    const name = ({ pullUp: 'calloutPullUp', stall: 'calloutStall', overspeed: 'calloutOverspeed', flaps: 'calloutFlaps' } as const)[c];
    this.play(name, level, 'cockpit', 1, 0, undefined, true);
  }

  /** The gear warning's buzzer: a harsh, low rasp in the cockpit, `duration` s. */
  private buzzer(duration: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.07, t + 0.01);
    gain.gain.setValueAtTime(0.07, t + duration);
    gain.gain.linearRampToValueAtTime(0, t + duration + 0.03);
    const tone = ctx.createBiquadFilter();
    tone.type = 'bandpass';
    tone.frequency.value = 900;
    tone.Q.value = 0.8;
    const out = this.at('cockpit');
    tone.connect(gain).connect(out);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 220;
    o.connect(tone);
    o.start(t);
    o.stop(t + duration + 0.05);
    o.onended = () => this.release(o, tone, gain, out);
  }

  /**
   * The light airplanes' warning tones, held while on (specs/05-flight.md#cockpit-warnings): the
   * stall horn, a reedy wail, and the overspeed clacker, a rapid rattle.
   */
  warningTones(horn: boolean, clacker: boolean) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (!this.tones) {
      const out = this.at('cockpit');
      // The horn: a reed's buzz, wavering a little.
      const reed = ctx.createOscillator();
      reed.type = 'sawtooth';
      reed.frequency.value = 1550;
      const waver = ctx.createOscillator();
      waver.frequency.value = 5.5;
      const depth = ctx.createGain();
      depth.gain.value = 25;
      waver.connect(depth).connect(reed.frequency);
      const body = ctx.createBiquadFilter();
      body.type = 'bandpass';
      body.frequency.value = 1700;
      body.Q.value = 2;
      const hornGain = ctx.createGain();
      hornGain.gain.value = 0;
      reed.connect(body).connect(hornGain).connect(out);
      // The clacker: a high click train, about 14 a second.
      const click = ctx.createOscillator();
      click.type = 'square';
      click.frequency.value = 2600;
      // Opened and shut by the rate's square wave: 0.5 ± 0.5.
      const gate = ctx.createGain();
      gate.gain.value = 0.5;
      const rate = ctx.createOscillator();
      rate.type = 'square';
      rate.frequency.value = 14;
      const swing = ctx.createGain();
      swing.gain.value = 0.5;
      rate.connect(swing).connect(gate.gain);
      const clackGain = ctx.createGain();
      clackGain.gain.value = 0;
      click.connect(gate).connect(clackGain).connect(out);
      for (const o of [reed, waver, click, rate]) o.start(t);
      this.tones = { horn: hornGain, clacker: clackGain };
    }
    this.tones.horn.gain.setTargetAtTime(horn ? 0.05 : 0, t, 0.02);
    this.tones.clacker.gain.setTargetAtTime(clacker ? 0.025 : 0, t, 0.01);
  }

  /** The stall horn's and clacker's levels, once made. */
  private tones?: { horn: GainNode; clacker: GainNode };

  /** A bicycle bell: two quick dings of a struck metal dome, its partials out of tune with each other. */
  private ring() {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime;
    for (const at of [0, 0.16])
      for (const [ratio, level, decay] of [
        [1, 0.1, 0.9],
        [2.32, 0.05, 0.5],
        [4.25, 0.025, 0.25],
      ]) {
        const t = t0 + at;
        const o = ctx.createOscillator();
        o.frequency.value = 2900 * ratio;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(level, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
        o.connect(g).connect(this.master);
        o.start(t);
        o.stop(t + decay + 0.02);
        o.onended = () => this.release(o, g);
      }
  }

  /** Another driver's horn at a point in town. */
  honkAt(at: Heard, duration: number, horn: Horn = horns.car, pitch = 1) {
    if (!this.ctx) return;
    const level = attenuate(this.distanceTo(at));
    if (level <= 0) return;
    this.beep(duration, level, at, pitch, horn);
  }

  /** A crash: crunching metal over a low thud, with glass and debris as hits get harder. */
  thump(impact: number) {
    if (!this.ctx) return;
    const { hits, thud } = crashLayers(impact);
    for (const h of hits) if (!this.play(h.sample, h.level, 'own', 1, h.delay) && h.delay === 0) this.burst(h.level, 180, 0.35, 'lowpass', 'own');
    // The body's weight: a low drop of pitch and a dull crumple of noise.
    this.tone(70, thud, 0.35);
    this.burst(thud * 0.5, 260, 0.3 + 0.3 * thud, 'lowpass', 'own');
  }

  /**
   * A bang out of your car's exhaust on a shift or a lift (specs/86-rally-cars.md#flames-on-the-shift),
   * `size` 0-1 as big as its flame: a crack, the burst behind it and a thump. The Formula 88's is
   * `sharp`: higher and shorter.
   */
  backfire(size: number, sharp = false) {
    if (!this.ctx || size <= 0) return;
    this.burst((sharp ? 1.1 : 0.8) * size, sharp ? 3600 : 2600, sharp ? 0.04 : 0.05, 'bandpass', 'own');
    this.burst((sharp ? 1.4 : 1.1) * size, sharp ? 1300 : 750, sharp ? 0.12 : 0.16, 'lowpass', 'own');
    this.tone(sharp ? 150 : 95, (sharp ? 0.65 : 0.5) * size, sharp ? 0.11 : 0.14, 'own');
  }

  /**
   * Another vehicle's crash where it happens (specs/10-sound.md#your-vehicle): the same layers as
   * your own, placed and fading out by 250 m, with the thud only near.
   */
  crashAt(at: Heard, impact: number, choice?: number) {
    if (!this.ctx) return;
    const near = attenuate(this.distanceTo(at), crashRange);
    if (near <= 0) return;
    // With a choice, the same layers, delays and recordings wherever it's heard.
    const { hits, thud } = crashLayers(impact, choice !== undefined ? seeded(choice) : undefined);
    hits.forEach((h, i) => {
      const pick = choice !== undefined ? hash01(choice, 100 + i) : undefined;
      if (!this.play(h.sample, h.level * near, at, 1, h.delay, pick) && h.delay === 0) this.burst(h.level * near * 0.6, 180, 0.35, 'lowpass', at);
    });
    if (near > 0.5) this.tone(70, thud * (near - 0.5), 0.35, at);
  }

  /** A voice where it happens: a townsperson, a dog, a wild animal or a monster. */
  voice(v: Voice, at: Heard, choice?: number) {
    if (!this.ctx) return false;
    const level = attenuate(this.distanceTo(at), v.range);
    if (level <= 0) return false;
    return this.play(v.sample, v.level * level, at, v.pitch, 0, choice);
  }

  /** A gunshot: a sharp crack of noise with a low thump, by weapon. */
  gunshot(weapon: 'pistol' | 'shotgun' | 'rifle' | 'rpg' | 'guns' | 'rockets' | 'lmg' | 'chaingun' | 'cannon' | 'vulcan' | 'sidewinder') {
    if (!this.ctx) return;
    // The Vulcan's buzz plays from the mix while it fires.
    if (weapon === 'vulcan') return;
    if (weapon === 'sidewinder') {
      // A missile's motor lighting off the rail: the recorded launch, or a roaring hiss, with a thump.
      this.tone(70, 0.4, 0.2);
      if (this.play('launch', 0.9, null, 1.1)) return;
      this.burst(0.6, 1100, 0.9, 'bandpass');
      this.burst(0.4, 300, 0.6);
      return;
    }
    if (weapon === 'cannon') {
      // The tank's 120 mm cannon (specs/39-military-vehicles.md): a boom you feel, under the recording.
      this.tone(38, 0.9, 0.7);
      this.burst(0.55, 260, 0.9);
      if (!this.play('cannon', 1)) this.burst(0.8, 900, 0.5, 'bandpass');
      return;
    }
    if (weapon === 'lmg' || weapon === 'chaingun') {
      // A heavy gun's report, with a thump under it the recording alone lacks up close.
      const chain = weapon === 'chaingun';
      this.tone(chain ? 65 : 95, chain ? 0.35 : 0.22, chain ? 0.12 : 0.07);
      if (this.play(weapon, chain ? 0.85 : 0.75)) return;
      this.burst(0.7, chain ? 900 : 1500, chain ? 0.35 : 0.25, 'bandpass');
      this.burst(0.5, 350, 0.2);
      return;
    }
    if (weapon === 'rockets' || weapon === 'rpg') {
      // A rocket leaving its tube: a rising hiss and a soft thump; the RPG's backblast booms.
      const rpg = weapon === 'rpg';
      this.tone(rpg ? 60 : 80, rpg ? 0.6 : 0.35, rpg ? 0.25 : 0.15);
      if (rpg) this.burst(0.5, 350, 0.4);
      // The recorded launch, a little higher for the small rockets fired in quick succession.
      if (this.play('launch', rpg ? 0.9 : 0.6, null, rpg ? 1 : 1.15)) return;
      this.burst(rpg ? 0.6 : 0.45, 1500, 0.5, 'bandpass');
      return;
    }
    const recorded = { pistol: 0.5, shotgun: 0.8, rifle: 0.75, guns: 0.4 }[weapon];
    if (this.play(weapon, recorded)) {
      // A pump shotgun is worked between shots.
      if (weapon === 'shotgun') this.play('pump', 0.45, null, 1, 0.38);
      return;
    }
    const shape = {
      pistol: { level: 0.55, crack: 2400, tail: 0.18, thump: 110 },
      shotgun: { level: 0.85, crack: 1100, tail: 0.45, thump: 70 },
      rifle: { level: 0.8, crack: 3200, tail: 0.7, thump: 90 },
      guns: { level: 0.4, crack: 2000, tail: 0.1, thump: 120 },
    }[weapon];
    this.burst(shape.level, shape.crack, shape.tail, 'bandpass');
    this.burst(shape.level * 0.9, 400, shape.tail * 0.6);
    this.tone(shape.thump, shape.level * 0.6, 0.12);
  }

  /** Another player's gunshot from where it was fired (see `shotHeard`), or a fading crack if its recording isn't loaded. */
  shotAt(weapon: FxWeapon, at: Heard) {
    if (!this.ctx) return;
    const heard = shotHeard(weapon, this.distanceTo(at));
    if (!heard) return;
    if (!this.play(heard.sample, heard.level, at, heard.pitch)) this.burst(heard.level * 0.8, 1800, 0.25, 'bandpass', at);
  }

  /**
   * A rocket's burst, quieter the farther away it is; (`big`) a vehicle blowing up, deeper,
   * longer and heard across town; or (`shell`) a tank shell bursting, heavier still.
   */
  boom(at: Heard, big = false, shell = false) {
    if (!this.ctx) return;
    if (shell) {
      const level = attenuate(this.distanceTo(at), 500);
      if (level <= 0) return;
      // A deep, long rumble and roar under the recorded burst and the rocket's, pitched down.
      this.tone(32, level, 1.4, at);
      this.burst(0.8 * level, 200, 1.6, 'lowpass', at);
      if (this.play('shellBoom', level, at)) this.play('boom', 0.55 * level, at, 0.6, 0.02);
      else this.burst(0.9 * level, 500, 1.2, 'lowpass', at);
      return;
    }
    const level = attenuate(this.distanceTo(at), big ? 400 : 120);
    if (level <= 0) return;
    // A low rumble under the recorded burst.
    this.tone(big ? 38 : 55, (big ? 0.9 : 0.6) * level, big ? 1.2 : 0.35, at);
    if (big) {
      // The fuel going up: a long low roar, and the burst pitched down and doubled.
      this.burst(0.7 * level, 220, 1.6, 'lowpass', at);
      // A real blast rolling on, with the rocket's burst pitched down at its heart.
      if (this.play('blast', level, at)) {
        this.play('boom', 0.5 * level, at, 0.7);
        return;
      }
    } else if (this.play('boom', 0.9 * level, at)) return;
    this.burst(0.9 * level, 300, big ? 1.4 : 0.9, 'lowpass', at);
    this.burst(0.5 * level, 1200, 0.3, 'bandpass', at);
  }

  /** Steelsuit's blaster: a bright rising whine and a soft thump (specs/37-superheroes.md). */
  blaster() {
    if (!this.ctx) return;
    this.burst(0.35, 2600, 0.18, 'bandpass');
    this.tone(520, 0.22, 0.12);
    this.tone(90, 0.3, 0.1);
  }

  /** Eyeblast's eye beam, a crackle each time it hits (specs/37-superheroes.md). */
  beam(at: Heard | null = null) {
    if (!this.ctx) return;
    // Someone else's, where they are, fading by 80 m.
    const level = at ? attenuate(this.distanceTo(at), 80) : 1;
    if (level <= 0) return;
    this.burst(0.18 * level, 1800, 0.12, 'bandpass', at);
    this.tone(180, 0.16 * level, 0.14, at);
  }

  /** The bat: a whoosh, and a thwack if it connects. */
  swing(hit: boolean) {
    if (!this.ctx) return;
    this.burst(0.12, 700, 0.25, 'bandpass');
    if (!hit) return;
    // A wooden crack with a thud under it.
    if (this.play('batHit', 0.45)) this.play('thud', 0.35);
    else {
      this.burst(0.5, 900, 0.08, 'bandpass');
      this.tone(160, 0.35, 0.08);
    }
  }

  /** Another player's swing at a point in town: a whoosh, and a crack and a thud if it landed. */
  swingAt(hit: boolean, at: Heard) {
    if (!this.ctx) return;
    const level = attenuate(this.distanceTo(at));
    if (level <= 0) return;
    this.burst(0.12 * level, 700, 0.25, 'bandpass', at);
    if (hit && this.play('batHit', 0.45 * level, at)) this.play('thud', 0.35 * level, at);
  }

  /** A monster's sound at a point in town: a zombie groan, a brute's roar or a slime's squelch. */
  monster(kind: MonsterKind, at: Heard, choice?: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    if (kind !== 'nest' && kind !== 'pod' && kind !== 'clutch' && kind !== 'barnacle' && this.voice(monsterCall(kind), at, choice)) return;
    const level = attenuate(this.distanceTo(at));
    if (level <= 0) return;
    const t = ctx.currentTime;
    const panner = this.at(at);
    if (kind === 'slime' || kind === 'smallSlime' || kind === 'scuttler' || kind === 'swimmer') {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(320, t);
      o.frequency.exponentialRampToValueAtTime(90, t + 0.18);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.25 * level, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g).connect(panner);
      o.start(t);
      o.stop(t + 0.25);
      o.onended = () => this.release(o, g, panner);
      return;
    }
    // A low, wavering voice through a vowel-like filter.
    const brute = kind === 'brute';
    const duration = brute ? 0.9 : 0.8;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(brute ? 70 : 110, t);
    o.frequency.linearRampToValueAtTime(brute ? 55 : 85, t + duration);
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 6;
    const depth = ctx.createGain();
    depth.gain.value = brute ? 6 : 9;
    wobble.connect(depth).connect(o.frequency);
    const vowel = ctx.createBiquadFilter();
    vowel.type = 'bandpass';
    vowel.frequency.value = brute ? 420 : 650;
    vowel.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime((brute ? 0.45 : 0.25) * level, t + 0.12);
    g.gain.linearRampToValueAtTime(0, t + duration);
    o.connect(vowel).connect(g).connect(panner);
    o.start(t);
    wobble.start(t);
    o.stop(t + duration + 0.05);
    wobble.stop(t + duration + 0.05);
    o.onended = () => this.release(o, wobble, vowel, g, panner);
  }

  /**
   * Thunder from a strike `distance` m off, the way `bearing` (as a strike's: sin toward +x, cos
   * toward +z) (specs/45-mesozoic-mountain.md#thunder): a recorded clap, strike or roll by how far,
   * duller and more echo the farther; until they load, a synthesized rumble.
   */
  thunder(distance: number, bearing = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.loadThunder();
    const mix = thunderMix(distance);
    const buffers = this.recordings.get(mix.sample);
    if (buffers) {
      const src = ctx.createBufferSource();
      src.buffer = buffers[Math.min(this.picker.pick(mix.sample), buffers.length - 1)];
      src.playbackRate.value = pitchFor();
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.value = mix.cutoff;
      low.Q.value = Math.SQRT1_2;
      const dry = ctx.createGain();
      dry.gain.value = mix.level * (1 - mix.echo);
      // From the strike's way, high overhead and not far, so it's placed but not muffled again by the air.
      const way = { x: this.eye.x + Math.sin(bearing) * 20, y: this.eye.y + 6, z: this.eye.z + Math.cos(bearing) * 20 };
      const out = this.at(way);
      src.connect(low).connect(dry).connect(out);
      const wet = ctx.createGain();
      wet.gain.value = mix.level * mix.echo;
      const echo = this.reverbs.canyon;
      if (echo) low.connect(wet).connect(echo);
      src.start();
      this.lastSample = mix.sample;
      this.recent.push(mix.sample);
      if (this.recent.length > 8) this.recent.shift();
      src.onended = () => this.release(src, low, dry, out, wet);
      return;
    }
    const level = Math.max(0.15, 1 - distance / 2000);
    if (distance < 500) this.burst(0.8 * level, 2400, 0.25, 'bandpass');
    this.burst(0.7 * level, 220, 2.8);
    this.burst(0.45 * level, 110, 4.2);
    this.tone(34, 0.6 * level, 1.8);
  }

  /**
   * A dinosaur's voice or footfall where it is (specs/45-mesozoic-mountain.md#dinosaurs): a
   * recording, or made here for the honk and footfalls, and until the recordings load.
   */
  dino(what: DinoCall['what'], at: Heard, choice?: number, species: DinoSpecies = 'rex') {
    const ctx = this.ctx;
    if (!ctx) return;
    if (what === 'step') return this.stomp(at, choice);
    // A triceratops' stamp is the thump made here and its snort.
    if (what === 'stamp') this.tone(45, 0.6 * attenuate(this.distanceTo(at), 150), 0.3, at);
    // Its recordings, all together; a borrowed one not yet in plays its stand-in.
    const layers = (dinoVoice(what, species) ?? []).map((v) => (this.recordings.has(v.sample) ? v : fallbackVoice(v))).filter((v) => this.recordings.has(v.sample));
    if (layers.length) return void layers.forEach((v, i) => this.voice(v, at, choice === undefined ? undefined : i ? hash01(choice, 50 + i) : choice));
    if (what === 'stamp') return;
    // Big voices carry.
    const level = attenuate(this.distanceTo(at), what === 'honk' || what === 'bellow' || what === 'roar' || what === 'cry' ? 400 : 150);
    if (level <= 0) return;
    const t = ctx.currentTime;
    if (what === 'swish') return this.burst(0.35 * level, 700, 0.35, 'bandpass', at);
    const panner = this.at(at);
    /** Voices still sounding into the panner: once the last ends, it's let go too. */
    let sounding = 0;
    /** One voice: a waveform gliding through `pitches`, softened by a filter. */
    const voice = (type: OscillatorType, pitches: number[], duration: number, volume: number, filter: number) => {
      const o = ctx.createOscillator();
      o.type = type;
      pitches.forEach((f, i) => o.frequency.linearRampToValueAtTime(f, t + (duration * i) / (pitches.length - 1)));
      o.frequency.setValueAtTime(pitches[0], t);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filter;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(volume * level, t + duration * 0.15);
      g.gain.setValueAtTime(volume * level, t + duration * 0.7);
      g.gain.linearRampToValueAtTime(0, t + duration);
      o.connect(f).connect(g).connect(panner);
      o.start(t);
      o.stop(t + duration + 0.05);
      sounding++;
      o.onended = () => {
        this.release(o, f, g);
        if (--sounding === 0) this.release(panner);
      };
    };
    if (what === 'roar' || what === 'cry') {
      // A T. rex: a deep, ragged bellow over a rush of breath.
      voice('sawtooth', [95, 70, 82, 48], 2.4, 0.4, 600);
      voice('square', [61, 47, 54, 33], 2.4, 0.18, 400);
      this.burst(0.3 * level, 900, 1.8, 'bandpass', at);
    } else if (what === 'shriek') {
      voice('sawtooth', [900, 1500, 1100, 700], 0.8, 0.16, 3200);
      this.burst(0.12 * level, 2600, 0.6, 'bandpass', at);
    } else if (what === 'snarl' || what === 'growl') {
      voice('sawtooth', [160, 120, 150, 90], 0.9, 0.25, 900);
    } else if (what === 'chirp') {
      voice('square', [1700, 2300, 1900], 0.18, 0.08, 4000);
    } else if (what === 'honk') {
      // A parasaurolophus' hollow crest: two notes a third apart, rising.
      voice('sawtooth', [165, 230, 220], 1.4, 0.22, 700);
      voice('square', [207, 290, 276], 1.4, 0.08, 900);
    } else if (what === 'bellow') {
      voice('sawtooth', [70, 95, 52], 2.2, 0.35, 320);
      voice('sine', [46, 60, 38], 2.2, 0.3, 200);
    } else voice('sawtooth', [90, 70], 0.5, 0.25, 420);
  }

  /**
   * A T. rex's stomp (specs/45-mesozoic-mountain.md#footfalls): its thud where it lands, and a
   * deep echo through the hills' long echo, whatever the surroundings, that takes over far off.
   */
  private stomp(at: Heard, choice?: number) {
    const ctx = this.ctx!;
    const mix = stompMix(this.distanceTo(at), at.v ? Math.hypot(at.v.x, at.v.z) : 0);
    if (mix.dry <= 0 && mix.wet <= 0) return;
    const buffers = this.recordings.get('dinoStep');
    // Until the recordings load, a low thump.
    if (!buffers) return void this.tone(55, Math.min(1, mix.dry + mix.wet), 0.45, at);
    const pick = choice !== undefined ? chosen('dinoStep', choice) : { variant: this.picker.pick('dinoStep'), pitch: pitchFor() };
    const src = ctx.createBufferSource();
    src.buffer = buffers[Math.min(pick.variant, buffers.length - 1)];
    src.playbackRate.value = pick.pitch * this.shift(at);
    const dry = ctx.createGain();
    dry.gain.value = mix.dry;
    const out = this.at(at);
    src.connect(dry).connect(out);
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = mix.cutoff;
    const wet = ctx.createGain();
    wet.gain.value = mix.wet;
    const echo = this.reverbs.canyon;
    if (echo) src.connect(low).connect(wet).connect(echo);
    src.start();
    this.lastSample = 'dinoStep';
    this.recent.push('dinoStep');
    if (this.recent.length > 8) this.recent.shift();
    this.voices.push(src);
    if (this.voices.length > voiceLimit) this.voices.shift()!.stop();
    src.onended = () => {
      const i = this.voices.indexOf(src);
      if (i >= 0) this.voices.splice(i, 1);
      this.release(src, dry, out, low, wet);
    };
  }

  private carWashNoise?: { source: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode };
  private washesFinished = 0;

  /** Continuous spray, pulsing swishes and a low rush of air, on the driver's sound bus. */
  carWash(time: number | undefined, completed: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    if (completed !== this.washesFinished) {
      this.washesFinished = completed;
      this.ring();
    }
    if (time === undefined) {
      if (this.carWashNoise) {
        const { source, filter, gain } = this.carWashNoise;
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
        source.onended = () => this.release(source, filter, gain);
        source.stop(ctx.currentTime + 0.06);
        this.carWashNoise = undefined;
      }
      return;
    }
    if (!this.carWashNoise) {
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      source.buffer = this.noise;
      source.loop = true;
      filter.type = 'bandpass';
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(this.own);
      source.start();
      this.carWashNoise = { source, filter, gain };
    }
    const { filter, gain } = this.carWashNoise;
    const pulse = 0.5 + 0.5 * Math.sin(time * 18);
    const hz = time < 2 ? 3400 : time < 5 ? 320 + 690*pulse : time < 7 ? 1800 : 310;
    const level = time < 2 ? 0.17 : time < 5 ? 0.18 + pulse*0.26 : time < 7 ? 0.26 : 0.55;
    filter.frequency.setTargetAtTime(hz, ctx.currentTime, 0.05);
    gain.gain.setTargetAtTime(level, ctx.currentTime, 0.035);
  }

  /** A pole knocked over: a crash with a metallic ring, where it happened. */
  clang(at: Heard, speed: number) {
    if (!this.ctx) return;
    const level = Math.min(1, 0.35 + speed / 30) * attenuate(this.distanceTo(at));
    if (level <= 0) return;
    if (!this.play('clank', level * 0.8, at)) this.burst(level * 0.8, 400, 0.25, 'lowpass', at);
    this.tone(1250, level * 0.25, 0.6, at);
  }

  /** Reloading starts: a magazine changed, or a shotgun's pump worked. */
  reload(weapon: string) {
    if (!this.ctx) return;
    if (!this.play(weapon === 'shotgun' ? 'pump' : 'reload', 0.5)) this.click();
  }

  /** A magazine click. */
  click() {
    if (!this.ctx) return;
    this.burst(0.2, 3500, 0.04, 'bandpass');
  }

  squawk(at: Heard) {
    if (!this.ctx) return;
    const level = attenuate(this.distanceTo(at), 45);
    if (level <= 0) return;
    this.tone(1120,0.12*level,0.36,at);
    this.tone(1410,0.08*level,0.32,at);
    this.burst(0.12*level,2300,0.26,'bandpass',at);
  }

  /** A short dropping tone, for thumps under shots. */
  private tone(frequency: number, level: number, duration: number, at: Heard | Bus | null = null) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    const shift = this.shift(at);
    o.frequency.setValueAtTime(frequency * 1.6 * shift, t);
    o.frequency.exponentialRampToValueAtTime(frequency * 0.5 * shift, t + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    const out = this.at(at);
    o.connect(g).connect(out);
    o.onended = () => this.release(o, g, out);
    o.start(t);
    o.stop(t + duration + 0.02);
  }

  /**
   * Getting into a vehicle: its door opened and shut (not on a bike), then its engine cranking
   * and catching (not a bicycle's). A piston airplane (`prop`, the pitch it plays at) cranks
   * over on its starter and catches (specs/10-sound.md#your-vehicle).
   */
  getIn(v: { door: boolean; engine: boolean; start?: Starter | null }) {
    if (!this.ctx) return;
    if (v.door) {
      this.play('doorOpen', 0.3, 'own');
      this.play('doorClose', 0.4, 'own', 1, 0.55);
    }
    // A single (the dirt bike, the snowmobile) is kicked into life, a turbine spools up, and a car's
    // engine turns over, a big diesel's slowly (specs/10-sound.md#starting-up).
    if (!v.engine) return;
    const { how, pitch, spool } = v.start ?? { how: 'crank', pitch: 1 };
    if (spool) {
      this.cutStart(true);
      return this.spool(spool, true, v.door ? 0.95 : 0.1);
    }
    const played = how === 'prop' ? this.play('propStart', 0.3, 'own', pitch, 0, 0, true) : this.play(how === 'kick' ? 'bikeStart' : 'engineStart', 0.4, 'own', pitch, v.door ? 0.95 : 0.1);
    if (played) this.cranking = { src: this.lastSource!, gain: this.lastGain! };
  }

  /** Getting out: the engine switched off, then the door opened and shut behind you. */
  getOut(v: { door: boolean; engine: boolean; start?: Starter | null }) {
    if (!this.ctx) return;
    const reached = this.cutStart();
    const { how, pitch, spool } = v.start ?? { how: 'crank', pitch: 1 };
    if (v.engine && how === 'prop') this.play('propStop', 0.3, 'own', pitch, 0, 0, true);
    else if (v.engine && spool) this.spool(spool, false, 0, reached);
    else if (v.engine) this.play(how === 'kick' ? 'bikeStop' : 'engineOff', 0.35, 'own', pitch);
    if (v.door) {
      this.play('doorOpen', 0.3, 'own', 1, v.engine ? 0.25 : 0);
      this.play('doorClose', 0.4, 'own', 1, v.engine ? 0.95 : 0.7);
    }
  }

  /** The starter's recording and the turbine's whine playing now, to cut short, and when the whine began to climb if it's a start. */
  private cranking: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private spooling: { of: Spool; sources: AudioScheduledSourceNode[]; cut: GainNode; upSince: number | null } | null = null;

  /**
   * Cuts short whatever is starting, and with `all` a turbine still winding down (you're back in; left for
   * another vehicle, it winds down behind you). How far a turbine's start had got, and how loud: all the way if none was under way.
   */
  private cutStart(all = false) {
    const t = this.ctx!.currentTime;
    // Faded, so it doesn't click; one still waiting for the door never plays.
    this.cranking?.gain.gain.setTargetAtTime(0, t, 0.02);
    this.cranking?.src.stop(t + 0.1);
    this.cranking = null;
    const was = this.spooling;
    if (!was || (was.upSince === null && !all)) return { far: 1, loud: 1 };
    this.spooling = null;
    was.cut.gain.setValueAtTime(1, t);
    was.cut.gain.linearRampToValueAtTime(0, t + 0.1);
    for (const src of was.sources) src.stop(t + 0.12);
    return was.upSince === null ? { far: 1, loud: 1 } : spoolReached(t - was.upSince, was.of);
  }

  /**
   * A turbine winding up as its starter turns it, or down as its fuel is cut, from as far as it
   * got: a whine, and the air rushing through with it.
   */
  private spool(s: Spool, up: boolean, delay = 0, reached = { far: 1, loud: 1 }) {
    // It never began to turn.
    if (reached.far <= 0) return;
    const ctx = this.ctx!;
    const v = spoolVoice(s);
    const t = ctx.currentTime + delay,
      end = t + (up ? s.seconds * 1.25 : windDown(s, reached.far)),
      there = t + s.seconds;
    const [from, to] = up ? [0.12, 1] : [0.12 ** (1 - reached.far), 0.1];
    const whine = ctx.createOscillator();
    whine.type = 'triangle';
    const air = ctx.createBufferSource();
    air.buffer = this.noise;
    air.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = v.q;
    const top = airFilter(ctx, v.top);
    for (const [param, hz] of [[whine.frequency, v.hz], [band.frequency, v.band], [top.frequency, v.top]] as const) {
      param.setValueAtTime(from * hz, t);
      param.exponentialRampToValueAtTime(to * hz, up ? there : end);
    }
    const tone = ctx.createGain(),
      rush = ctx.createGain(),
      level = ctx.createGain(),
      cut = ctx.createGain();
    tone.gain.value = v.whine;
    rush.gain.value = v.rush;
    // Up, it swells and then hands over to the engine's own running sound; down, it dies away.
    level.gain.setValueAtTime(up ? 0.0001 : reached.loud, t);
    if (up) level.gain.exponentialRampToValueAtTime(1, t + 0.6 * s.seconds);
    level.gain.setValueAtTime(up ? 1 : reached.loud, up ? there : t + 0.05);
    level.gain.exponentialRampToValueAtTime(0.0001, end);
    whine.connect(tone).connect(level);
    air.connect(band).connect(top).connect(rush).connect(level).connect(cut).connect(this.own);
    for (const src of [whine, air]) {
      src.start(t);
      src.stop(end + 0.05);
    }
    const playing = { of: s, sources: [whine, air], cut, upSince: up ? t : null };
    this.spooling = playing;
    whine.onended = () => {
      this.release(whine, air, band, top, tone, rush, level, cut);
      // A start that's done leaves it running flat out; one cut short has been let go already.
      if (this.spooling === playing) this.spooling = null;
    };
  }

  /** The last few recordings played, newest last (for tests and the curious). */
  private recent: AnySampleName[] = [];
  /** The recordings playing now, oldest first (at most `voiceLimit`). */
  private voices: AudioBufferSourceNode[] = [];
  /** When the last impact played, and how many world hits since the last ricochet. */
  private lastImpact = -Infinity;
  private glances = 0;
  private lastGrunt = -Infinity;

  /**
   * A bullet striking where it lands: a clank on a vehicle, a thud on a person, animal or monster,
   * and off the world every third one ricochets (the rest strike dully). At most one in 70 ms,
   * so a burst doesn't pile up.
   */
  impact(what: 'world' | 'metal' | 'flesh', at: Heard) {
    const ctx = this.ctx;
    if (!ctx || ctx.currentTime - this.lastImpact < 0.07) return;
    const level = attenuate(this.distanceTo(at), 120);
    if (level <= 0) return;
    this.lastImpact = ctx.currentTime;
    if (what === 'metal') this.play('clank', 0.35 * level, at, 1.4);
    else if (what === 'flesh') this.play('thud', 0.35 * level, at, 1.25);
    else if (++this.glances >= 3) {
      this.glances = 0;
      this.play('ricochet', 0.4 * level, at);
    } else this.play('debris', 0.1 * level, at, 1.7);
  }

  /** Your round landed on a head (a bright ping), or was a monster's last (a low knock); nothing extra for any other. */
  hitMark(kind: HitMark) {
    if (!this.ctx || kind === 'hit') return;
    if (kind === 'head') this.tone(1500, 0.07, 0.12);
    else this.tone(420, 0.1, 0.14);
  }

  /** A brute's fists hitting the ground where it stands. */
  slam(at: Heard) {
    if (!this.ctx) return;
    const level = attenuate(this.distanceTo(at), 80);
    if (level <= 0) return;
    this.play('thud', 0.6 * level, at, 0.7);
    this.tone(55, 0.3 * level, 0.25, at);
  }

  /** You, hurt: a grunt, at most once a second. */
  grunt(at: Heard | null = null) {
    const ctx = this.ctx;
    if (!ctx) return;
    // Someone else hurt: where they are, fading by 60 m.
    if (at) return void this.play('hurtLow', 0.4 * attenuate(this.distanceTo(at), 60), at);
    if (ctx.currentTime - this.lastGrunt < 1) return;
    this.lastGrunt = ctx.currentTime;
    this.play('hurtLow', 0.4);
  }

  /** You, landing hard on your feet or your back: `strength` 0–1. */
  land(strength: number, at: Heard | null = null) {
    if (!this.ctx) return;
    const k = Math.max(0, Math.min(1, strength));
    const level = at ? attenuate(this.distanceTo(at), 60) : 1;
    if (level <= 0) return;
    if (!this.play('land', (0.2 + 0.4 * k) * level, at)) this.burst((0.2 + 0.3 * k) * level, 300, 0.15, 'lowpass', at);
  }

  /**
   * A ridden horse snorting or whinnying, now and then (src/gameplay/ambient.ts ridingCalls):
   * yours where you sit, someone else's where it is, fading by 150 m; the same recording for all.
   */
  horseCall(kind: 'snort' | 'whinny', at: Heard | null = null, choice?: number) {
    if (!this.ctx) return;
    const level = at ? attenuate(this.distanceTo(at), 150) : 1;
    if (level > 0) this.play(kind, (kind === 'whinny' ? 0.32 : 0.28) * level, at, 1, 0, choice);
  }

  /** Going into the water: `strength` 0 (wading in) to 1 (dropped in from a height). */
  splash(strength: number, at: Heard | null = null) {
    if (!this.ctx) return;
    const k = Math.max(0, Math.min(1, strength));
    const level = at ? attenuate(this.distanceTo(at), 80) : 1;
    if (level <= 0) return;
    if (!this.play('splash', (0.12 + 0.6 * k) * level, at, 1.1 - 0.2 * k)) this.burst((0.1 + 0.4 * k) * level, 700, 0.3 + 0.4 * k, 'lowpass', at);
  }

  /** A swim stroke: yours, or someone else's where they swim (fading by 40 m). */
  stroke(at: Heard | null = null) {
    if (!this.ctx) return;
    const level = at ? attenuate(this.distanceTo(at), 40) : 1;
    if (level <= 0) return;
    if (!this.play('stroke', 0.22 * level, at)) this.burst(0.05 * level, 900, 0.15, 'lowpass', at);
  }

  /** A footstep that matches the ground, and any snow, ice or autumn leaves on it, louder when running. */
  step(running: boolean, surface: Surface = 'pavement', at: Heard | null = null, snow: Snow | null = null, snowshoes = false, leaves = false) {
    if (!this.ctx) return;
    const steps = stepsOn(surface);
    // Someone else's: where they walk, fading by 40 m.
    const level = at ? attenuate(this.distanceTo(at), 40) : 1;
    if (!steps || level <= 0) return;
    if (surface === 'ice') snow = { condition: 'ice', depth: 0 };
    if (snow) {
      // Winter's recordings: snowshoes, powder (and slush), packed snow, ice.
      const name: WinterSampleName = snowshoes && snow.condition !== 'ice' ? 'snowshoe' : snow.condition === 'ice' ? 'stepIce' : running ? 'stepSnowRun' : snow.condition === 'packed' ? 'stepPacked' : 'stepSnow';
      if (this.play(name, (running ? 0.3 : 0.2) * level, at)) return;
      if (snow.condition !== 'slush') return this.snowStep(running, snow, level, at);
    }
    if (leaves && (surface === 'grass' || surface === 'dirt')) {
      if (!this.play(running ? 'stepLeavesRun' : 'stepLeaves', (running ? 0.3 : 0.22) * level, at)) this.leafCrunch((running ? 0.18 : 0.11) * level, running ? 0.14 : 0.1, at);
      return;
    }
    if (!this.play(steps, (running ? 0.28 : 0.18) * level, at)) this.burst((running ? 0.12 : 0.07) * level, 1400, 0.06, 'bandpass', at);
  }

  /**
   * A hoofbeat at a walk or trot, or at a gallop a whole stride's beats at once, on whatever's
   * underfoot (specs/44-horses.md#riding).
   */
  hoof(surface: Surface = 'pavement', fast = false, at: Heard | null = null) {
    if (!this.ctx || !stepsOn(surface)) return;
    // Someone else's horse: where it is, fading by 60 m.
    const level = at ? attenuate(this.distanceTo(at), 60) : 1;
    if (level <= 0) return;
    if (!this.play(fast ? 'gallop' : 'hoof', (fast ? 0.42 : 0.3) * level, at)) this.burst((fast ? 0.14 : 0.09) * level, 900, 0.07, 'bandpass', at);
  }

  /**
   * A step in snow or on ice, made from noise until winter's recordings come in
   * (specs/48-seasons.md#sound): powder squeaks softly over a muffled thump, packed snow crunches
   * in a few quick grains, and ice scuffs.
   */
  private snowStep(running: boolean, snow: Snow, level: number, at: Heard | null) {
    const k = (running ? 1.4 : 1) * level;
    if (snow.condition === 'ice') {
      this.burst(0.05 * k, 3800, 0.05, 'highpass', at);
      return;
    }
    const grains = snow.condition === 'powder' ? 2 : 4;
    this.burst((snow.condition === 'powder' ? 0.08 : 0.05) * k, 260, 0.14, 'lowpass', at);
    for (let g = 0; g < grains; g++) {
      // eslint-disable-next-line no-restricted-properties -- each grain's pitch and timing: your own steps, unheard by others as such
      const r = Math.random();
      this.burst((snow.condition === 'powder' ? 0.035 : 0.06) * k, (snow.condition === 'powder' ? 1900 : 2400) + r * 1600, 0.025 + r * 0.02, 'bandpass', at, g * 0.035 + r * 0.02);
    }
  }

  /** The ice cracking through (specs/48-seasons.md#how-ice-behaves): a sharp snap, a boom under it and a few smaller cracks running off. */
  iceCrack(at: Heard | null = null) {
    if (!this.ctx) return;
    const level = at ? attenuate(this.distanceTo(at), 400) : 1;
    if (level <= 0) return;
    if (this.play('iceCrack', 0.8 * level, at)) return;
    this.burst(0.55 * level, 2600, 0.12, 'highpass', at);
    this.burst(0.45 * level, 160, 0.7, 'lowpass', at, 0.02);
    for (let k = 1; k <= 3; k++) this.burst(0.2 * level, 1800 + k * 500, 0.06, 'bandpass', at, 0.12 * k + 0.05);
  }

  /** Ice shattering as something goes through it: recorded, or the crack's burst until it loads. */
  iceBreak(at: Heard | null = null) {
    if (!this.ctx) return;
    const level = at ? attenuate(this.distanceTo(at), 400) : 1;
    if (level <= 0) return;
    if (!this.play('iceBreak', 0.9 * level, at)) this.iceCrack(at);
  }

  /** Thin ice creaking under weight: a low groan with a higher whine over it. */
  iceCreak(at: Heard | null = null) {
    if (!this.ctx) return;
    const level = at ? attenuate(this.distanceTo(at), 150) : 1;
    if (level <= 0) return;
    if (this.play('iceCreak', 0.55 * level, at)) return;
    this.burst(0.16 * level, 140, 0.9, 'bandpass', at);
    this.burst(0.06 * level, 620, 0.5, 'bandpass', at, 0.15);
  }

  private burst(level: number, frequency: number, duration: number, type: BiquadFilterType = 'lowpass', at: Heard | Bus | null = null, delay = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    // Round and round the noise: a burst starting late in it would otherwise stop at its end.
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency * this.shift(at);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    const out = this.at(at);
    src.connect(f).connect(gain).connect(out);
    src.onended = () => this.release(src, f, gain, out);
    // eslint-disable-next-line no-restricted-properties -- where in a noise loop a burst starts: unheard
    src.start(t, Math.random() * 1.5);
    src.stop(t + duration + 0.05);
  }
}

/** "Jingle Bells" chorus, Pierpont 1857 (public domain): MIDI notes (0 a rest) and beats, in C, an octave up for handbells. */
const jingleBells: [number, number][] = (() => {
  const [C, D, E, F, G] = [72, 74, 76, 77, 79];
  const line = (end: [number, number][]): [number, number][] => [
    [E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, 0.5], [E, 4],
    [F, 1], [F, 1], [F, 1.5], [F, 0.5], [F, 1], [E, 1], [E, 1], [E, 0.5], [E, 0.5], ...end,
  ];
  return [...line([[E, 1], [D, 1], [D, 1], [E, 1], [D, 2], [G, 2]]), ...line([[G, 1], [G, 1], [F, 1], [D, 1], [C, 4]]), [0, 4]];
})();
/** The chorus's length, in beats. */
const jingleBellsLength = jingleBells.reduce((sum, [, beats]) => sum + beats, 0);
/** Seconds a beat, at 120 a minute. */
const carolBeat = 0.5;
/** Semitones down to the third under each note of the tune, by its pitch class, in C major. */
const choirThird: Partial<Record<number, number>> = { 0: -3, 2: -3, 4: -4, 5: -3, 7: -3, 9: -4, 11: -3 };
/** An "oh" vowel's formants: center frequency, Q and loudness. */
const choirFormants: [number, number, number][] = [
  [450, 5, 1],
  [800, 6, 0.6],
];
/** A handbell's partials: frequency ratio, loudness and how long each rings (s). */
const bellPartials: [number, number, number][] = [
  [1, 1, 1.6],
  [2.76, 0.35, 0.7],
  [5.4, 0.15, 0.35],
];
