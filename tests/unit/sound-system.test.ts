import { describe, expect, it } from 'vitest';
import { SoundSystem } from '../../src/audio/sound';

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

