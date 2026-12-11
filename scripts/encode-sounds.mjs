// Encodes the recorded sounds' masters (sound-masters/*.wav, mono 16-bit, made by
// build-sounds.mjs) to the MP3s the game ships in public/audio/, and writes down in
// src/audio/encoded.json each sound's length and lead-in, so the game can cut it back out of
// what a browser decodes (see src/audio/encoded.ts). Also writes the reference chirp the game
// measures the codec's start delay on, at each rate the sounds use. And writes down how loud each
// master is (scripts/loudness.mjs), so the game can play it at its sound's loudness.
//
//   node scripts/encode-sounds.mjs [names…]
//   node scripts/encode-sounds.mjs --measure
//
// Names given: only the masters that start with one of them (the manifest keeps the rest).
// --measure encodes nothing, and only measures every master again.
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { Mp3Encoder } from '@breezystack/lamejs';
import { readWav } from './wav.mjs';
import { loudness } from './loudness.mjs';
import { calibrationFile, calibrationSamples } from '../src/audio/chirp.ts';
import { shotPad, shotPads } from '../src/audio/shot-pads.ts';

const masters = new URL('../sound-masters/', import.meta.url);
const out = new URL('../public/audio/', import.meta.url);
const manifestUrl = new URL('../src/audio/encoded.json', import.meta.url);

/** Bit rate (kbit/s) by sample rate: gunshots (32 kHz) a little more than the rest. */
const bitrate = (rate) => (rate >= 32000 ? 80 : 64);
/** How much of a loop's own end goes in front of it (and its start after it), in samples. */
const loopPad = 2048;

/** Encodes mono samples (-1…1) at `rate` to MP3 bytes. */
function mp3(samples, rate) {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767)));
  const encoder = new Mp3Encoder(1, rate, bitrate(rate));
  const parts = [];
  for (let i = 0; i < pcm.length; i += 1152) parts.push(encoder.encodeBuffer(pcm.subarray(i, i + 1152)));
  parts.push(encoder.flush());
  return Buffer.concat(parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length)));
}

const measureOnly = process.argv.includes('--measure');
const only = process.argv.slice(2).filter((a) => a !== '--measure');
const manifest = existsSync(manifestUrl) ? JSON.parse(readFileSync(manifestUrl, 'utf8')) : { files: {} };
const names = readdirSync(masters).filter((f) => f.endsWith('.wav')).map((f) => f.slice(0, -4));
// Masters that are gone leave the manifest.
for (const file of Object.keys(manifest.files)) if (!names.includes(file.slice(0, -4))) delete manifest.files[file];
const rates = new Set();
let total = 0,
  before = 0;
for (const name of names) {
  const wav = readFileSync(new URL(`${name}.wav`, masters));
  const { samples, rate } = readWav(wav);
  rates.add(rate);
  // Every master's loudness, to a tenth of a dB, whether it's encoded this time or not.
  const level = Math.round(loudness(samples, rate) * 10) / 10;
  const entry = manifest.files[`${name}.mp3`];
  if (entry) {
    delete entry.gain;
    entry.loudness = level;
  }
  if (measureOnly || (only.length && !only.some((o) => name.startsWith(o)))) continue;
  // A loop is encoded with a little of its own end in front and its start after, so its seam
  // sits inside continuous sound rather than against the silence the codec starts from. A
  // one-shot, behind a little silence, so its attack doesn't land in the codec's first frame.
  const loop = name.startsWith('loop-');
  const pad = loop ? Math.min(loopPad, samples.length) : (shotPads[name] ?? shotPad);
  const body = loop ? Float32Array.from([...samples.subarray(samples.length - pad), ...samples, ...samples.subarray(0, pad)]) : Float32Array.from([...new Float32Array(pad), ...samples]);
  const bytes = mp3(body, rate);
  writeFileSync(new URL(`${name}.mp3`, out), bytes);
  manifest.files[`${name}.mp3`] = { length: samples.length, pad, loudness: level };
  total += bytes.length;
  before += wav.length;
  console.log(`${name}.mp3  ${(bytes.length / 1024).toFixed(1)} KB (WAV ${(wav.length / 1024).toFixed(0)} KB)`);
}
for (const rate of measureOnly ? [] : rates) {
  // The chirp, then a little quiet so the codec's padding has somewhere to go.
  const chirp = calibrationSamples(rate);
  const samples = new Float32Array(chirp.length + Math.round(0.25 * rate));
  samples.set(chirp);
  writeFileSync(new URL(calibrationFile(rate), out), mp3(samples, rate));
}
manifest.files = Object.fromEntries(Object.entries(manifest.files).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(manifestUrl, JSON.stringify(manifest, null, 2) + '\n');
console.log(`${(total / 1024).toFixed(0)} KB of MP3 from ${(before / 1024).toFixed(0)} KB of WAV`);
