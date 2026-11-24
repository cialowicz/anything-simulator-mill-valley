// Builds the recorded sounds in public/audio/ from CC0 source recordings (credited in
// public/ASSET_CREDITS.md). Each sound is cut at its onset, faded out, leveled to -1 dBFS
// and saved as a mono 16-bit WAV. Decoding uses macOS's afconvert.
//
//   node scripts/build-sounds.mjs <sources>
//
// <sources> holds the packs, extracted as they come from OpenGameArt:
//   Prepared SFX Library/      The Free Firearm Sound Library, "Prepared SFX Library.7z"
//   Fantozzi-footsteps/        Fantozzi's Footsteps (Grass/Sand & Stone)
//   wood_impact/               Independent.nu, 35 wooden cracks/hits/destructions
//   qubodupPunch/              qubodup, Punch
//   qubodupImpact/             qubodup, Impact
//   metal_interactions/        qubodup, Metal Interactions
//   synthetic_explosion_1.flac qubodup, Synthesized explosion
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readWav, writeWav } from './wav.mjs';

const guns = 'Prepared SFX Library';
const gun = 32000;
const other = 22050;

/** Each output: its source, where to start looking for the onset (s), how long to keep (s), and its rate. */
const sounds = [
  { out: 'pistol-1', src: `${guns}/Walther PPQ/X_39P.wav`, at: 1.2, length: 0.9, rate: gun },
  { out: 'pistol-2', src: `${guns}/Walther PPQ/X_39P.wav`, at: 6.2, length: 0.9, rate: gun },
  { out: 'pistol-3', src: `${guns}/1911/A_42P.wav`, at: 0.8, length: 0.9, rate: gun },
  { out: 'shotgun-1', src: `${guns}/Nova/O_21P.wav`, at: 0.3, length: 1.3, rate: gun },
  { out: 'shotgun-2', src: `${guns}/Mossberg/N_30P.wav`, at: 1.5, length: 1.3, rate: gun },
  { out: 'rifle-1', src: `${guns}/Tikka/W_29P.wav`, at: 0.4, length: 1.5, rate: gun },
  { out: 'rifle-2', src: `${guns}/Tikka/W_29P.wav`, at: 5.5, length: 1.5, rate: gun },
  { out: 'guns-1', src: `${guns}/AK-47/C_28P.wav`, at: 0.4, length: 0.4, rate: gun },
  { out: 'guns-2', src: `${guns}/AK-47/C_28P.wav`, at: 3.1, length: 0.4, rate: gun },
  { out: 'boom-1', src: 'synthetic_explosion_1.flac', at: 0, length: 1.2, rate: other },
  { out: 'bat-hit-1', src: 'wood_impact/impactwood14.mp3.flac', at: 0, length: 0.5, rate: other },
  { out: 'bat-hit-2', src: 'wood_impact/impactwood11.mp3.flac', at: 0, length: 0.5, rate: other },
  { out: 'bat-hit-3', src: 'wood_impact/impactwood23.mp3.flac', at: 0, length: 0.5, rate: other },
  { out: 'thud-1', src: 'qubodupPunch/qubodupPunch01.flac', at: 0, length: 0.4, rate: other },
  { out: 'thud-2', src: 'qubodupPunch/qubodupPunch03.flac', at: 0, length: 0.4, rate: other },
  { out: 'thud-3', src: 'qubodupPunch/qubodupPunch04.flac', at: 0, length: 0.4, rate: other },
  { out: 'crash-1', src: 'metal_interactions/metal_interaction1.wav', at: 0, length: 0.5, rate: other },
  { out: 'crash-2', src: 'metal_interactions/metal_interaction2.wav', at: 0, length: 0.5, rate: other },
  { out: 'crash-3', src: 'qubodupImpact/qubodupImpactMetal.flac', at: 0, length: 0.5, rate: other },
  ...['L1', 'L2', 'L3', 'R1', 'R2', 'R3'].flatMap((side, i) => [
    { out: `step-hard-${i + 1}`, src: `Fantozzi-footsteps/flac/Fantozzi-Stone${side}.flac`, at: 0, length: 0.32, rate: other },
    { out: `step-soft-${i + 1}`, src: `Fantozzi-footsteps/flac/Fantozzi-Sand${side}.flac`, at: 0, length: 0.32, rate: other },
  ]),
];

/** Cuts a sound from just before its onset, fades it in and out, and levels its peak to -1 dBFS. */
export function cut(x, rate, at, length) {
  const from = Math.min(x.length - 1, Math.round(at * rate));
  const window = x.subarray(from, Math.min(x.length, from + rate));
  const peak = window.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  if (peak === 0) throw new Error('silent source');
  const onset = from + window.findIndex((v) => Math.abs(v) > 0.08 * peak);
  const start = Math.max(0, onset - Math.round(0.002 * rate));
  const out = x.slice(start, Math.min(x.length, start + Math.round(length * rate)));
  const fadeIn = Math.round(0.001 * rate);
  const fadeOut = Math.round(out.length * 0.4);
  for (let i = 0; i < out.length; i++) {
    if (i < fadeIn) out[i] *= i / fadeIn;
    const left = out.length - i;
    if (left < fadeOut) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * left) / fadeOut);
  }
  const level = 10 ** (-1 / 20) / out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  for (let i = 0; i < out.length; i++) out[i] *= level;
  return out;
}

const sources = process.argv[2];
if (!sources) {
  console.error('Usage: node scripts/build-sounds.mjs <sources>');
  process.exit(1);
}
const work = mkdtempSync(join(tmpdir(), 'sounds-'));
try {
  let total = 0;
  for (const s of sounds) {
    const decoded = join(work, `${s.out}.wav`);
    execFileSync('afconvert', ['-f', 'WAVE', '-d', `LEF32@${s.rate}`, join(sources, s.src), decoded]);
    const { samples, rate } = readWav(readFileSync(decoded));
    const wav = writeWav(cut(samples, rate, s.at, s.length), rate);
    writeFileSync(new URL(`../public/audio/${s.out}.wav`, import.meta.url), wav);
    total += wav.length;
    console.log(`${s.out}.wav  ${(wav.length / 1024).toFixed(0)} KB`);
  }
  console.log(`${sounds.length} sounds, ${(total / 1024).toFixed(0)} KB`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
