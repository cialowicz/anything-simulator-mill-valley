import { describe, expect, it } from 'vitest';
import { calibrationSamples, measureDelay, trimRange } from '../../src/audio/encoded';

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
});
