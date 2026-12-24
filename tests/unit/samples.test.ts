import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  Picker,
  ambience,
  autumnAmbience,
  autumnSamples,
  chosen,
  fireLoop,
  halloweenAmbience,
  halloweenSamples,
  halloweenSongs,
  loops,
  loudnessOf,
  pitchFor,
  sampleCredits,
  samples,
  stepsOn,
  stormSamples,
  winterAmbience,
  winterLoops,
  winterSamples,
  winterSongs,
} from '../../src/audio/samples';
import { hash01 } from '../../src/net/objects';
import { calibrationFile, encoded, gainOf } from '../../src/audio/encoded';
// @ts-expect-error: a plain script, without types
import { loudness, median, mostGain } from '../../scripts/loudness.mjs';
// @ts-expect-error a plain script
import { bestLength, splice, wrap } from '../../scripts/loops.mjs';
import { shotPads } from '../../src/audio/shot-pads';

/** What ships: MP3s (specs/10-sound.md#recorded-sounds). */
const dir = join(__dirname, '../../public/audio');
/** Their lossless masters, which scripts/encode-sounds.mjs encodes. */
const masters = join(__dirname, '../../sound-masters');
const master = (file: string) => join(masters, file.replace(/\.mp3$/, '.wav'));
/**
 * Every set of variants: summer's, winter's (loaded only in winter, specs/48-seasons.md#sound), and
 * autumn's and Halloween's (loaded only in autumn, specs/52-autumn.md#sound).
 */
const sets = [...Object.values(samples), ...Object.values(winterSamples), ...Object.values(autumnSamples), ...Object.values(halloweenSamples), ...Object.values(stormSamples)];
const files = sets.flatMap((s) => s.files.map((f) => ({ file: f, rate: s.rate })));
const loopFiles = [...Object.values(loops), ...Object.values(winterLoops)].map((l) => ({ file: l.file, rate: l.rate }));
const ambienceFiles = [...Object.values(ambience), fireLoop, ...Object.values(winterAmbience), ...Object.values(autumnAmbience), ...Object.values(halloweenAmbience)].map((l) => ({ file: l.file, rate: l.rate }));
/** Songs, played through once rather than looped: the carolers' (specs/48-seasons.md#sound) and the haunted house's organ (specs/52-autumn.md#sound). */
const songFiles = [...Object.values(winterSongs), ...Object.values(halloweenSongs)].flatMap((s) => s.files.map((f) => ({ file: f, rate: s.rate })));
/** One-shots that run 3–5 s, under a longer cap (specs/52-autumn.md#sound). */
const long = ['doorbell-', 'witch-laugh-', 'owl-', 'ghost-scream-'];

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
  it('keeps a master for every listed sound as a short mono 16-bit WAV at its rate, and nothing else', () => {
    for (const { file, rate } of files) {
      const info = wavInfo(readFileSync(master(file)));
      expect(info, file).toMatchObject({ tag: 1, channels: 1, bits: 16, rate });
      expect(info.seconds, file).toBeGreaterThan(0.05);
      // A dinosaur's call, or a call on the radio, runs longer than a gunshot or a crash.
      // An airplane's engine starting up or shutting down runs longer still, as do a doorbell's
      // chime, a witch's laugh, an owl's hoots and a ghost's wail.
      // Thunder rolls on longest of all (specs/45-mesozoic-mountain.md#thunder), and the cockpit's
      // "terrain, terrain, pull up, pull up" nearly as long (specs/05-flight.md#cockpit-warnings).
      const cap = file.startsWith('thunder-') || file.startsWith('callout-') ? 7.5 : file.startsWith('dino-') ? 3.5 : file.startsWith('radio-') ? 3 : file.startsWith('prop-') || long.some((l) => file.startsWith(l)) ? 5 : 2;
      expect(info.seconds, file).toBeLessThan(cap);
    }
    const kept = readdirSync(masters).filter((f) => f.endsWith('.wav'));
    expect(kept.sort()).toEqual([...files, ...loopFiles, ...ambienceFiles, ...songFiles].map((f) => f.file.replace(/\.mp3$/, '.wav')).sort());
  });

  // Fades ran on in silence: 19 sounds kept up to 0.3 s below -60 dB, decoded into memory for nothing.
  it('ends each one-shot and song where it falls silent, not after', () => {
    for (const { file, rate } of [...files, ...songFiles]) {
      const x = wavSamples(readFileSync(master(file)));
      const window = Math.round(0.01 * rate);
      const levels: number[] = [];
      for (let i = 0; i + window <= x.length; i += window) levels.push(Math.sqrt(x.slice(i, i + window).reduce((t, v) => t + v * v, 0) / window));
      const loudest = Math.max(...levels);
      let last = levels.length - 1;
      while (last > 0 && !(levels[last] > loudest * 10 ** (-60 / 20))) last--;
      const after = (x.length - (last + 1) * window) / rate;
      expect(after, file).toBeLessThanOrEqual(0.02);
    }
  });

  it('keeps each engine loop as a mono 16-bit WAV of 1.5–6 s that wraps around without a click', () => {
    for (const { file, rate } of loopFiles) {
      const buffer = readFileSync(master(file));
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

  // Crossfaded out of step with itself, the C-130's drone sank 7 dB every time round, and the
  // Cessna's 3 dB.
  it('wraps each engine loop at an even level, with no dip or swell', () => {
    for (const { file, rate } of loopFiles) {
      const { dip, swell } = wrap(Float32Array.from(wavSamples(readFileSync(master(file)))), rate);
      expect(dip, `${file} dips`).toBeLessThan(1.5);
      expect(swell, `${file} swells`).toBeLessThan(1.5);
    }
  });

  it('splices a drone at a whole number of its waves, at an even level, wherever it was cut', () => {
    const rate = 22050;
    // Three partials of 68.3 Hz, cut half a wave out.
    const x = Float32Array.from({ length: 3 * rate }, (_, i) => [1, 2, 3].reduce((t, k) => t + Math.sin((2 * Math.PI * 68.3 * k * i) / rate) / k, 0));
    const wave = rate / 68.3;
    const cut = Math.round(120.5 * wave),
      fade = Math.round(0.1 * rate);
    const found = bestLength(x, 100, cut, Math.round(0.2 * rate), fade);
    expect(found.like).toBeGreaterThan(0.99);
    expect(Math.abs(found.length / wave - Math.round(found.length / wave))).toBeLessThan(0.01);
    const { dip, swell } = wrap(splice(x, 100, found.length, fade), rate);
    expect(Math.max(dip, swell)).toBeLessThan(0.3);
  });

  it('keeps each ambience loop (and the fire) as a mono 16-bit WAV of 5–15 s that wraps around without a click', () => {
    for (const { file, rate } of ambienceFiles) {
      const buffer = readFileSync(master(file));
      const info = wavInfo(buffer);
      expect(info, file).toMatchObject({ tag: 1, channels: 1, bits: 16, rate });
      expect(info.seconds, file).toBeGreaterThan(5);
      expect(info.seconds, file).toBeLessThan(15);
      const x = wavSamples(buffer);
      const steps = x.slice(1).map((v, i) => Math.abs(v - x[i])).sort((a, b) => a - b);
      expect(Math.abs(x[0] - x[x.length - 1]), file).toBeLessThanOrEqual(steps[Math.floor(steps.length * 0.99)] + 1e-4);
    }
  });

  // The organ's opening ends with its second phrase, under 15 s.
  it('keeps each song as a mono 16-bit WAV of 10–45 s, easing in and out', () => {
    expect(songFiles.length).toBeGreaterThan(0);
    for (const { file, rate } of songFiles) {
      const buffer = readFileSync(master(file));
      const info = wavInfo(buffer);
      expect(info, file).toMatchObject({ tag: 1, channels: 1, bits: 16, rate });
      expect(info.seconds, file).toBeGreaterThan(10);
      expect(info.seconds, file).toBeLessThan(45);
      const x = wavSamples(buffer);
      expect(Math.abs(x[0]), file).toBeLessThan(0.01);
      expect(Math.abs(x[x.length - 1]), file).toBeLessThan(0.01);
    }
  });

  // The game shipped 16-bit WAVs, 5.9 MB of them; as MP3 they're about a fifth of that.
  it('ships each as an MP3 encoded from its master, with its length and lead-in written down, and a reference chirp for each rate', () => {
    for (const { file } of [...files, ...loopFiles, ...ambienceFiles, ...songFiles]) {
      const bytes = readFileSync(join(dir, file));
      // An MPEG audio frame's sync word.
      expect(bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0, file).toBe(true);
      const samplesInMaster = wavSamples(readFileSync(master(file))).length;
      expect(encoded[file], file).toMatchObject({ length: samplesInMaster, pad: file.startsWith('loop-') ? Math.min(2048, samplesInMaster) : (shotPads[file.slice(0, -4)] ?? 1008) });
      // And how loud it is, as measured.
      expect(encoded[file].loudness, file).toEqual(expect.any(Number));
    }
    const rates = new Set([...files, ...loopFiles, ...ambienceFiles, ...songFiles].map((f) => f.rate));
    const shipped = readdirSync(dir).filter((f) => f.endsWith('.mp3'));
    expect(shipped.sort()).toEqual([...[...files, ...loopFiles, ...ambienceFiles, ...songFiles].map((f) => f.file), ...[...rates].map(calibrationFile)].sort());
    expect(Object.keys(encoded).sort()).toEqual([...files, ...loopFiles, ...ambienceFiles, ...songFiles].map((f) => f.file).sort());
  });

  // Leveled by peak alone, one shell burst sounded 12 dB louder than its sibling (finding 5.13);
  // measured without the ear's weighting, a soft step full of deep thump was boosted 7 dB past its
  // siblings, and a crash that was mostly sub-bass sat 9 dB under its own.
  describe('loudness, as the ear hears it (specs/10-sound.md#loudness)', () => {
    const tone = (hz: number, rate: number, seconds: number, amp = 1) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate));

    it('reads a full-scale 1 kHz tone at −3 LUFS, at every rate the sounds use', () => {
      for (const rate of [22050, 32000, 48000]) expect(Math.abs(loudness(tone(997, rate, 1), rate) + 3.01), `${rate}`).toBeLessThan(0.1);
      // Half as loud: 6 dB down.
      expect(loudness(tone(997, 22050, 1, 0.5), 22050) - loudness(tone(997, 22050, 1), 22050)).toBeCloseTo(-6.02, 1);
    });

    it('weights it as the ear does: deep rumble counts for less and presence for more', () => {
      const at = (hz: number) => loudness(tone(hz, 22050, 1), 22050);
      expect(at(40)).toBeLessThan(at(997) - 4);
      expect(at(100)).toBeLessThan(at(997) - 1);
      expect(at(4000)).toBeGreaterThan(at(997) + 2.5);
      expect(at(4000)).toBeLessThan(at(997) + 4.5);
    });

    it('takes the loudest 400 ms: a tenth of a second of a tone is 6 dB under it held', () => {
      expect(loudness(tone(997, 22050, 0.1), 22050) - loudness(tone(997, 22050, 1), 22050)).toBeCloseTo(-6.02, 1);
      // A quiet second after a loud tenth doesn't water it down.
      const burst = Float32Array.from({ length: 22050 * 2 }, (_, i) => (i < 2205 ? Math.sin(i / 3) : 0.01 * Math.sin(i / 3)));
      expect(loudness(burst, 22050)).toBeCloseTo(loudness(tone(22050 / (6 * Math.PI), 22050, 0.1), 22050), 1);
    });

    it('writes down every recording’s loudness as its master measures', () => {
      for (const { file, rate } of [...files, ...loopFiles, ...ambienceFiles, ...songFiles]) {
        const measured = loudness(Float32Array.from(wavSamples(readFileSync(master(file)))), rate);
        expect(Math.abs(encoded[file].loudness! - measured), file).toBeLessThanOrEqual(0.051);
      }
    });

    it('gives every sound a loudness to play at, no variant more than 12 dB from its own', () => {
      for (const { file } of [...files, ...loopFiles, ...ambienceFiles, ...songFiles]) {
        const target = loudnessOf(file);
        expect(target, file).toEqual(expect.any(Number));
        expect(target, file).toBeGreaterThan(-35);
        expect(target, file).toBeLessThan(-3);
        expect(Math.abs(target! - encoded[file].loudness!), file).toBeLessThanOrEqual(mostGain);
      }
      expect(loudnessOf('nothing.mp3')).toBeUndefined();
    });

    it('plays each recording at its sound’s loudness, so every variant of a set sounds as loud', () => {
      for (const set of sets) {
        const heard = set.files.map((f) => encoded[f].loudness! + 20 * Math.log10(gainOf(f, loudnessOf(f))));
        for (const [i, f] of set.files.entries()) expect(heard[i], f).toBeCloseTo(median(heard), 5);
      }
      // A recording 6 dB quieter than its sound plays at twice the amplitude; one not listed as it is.
      expect(gainOf('pistol-1.mp3', encoded['pistol-1.mp3'].loudness! + 20 * Math.log10(2))).toBeCloseTo(2, 5);
      expect(gainOf('pistol-1.mp3', undefined)).toBe(1);
      expect(gainOf('nothing.mp3', -12)).toBe(1);
    });
  });

  // Raised from 3 MB and 10 MB for winter's sounds, the masters to 18 MB for the carols
  // (specs/48-seasons.md#sound), to 5 MB and 22 MB for autumn's (specs/52-autumn.md#sound), and
  // the masters to 23 MB for the cockpit's spoken warnings (specs/05-flight.md#cockpit-warnings).
  it('ships under 5 MB altogether, from masters under 23 MB', () => {
    const shipped = readdirSync(dir).reduce((sum, f) => sum + statSync(join(dir, f)).size, 0);
    expect(shipped).toBeLessThan(5 * 1024 * 1024);
    const kept = readdirSync(masters).reduce((sum, f) => sum + statSync(join(masters, f)).size, 0);
    expect(kept).toBeLessThan(23 * 1024 * 1024);
  });

  it("keeps winter's sounds apart from summer's, so they can load and unload on their own", () => {
    const summer = [...Object.keys(samples), ...Object.keys(loops), ...Object.keys(ambience)];
    for (const name of [...Object.keys(winterSamples), ...Object.keys(winterLoops), ...Object.keys(winterAmbience)]) expect(summer, name).not.toContain(name);
    const summerFiles = new Set([...Object.values(samples).flatMap((s) => s.files), ...Object.values(loops).map((l) => l.file), ...Object.values(ambience).map((l) => l.file), fireLoop.file]);
    const winterFiles = [...Object.values(winterSamples).flatMap((s) => s.files), ...Object.values(winterLoops).map((l) => l.file), ...Object.values(winterAmbience).map((l) => l.file), ...songFiles.map((f) => f.file)];
    expect(winterFiles.length).toBeGreaterThan(0);
    for (const file of winterFiles) expect(summerFiles.has(file), file).toBe(false);
  });

  it("keeps autumn's and Halloween's sounds apart from the rest, and from each other", () => {
    const names = (...banks: object[]) => banks.flatMap((b) => Object.keys(b));
    const others = names(samples, loops, ambience, winterSamples, winterLoops, winterAmbience, winterSongs);
    const autumn = names(autumnSamples, autumnAmbience);
    const halloween = names(halloweenSamples, halloweenAmbience, halloweenSongs);
    expect(autumn.length).toBeGreaterThan(0);
    expect(halloween.length).toBeGreaterThan(0);
    for (const name of [...autumn, ...halloween]) expect(others, name).not.toContain(name);
    for (const name of autumn) expect(halloween, name).not.toContain(name);
    const filesOf = (sets_: { files: string[] }[], singles: { file: string }[]) => [...sets_.flatMap((x) => x.files), ...singles.map((x) => x.file)];
    const elsewhere = new Set(filesOf([...Object.values(samples), ...Object.values(winterSamples), ...Object.values(winterSongs)], [...Object.values(loops), ...Object.values(ambience), fireLoop, ...Object.values(winterLoops), ...Object.values(winterAmbience)]));
    const autumnFiles = filesOf(Object.values(autumnSamples), Object.values(autumnAmbience));
    const halloweenFiles = filesOf([...Object.values(halloweenSamples), ...Object.values(halloweenSongs)], Object.values(halloweenAmbience));
    for (const file of [...autumnFiles, ...halloweenFiles]) expect(elsewhere.has(file), file).toBe(false);
    // The bicycles' recordings load in every season, with the rest.
    expect(samples.mtbSkid.files.length).toBe(3);
    expect(loops.mtbRoll.file).toBe('loop-mtb-roll.mp3');
    expect(loops.mtbFreewheel.file).toBe('loop-mtb-freewheel.mp3');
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

  it("picks the same recording at the same pitch on every device for the same object's sound", () => {
    // A dog's yelp, number 7: the same choice wherever it's heard.
    const choice = hash01('dog:12', 7);
    const a = chosen('yelp', choice),
      b = chosen('yelp', choice);
    expect(a).toEqual(b);
    expect(a.variant).toBeGreaterThanOrEqual(0);
    expect(a.variant).toBeLessThan(samples.yelp.files.length);
    expect(a.pitch).toBeGreaterThanOrEqual(0.94);
    expect(a.pitch).toBeLessThanOrEqual(1.06);
    // Across many sounds, every variant and the whole pitch range come up.
    const all = Array.from({ length: 400 }, (_, n) => chosen('yelp', hash01('dog:12', n)));
    expect(new Set(all.map((c) => c.variant)).size).toBe(samples.yelp.files.length);
    expect(Math.min(...all.map((c) => c.pitch))).toBeLessThan(0.96);
    expect(Math.max(...all.map((c) => c.pitch))).toBeGreaterThan(1.04);
  });

  it('takes hard steps on pavement and soft ones on dirt, grass, sand and mud', () => {
    expect(stepsOn('pavement')).toBe('stepHard');
    for (const s of ['dirt', 'grass', 'sand', 'mud'] as const) expect(stepsOn(s)).toBe('stepSoft');
    expect(stepsOn('water')).toBeNull();
  });
});
