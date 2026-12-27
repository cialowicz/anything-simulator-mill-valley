// The car radio's connection and level (specs/89-car-radio.md#connection, #levelling).
import { describe, expect, it } from 'vitest';
import { Leveler, RadioStream, staysTuned, streamRules, type StreamElement } from '../../src/audio/radio-stream';
import { stations } from '../../src/gameplay/car-radio';

/** An audio element whose stream starts, stalls and fails when told. */
class FakeAudio implements StreamElement {
  crossOrigin: string | null = null;
  preload = '';
  src = '';
  currentTime = 0;
  error: unknown = null;
  ended = false;
  playing = false;
  log: string[] = [];
  starts: { ok: () => void; fail: (name: string) => void }[] = [];
  private heard: Record<string, () => void> = {};
  play() {
    this.log.push('play ' + this.src);
    this.playing = true;
    return new Promise<void>((ok, no) => this.starts.push({ ok, fail: (name) => no(Object.assign(new Error(name), { name })) }));
  }
  pause() {
    this.playing = false;
  }
  load() {
    this.log.push('load ' + this.src);
    this.error = null;
  }
  removeAttribute(name: string) {
    if (name === 'src') this.src = '';
  }
  addEventListener(type: string, f: () => void) {
    this.heard[type] = f;
  }
  fire(type: string) {
    this.heard[type]?.();
  }
}
const settle = () => new Promise((r) => setTimeout(r, 0));
const a = 'https://a.example/live',
  b = 'https://b.example/live';

async function playing(url = a) {
  const el = new FakeAudio();
  const s = new RadioStream(el);
  s.want(url, 0);
  el.starts[0].ok();
  await settle();
  return { el, s };
}

describe('the connection', () => {
  it('asks to be mixed before it is given an address, and loads nothing by itself', () => {
    const el = new FakeAudio();
    const s = new RadioStream(el);
    expect(el).toMatchObject({ crossOrigin: 'anonymous', preload: 'none', src: '' });
    s.want(null, 0);
    expect(el.log).toEqual([]);
    expect(s.status).toBe('off');
  });

  it('tunes, plays, and lets go of the address when off', async () => {
    const { el, s } = await playing();
    expect(s.status).toBe('playing');
    s.want(null, 100);
    expect(s.status).toBe('off');
    expect(el).toMatchObject({ src: '', playing: false });
    expect(el.log.at(-1)).toBe('load ');
  });

  it('drops one station before the next, and ignores the last one’s news', async () => {
    const el = new FakeAudio();
    const s = new RadioStream(el);
    s.want(a, 0);
    s.want(b, 10);
    expect(el.src).toBe(b);
    el.starts[0].ok();
    await settle();
    expect(s.status).toBe('tuning');
    el.starts[0].fail('AbortError');
    el.fire('error');
    expect(s.status).toBe('tuning');
    el.starts[1].ok();
    await settle();
    expect(s.status).toBe('playing');
  });

  it('left at once after tuning, stays off', async () => {
    const el = new FakeAudio();
    const s = new RadioStream(el);
    s.want(a, 0);
    s.want(b, 5);
    s.want(null, 6);
    el.starts.forEach((p) => p.ok());
    await settle();
    s.want(null, 60_000);
    expect(s.status).toBe('off');
    expect(el.starts).toHaveLength(2);
  });

  it('tries again by itself, waiting longer each time, and says so from the third', () => {
    const el = new FakeAudio();
    const s = new RadioStream(el);
    let t = 0;
    const gaps: number[] = [];
    const seen: string[] = [];
    s.want(a, t);
    for (let i = 0; i < 7; i++) {
      el.error = {};
      el.fire('error');
      s.want(a, t);
      seen.push(s.status);
      const from = t,
        n = el.starts.length;
      while (el.starts.length === n) s.want(a, (t += 100));
      gaps.push(Math.round((t - from) / 1000));
    }
    expect(gaps).toEqual([1, 2, 4, 8, 16, 30, 30]);
    expect(seen).toEqual(['tuning', 'tuning', 'lost', 'lost', 'lost', 'lost', 'lost']);
  });

  it('gives up on one that never starts, or stops sending, after 8 s', async () => {
    const el = new FakeAudio();
    const s = new RadioStream(el);
    s.want(a, 0);
    s.want(a, 7900);
    expect(el.src).toBe(a);
    s.want(a, 8100);
    expect(el.src).toBe('');
    s.want(a, 9200);
    expect(el.starts).toHaveLength(2);
    el.starts[1].ok();
    await settle();
    for (let t = 9300; t < 30_000; t += 100) {
      el.currentTime += 0.1;
      s.want(a, t);
    }
    expect(s.status).toBe('playing');
    s.want(a, 37_000);
    expect(s.status).toBe('playing');
    s.want(a, 38_100);
    expect(s.status).toBe('tuning');
  });

  it('tries at once when tuned somewhere else, or off and on', () => {
    const el = new FakeAudio();
    const s = new RadioStream(el);
    s.want(a, 0);
    el.error = {};
    el.fire('error');
    s.want(b, 10);
    expect(el.src).toBe(b);
    el.error = {};
    el.fire('error');
    s.want(null, 20);
    s.want(b, 30);
    expect(el.src).toBe(b);
  });

  it('refused without a press, waits for one, however long', async () => {
    const el = new FakeAudio();
    const s = new RadioStream(el);
    s.want(a, 0);
    el.starts[0].fail('NotAllowedError');
    await settle();
    expect(s.status).toBe('blocked');
    s.want(a, 60_000);
    expect(el.starts).toHaveLength(1);
    s.pressed(60_100);
    expect(el.starts).toHaveLength(2);
    el.starts[1].ok();
    await settle();
    expect(s.status).toBe('playing');
    s.pressed(60_200);
    expect(el.starts).toHaveLength(2);
  });
});

describe('staying tuned', () => {
  it('through a short pause, not a long one or a hidden page', () => {
    expect(staysTuned({ quietFor: 0, hidden: false })).toBe(true);
    expect(staysTuned({ quietFor: streamRules.linger - 100, hidden: false })).toBe(true);
    expect(staysTuned({ quietFor: streamRules.linger + 100, hidden: false })).toBe(false);
    expect(staysTuned({ quietFor: 0, hidden: true })).toBe(false);
  });
});

/** The mean square, one channel's, of a stereo sound `lufs` loud. */
const power = (lufs: number) => 10 ** ((lufs + 0.691) / 10) / 2;
const db = (gain: number) => 20 * Math.log10(gain);

describe('levelling', () => {
  it('has every station equally loud from the first moment', () => {
    for (const s of stations) {
      const l = new Leveler();
      l.start(s.loudness);
      expect(s.loudness + db(l.gain)).toBeCloseTo(streamRules.target, 1);
    }
  });

  it('follows a station that has changed, and settles on it', () => {
    for (const real of [-9, -16, -24]) {
      const l = new Leveler();
      l.start(-15);
      for (let t = 0; t < 60; t += 0.1) l.hear(power(real), 0.1);
      expect(Math.abs(real + db(l.gain) - streamRules.target)).toBeLessThan(1);
    }
  });

  it('leaves a song its louds and softs', () => {
    const l = new Leveler();
    l.start(-16);
    const before = db(l.gain);
    for (let t = 0; t < 1; t += 0.1) l.hear(power(-8), 0.1);
    expect(Math.abs(db(l.gain) - before)).toBeLessThan(3);
  });

  it('does not turn up silence, and barely a quiet passage', () => {
    const l = new Leveler();
    l.start(-16);
    const before = l.gain;
    for (let t = 0; t < 60; t += 0.1) l.hear(0, 0.1);
    expect(l.gain).toBe(before);
    for (let t = 0; t < 5; t += 0.1) l.hear(power(-40), 0.1);
    expect(db(l.gain) - db(before)).toBeLessThan(1);
  });

  it('keeps within its limits', () => {
    const l = new Leveler();
    l.start(-45);
    expect(db(l.gain)).toBeCloseTo(streamRules.up);
    l.start(3);
    expect(db(l.gain)).toBeCloseTo(-streamRules.down);
  });
});
