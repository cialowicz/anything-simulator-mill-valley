import { radioVoices } from '../../src/audio/radio';
import { describe, expect, it } from 'vitest';
import { SoundSystem } from '../../src/audio/sound';
import { propStartPitch } from '../../src/audio/mix';
import { samples, winterAmbience, winterLoops, winterSamples, winterSongs, type SampleName } from '../../src/audio/samples';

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
    sound.getIn({ door: false, engine: true, kick: true });
    sound.getOut({ door: false, engine: true, kick: true });
    expect(played.map((p) => p.name)).toEqual(['bikeStart', 'bikeStop']);
  });
});

describe('starting and shutting down a piston airplane (specs/10-sound.md#your-vehicle)', () => {
  it('cranks it into life and shuts it down with its own recording, the Beaver deeper, and nothing in the air', () => {
    const { sound, played } = withRecordings();
    sound.getIn({ door: false, engine: true, prop: 1 });
    sound.getOut({ door: false, engine: true, prop: 1 });
    expect(played.map((p) => p.name)).toEqual(['propStart', 'propStop']);
    // The same recording every time, at the airplane's own pitch, not a random variant's.
    expect(played[0].rate).toBe(1);
    played.length = 0;
    sound.getIn({ door: false, engine: true, prop: propStartPitch.beaver! });
    expect(played[0].name).toBe('propStart');
    expect(played[0].rate).toBeLessThan(0.9);
    played.length = 0;
    // Taken over in the air, or bailed out of: the engine is already running, and keeps on.
    sound.getIn({ door: false, engine: false, prop: 1 });
    sound.getOut({ door: false, engine: false, prop: 1 });
    expect(played).toEqual([]);
  });

  it('starts only the piston airplanes, the gyrocopter higher', () => {
    expect(Object.keys(propStartPitch).sort()).toEqual(['beaver', 'cessna', 'cub', 'gyro']);
    expect(propStartPitch.gyro!).toBeGreaterThan(1);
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

  it('loads autumn bank only in autumn, lazy-loads Halloween, and releases both when autumn ends', async () => {
    const { sound, fetched } = decoding();
    await sound.setSeason('autumn');
    expect(fetched).toEqual([]);
    expect(sound.autumnLoaded).toBe(true);
    expect(sound.winterLoaded).toBe(false);
    expect(sound.halloweenLoaded).toBe(false);
    sound.loadHalloween();
    expect(sound.halloweenLoaded).toBe(true);
    await sound.setSeason('summer');
    expect(sound.autumnLoaded).toBe(false);
    expect(sound.halloweenLoaded).toBe(false);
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
