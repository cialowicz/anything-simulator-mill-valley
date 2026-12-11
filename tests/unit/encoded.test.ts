import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { calibrationFile, calibrationSamples, encoded, measureDelay, trimRange } from '../../src/audio/encoded';
// @ts-expect-error: a plain script, without types
import { readWav } from '../../scripts/wav.mjs';
import { shotPads } from '../../src/audio/shot-pads';

describe('the MP3 start delay', () => {
  // Browsers leave the codec's start delay in (Chromium and Firefox 1105 samples, WebKit 576),
  // so the game measures it on a known chirp.
  it.each([
    [22050, 1105],
    [22050, 576],
    [32000, 1105],
    [48000, 2406],
  ])('is found on the reference chirp decoded at %d Hz with %d samples of delay', (rate, delay) => {
    const chirp = calibrationSamples(rate);
    const decoded = new Float32Array(chirp.length + delay + 500);
    decoded.set(chirp, delay);
    // A little codec noise on top.
    for (let i = 0; i < decoded.length; i++) decoded[i] += 0.02 * Math.sin(i * 12.9898);
    expect(measureDelay(decoded, rate) * rate).toBeCloseTo(delay, 0);
  });

  it('is zero for a decoder that trims it itself', () => {
    expect(measureDelay(calibrationSamples(44100), 44100)).toBeCloseTo(0, 4);
  });
});

describe('the part of a decoded MP3 that is the sound', () => {
  it('skips the delay and cuts the sound to its own length, at the rate it was decoded at', () => {
    // A 22.05 kHz sound of 22050 samples, decoded at 48 kHz with 1105 samples of delay.
    expect(trimRange({ length: 22050, pad: 0 }, 22050, 48000, 1105 / 22050)).toEqual({ start: 2405, length: 48000 });
  });

  it("skips a loop's wrapped-round lead-in too", () => {
    expect(trimRange({ length: 44100, pad: 2048 }, 22050, 22050, 576 / 22050)).toEqual({ start: 2624, length: 44100 });
  });

  it("and a one-shot's lead-in of silence", () => {
    expect(trimRange({ length: 22050, pad: 1008 }, 22050, 22050, 1105 / 22050)).toEqual({ start: 2113, length: 22050 });
  });
});

// The codec's first frame has no bits saved up, so an attack that starts in it comes out rough:
// every one-shot and song is encoded behind 1008 samples of silence (specs/10-sound.md#recorded-sounds).
describe('a one-shot as encoded', () => {
  it('starts behind 1008 samples of silence, or its own lead-in where its main hit comes late', () => {
    const shots = Object.entries(encoded).filter(([file]) => !file.startsWith('loop-'));
    expect(shots.length).toBeGreaterThan(200);
    for (const [file, sound] of shots) expect(sound.pad, file).toBe(shotPads[file.slice(0, -4)] ?? 1008);
    expect(Object.keys(shotPads).length).toBeLessThanOrEqual(6);
  });
});

/** Whether macOS's `afconvert` is here to decode MP3 (it isn't on Linux CI). */
const hasAfconvert = !spawnSync('afconvert', ['-h'], { stdio: 'ignore' }).error;

// Encoded from the codec's first frame, these came out with their first 26 ms only 0.4-3 dB over
// the codec's error; behind 1008 samples of silence, 12.9 dB or more. Behind 1152 (a whole frame)
// the snowy step fell from 21 dB to 5, and the rifle shot and packed-snow step stayed under 8.
// Decoded by macOS's afconvert, which leaves in WebKit's start delay.
describe.skipIf(!hasAfconvert)('a one-shot decoded and cut as the game cuts it', () => {
  const root = join(__dirname, '../..');
  const scratch = mkdtempSync(join(tmpdir(), 'onset-'));
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));
  const decode = (mp3: string, rate: number): Float32Array => {
    const wav = join(scratch, 'decoded.wav');
    execFileSync('afconvert', ['-f', 'WAVE', '-d', `LEF32@${rate}`, mp3, wav]);
    return readWav(readFileSync(wav)).samples;
  };
  const delays = new Map<number, number>();

  it.each([
    ['pistol-1', 11],
    ['rifle-1', 11],
    ['step-hard-1', 11],
    ['step-packed-1', 11],
    ['step-snow-1', 11],
    ['clank-1', 11],
    ['splash-1', 11],
    ['radio-5', 11],
    ['bat-hit-3', 11],
    // Late hits on their own lead-ins (at 1008: 0.3, 2.7, 4.4 and 8.7 dB).
    ['step-ice-1', 11],
    ['pump-1', 10],
    ['cannon-2', 11],
    ['bell-2', 9.5],
  ] as const)('%s starts clean: its first 26 ms at least %i dB over the codec’s error', (name, floor) => {
    const { samples, rate }: { samples: Float32Array; rate: number } = readWav(readFileSync(join(root, 'sound-masters', `${name}.wav`)));
    if (!delays.has(rate)) delays.set(rate, measureDelay(decode(join(root, 'public/audio', calibrationFile(rate)), rate), rate));
    const decoded = decode(join(root, 'public/audio', `${name}.mp3`), rate);
    const { start } = trimRange(encoded[`${name}.mp3`], rate, rate, delays.get(rate)!);
    let sound = 0,
      error = 0;
    for (let i = 0; i < Math.round(0.026 * rate); i++) {
      sound += samples[i] ** 2;
      error += (samples[i] - decoded[start + i]) ** 2;
    }
    expect(10 * Math.log10(sound / error)).toBeGreaterThanOrEqual(floor);
  });
});
