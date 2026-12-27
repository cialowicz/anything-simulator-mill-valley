import { radioVoices } from '../../src/audio/radio';
import { horns } from '../../src/audio/horns';
import { describe, expect, it } from 'vitest';
import { SoundSystem } from '../../src/audio/sound';
import { streamRules } from '../../src/audio/radio-stream';
import { propStartPitch } from '../../src/audio/mix';
import { autumnAmbience, autumnSamples, halloweenAmbience, halloweenSamples, halloweenSongs, samples, winterAmbience, winterLoops, winterSamples, winterSongs, type SampleName } from '../../src/audio/samples';
import { specs } from '../../src/gameplay/vehicles';
import { Biquad } from '../../src/audio/engine-dsp';
import { spoolDown, spoolUp, spoolVoice, starterOf, windDown } from '../../src/audio/starters';
import { mixFor, silentState, engines, type SoundState } from '../../src/audio/mix';

/** An audio parameter that remembers what was scheduled on it. */
class Param {
  value = 0;
  calls: [string, ...number[]][] = [];
  setValueAtTime(v: number, t: number) {
    this.calls.push(['set', v, t]);
    this.value = v;
    return this;
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.calls.push(['ramp', v, t]);
    return this;
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    this.calls.push(['exp', v, t]);
    return this;
  }
  setTargetAtTime(v: number, t: number, k: number) {
    this.calls.push(['target', v, t, k]);
    return this;
  }
  cancelScheduledValues(t: number) {
    this.calls.push(['cancel', t]);
    return this;
  }
}

/** Just enough of an AudioContext to record the nodes a sound makes and when they stop. */
class FakeContext {
  currentTime = 10;
  sampleRate = 24000;
  state = 'running';
  suspend() {
    this.state = 'suspended';
    return Promise.resolve();
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  made: { kind: string; stopped: number[]; started: number[]; frequency: Param; gain: Param; onended: (() => void) | null }[] = [];
  private node(kind: string) {
    const n = {
      kind,
      started: [] as number[],
      stopped: [] as number[],
      frequency: new Param(),
      gain: new Param(),
      offset: new Param(),
      Q: new Param(),
      type: '',
      onended: null as (() => void) | null,
      connect: (to: unknown) => to,
      disconnect: () => undefined,
      start: (t = 0) => void n.started.push(t),
      stop: (t = 0) => void n.stopped.push(t),
    };
    this.made.push(n);
    return n;
  }
  createOscillator() {
    return this.node('oscillator');
  }
  createBiquadFilter() {
    return this.node('filter');
  }
  createGain() {
    return this.node('gain');
  }
  createConstantSource() {
    return this.node('constant');
  }
  createBufferSource() {
    return Object.assign(this.node('buffer'), { buffer: null as unknown, playbackRate: new Param() });
  }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { length, getChannelData: () => data };
  }
  createPanner() {
    return Object.assign(this.node('panner'), { positionX: new Param(), positionY: new Param(), positionZ: new Param(), panningModel: '', distanceModel: '', rolloffFactor: 1 });
  }
  createStereoPanner() {
    return Object.assign(this.node('stereo'), { pan: new Param() });
  }
}

function system() {
  const sound = new SoundSystem();
  const ctx = new FakeContext();
  Object.assign(sound as unknown as Record<string, unknown>, { ctx, master: ctx.createGain() });
  return { sound, ctx };
}

describe('the landing gear motor', () => {
  // Turned around mid-swing, the first whine ran on to its end under the second.
  it('cuts the first whine short when the gear is turned around', () => {
    const { sound, ctx } = system();
    sound.gearMotor(4);
    const first = ctx.made.find((n) => n.kind === 'oscillator')!;
    ctx.currentTime = 11;
    sound.gearMotor(1);
    expect(Math.min(...first.stopped)).toBeLessThanOrEqual(11.2);
    const whines = ctx.made.filter((n) => n.kind === 'oscillator');
    expect(whines).toHaveLength(2);
    expect(Math.min(...whines[1].stopped)).toBeGreaterThan(11.9);
  });

  it('whines for the flaps as long as they travel, cut short when sent somewhere else (specs/05-flight.md#flaps)', () => {
    const { sound, ctx } = system();
    sound.flapMotor(2.3, false);
    const first = ctx.made.find((n) => n.kind === 'oscillator')!;
    expect(Math.max(...first.stopped)).toBeGreaterThan(ctx.currentTime + 2.3);
    const at = ctx.currentTime;
    ctx.currentTime = at + 1;
    sound.flapMotor(3, true);
    expect(Math.min(...first.stopped)).toBeLessThanOrEqual(at + 1.2);
    // Nothing to move, nothing to hear.
    const count = ctx.made.length;
    sound.flapMotor(0, false);
    expect(ctx.made.length).toBe(count);
  });
});

describe('the radio (specs/10-sound.md#the-radio)', () => {
  it("plays a recorded call at its speaker's pitch, cutting the last short", () => {
    const { sound, ctx } = system();
    (sound as unknown as { recordings: Map<string, unknown[]> }).recordings.set('radio', [{ length: 50000 }, { length: 52000 }]);
    sound.radio('Coach Sam');
    const calls = () => ctx.made.filter((n) => n.kind === 'buffer') as unknown as { buffer: unknown; stopped: number[]; playbackRate: Param }[];
    expect(calls()).toHaveLength(1);
    expect(calls()[0].playbackRate.value).toBeCloseTo(radioVoices['Coach Sam'], 6);
    ctx.currentTime = 11;
    sound.radio('Dr. Patel');
    expect(Math.min(...calls()[0].stopped)).toBeLessThanOrEqual(11.05);
    expect(calls()[1].playbackRate.value).toBeGreaterThan(calls()[0].playbackRate.value);
    expect(sound.state.radios).toEqual(['Coach Sam', 'Dr. Patel']);
  });
});

describe('the car radio in the mix (specs/89-car-radio.md#sound)', () => {
  const tuned = () => {
    const { sound, ctx } = system();
    const wired: [unknown, unknown][] = [];
    const plain = ctx.createGain.bind(ctx);
    const node = () => {
      const n = plain();
      n.connect = (to: unknown) => (wired.push([n, to]), to);
      return n;
    };
    const out = ctx.createGain();
    let sources = 0;
    let loud = 0;
    Object.assign(ctx, {
      createMediaElementSource: () => (sources++, node()),
      createGain: node,
      createAnalyser: () => ({ fftSize: 0, getFloatTimeDomainData: (d: Float32Array) => d.fill(loud) }),
    });
    Object.assign(sound as unknown as Record<string, unknown>, { out });
    expect(sound.mixRadio({} as HTMLMediaElement)).toBe(true);
    const radio = (sound as unknown as { carRadio: { level: { gain: Param }; duck: { gain: Param } } }).carRadio;
    return { sound, ctx, out, wired, radio, sources: () => sources, hear: (v: number) => (loud = v) };
  };

  it('is wired once, straight to the way out, and waits for a mixer', () => {
    expect(new SoundSystem().mixRadio({} as HTMLMediaElement)).toBe(false);
    const { sound, wired, out, radio, sources } = tuned();
    expect(sound.mixRadio({} as HTMLMediaElement)).toBe(true);
    expect(sources()).toBe(1);
    expect(wired).toContainEqual([radio.duck, out]);
  });

  it('starts each station at its own level, by the radio volume', () => {
    const { sound, radio } = tuned();
    sound.radioVolume = 0.5;
    sound.levelRadio(streamRules.target);
    expect(radio.level.gain.value).toBeCloseTo(0.5, 3);
    sound.levelRadio(streamRules.target + 6);
    expect(radio.level.gain.value).toBeCloseTo(0.25, 2);
  });

  it('dips for a call, and stays down through one straight after', () => {
    const { sound, ctx, radio } = tuned();
    (sound as unknown as { recordings: Map<string, unknown[]> }).recordings.set('radio', [{ length: 50000, duration: 2 }]);
    sound.radio('Dee');
    const back = 10 + 2 / radioVoices.Dee;
    expect(radio.duck.gain.calls.slice(-2)).toEqual([['target', 0.25, 10, 0.03], ['target', 1, back, 0.13]]);
    ctx.currentTime = 11;
    sound.radio('Dee');
    // The first call's way back up is off, before the second's is set.
    expect(radio.duck.gain.calls.slice(-3)).toEqual([['cancel', 11], ['target', 0.25, 11, 0.03], ['target', 1, back + 1, 0.13]]);
  });
});

describe('a hidden tab', () => {
  // The fade to silence ran in the frame loop, which stops in a hidden tab: the game played on.
  it('suspends the sound at once, and takes it up again when shown', () => {
    const { sound, ctx } = system();
    sound.hidden(true);
    expect(ctx.state).toBe('suspended');
    sound.hidden(false);
    expect(ctx.state).toBe('running');
  });

  it('does nothing before the sound has started', () => {
    expect(() => new SoundSystem().hidden(true)).not.toThrow();
  });
});

/** Stand-ins for every voice `update` sets, so it can run on the fake context. */
function stubVoices(sound: SoundSystem, ctx: FakeContext) {
  const gain = () => ctx.createGain();
  const osc = () => ({ osc: ctx.createOscillator(), gain: gain() });
  const engine = { set: () => undefined, stop: () => undefined };
  Object.assign(sound as unknown as Record<string, unknown>, {
    engine,
    traffic: { engine, panner: ctx.createPanner(), air: ctx.createBiquadFilter() },
    squeal: gain(),
    crunch: gain(),
    wind: gain(),
    rustle: gain(),
    wash: { filter: ctx.createBiquadFilter(), gain: gain() },
    slap: gain(),
    luff: gain(),
    turretMotor: osc(),
    vulcan: { ...osc(), roar: gain() },
    seekerTone: osc(),
    varioTone: { ...osc(), gate: ctx.createOscillator() },
    prop: osc(),
    jet: { ...osc(), roar: gain() },
    freewheel: { src: ctx.createBufferSource(), gain: gain() },
    chain: gain(),
    aircraft: { ...osc(), panner: ctx.createPanner(), air: ctx.createBiquadFilter() },
    siren: { tone: ctx.createOscillator(), gain: gain(), tune: () => undefined },
    sirens: [0, 1].map(() => ({ tone: Object.assign(ctx.createOscillator(), { detune: new Param() }), gain: gain(), tune: () => undefined, panner: ctx.createPanner(), air: ctx.createBiquadFilter() })),
    worldBody: { tone: ctx.createBiquadFilter(), level: gain() },
    ownBody: { tone: ctx.createBiquadFilter(), level: gain() },
  });
}

/** A sound system with every recording "loaded", noting which it plays and when. */
function withRecordings() {
  const { sound, ctx } = system();
  const played: { name: string; when: number; rate: number }[] = [];
  const recordings = new Map<string, unknown[]>();
  for (const name of Object.keys(samples) as SampleName[]) recordings.set(name, samples[name].files.map(() => ({ name })));
  Object.assign(sound as unknown as Record<string, unknown>, { recordings });
  const make = ctx.createBufferSource.bind(ctx);
  ctx.createBufferSource = () => {
    const src = make();
    const start = src.start;
    src.start = (t = 0) => {
      // Only the recordings: synthesized layers play buffers of their own.
      const name = (src.buffer as { name?: string } | null)?.name;
      if (name) played.push({ name, when: t - ctx.currentTime, rate: src.playbackRate.value });
      start(t);
    };
    return src;
  };
  return { sound, played, ctx };
}

describe('guns being handled', () => {
  // A reload was one click of noise for every gun.
  it('change the magazine on a reload, and work the pump on a shotgun', () => {
    const { sound, played } = withRecordings();
    sound.reload('pistol');
    sound.reload('shotgun');
    expect(played.map((p) => p.name)).toEqual(['reload', 'pump']);
  });

  it('pump the shotgun after each shot, a moment later', () => {
    const { sound, played } = withRecordings();
    sound.gunshot('shotgun');
    expect(played.map((p) => p.name)).toEqual(['shotgun', 'pump']);
    expect(played[1].when).toBeGreaterThan(0.25);
    expect(played[1].when).toBeLessThan(0.6);
    played.length = 0;
    sound.gunshot('pistol');
    expect(played.map((p) => p.name)).toEqual(['pistol']);
  });
});

describe('a horse', () => {
  // Hoofbeats were footsteps, pitched down.
  it('beats single hooves at a walk or trot, and whole strides at a gallop', () => {
    const { sound, played } = withRecordings();
    sound.hoof('pavement', false);
    sound.hoof('dirt', true);
    expect(played.map((p) => p.name)).toEqual(['hoof', 'gallop']);
  });
});

describe('the water', () => {
  // Diving in, swimming and going under were silent (finding 5.5).
  it('splashes as you go in, louder the harder you hit it, and swishes with each stroke', () => {
    const { sound, played } = withRecordings();
    const levels: number[] = [];
    const realPlay = (sound as unknown as { play: (name: string, level: number) => boolean }).play.bind(sound);
    (sound as unknown as { play: (name: string, level: number) => boolean }).play = (name, level) => (levels.push(level), realPlay(name, level));
    sound.splash(0.1);
    sound.splash(1);
    sound.stroke();
    expect(played.map((p) => p.name)).toEqual(['splash', 'splash', 'stroke']);
    expect(levels[1]).toBeGreaterThan(2 * levels[0]);
  });
});


describe('getting in and out', () => {
  // A vehicle went silent the instant you left it, and started without a sound (finding 5.3).
  it('opens and shuts the door, then starts the engine; and switches it off, then opens and shuts the door', () => {
    const { sound, played } = withRecordings();
    sound.getIn({ door: true, engine: true });
    expect(played.map((p) => p.name)).toEqual(['doorOpen', 'doorClose', 'engineStart']);
    expect(played[1].when).toBeGreaterThan(played[0].when);
    expect(played[2].when).toBeGreaterThan(played[1].when);
    played.length = 0;
    sound.getOut({ door: true, engine: true });
    expect(played.map((p) => p.name)).toEqual(['engineOff', 'doorOpen', 'doorClose']);
    expect(played[2].when).toBeGreaterThan(played[1].when);
  });

  it('has no door on a motorcycle, and neither door nor engine on a bicycle', () => {
    const { sound, played } = withRecordings();
    sound.getIn({ door: false, engine: true });
    sound.getOut({ door: false, engine: true });
    expect(played.map((p) => p.name)).toEqual(['engineStart', 'engineOff']);
    played.length = 0;
    sound.getIn({ door: false, engine: false });
    expect(played).toEqual([]);
  });
});

describe('impacts', () => {
  // Bullets struck in silence, and you landed and got hurt without a sound (finding 5.9).
  const at = { x: 3, y: 1, z: -4 };
  it('clank on metal, thud on flesh, and now and then ricochet off the world', () => {
    const { sound, played, ctx } = withRecordings();
    const hit = (what: 'world' | 'metal' | 'flesh') => {
      ctx.currentTime += 0.1;
      sound.impact(what, at);
    };
    hit('metal');
    hit('flesh');
    for (let i = 0; i < 6; i++) hit('world');
    const names = played.map((p) => p.name);
    expect(names.slice(0, 2)).toEqual(['clank', 'thud']);
    expect(names.filter((n) => n === 'ricochet')).toHaveLength(2);
  });

  it('keeps a burst from piling up: one impact in 70 ms', () => {
    const { sound, played } = withRecordings();
    for (let i = 0; i < 10; i++) sound.impact('flesh', at);
    expect(played).toHaveLength(1);
  });

  it('grunts when you are hurt, not more than once a second, and thuds as you land hard', () => {
    const { sound, played, ctx } = withRecordings();
    sound.grunt();
    ctx.currentTime += 0.3;
    sound.grunt();
    ctx.currentTime += 1;
    sound.grunt();
    sound.land(1);
    expect(played.map((p) => p.name)).toEqual(['hurtLow', 'hurtLow', 'land']);
  });
});

describe('crashes heard where they happen', () => {
  // Other vehicles' crashes were silent (finding 5.2).
  it('crunch louder near than far, and not at all past 250 m', () => {
    const { sound, played, ctx } = withRecordings();
    const crunch = (z: number) => {
      const before = ctx.made.length;
      played.length = 0;
      sound.crashAt({ x: 0, y: 1, z }, 12);
      const first = played.find((p) => p.name === 'crash');
      if (!first) return 0;
      // The crunch's own gain is made right after its source.
      const made = ctx.made.slice(before);
      const src = made.findIndex((n) => n.kind === 'buffer' && (n as unknown as { buffer: { name?: string } }).buffer?.name === 'crash');
      return made[src + 1].gain.value;
    };
    const near = crunch(-20),
      far = crunch(-150);
    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);
    expect(crunch(-300)).toBe(0);
    expect(played).toHaveLength(0);
  });
});

describe('the voice limit', () => {
  // Every recording made a panner that was never let go, with no cap on how many played (finding 5.26).
  it('keeps 32 recordings playing at most, cutting the oldest', () => {
    const { sound, ctx } = withRecordings();
    for (let i = 0; i < 40; i++) sound.impact('flesh', { x: 0, y: 0, z: -5 }), (ctx.currentTime += 0.1);
    const sources = ctx.made.filter((n) => n.kind === 'buffer');
    expect(sources).toHaveLength(40);
    const cut = sources.filter((s) => s.stopped.length > 0);
    expect(cut).toHaveLength(8);
    expect(cut).toEqual(sources.slice(0, 8));
  });

  it('lets go of a recording’s nodes when it ends', () => {
    const { sound, ctx } = withRecordings();
    const disconnected = new Set<unknown>();
    const make = ctx.createGain.bind(ctx);
    ctx.createGain = () => {
      const g = make();
      g.disconnect = () => void disconnected.add(g);
      return g;
    };
    sound.stroke();
    const src = ctx.made.find((n) => n.kind === 'buffer')!;
    const gain = ctx.made[ctx.made.indexOf(src) + 1];
    expect(disconnected.has(gain)).toBe(false);
    src.onended!();
    expect(disconnected.has(gain)).toBe(true);
  });
});

describe('lasting and placed sounds (specs/10-sound.md#distance)', () => {
  /** Every node made from `before` on, each remembering whether it was let go. */
  const watch = (ctx: FakeContext) => {
    const before = ctx.made.length;
    const gone = new Set<unknown>();
    return {
      made: () => ctx.made.slice(before),
      gone,
      hook: () => {
        for (const n of ctx.made.slice(before)) (n as unknown as { disconnect: () => void }).disconnect = () => void gone.add(n);
      },
    };
  };

  it('lets go of every node of a made-up sound once it’s done', () => {
    const at = { x: 20, y: 0, z: 0 };
    const sounds: [string, (sound: SoundSystem) => void][] = [
      ['horn', (s) => s.honk(false)],
      ['air horn', (s) => s.honk(false, horns.air)],
      ["another's horn", (s) => s.honkAt(at, 0.5, horns.tiny)],
      ['bell', (s) => s.honk(true)],
      ['roar', (s) => s.dino('roar', at)],
      ['honk', (s) => s.dino('honk', at)],
      ['growl', (s) => s.dino('growl', at, undefined, 'raptor')],
      ['doorbell', (s) => s.halloweenCue('doorbell', at)],
      ['organ chord', (s) => s.halloweenCue('organShort', at)],
      ['door creak', (s) => s.halloweenCue('doorCreak', at)],
      ['knock', (s) => s.halloweenCue('knock', at)],
      ['gear', (s) => s.gearMotor(2)],
      ['spool-up', (s) => s.getIn({ door: false, engine: true, start: starterOf(specs.f16) })],
      ['spool-down', (s) => s.getOut({ door: false, engine: true, start: starterOf(specs.f16) })],
    ];
    const sources = ['oscillator', 'buffer', 'constant'];
    for (const [name, make] of sounds) {
      const { sound, ctx } = system();
      const w = watch(ctx);
      make(sound);
      w.hook();
      // Everything ends, and anything set off as it does (the gear's thunk) ends too.
      const ended = new Set<unknown>();
      for (let round = 0; round < 3; round++) {
        w.hook();
        for (const n of w.made())
          if (sources.includes(n.kind) && !ended.has(n)) {
            ended.add(n);
            n.onended?.();
          }
      }
      const left = w.made().filter((n) => !sources.includes(n.kind) && !w.gone.has(n));
      expect(left.map((n) => n.kind), name).toEqual([]);
    }
  });

  it('places another player’s swing and a clang where they happen', () => {
    const { sound, ctx } = system();
    const at = { x: 30, y: 0, z: 0 };
    let w = watch(ctx);
    sound.swingAt(false, at);
    expect(w.made().some((n) => n.kind === 'panner')).toBe(true);
    w = watch(ctx);
    sound.clang(at, 10);
    expect(w.made().filter((n) => n.kind === 'panner').length).toBeGreaterThanOrEqual(2);
  });

  it('fades the haunted house’s organ with distance, following you as you move', () => {
    const { sound, ctx } = system();
    Object.assign(sound as unknown as Record<string, unknown>, { organSong: { duration: 120 } });
    const at = { x: 0, y: 1.6, z: -10 };
    sound.listen({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 });
    const w = watch(ctx);
    expect(sound.organ(at)).toBe(true);
    const gain = w.made().find((n) => n.kind === 'gain')!;
    const near = gain.gain.value;
    expect(near).toBeGreaterThan(0.3);
    expect(w.made().some((n) => n.kind === 'panner')).toBe(true);
    // Walking out of the house and away: it fades to nothing.
    sound.listen({ x: 0, y: 1.6, z: 200 }, { x: 0, y: 0, z: -1 });
    const target = gain.gain.calls.filter((c) => c[0] === 'target').at(-1)!;
    expect(target[1]).toBe(0);
    // Back in: as loud as before.
    sound.listen({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 });
    expect(gain.gain.calls.filter((c) => c[0] === 'target').at(-1)![1]).toBeCloseTo(near, 5);
  });
});

describe('the horse you ride', () => {
  it('snorts and whinnies with recordings of its own', () => {
    const { sound, played } = withRecordings();
    sound.horseCall('snort');
    sound.horseCall('whinny');
    expect(played.map((p) => p.name)).toEqual(['snort', 'whinny']);
  });
});

describe('sounds where they happen (specs/10-sound.md#distance)', () => {
  const rateOf = (ctx: FakeContext, before: number) => (ctx.made.slice(before).find((n) => n.kind === 'buffer') as unknown as { playbackRate: Param }).playbackRate.value;

  it('lose their highs far off, not near', () => {
    const { sound, ctx } = withRecordings();
    const filters = (z: number) => {
      ctx.currentTime += 1;
      const before = ctx.made.length;
      sound.impact('metal', { x: 0, y: 0, z });
      return ctx.made.slice(before).filter((n) => n.kind === 'filter');
    };
    expect(filters(-2)).toHaveLength(0);
    const far = filters(-100);
    expect(far).toHaveLength(1);
    expect(far[0].frequency.value).toBeLessThan(5500);
  });

  it('rise in pitch coming toward you and fall going away, whoever moves', () => {
    const { sound, ctx } = withRecordings();
    // The same recording, at the same pitch, every time.
    const play = (at: { x: number; y: number; z: number; v?: { x: number; y: number; z: number } }) => {
      const before = ctx.made.length;
      sound.voice({ sample: 'bark', level: 0.5, range: 200, pitch: 1 }, at, 0.5);
      return rateOf(ctx, before);
    };
    const still = play({ x: 0, y: 0, z: -50 });
    const coming = play({ x: 0, y: 0, z: -50, v: { x: 0, y: 0, z: 30 } });
    const going = play({ x: 0, y: 0, z: -50, v: { x: 0, y: 0, z: -30 } });
    expect(coming / still).toBeCloseTo(343 / (343 - 30), 3);
    expect(going / still).toBeCloseTo(343 / (343 + 30), 3);
    // You driving toward a still one: up as well.
    sound.listen({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: -30 });
    expect(play({ x: 0, y: 0, z: -50 }) / still).toBeCloseTo((343 + 30) / 343, 3);
    // Your own sounds (no position) never shift.
    const before = ctx.made.length;
    sound.horseCall('snort', null, 0.5);
    const own = rateOf(ctx, before);
    sound.listen({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
    const before2 = ctx.made.length;
    sound.horseCall('snort', null, 0.5);
    expect(rateOf(ctx, before2)).toBe(own);
  });
});

describe('kicking a single into life', () => {
  it('starts and stops the dirt bike and the snowmobile with their own recording, not a car’s', () => {
    const { sound, played } = withRecordings();
    const start = starterOf(specs.dirtBike);
    expect(starterOf(specs.snowmobile)).toEqual(start);
    sound.getIn({ door: false, engine: true, start });
    sound.getOut({ door: false, engine: true, start });
    expect(played.map((p) => p.name)).toEqual(['bikeStart', 'bikeStop']);
  });
});

describe('starting and shutting down a piston airplane (specs/10-sound.md#your-vehicle)', () => {
  it('cranks it into life and shuts it down with its own recording, the Beaver deeper, and nothing in the air', () => {
    const { sound, played } = withRecordings();
    sound.getIn({ door: false, engine: true, start: starterOf(specs.plane) });
    sound.getOut({ door: false, engine: true, start: starterOf(specs.plane) });
    expect(played.map((p) => p.name)).toEqual(['propStart', 'propStop']);
    // The same recording every time, at the airplane's own pitch, not a random variant's.
    expect(played[0].rate).toBe(1);
    played.length = 0;
    sound.getIn({ door: false, engine: true, start: starterOf(specs.beaver) });
    expect(played[0].name).toBe('propStart');
    expect(played[0].rate).toBeLessThan(0.9);
    played.length = 0;
    // Taken over in the air, or bailed out of: the engine is already running, and keeps on.
    sound.getIn({ door: false, engine: false, start: starterOf(specs.plane) });
    sound.getOut({ door: false, engine: false, start: starterOf(specs.plane) });
    expect(played).toEqual([]);
  });

  it('starts only the piston airplanes, the gyrocopter higher', () => {
    expect(Object.keys(propStartPitch).sort()).toEqual(['beaver', 'cessna', 'cub', 'gyro']);
    expect(propStartPitch.gyro!).toBeGreaterThan(1);
  });
});

// Diesels, a race car and the tank all turned over like a family car; boats, jets and helicopters came on in silence.
describe('starting everything else (specs/10-sound.md#starting-up)', () => {
  it('cranks a diesel slowly and deep, a race engine and a jet ski quickly', () => {
    const { sound, played } = withRecordings();
    const rate = (model: 'bus' | 'sedan' | 'speedboat' | 'jetski' | 'formula') => {
      played.length = 0;
      sound.getIn({ door: false, engine: true, start: starterOf(specs[model]) });
      expect(played.map((p) => p.name), model).toEqual(['engineStart']);
      return played[0].rate;
    };
    // (Each start is a touch off the last in pitch.)
    expect(rate('bus')).toBeLessThan(0.85 * rate('sedan'));
    expect(rate('speedboat')).toBeLessThan(rate('sedan'));
    expect(rate('jetski')).toBeGreaterThan(rate('sedan'));
    expect(rate('formula')).toBeGreaterThan(1.2 * rate('sedan'));
  });

  it('spools up a turbine in place of a car’s starter, and lets go of it once it’s wound down', () => {
    for (const model of ['tank', 'f16', 'jet', 'md500', 'apache', 'spooky'] as const) {
      const { sound, played, ctx } = withRecordings();
      const start = starterOf(specs[model]);
      expect(start?.spool, model).toBeDefined();
      const before = ctx.made.length;
      sound.getIn({ door: false, engine: true, start });
      expect(played, model).toEqual([]);
      expect(ctx.made.slice(before).filter((n) => n.kind === 'oscillator'), model).toHaveLength(1);
    }
  });

  // Out again at once, the start still came, over the shutdown and after you'd left.
  it('cuts a start short when you get out, and winds down from as far as it got', () => {
    const start = starterOf(specs.f16)!;
    const seat = { door: false, engine: true, start };
    /** Getting out `after` s into it: the first whine, and the second if there is one. */
    const leave = (after: number) => {
      const { sound, ctx } = system();
      sound.getIn(seat);
      ctx.currentTime = 10 + after;
      sound.getOut(seat);
      const [up, down] = ctx.made.filter((n) => n.kind === 'oscillator');
      expect(Math.min(...up.stopped), `${after} s`).toBeLessThanOrEqual(10 + after + 0.2);
      return down;
    };
    const from = (o: ReturnType<typeof leave>) => o.frequency.calls[0][1];
    expect(leave(0.05)).toBeUndefined();
    expect(from(leave(2))).toBeLessThan(0.7 * from(leave(6)));
    expect(from(leave(6))).toBeCloseTo(start.spool!.hz, 0);
    // Straight into another vehicle, it winds down behind you; back into it, it starts over.
    for (const [next, stops] of [[specs.sedan, 1], [specs.f16, 2]] as const) {
      const { sound, ctx } = system();
      sound.getOut(seat);
      const down = ctx.made.find((n) => n.kind === 'oscillator')!;
      sound.getIn({ door: false, engine: true, start: starterOf(next) });
      expect(down.stopped).toHaveLength(stops);
    }
    // A car's starter waits for its door to shut: out before then, it doesn't crank behind you.
    const { sound, ctx, played } = withRecordings();
    const car = { door: true, engine: true, start: starterOf(specs.sedan) };
    sound.getIn(car);
    const cranking = ctx.made.filter((n) => n.kind === 'buffer').find((n) => (n as unknown as { buffer: { name: string } }).buffer.name === 'engineStart')!;
    expect(cranking.stopped).toEqual([]);
    sound.getOut(car);
    expect(cranking.stopped).toHaveLength(1);
    expect(played.map((p) => p.name)).toContain('engineOff');
  });

  // The jet cut out the moment you left, with only the whine winding down.
  it('winds an aircraft’s running sound down when you get out, in pitch and loudness, where it stands', () => {
    for (const [model, loop] of [['f16', 'jet'], ['jet', 'jet'], ['spooky', 'turboprop'], ['md500', 'heli'], ['apache', 'rotor']] as const) {
      const spec = specs[model];
      if (spec.kind !== 'plane') throw new Error(model);
      const s = starterOf(spec)!.spool!;
      const throttle = loop === 'heli' || loop === 'rotor' ? 1 : 0.1;
      const running = mixFor({ ...silentState, mode: 'plane', plane: spec.style, throttle });
      const left = (since: number, distance = 3, far = 1, mode: SoundState['mode'] = 'foot') => mixFor({ ...silentState, mode, stopping: { plane: spec.style, throttle, up: spoolDown(since, s, far), distance } });
      const end = windDown(s);
      expect(left(0).loops[loop].gain, model).toBeCloseTo(running.loops[loop].gain, 6);
      expect(left(0).loops[loop].rate, model).toBeCloseTo(running.loops[loop].rate, 6);
      expect(left(0).thruster.rumble, model).toBeCloseTo(running.thruster.rumble, 6);
      const heard = [0, 0.25, 0.5, 0.75, 1].map((k) => left(k * end));
      for (let i = 1; i < heard.length; i++) {
        expect(heard[i].loops[loop].gain, model).toBeLessThanOrEqual(heard[i - 1].loops[loop].gain);
        if (heard[i].loops[loop].gain > 0) expect(heard[i].loops[loop].rate, model).toBeLessThanOrEqual(heard[i - 1].loops[loop].rate);
      }
      expect(heard[2].loops[loop].gain, model).toBeGreaterThan(0);
      expect(heard[2].loops[loop].rate, model).toBeLessThan(heard[0].loops[loop].rate);
      expect(heard[2].loops[loop].gain, model).toBeLessThan(0.7 * heard[0].loops[loop].gain);
      const voices = (m: ReturnType<typeof mixFor>) => m.loops[loop].gain + m.loops.jet.gain + m.thruster.rumble + m.prop.gain + m.jet.gain;
      expect(voices(heard[4]), model).toBe(0);
      // Halfway up, it winds down from there; far off, it's not heard; in a car beside it, it is.
      expect(left(0, 3, 0.6).loops[loop].gain, model).toBeLessThan(left(0).loops[loop].gain);
      expect(left(0, 3, 0.2).loops[loop].gain, model).toBe(0);
      expect(voices(left(0, 300)), model).toBe(0);
      expect(left(0, 3, 1, 'car').loops[loop].gain, model).toBeGreaterThan(0);
    }
  });

  it('whines rather than hisses as a turbine starts', () => {
    const rate = 48000;
    for (const model of ['tank', 'f16', 'jet', 'md500', 'apache', 'spooky'] as const) {
      const v = spoolVoice(starterOf(specs[model])!.spool!);
      const band = new Biquad(),
        top = new Biquad(),
        above = [new Biquad(), new Biquad()];
      band.set('bandpass', v.band, v.q, rate);
      top.set('lowpass', v.top, Math.SQRT1_2, rate);
      for (const f of above) f.set('bandpass', 4000, 0.7, rate);
      let all = 0,
        hiss = 0,
        seed = 1;
      for (let i = 0; i < rate; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const air = v.rush * top.run(band.run(seed / 2147483648 - 1)),
          x = air + v.whine * (2 / Math.PI) * Math.asin(Math.sin((2 * Math.PI * v.hz * i) / rate));
        all += x * x;
        hiss += above[1].run(above[0].run(air)) ** 2;
      }
      expect(Math.sqrt(hiss / all), model).toBeLessThan(0.15);
    }
  });

  it('starts nothing with no engine, and brings a turbine in over the last of its whine', () => {
    for (const model of ['bmx', 'roadBike', 'glider'] as const) expect(starterOf(specs[model]), model).toBeNull();
    for (const s of Object.values(specs)) if (s.kind === 'boat') expect(starterOf(s) === null).toBe(s.drive === 'sail');
    const { spool } = starterOf(specs.f16)!;
    expect(spoolUp(0, spool!)).toBe(0);
    expect(spoolUp(1, spool!)).toBe(0);
    expect(spoolUp(spool!.seconds, spool!)).toBeCloseTo(1, 6);
    const jet = (starting?: number) => mixFor({ ...silentState, mode: 'plane', plane: 'f16', throttle: 0.2, starting }).loops.jet;
    expect(jet(0).gain).toBe(0);
    expect(jet(0.5).gain).toBeLessThan(jet().gain);
    expect(jet(0.5).rate).toBeLessThan(jet().rate);
    expect(jet(1)).toEqual(jet());
  });
});

describe("autumn's and Halloween's recordings (specs/52-autumn.md#sound)", () => {
  /** A system whose decoding notes each file it fetches, and hands back a stand-in buffer named for it. */
  const decoding = () => {
    const { sound, ctx } = system();
    const fetched: string[] = [];
    Object.assign(sound as unknown as Record<string, unknown>, {
      decode: async (_ctx: unknown, file: string) => (fetched.push(file), { name: file, duration: 3 }),
      out: ctx.createGain(),
    });
    return { sound, ctx, fetched };
  };
  const autumnFiles = [...Object.values(autumnSamples).flatMap((s) => s.files), ...Object.values(autumnAmbience).map((a) => a.file)];
  const halloweenFiles = [...Object.values(halloweenSamples).flatMap((s) => s.files), ...Object.values(halloweenAmbience).map((a) => a.file), ...Object.values(halloweenSongs).flatMap((s) => s.files)];
  const recordingsOf = (sound: SoundSystem) => (sound as unknown as { recordings: Map<string, unknown> }).recordings;

  it("load autumn's only in autumn, Halloween's the first time it's near, and let both go when autumn ends", async () => {
    const { sound, fetched } = decoding();
    await sound.setSeason('summer');
    // Halloween waits for autumn.
    sound.loadHalloween();
    await sound.halloweenReady;
    expect(fetched).toEqual([]);
    expect(sound.halloweenLoaded).toBe(false);
    await sound.setSeason('autumn');
    expect([...fetched].sort()).toEqual([...autumnFiles].sort());
    expect(sound.autumnLoaded).toBe(true);
    expect(sound.winterLoaded).toBe(false);
    expect(sound.halloweenLoaded).toBe(false);
    fetched.length = 0;
    sound.loadHalloween();
    await sound.halloweenReady;
    expect([...fetched].sort()).toEqual([...halloweenFiles].sort());
    expect(sound.halloweenLoaded).toBe(true);
    // Only once.
    fetched.length = 0;
    sound.loadHalloween();
    await sound.halloweenReady;
    expect(fetched).toEqual([]);
    await sound.setSeason('summer');
    expect(sound.autumnLoaded).toBe(false);
    expect(sound.halloweenLoaded).toBe(false);
    for (const name of [...Object.keys(autumnSamples), ...Object.keys(halloweenSamples)]) expect(recordingsOf(sound).has(name), name).toBe(false);
    // Back in autumn, they load again.
    fetched.length = 0;
    await sound.setSeason('autumn');
    expect([...fetched].sort()).toEqual([...autumnFiles].sort());
  });

  it('stops the wind and kids playing, and the organ, when autumn ends', async () => {
    const { sound, ctx } = decoding();
    await sound.setSeason('autumn');
    sound.loadHalloween();
    await sound.halloweenReady;
    expect(sound.organ({ x: 0, y: 0, z: 5 })).toBe(true);
    const loops = ctx.made.filter((n) => n.kind === 'buffer' && /loop-amb-(wind-autumn|kids-playing)|song-organ/.test((n as unknown as { buffer: { name?: string } | null }).buffer?.name ?? ''));
    // Each ambience twice (panned apart), and the organ.
    expect(loops).toHaveLength(5);
    expect(loops.every((n) => n.stopped.length === 0)).toBe(true);
    await sound.setSeason('summer');
    expect(loops.every((n) => n.stopped.length > 0)).toBe(true);
  });

  it('step in leaves, burst leaf piles, and hear crows and an owl with their recordings', () => {
    const { sound, played } = withRecordings();
    for (const [name, set] of Object.entries(autumnSamples)) recordingsOf(sound).set(name, set.files.map(() => ({ name })));
    sound.step(false, 'grass', null, null, false, true);
    sound.step(true, 'dirt', null, null, false, true);
    // Leaves only lie on grass and dirt.
    sound.step(false, 'pavement', null, null, false, true);
    sound.leafPile({ x: 0, y: 0, z: 3 });
    sound.crow({ x: 0, y: 10, z: 20 });
    sound.owl({ x: 20, y: 10, z: 0 });
    expect(played.map((p) => p.name)).toEqual(['stepLeaves', 'stepLeavesRun', 'stepHard', 'leafPile', 'crow', 'owl']);
  });

  it("plays each Halloween cue's recording, varied across its set", () => {
    const { sound, played } = withRecordings();
    for (const [name, set] of Object.entries(halloweenSamples)) recordingsOf(sound).set(name, set.files.map(() => ({ name })));
    for (const kind of Object.keys(halloweenSamples) as (keyof typeof halloweenSamples)[]) sound.halloweenCue(kind, { x: 0, y: 1, z: 4 });
    expect(played.map((p) => p.name)).toEqual(Object.keys(halloweenSamples));
    // The kids' giggles: a different one each time.
    recordingsOf(sound).set('kidsLaugh', halloweenSamples.kidsLaugh.files.map((f) => ({ name: f })));
    played.length = 0;
    for (let i = 0; i < 6; i++) sound.halloweenCue('kidsLaugh');
    for (let i = 1; i < played.length; i++) expect(played[i].name).not.toBe(played[i - 1].name);
  });

  it('falls back to synthesized cues until the recordings load', () => {
    const { sound, ctx } = system();
    Object.assign(sound as unknown as Record<string, unknown>, { out: ctx.createGain() });
    for (const kind of Object.keys(halloweenSamples) as (keyof typeof halloweenSamples)[]) expect(() => sound.halloweenCue(kind)).not.toThrow();
    sound.leafPile();
    sound.crow();
    sound.owl();
    expect(ctx.made.length).toBeGreaterThan(0);
    // No organ to play yet: the short chord stands in.
    expect(sound.organ()).toBe(false);
  });

  it('fades the kids playing in by how many trick-or-treaters are near, and out of autumn', async () => {
    const { sound, ctx } = decoding();
    await sound.setSeason('autumn');
    sound.loadHalloween();
    await sound.halloweenReady;
    const kids = () => (sound as unknown as { autumnVoices: Record<string, { gain: { gain: Param } }> }).autumnVoices.kidsPlaying.gain.gain;
    const target = () => kids().calls.filter((c) => c[0] === 'target').at(-1)?.[1] ?? 0;
    sound.setKidsNear(0);
    expect(target()).toBe(0);
    sound.setKidsNear(2);
    const few = target();
    sound.setKidsNear(8);
    expect(few).toBeGreaterThan(0);
    expect(target()).toBeGreaterThan(few);
    ctx.currentTime += 1;
    sound.setKidsNear(30);
    expect(target()).toBeLessThanOrEqual(0.5);
  });

  it("swells the recorded wind with the wind and the Diablo's gusts, the noise standing down", async () => {
    const { sound } = decoding();
    // The synthesized wind needs noise to play.
    Object.assign(sound as unknown as Record<string, unknown>, { noise: { length: 1 } });
    await sound.setSeason('autumn');
    const voices = sound as unknown as { autumnVoices: Record<string, { gain: { gain: Param } }>; autumnWindVoice: { gain: { gain: Param } } | null };
    const last = (p: Param) => p.calls.filter((c) => c[0] === 'target').at(-1)?.[1] ?? 0;
    sound.setAutumnWind(0.3, 0);
    const calm = last(voices.autumnVoices.windAutumn.gain.gain);
    sound.setAutumnWind(0.3, 1);
    expect(calm).toBeGreaterThan(0);
    expect(last(voices.autumnVoices.windAutumn.gain.gain)).toBeGreaterThan(calm);
    if (voices.autumnWindVoice) expect(last(voices.autumnWindVoice.gain.gain)).toBe(0);
  });

  it('plays the organ once as you go into the haunted house, from the start each time', async () => {
    const { sound, ctx } = decoding();
    await sound.setSeason('autumn');
    sound.loadHalloween();
    await sound.halloweenReady;
    const organs = () => ctx.made.filter((n) => n.kind === 'buffer' && (n as unknown as { buffer: { name?: string } | null }).buffer?.name?.startsWith('song-organ'));
    expect(sound.organ({ x: 0, y: 2, z: 6 })).toBe(true);
    expect(organs()).toHaveLength(1);
    // Again (out and back in): the first stops, the second starts over.
    expect(sound.organ({ x: 0, y: 2, z: 6 })).toBe(true);
    expect(organs()).toHaveLength(2);
    expect(organs()[0].stopped.length).toBeGreaterThan(0);
  });
});

describe("the bicycles' recordings (specs/52-autumn.md#sound)", () => {
  const riding: SoundState = { ...silentState, mode: 'car', bike: 'bicycle', engine: engines.none, speed: 8, throttle: 0, surface: 'dirt' };

  it('skid on dirt with a recording when the tires start to slide, not again until it lets go or the skid runs out', () => {
    const { sound, played, ctx } = withRecordings();
    Object.assign(sound as unknown as Record<string, unknown>, { out: ctx.createGain() });
    stubVoices(sound, ctx);
    sound.update({ ...riding, skid: 0 });
    sound.update({ ...riding, skid: 0.8 });
    sound.update({ ...riding, skid: 0.8 });
    expect(played.filter((p) => p.name === 'mtbSkid')).toHaveLength(1);
    // Let go, then slide again a moment later.
    ctx.currentTime += 0.5;
    sound.update({ ...riding, skid: 0 });
    ctx.currentTime += 0.5;
    sound.update({ ...riding, skid: 0.8 });
    expect(played.filter((p) => p.name === 'mtbSkid')).toHaveLength(2);
    // On pavement, the tires squeal instead.
    ctx.currentTime += 3;
    sound.update({ ...riding, skid: 0 });
    sound.update({ ...riding, surface: 'pavement', skid: 0.8 });
    expect(played.filter((p) => p.name === 'mtbSkid')).toHaveLength(2);
  });

  it('roll and freewheel on the recordings once loaded, the noise and the synthesized clicks standing down', () => {
    const { sound, ctx } = system();
    Object.assign(sound as unknown as Record<string, unknown>, { out: ctx.createGain() });
    stubVoices(sound, ctx);
    const last = (p: Param) => p.calls.filter((c) => c[0] === 'target').at(-1)?.[1] ?? 0;
    const v = sound as unknown as { crunch: { gain: Param }; freewheel: { gain: { gain: Param } } };
    // Before: synthesized.
    sound.update(riding);
    expect(last(v.crunch.gain)).toBeGreaterThan(0);
    expect(last(v.freewheel.gain.gain)).toBeGreaterThan(0);
    const loop = () => ({ sources: [{ src: { playbackRate: new Param() }, detune: 1 }], gain: { gain: new Param() }, low: { frequency: new Param() }, high: { frequency: new Param() } });
    const roll = loop(),
      freewheel = loop();
    Object.assign((sound as unknown as { engineLoops: Record<string, unknown> }).engineLoops, { mtbRoll: roll, mtbFreewheel: freewheel });
    sound.update(riding);
    expect(last(roll.gain.gain)).toBeGreaterThan(0);
    expect(last(freewheel.gain.gain)).toBeGreaterThan(0);
    expect(last(v.crunch.gain)).toBe(0);
    expect(last(v.freewheel.gain.gain)).toBe(0);
  });
});

describe("winter's recordings (specs/48-seasons.md#sound)", () => {
  /** A system whose decoding notes each file it fetches, and hands back a stand-in buffer. */
  const decoding = () => {
    const { sound, ctx } = system();
    const fetched: string[] = [];
    Object.assign(sound as unknown as Record<string, unknown>, {
      decode: async (_ctx: unknown, file: string) => (fetched.push(file), { name: file, duration: 3 }),
      out: ctx.createGain(),
    });
    return { sound, fetched };
  };
  const winterFiles = [...Object.values(winterSamples).flatMap((s) => s.files), ...Object.values(winterLoops).map((l) => l.file), ...Object.values(winterAmbience).map((a) => a.file)];

  it('load only when winter comes, and are let go when it leaves', async () => {
    const { sound, fetched } = decoding();
    await sound.setSeason('summer');
    expect(fetched).toEqual([]);
    await sound.setSeason('winter');
    expect([...fetched].sort()).toEqual([...winterFiles].sort());
    expect(sound.winterLoaded).toBe(true);
    await sound.setSeason('summer');
    expect(sound.winterLoaded).toBe(false);
    const recordings = (sound as unknown as { recordings: Map<string, unknown> }).recordings;
    for (const name of Object.keys(winterSamples)) expect(recordings.has(name)).toBe(false);
  });


  it('step in powder, packed snow, on ice and in snowshoes with their own recordings', () => {
    const { sound, played } = withRecordings();
    const recordings = (sound as unknown as { recordings: Map<string, unknown[]> }).recordings;
    for (const [name, set] of Object.entries(winterSamples)) recordings.set(name, set.files.map(() => ({ name })));
    sound.step(false, 'grass', null, { condition: 'powder', depth: 0.3 });
    sound.step(false, 'grass', null, { condition: 'packed', depth: 0.1 });
    sound.step(false, 'ice');
    sound.step(false, 'grass', null, { condition: 'powder', depth: 0.3 }, true);
    sound.step(true, 'grass', null, { condition: 'powder', depth: 0.3 });
    expect(played.map((p) => p.name)).toEqual(['stepSnow', 'stepPacked', 'stepIce', 'snowshoe', 'stepSnowRun']);
    played.length = 0;
    sound.cue('santaLaugh');
    expect(played.map((p) => p.name)).toEqual(['santaLaugh']);
    // Thin ice: cracking as something heavy starts through it, shattering as it goes.
    played.length = 0;
    sound.iceCrack();
    sound.iceBreak();
    expect(played.map((p) => p.name)).toEqual(['iceCrack', 'iceBreak']);
  });

  it('sing the carols through by the carolers once loaded, one after the other with handbells between, and let them go in summer', async () => {
    const { sound, ctx } = system();
    const fetched: string[] = [];
    Object.assign(sound as unknown as Record<string, unknown>, {
      decode: async (_ctx: unknown, file: string) => (fetched.push(file), { name: file, duration: 30 }),
      out: ctx.createGain(),
    });
    await sound.setSeason('winter');
    // Songs aren't loaded with the rest of winter: only once the carolers are heard.
    for (const f of winterSongs.carols.files) expect(fetched).not.toContain(f);
    await sound.carol({ x: 0, y: 0, z: 10 });
    expect(fetched).toEqual(expect.arrayContaining(winterSongs.carols.files));
    void sound.carol({ x: 0, y: 0, z: 10 });
    const songs = () => ctx.made.filter((n) => n.kind === 'buffer' && (n as unknown as { buffer: { name?: string } | null }).buffer?.name?.startsWith('song-carol'));
    expect(songs()).toHaveLength(1);
    // While it sings, no second song; after it and a chorus of handbells, the next.
    ctx.currentTime += 10;
    void sound.carol({ x: 0, y: 0, z: 10 });
    expect(songs()).toHaveLength(1);
    for (let t = 0; t < 120 && songs().length < 2; t += 0.25) {
      ctx.currentTime += 0.25;
      void sound.carol({ x: 0, y: 0, z: 10 });
    }
    expect(songs()).toHaveLength(2);
    expect(songs()[1]).not.toBe(songs()[0]);
    await sound.setSeason('summer');
    expect(songs().every((n) => n.stopped.length > 0)).toBe(true);
  });

  // The carolers' own voices (specs/48-seasons.md#sound): sung with the handbells between songs.
  it('sing the handbells’ tune in two voices, a third apart, through a vowel’s formants', () => {
    const { sound, ctx } = system();
    Object.assign(sound as unknown as Record<string, unknown>, { out: ctx.createGain() });
    void sound.carol({ x: 0, y: 0, z: 0 });
    const voices = ctx.made.filter((n) => n.kind === 'oscillator' && (n as unknown as { type: string }).type === 'sawtooth');
    expect(voices.length).toBeGreaterThan(0);
    // Sung an octave under the bells: from about A3 to G4.
    for (const v of voices) {
      const f = v.frequency.calls.find((c) => c[0] === 'set')?.[1] ?? v.frequency.value;
      expect(f).toBeGreaterThan(200);
      expect(f).toBeLessThan(420);
    }
    // The first note: E4 with C4 a third under it, each a pair a little apart for a choir's width.
    const firsts = voices.filter((v) => v.started[0] === voices[0].started[0]).map((v) => v.frequency.value).sort((a, b) => a - b);
    expect(firsts).toHaveLength(4);
    expect(firsts[0]).toBeCloseTo(261.6, -1);
    expect(firsts[3]).toBeCloseTo(329.6, -1);
    // Through band-pass formants.
    expect(ctx.made.filter((n) => n.kind === 'filter' && (n as unknown as { type: string }).type === 'bandpass').length).toBeGreaterThanOrEqual(2);
    // Each voice ends with its note.
    for (const v of voices) expect(v.stopped[0]).toBeGreaterThan(v.started[0]);
  });

  it('ring handbells through Jingle Bells by the carolers, a note at a time', () => {
    const { sound, ctx } = system();
    Object.assign(sound as unknown as Record<string, unknown>, { out: ctx.createGain() });
    void sound.carol({ x: 0, y: 0, z: 0 });
    const first = ctx.made.filter((n) => n.kind === 'oscillator').length;
    expect(first).toBeGreaterThan(0);
    // Asked again at once, nothing new is due yet; a few seconds on, more notes come.
    void sound.carol({ x: 0, y: 0, z: 0 });
    expect(ctx.made.filter((n) => n.kind === 'oscillator').length).toBe(first);
    ctx.currentTime += 3;
    void sound.carol({ x: 0, y: 0, z: 0 });
    expect(ctx.made.filter((n) => n.kind === 'oscillator').length).toBeGreaterThan(first);
  });
});

describe('a burst of noise', () => {
  // It starts up to 1.5 s into the 2 s noise, so without looping a 1.6 s roar under an explosion
  // ran off the end of the noise and stopped, most of the time, partway through its fade.
  it('loops its noise, so a long burst runs to the end of its fade', () => {
    const { sound, ctx } = system();
    const noise = ctx.createBuffer(1, 2 * 44100);
    Object.assign(sound as unknown as Record<string, unknown>, { noise });
    (sound as unknown as { burst(level: number, frequency: number, duration: number): void }).burst(0.5, 400, 1.6);
    const src = ctx.made.find((n) => n.kind === 'buffer' && (n as unknown as { buffer: unknown }).buffer === noise) as unknown as { loop?: boolean };
    expect(src.loop).toBe(true);
  });
});

describe('thrusters lighting (specs/10-sound.md#your-vehicle)', () => {
  it('whump deep on taking off and on kicking into a boost, once each', () => {
    const { sound, played } = withRecordings();
    sound.burners(false, false);
    sound.burners(true, false);
    sound.burners(true, false);
    sound.burners(true, true);
    sound.burners(true, true);
    sound.burners(true, false);
    sound.burners(false, false);
    expect(played.map((p) => p.name)).toEqual(['launch', 'launch']);
    for (const p of played) expect(p.rate).toBeLessThan(0.8);
  });
});
