import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Picker, loops, pitchFor, sampleCredits, samples, stepsOn } from '../../src/audio/samples';

const dir = join(__dirname, '../../public/audio');
const files = Object.values(samples).flatMap((s) => s.files.map((f) => ({ file: f, rate: s.rate })));
const loopFiles = Object.values(loops).map((l) => ({ file: l.file, rate: l.rate }));

/** The samples of a mono 16-bit WAV, -1…1. */
function wavSamples(buffer: Buffer) {
  for (let at = 12; at + 8 <= buffer.length; ) {
    const id = buffer.toString('ascii', at, at + 4);
    const size = buffer.readUInt32LE(at + 4);
    if (id === 'data') return Array.from({ length: size / 2 }, (_, i) => buffer.readInt16LE(at + 8 + i * 2) / 32768);
    at += 8 + size + (size % 2);
  }
  return [];
}

/** The format of a WAV file from its header chunks. */
function wavInfo(buffer: Buffer) {
  expect(buffer.toString('ascii', 0, 4)).toBe('RIFF');
  expect(buffer.toString('ascii', 8, 12)).toBe('WAVE');
  let fmt: { tag: number; channels: number; rate: number; bits: number } | null = null,
    bytes = 0;
  for (let at = 12; at + 8 <= buffer.length; ) {
    const id = buffer.toString('ascii', at, at + 4);
    const size = buffer.readUInt32LE(at + 4);
    if (id === 'fmt ')
      fmt = { tag: buffer.readUInt16LE(at + 8), channels: buffer.readUInt16LE(at + 10), rate: buffer.readUInt32LE(at + 12), bits: buffer.readUInt16LE(at + 22) };
    if (id === 'data') bytes = size;
    at += 8 + size + (size % 2);
  }
  return { ...fmt!, seconds: bytes / ((fmt!.bits / 8) * fmt!.channels * fmt!.rate) };
}

describe('recorded sounds', () => {
  it('ships every listed file as a short mono 16-bit WAV at its rate, and nothing else', () => {
    for (const { file, rate } of files) {
      const info = wavInfo(readFileSync(join(dir, file)));
      expect(info, file).toMatchObject({ tag: 1, channels: 1, bits: 16, rate });
      expect(info.seconds, file).toBeGreaterThan(0.05);
      // A dinosaur's call runs longer than a gunshot or a crash.
      expect(info.seconds, file).toBeLessThan(file.startsWith('dino-') ? 3.5 : 2);
    }
    const shipped = readdirSync(dir).filter((f) => f.endsWith('.wav'));
    expect(shipped.sort()).toEqual([...files, ...loopFiles].map((f) => f.file).sort());
  });

  it('ships each engine loop as a mono 16-bit WAV of 1.5–6 s that wraps around without a click', () => {
    for (const { file, rate } of loopFiles) {
      const buffer = readFileSync(join(dir, file));
      const info = wavInfo(buffer);
      expect(info, file).toMatchObject({ tag: 1, channels: 1, bits: 16, rate });
      expect(info.seconds, file).toBeGreaterThan(1.5);
      expect(info.seconds, file).toBeLessThan(6);
      const x = wavSamples(buffer);
      const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      // The jump from the last sample back to the first is no bigger than an ordinary step.
      const steps = x.slice(1).map((v, i) => Math.abs(v - x[i])).sort((a, b) => a - b);
      expect(Math.abs(x[0] - x[x.length - 1]), file).toBeLessThanOrEqual(steps[Math.floor(steps.length * 0.99)] + 1e-4);
      expect(peak, file).toBeGreaterThan(0.5);
    }
  });

  it('stays under 6 MB altogether', () => {
    const total = [...files, ...loopFiles].reduce((sum, { file }) => sum + statSync(join(dir, file)).size, 0);
    expect(total).toBeLessThan(6 * 1024 * 1024);
  });

  it('credits every source pack', () => {
    const credits = readFileSync(join(__dirname, '../../public/ASSET_CREDITS.md'), 'utf8');
    expect(sampleCredits.length).toBeGreaterThan(0);
    for (const source of sampleCredits) expect(credits, source).toContain(source);
  });

  it('never picks the same variant twice in a row, and uses them all', () => {
    let seed = 3;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const picker = new Picker(random);
    const seen = new Set<number>();
    let last = -1;
    for (let i = 0; i < 300; i++) {
      const v = picker.pick('stepHard');
      expect(v).not.toBe(last);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(samples.stepHard.files.length);
      seen.add(v);
      last = v;
    }
    expect(seen.size).toBe(samples.stepHard.files.length);
    // A sound with one recording always plays it.
    expect(picker.pick('vulcanTail')).toBe(0);
    expect(picker.pick('vulcanTail')).toBe(0);
  });

  it('shifts the pitch by up to 6%', () => {
    for (const r of [0, 0.25, 0.5, 0.999]) {
      const rate = pitchFor(() => r);
      expect(rate).toBeGreaterThanOrEqual(0.94);
      expect(rate).toBeLessThanOrEqual(1.06);
    }
    expect(pitchFor(() => 0)).toBeLessThan(pitchFor(() => 0.999));
  });

  it('takes hard steps on pavement and soft ones on dirt, grass, sand and mud', () => {
    expect(stepsOn('pavement')).toBe('stepHard');
    for (const s of ['dirt', 'grass', 'sand', 'mud'] as const) expect(stepsOn(s)).toBe('stepSoft');
    expect(stepsOn('water')).toBeNull();
  });
});
