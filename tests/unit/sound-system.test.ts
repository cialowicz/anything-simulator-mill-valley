import { describe, expect, it } from 'vitest';
import { SoundSystem } from '../../src/audio/sound';
import { samples, type SampleName } from '../../src/audio/samples';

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
  const played: { name: string; when: number }[] = [];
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
      if (name) played.push({ name, when: t - ctx.currentTime });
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

describe('the horse you ride', () => {
  it('snorts and whinnies with recordings of its own', () => {
    const { sound, played } = withRecordings();
    sound.horseCall('snort');
    sound.horseCall('whinny');
    expect(played.map((p) => p.name)).toEqual(['snort', 'whinny']);
  });
});

