import { afterEach, describe, expect, it, vi } from 'vitest';
import { SoundSystem } from '../../src/audio/sound';
import { cabinOf, silentState } from '../../src/audio/mix';
import type { Heard } from '../../src/audio/spatial';
import { specs } from '../../src/gameplay/vehicles';

/** An audio parameter that remembers its targets. */
class Param {
  value = 0;
  targets: number[] = [];
  setValueAtTime(v: number) {
    this.value = v;
    return this;
  }
  linearRampToValueAtTime() {
    return this;
  }
  exponentialRampToValueAtTime() {
    return this;
  }
  setTargetAtTime(v: number) {
    this.targets.push(v);
    return this;
  }
  cancelScheduledValues() {
    return this;
  }
}

interface Node {
  kind: string;
  edges: unknown[];
  gain: Param;
}

/** Enough of an AudioContext to build the whole sound graph and record what connects to what. */
class GraphContext {
  currentTime = 1;
  sampleRate = 8000;
  state = 'running';
  made: Node[] = [];
  destination = this.node('destination');
  audioWorklet = { addModule: () => Promise.reject(new Error('no worklets here')) };
  resume() {
    return Promise.resolve();
  }
  node(kind: string) {
    const n = {
      kind,
      edges: [] as unknown[],
      gain: new Param(),
      frequency: new Param(),
      detune: new Param(),
      Q: new Param(),
      pan: new Param(),
      offset: new Param(),
      playbackRate: new Param(),
      positionX: new Param(),
      positionY: new Param(),
      positionZ: new Param(),
      threshold: new Param(),
      ratio: new Param(),
      knee: new Param(),
      attack: new Param(),
      release: new Param(),
      type: '',
      buffer: null as unknown,
      loop: false,
      onended: null as (() => void) | null,
      connect(to: unknown) {
        n.edges.push(to);
        return to;
      },
      disconnect() {
        n.edges = [];
      },
      start() {},
      stop() {},
    };
    this.made.push(n);
    return n;
  }
  createGain() {
    return this.node('gain');
  }
  createOscillator() {
    return this.node('oscillator');
  }
  createBiquadFilter() {
    return this.node('filter');
  }
  createBufferSource() {
    return this.node('buffer');
  }
  createConstantSource() {
    return this.node('constant');
  }
  createPanner() {
    return this.node('panner');
  }
  createStereoPanner() {
    return this.node('stereo');
  }
  createDynamicsCompressor() {
    return this.node('compressor');
  }
  createConvolver() {
    return this.node('convolver');
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      length,
      sampleRate,
      duration: length / sampleRate,
      numberOfChannels: channels,
      getChannelData: (c: number) => data[c],
      copyToChannel: (from: Float32Array, c: number) => data[c].set(from.subarray(0, length)),
    };
  }
}

/** Every node `from` feeds, following connections. */
function reach(from: unknown, avoid: unknown = null) {
  const seen = new Set<unknown>();
  const todo = [from];
  while (todo.length) {
    const n = todo.pop() as Node;
    if (seen.has(n) || n === avoid || !n || !Array.isArray(n.edges)) continue;
    seen.add(n);
    todo.push(...n.edges);
  }
  return [...seen] as Node[];
}
const echoes = (n: unknown) => reach(n).some((m) => m.kind === 'convolver');
const heard = (n: unknown, avoid: unknown = null) => reach(n, avoid).some((m) => m.kind === 'destination');

type Inside = Record<string, unknown> & {
  build(ctx: GraphContext): void;
  decode(): Promise<unknown>;
  wind: Node;
  rainVoice: Node;
  rustle: Node;
  squeal: Node;
  crunch: Node;
  prop: { gain: Node };
  jet: { gain: Node; roar: Node };
  varioTone: { gain: Node };
  seekerTone: { gain: Node };
  vulcan: { gain: Node };
  sirens: { gain: Node }[];
  traffic: { panner: Node };
  aircraft: { panner: Node };
  engineLoops: Record<string, { gain: Node }>;
  ambienceLoops: Record<string, Node>;
  thruster: Thruster | null;
  otherThruster: Thruster | null;
  muffle: Node;
  turretMotor: { gain: Node };
  worldBody: { tone: Node & { frequency: Param }; level: Node };
  ownBody: { tone: Node & { frequency: Param }; level: Node };
  engine: { set(v: unknown, t: number): void };
  recordings: Map<string, unknown[]>;
  play(name: string, level: number, at: Heard | 'own' | 'cockpit' | null): boolean;
  boom(at: Heard, big?: boolean, shell?: boolean): void;
  crashAt(at: Heard, impact: number): void;
  thump(impact: number): void;
  backfire(size: number, sharp?: boolean): void;
  own: Node;
};

type Thruster = { roar: { gain: Node; src: Node | null }; rush: { gain: Node; src: Node | null }; rumble: Node };

async function built() {
  const sound = new SoundSystem();
  const inside = sound as unknown as Inside;
  const ctx = new GraphContext();
  // The recorded loops "load" at once.
  inside.decode = () => Promise.resolve(ctx.createBuffer(1, 16, 8000));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  inside.build(ctx);
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  return { sound, inside, ctx };
}

afterEach(() => vi.restoreAllMocks());

describe('what echoes (specs/10-sound.md#echo)', () => {
  it('keeps rain, wind, the ambience and your own engine and cockpit dry', async () => {
    const { inside, ctx } = await built();
    expect(Object.keys(inside.engineLoops).length).toBeGreaterThan(3);
    expect(Object.keys(inside.ambienceLoops).length).toBeGreaterThan(2);
    // Your own engine: the gain its voice sets.
    inside.engine.set({ freq: 50, brightness: 900, gain: 0.321, rpm: 1000, load: 0.5, profile: { cylinders: 0 } }, 1);
    const engine = ctx.made.find((n) => n.gain.targets.includes(0.321));
    const dry = {
      engine,
      wind: inside.wind,
      rain: inside.rainVoice,
      prop: inside.prop.gain,
      jet: inside.jet.gain,
      roar: inside.jet.roar,
      vario: inside.varioTone.gain,
      seeker: inside.seekerTone.gain,
      'your burners’ roar': inside.thruster!.roar.src,
      'your burners’ rush': inside.thruster!.rush.src,
      'your burners’ rumble': inside.thruster!.rumble,
      ...Object.fromEntries(Object.entries(inside.engineLoops).map(([k, v]) => [`loop ${k}`, v.gain])),
      ...Object.fromEntries(Object.entries(inside.ambienceLoops).map(([k, v]) => [`ambience ${k}`, v])),
    };
    for (const [name, node] of Object.entries(dry)) {
      expect(node, name).toBeTruthy();
      expect(heard(node), `${name} is heard`).toBe(true);
      expect(echoes(node), `${name} doesn't echo`).toBe(false);
      // Under water it's muffled like everything else: no way out but through the muffle.
      expect(heard(node, inside.muffle), `${name} is muffled`).toBe(false);
    }
  });

  it('echoes what happens out in the world', async () => {
    const { inside } = await built();
    inside.recordings.set('pistol', [{}]);
    expect(inside.play('pistol', 1, { x: 30, y: 0, z: 0 })).toBe(true);
    expect(inside.play('pistol', 1, null)).toBe(true);
    const wet = {
      squeal: inside.squeal,
      crunch: inside.crunch,
      vulcan: inside.vulcan.gain,
      siren: inside.sirens[0].gain,
      traffic: inside.traffic.panner,
      'pattern airplanes': inside.aircraft.panner,
      'a friend’s burners’ roar': inside.otherThruster!.roar.src!,
      'a friend’s burners’ rush': inside.otherThruster!.rush.src!,
      'a friend’s burners’ rumble': inside.otherThruster!.rumble,
    };
    for (const [name, node] of Object.entries(wet)) {
      expect(heard(node), `${name} is heard`).toBe(true);
      expect(echoes(node), `${name} echoes`).toBe(true);
      expect(heard(node, inside.muffle), `${name} is muffled`).toBe(false);
    }
  });
});

describe('through the body of the vehicle you’re in (specs/10-sound.md#cabin)', () => {
  /** The sources a call starts. */
  function started(ctx: GraphContext, call: () => void) {
    const before = ctx.made.length;
    call();
    return ctx.made.slice(before).filter((n) => n.kind === 'oscillator' || n.kind === 'buffer');
  }

  it('muffles the world through one body, your own vehicle through another, and the radio and cockpit through neither', async () => {
    const { inside, ctx } = await built();
    inside.recordings.set('pistol', [{}]);
    inside.recordings.set('radio', [{}]);
    inside.engine.set({ freq: 50, brightness: 900, gain: 0.321, rpm: 1000, load: 0.5, profile: { cylinders: 0 } }, 1);
    const world = inside.worldBody.tone,
      own = inside.ownBody.tone;
    const through = (node: unknown, body: unknown) => heard(node) && !heard(node, body);
    const reaches = (node: unknown, body: unknown) => reach(node).includes(body as Node);
    // The world's sounds, and their echoes, are heard only through the world's muffle.
    const outside = {
      'a shot over there': started(ctx, () => inside.play('pistol', 1, { x: 30, y: 0, z: 0 }))[0],
      'your own shot': started(ctx, () => inside.play('pistol', 1, null))[0],
      squeal: inside.squeal,
      siren: inside.sirens[0].gain,
      traffic: inside.traffic.panner,
      'pattern airplanes': inside.aircraft.panner,
      ...Object.fromEntries(ctx.made.filter((n) => n.kind === 'convolver').map((n, i) => [`echo ${i}`, n])),
    };
    for (const [name, node] of Object.entries(outside)) {
      expect(through(node, world), `${name} through the world's muffle`).toBe(true);
      expect(reaches(node, own), `${name} not through your engine's`).toBe(false);
    }
    // Your vehicle: its engine, loops, propeller, jet, the wind past it and its turret's motor.
    const engine = ctx.made.find((n) => n.gain.targets.includes(0.321));
    const yours = {
      engine,
      prop: inside.prop.gain,
      jet: inside.jet.gain,
      roar: inside.jet.roar,
      wind: inside.wind,
      turret: inside.turretMotor.gain,
      'your crash': started(ctx, () => (inside as unknown as { thump(i: number): void }).thump(14))[0],
      ...Object.fromEntries(Object.entries(inside.engineLoops).filter(([k]) => k !== 'cabin').map(([k, v]) => [`loop ${k}`, v.gain])),
    };
    for (const [name, node] of Object.entries(yours)) {
      expect(through(node, own), `${name} through your vehicle's muffle`).toBe(true);
      expect(reaches(node, world), `${name} not through the world's`).toBe(false);
    }
    // At your ear or in the cockpit with you: the radio, the instruments' tones, and the
    // airplane's cabin drone (recorded inside one).
    const radio = started(ctx, () => (inside as unknown as { radio(s: string): void }).radio('Kai'))[0];
    const ear = { radio, vario: inside.varioTone.gain, seeker: inside.seekerTone.gain, 'cabin drone': inside.engineLoops.cabin.gain };
    for (const [name, node] of Object.entries(ear)) {
      expect(heard(node), `${name} is heard`).toBe(true);
      expect(reaches(node, world) || reaches(node, own), `${name} isn't muffled by the body`).toBe(false);
      expect(echoes(node), `${name} doesn't echo`).toBe(false);
    }
    // The ambience has its own muffle (specs/10-sound.md#ambience).
    for (const [name, node] of Object.entries(inside.ambienceLoops)) expect(reaches(node, world) || reaches(node, own), name).toBe(false);
  });

  it('sets both from the vehicle you sit in, and opens them again when you get out', async () => {
    const { sound, inside } = await built();
    const park = { daylight: 1, rain: 0, town: 0, coast: 0, height: 1.7, underwater: false };
    const last = (p: Param) => p.targets[p.targets.length - 1];
    sound.update({ ...silentState, surroundings: { ...park, cabin: cabinOf(specs.sedan) } });
    expect(last(inside.worldBody.tone.frequency)).toBe(cabinOf(specs.sedan).world.cutoff);
    expect(last(inside.worldBody.level.gain)).toBe(cabinOf(specs.sedan).world.gain);
    expect(last(inside.ownBody.tone.frequency)).toBe(cabinOf(specs.sedan).own.cutoff);
    expect(last(inside.ownBody.level.gain)).toBe(cabinOf(specs.sedan).own.gain);
    expect(last(inside.worldBody.tone.frequency)).toBeLessThan(20000);
    sound.update({ ...silentState, surroundings: { ...park, cabin: cabinOf(undefined) } });
    for (const body of [inside.worldBody, inside.ownBody]) {
      expect(last(body.tone.frequency)).toBe(20000);
      expect(last(body.level.gain)).toBe(1);
    }
  });
});

describe('low layers where they happen (specs/10-sound.md#distance)', () => {
  /** The sources a call starts, and whether each is placed (through a panner) on its way out. */
  function sources(ctx: GraphContext, call: () => void) {
    const before = ctx.made.length;
    call();
    const made = ctx.made.slice(before).filter((n) => n.kind === 'oscillator' || n.kind === 'buffer');
    expect(made.length).toBeGreaterThan(0);
    return made.map((n) => reach(n).some((m) => m.kind === 'panner'));
  }

  it('places a blast’s rumble and roar with its recording, recorded or not', async () => {
    const { inside, ctx } = await built();
    const at = { x: 60, y: 0, z: -40 };
    for (const [big, shell] of [
      [false, false],
      [true, false],
      [false, true],
    ])
      expect(sources(ctx, () => inside.boom(at, big, shell))).not.toContain(false);
    inside.recordings.set('boom', [{}]);
    inside.recordings.set('blast', [{}]);
    inside.recordings.set('shellBoom', [{}]);
    expect(sources(ctx, () => inside.boom(at, true))).not.toContain(false);
    expect(sources(ctx, () => inside.crashAt({ x: 5, y: 0, z: 3 }, 14))).not.toContain(false);
  });

  it('keeps your own crash in your head', async () => {
    const { inside, ctx } = await built();
    expect(sources(ctx, () => inside.thump(14))).not.toContain(true);
  });
});

describe('an iPad with its mute switch on (specs/10-sound.md#silence)', () => {
  // The ring/silent switch silences web audio in the "ambient" session iOS gives a page by
  // default, so a game could start silent with no hint why (finding 5.30).
  it('asks for a playback audio session before making sound', () => {
    const session = { type: 'auto' };
    vi.stubGlobal('navigator', { audioSession: session });
    vi.stubGlobal('AudioContext', GraphContext);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const sound = new SoundSystem();
    (sound as unknown as Inside).decode = () => Promise.resolve(null);
    sound.start();
    expect(session.type).toBe('playback');
    vi.unstubAllGlobals();
  });

  it('starts as before where there is no audio session to ask for', () => {
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('AudioContext', GraphContext);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const sound = new SoundSystem();
    (sound as unknown as Inside).decode = () => Promise.resolve(null);
    expect(() => sound.start()).not.toThrow();
    expect(sound.state.context).toBe('running');
    vi.unstubAllGlobals();
  });
});

describe('the way out to the speakers (specs/10-sound.md#recorded-sounds)', () => {
  // The master compressor (from −10 dB, 6:1, soft knee) isn't a wall: a few explosions at once
  // went past full scale. A hard limiter after it is the last thing before the speakers.
  it('ends in a hard limiter, after the gentle compressor, that everything heard goes through', async () => {
    const { ctx } = await built();
    const last = ctx.made.filter((n) => n.edges.includes(ctx.destination));
    expect(last.map((n) => n.kind)).toEqual(['compressor']);
    const limiter = last[0] as Node & Record<'threshold' | 'ratio' | 'knee' | 'attack' | 'release', Param>;
    expect(limiter.threshold.value).toBe(-1);
    expect(limiter.ratio.value).toBe(20);
    expect(limiter.knee.value).toBe(0);
    expect(limiter.attack.value).toBe(0.001);
    expect(limiter.release.value).toBeCloseTo(0.1, 5);
    const before = ctx.made.filter((n) => n.edges.includes(limiter)) as (Node & Record<'threshold' | 'ratio', Param>)[];
    expect(before.map((n) => n.kind)).toEqual(['compressor']);
    expect(before[0].threshold.value).toBe(-10);
    expect(before[0].ratio.value).toBe(6);
    // Nothing reaches the speakers around either.
    for (const n of ctx.made) if (n !== limiter && n !== before[0] && n !== ctx.destination) expect(heard(n, before[0]), n.kind).toBe(false);
  });
});

describe('a backfire (specs/86-rally-cars.md#flames-on-the-shift)', () => {
  it('bangs from your own car, so the cabin muffles it, and louder for a bigger flame', async () => {
    const { inside, ctx } = await built();
    const bang = (size: number, sharp = false) => {
      const before = ctx.made.length;
      inside.backfire(size, sharp);
      return ctx.made.slice(before);
    };
    const loudest = (nodes: Node[]) => Math.max(...nodes.filter((n) => n.kind === 'gain').map((n) => n.gain.value));
    const big = bang(1);
    const sources = big.filter((n) => n.kind === 'buffer' || n.kind === 'oscillator');
    expect(sources.length).toBeGreaterThanOrEqual(2);
    for (const s of sources) {
      expect(heard(s), s.kind).toBe(true);
      expect(heard(s, inside.own), `${s.kind} skips your car's own sounds`).toBe(false);
    }
    expect(loudest(bang(0.4))).toBeLessThan(loudest(big));
    // The Formula 88's cracks higher.
    const highest = (nodes: Node[]) => Math.max(...nodes.filter((n) => n.kind === 'filter').map((n) => (n as Node & { frequency: Param }).frequency.value));
    expect(highest(bang(1, true))).toBeGreaterThan(highest(big));
    expect(bang(0)).toHaveLength(0);
  });
});
